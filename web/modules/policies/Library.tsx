// Policy library: every template with its status, version, owner and annual review date. "Draft my policies".
import { AlertTriangle, BookOpenCheck, CheckCircle2, FileClock, FilePen, Sparkles } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAction, useCatalog, useOrgPath, useRecords } from '../../api'
import { Badge, Button, Callout, Card, Checkbox, fmtDate, Grid, Modal, Page, Stat, StatusPill, Table, toast, usePeopleMap } from '../../ui'
import { EXTRA_TEMPLATES, KIND_TONE, POLICY_STATUS, PolicyTabs } from './shared'

const DAY = 86400000

export function ReviewDue({ at, status, prefix }: { at?: string | null; status: string; prefix?: string }) {
  if (!at || status !== 'published') return prefix ? null : <span className="muted">—</span>
  const left = new Date(at).getTime() - Date.now()
  const tone = left < 0 ? 'danger' : left < 30 * DAY ? 'warning' : 'neutral'
  return (
    <Badge tone={tone} size="sm" icon={left < 30 * DAY ? AlertTriangle : undefined} title={`Annual review due ${fmtDate(at)}`}>
      {prefix ? `${prefix}: ` : ''}
      {left < 0 ? `overdue by ${Math.ceil(-left / DAY)} days` : left < 30 * DAY ? `due in ${Math.ceil(left / DAY)} days` : fmtDate(at)}
    </Badge>
  )
}

export function Library() {
  const catalog = useCatalog()
  const { items: pols, loading } = useRecords('policies.policy')
  const people = usePeopleMap()
  const p = useOrgPath()
  const nav = useNavigate()
  const draftMine = useAction('policies', 'draftMine')
  const [open, setOpen] = useState(false)
  const [sel, setSel] = useState<string[]>([])

  const rows = useMemo(() => {
    const tpls = [...(catalog.policyTemplates || []), ...EXTRA_TEMPLATES]
    return tpls.map((t: any) => {
      const rec = pols.find((x) => x.data.templateKey === t.key)
      return { id: rec?.id || `tpl:${t.key}`, t, rec, status: rec?.data.status || 'not_started' }
    })
  }, [catalog, pols])

  const notStarted = rows.filter((r) => !r.rec)
  const count = (s: string) => rows.filter((r) => r.status === s).length
  const overdue = pols.filter((x) => x.data.reviewDueAt && new Date(x.data.reviewDueAt).getTime() < Date.now()).length
  const flags = pols.reduce((n, x) => n + (x.data.flags || 0), 0)

  const openDraft = () => {
    setSel(notStarted.map((r) => r.t.key))
    setOpen(true)
  }
  const run = async () => {
    const r = await draftMine({ keys: sel })
    setOpen(false)
    toast(`Drafted ${r.drafted} polic${r.drafted === 1 ? 'y' : 'ies'} from your register${r.flags ? ` — ${r.flags} item${r.flags === 1 ? '' : 's'} need${r.flags === 1 ? 's' : ''} your input` : ''}`, 'ai')
  }

  return (
    <Page
      title="Policies and standards"
      subtitle="Your policy library, drafted from templates and filled in with your own facts — departments, vendors, retention periods and contacts. People edit, approve and publish; staff then accept them in the employee portal."
      actions={
        <Button variant="ai" icon={Sparkles} onClick={openDraft} disabled={!notStarted.length}>
          Draft my policies
        </Button>
      }
    >
      <PolicyTabs />
      <Grid cols={5} gap={12}>
        <Stat label="Published" value={count('published')} icon={CheckCircle2} tone="success" hint="staff can read and accept" />
        <Stat label="Approved" value={count('approved')} icon={BookOpenCheck} tone="info" hint="ready to publish" />
        <Stat label="In review" value={count('in_review')} icon={FileClock} tone="ai" hint="waiting for sign-off" />
        <Stat label="Drafts" value={count('draft')} icon={FilePen} hint={flags ? `${flags} item${flags === 1 ? '' : 's'} need your input` : 'being edited'} />
        <Stat label="Reviews overdue" value={overdue} icon={AlertTriangle} tone={overdue ? 'danger' : undefined} good="down" hint="reviewed every 12 months" />
      </Grid>
      {notStarted.length > 0 && (
        <Callout tone="ai" title={`${notStarted.length} template${notStarted.length === 1 ? '' : 's'} not started yet`} className="mt-16" action={<Button size="sm" variant="ai" icon={Sparkles} onClick={openDraft}>Draft them now</Button>}>
          The AI fills each template from your register. Anything it cannot find is left marked <strong>⚠ Needs your input</strong> — it never makes facts up.
        </Callout>
      )}
      <Card padded={false} className="mt-16">
        <Table
          loading={loading}
          rows={rows}
          rowKey={(r) => r.id}
          onRowClick={(r) => nav(p(`policies/${r.rec ? r.rec.id : r.id}`))}
          columns={[
            {
              key: 'title',
              label: 'Policy',
              render: (r) => (
                <div style={{ maxWidth: 440 }}>
                  <div className="row gap-4">
                    <span className="strong">{r.t.title}</span>
                    <Badge tone={KIND_TONE[r.t.kind] || 'neutral'} size="sm">
                      {r.t.kind}
                    </Badge>
                    {r.t.extra && <Badge size="sm" tone="neutral">Secomp addition</Badge>}
                  </div>
                  <div className="small muted truncate" title={r.t.summary}>
                    {r.t.summary}
                  </div>
                </div>
              ),
              sort: (r) => r.t.title,
            },
            { key: 'status', label: 'Status', width: 120, render: (r) => <StatusPill status={r.status} label={POLICY_STATUS[r.status]} />, sort: (r) => ['not_started', 'draft', 'in_review', 'approved', 'published'].indexOf(r.status) },
            { key: 'version', label: 'Version', width: 80, render: (r) => (r.rec ? <span>v{r.rec.data.currentVersion}{r.rec.data.publishedVersion && r.rec.data.publishedVersion !== r.rec.data.currentVersion ? <span className="muted small"> (v{r.rec.data.publishedVersion} live)</span> : null}</span> : <span className="muted">—</span>), sort: (r) => r.rec?.data.currentVersion || 0 },
            { key: 'flags', label: 'To fill', width: 90, render: (r) => (r.rec?.data.flags ? <Badge tone="warning" size="sm" icon={AlertTriangle}>{r.rec.data.flags}</Badge> : r.rec ? <span className="muted small">None</span> : <span className="muted">—</span>), sort: (r) => r.rec?.data.flags || 0 },
            { key: 'owner', label: 'Owner', width: 130, render: (r) => (r.rec?.data.ownerPersonId ? <span className="nowrap small">{people.name(r.rec.data.ownerPersonId)}</span> : <span className="muted">—</span>) },
            { key: 'review', label: 'Annual review', width: 140, render: (r) => <ReviewDue at={r.rec?.data.reviewDueAt} status={r.status} />, sort: (r) => r.rec?.data.reviewDueAt || 'z' },
          ]}
        />
      </Card>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Draft my policies"
        subtitle="The AI tailors each template with facts from your register. Unknown facts stay flagged for you to fill."
        icon={Sparkles}
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button variant="ai" icon={Sparkles} onClick={run} disabled={!sel.length}>
              Draft {sel.length} polic{sel.length === 1 ? 'y' : 'ies'}
            </Button>
          </>
        }
      >
        <div className="stack-sm">
          {notStarted.map((r) => (
            <Checkbox key={r.t.key} checked={sel.includes(r.t.key)} onChange={(v) => setSel((s) => (v ? [...s, r.t.key] : s.filter((k) => k !== r.t.key)))} label={r.t.title} hint={r.t.summary} />
          ))}
          <Callout tone="info">Facts used: organisation name and legal name, DPO and grievance contacts, departments and their heads, systems, vendors with their contract status, and retention periods from the register.</Callout>
        </div>
      </Modal>
    </Page>
  )
}
