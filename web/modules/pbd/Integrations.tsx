// pbd — Jira / GitHub webhooks, sample payloads, "simulate" buttons and code findings from CI.
import { Bug, GitPullRequest, Plus, RefreshCw, Ticket, Trash2, Webhook, Wrench } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAction, useOrg, useOrgPath, useRecords } from '../../api'
import { Badge, Button, Callout, Card, ConfirmButton, CopyButton, Field, Markdown, Modal, Page, Select, Table, Tabs, TextInput, timeAgo, toast } from '../../ui'
import { FINDING_KIND_LABEL, OUTCOME_LABEL } from './rules'
import type { Outcome } from './rules'
import { CodeText, OutcomeBadge, PbdTabs } from './shared'

const KIND_LABEL: Record<string, string> = { jira: 'Jira', github: 'GitHub', generic: 'Generic JSON' }
const FINDING_TONE: Record<string, string> = { new_pii_field: 'warning', new_sdk: 'info', pii_in_logs: 'danger' }
const FINDING_STATUS: Record<string, { label: string; tone: string }> = { open: { label: 'To triage', tone: 'warning' }, fixed: { label: 'Fixed', tone: 'success' }, false_positive: { label: 'False positive', tone: 'neutral' }, accepted: { label: 'Accepted risk', tone: 'info' } }

export function IntegrationsPage() {
  const { org } = useOrg()
  const p = useOrgPath()
  const nav = useNavigate()
  const { items: hooks, loading } = useRecords('pbd.webhook')
  const { items: findings } = useRecords('pbd.finding')
  const { items: screenings } = useRecords('pbd.screening')
  const simulate = useAction('pbd', 'simulate')
  const scan = useAction('pbd', 'simulateScan')
  const createHook = useAction('pbd', 'createWebhook')
  const rotate = useAction('pbd', 'rotateWebhook')
  const remove = useAction('pbd', 'deleteWebhook')
  const triageFinding = useAction('pbd', 'triageFinding')
  const samplesAction = useAction('pbd', 'samples')
  const [samples, setSamples] = useState<any>(null)
  const [sampleTab, setSampleTab] = useState('jira')
  const [last, setLast] = useState<any>(null)
  const [open, setOpen] = useState(false)
  const [nf, setNf] = useState({ name: 'Jira Cloud', kind: 'jira' })

  useEffect(() => {
    samplesAction().then(setSamples).catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000'
  const slug = org?.data?.slug || 'org'
  const hookUrl = (h: any) => `${origin}/api/hooks/${slug}/pbd/${h.data.token}`
  const jiraHook = hooks.find((h) => h.data.kind === 'jira') || hooks[0]
  const screenRef = useMemo(() => new Map(screenings.map((s) => [s.id, s])), [screenings])
  const sortedFindings = [...findings].sort((a, b) => b.createdAt.localeCompare(a.createdAt))

  const run = async (kind: 'jira' | 'github' | 'change') => {
    const r = await simulate({ kind })
    setLast(r)
    toast(`${r.screening.data.ref}: ${OUTCOME_LABEL[r.screening.data.outcome as Outcome]}`, r.screening.data.outcome === 'no_impact' ? 'success' : 'info')
  }

  const payloadText = samples ? JSON.stringify(samples[sampleTab === 'generic' ? 'change' : sampleTab], null, 2) : ''
  const curl = jiraHook ? `curl -X POST '${hookUrl(jiraHook)}' \\\n  -H 'content-type: application/json' \\\n  -d @ticket.json` : ''

  return (
    <Page
      title="Privacy by design"
      subtitle="Connect the tools where work starts. New Jira tickets and GitHub pull requests arrive with the five privacy questions answered, and CI flags code that adds personal data."
      actions={
        <Button variant="primary" icon={Plus} onClick={() => setOpen(true)}>
          Connect a tool
        </Button>
      }
    >
      <PbdTabs active="integrations" />

      <Card title="Try it" subtitle="Each button sends a realistic sample payload through the same webhook adapter a real ticket would use.">
        <div className="row-wrap">
          <Button icon={Ticket} onClick={() => run('jira')}>
            Simulate a Jira ticket
          </Button>
          <Button icon={GitPullRequest} onClick={() => run('github')}>
            Simulate a GitHub pull request
          </Button>
          <Button icon={Wrench} onClick={() => run('change')}>
            Simulate a change ticket
          </Button>
        </div>
        {last && (
          <Callout tone={last.screening.data.outcome === 'no_impact' ? 'success' : 'info'} className="mt-16" title={`${last.duplicate ? 'Already screened' : 'Screened'}: ${last.screening.data.ref} · ${last.screening.data.title}`} action={<Button size="sm" variant="primary" onClick={() => nav(p(`pbd/${last.screening.id}`))}>Open screening</Button>}>
            <span className="row-wrap">
              <OutcomeBadge outcome={last.screening.data.outcome} size="sm" />
              <span className="small">{(last.screening.data.reasons || []).join(' ')}</span>
            </span>
          </Callout>
        )}
      </Card>

      <Card title="Connected tools" icon={Webhook} padded={false}>
        <Table
          loading={loading}
          rows={hooks}
          empty="No tools connected yet."
          columns={[
            { key: 'name', label: 'Tool', render: (h) => <div style={{ minWidth: 220 }}><div className="cell-title">{h.data.name}</div><div className="cell-sub">Added by {h.data.createdBy || '—'} · {timeAgo(h.createdAt)}</div></div> },
            { key: 'kind', label: 'Type', render: (h) => <Badge size="sm">{KIND_LABEL[h.data.kind] || h.data.kind}</Badge> },
            {
              key: 'url',
              label: 'Webhook URL',
              sort: false,
              render: (h) => (
                <span className="row" style={{ maxWidth: 380 }}>
                  <span className="mono tiny truncate" title={hookUrl(h)}>
                    …/api/hooks/{slug}/pbd/••••{h.data.tokenPreview}
                  </span>
                  <CopyButton text={hookUrl(h)} label="Copy URL" />
                </span>
              ),
            },
            { key: 'deliveries', label: 'Tickets received', align: 'right', render: (h) => <span className="small">{h.data.deliveries || 0}</span> },
            { key: 'lastUsedAt', label: 'Last ticket', render: (h) => <span className="small muted">{h.data.lastUsedAt ? timeAgo(h.data.lastUsedAt) : 'Never'}</span> },
            {
              key: 'act',
              label: '',
              sort: false,
              align: 'right',
              render: (h) => (
                <span className="row" style={{ justifyContent: 'flex-end' }}>
                  <ConfirmButton variant="ghost" size="sm" icon={RefreshCw} confirm="The old URL stops working straight away. Paste the new URL into the tool afterwards." confirmLabel="Rotate token" onConfirm={() => rotate({ id: h.id }).then(() => toast('New token created — update the URL in the tool', 'success'))}>
                    Rotate
                  </ConfirmButton>
                  <ConfirmButton variant="ghost" size="sm" icon={Trash2} confirm={`Disconnect ${h.data.name}? New tickets will no longer be screened.`} confirmLabel="Disconnect" onConfirm={() => remove({ id: h.id }).then(() => toast('Disconnected', 'info'))}>
                    Remove
                  </ConfirmButton>
                </span>
              ),
            },
          ]}
        />
      </Card>

      <Card title="Sample payloads" subtitle="What the tools send. Fields the adapter reads: the ticket key, summary, description, reporter, and the five answers (a Jira custom field or PR checkboxes). Missing answers are inferred from the text and flagged.">
        <Tabs
          value={sampleTab}
          onChange={setSampleTab}
          tabs={[
            { key: 'jira', label: 'Jira issue' },
            { key: 'github', label: 'GitHub pull request' },
            { key: 'generic', label: 'Generic / change ticket' },
          ]}
        />
        <div className="row-between mt-8">
          <span className="tiny muted">POST as JSON to the webhook URL. A wrong token gets a 401.</span>
          {payloadText && <CopyButton text={payloadText} label="Copy JSON" />}
        </div>
        <div style={{ maxHeight: 340, overflow: 'auto' }}>
          <Markdown text={payloadText ? '```json\n' + payloadText + '\n```' : 'Loading…'} />
        </div>
        {curl && (
          <>
            <div className="row-between mt-8">
              <span className="small strong">Send it yourself</span>
              <CopyButton text={curl} label="Copy command" />
            </div>
            <Markdown text={'```bash\n' + curl + '\n```'} />
          </>
        )}
      </Card>

      <Card
        title="Code scanning in CI"
        icon={Bug}
        subtitle="On every pull request the scanner looks for new personal-data fields, new third-party SDKs and personal data written to logs, and posts what it finds here. Privacy engineers triage false positives."
        actions={
          <Button
            size="sm"
            icon={Bug}
            onClick={async () => {
              const r = await scan({})
              toast(`CI scan on ${r.screening.data.externalRef}: ${r.findings.length} findings`, 'info')
            }}
          >
            Simulate a CI scan
          </Button>
        }
        padded={false}
      >
        <Table
          rows={sortedFindings}
          empty="No findings yet."
          columns={[
            { key: 'kind', label: 'Finding', render: (f) => <Badge tone={FINDING_TONE[f.data.kind]} size="sm">{FINDING_KIND_LABEL[f.data.kind] || f.data.kind}</Badge> },
            { key: 'detail', label: 'Detail', render: (f) => <div style={{ minWidth: 220 }}><div className="small"><CodeText text={f.data.detail} /></div><div className="mono tiny muted">{f.data.filePath}{f.data.line ? `:${f.data.line}` : ''}</div></div> },
            {
              key: 'screening',
              label: 'Pull request',
              render: (f) => {
                const s = screenRef.get(f.data.screeningId)
                return s ? (
                  <Link to={p(`pbd/${s.id}`)} className="small" onClick={(e) => e.stopPropagation()}>
                    {s.data.ref} · {f.data.pullRequest || s.data.externalRef}
                  </Link>
                ) : (
                  <span className="muted small">—</span>
                )
              },
            },
            { key: 'status', label: 'Status', render: (f) => <Badge tone={FINDING_STATUS[f.data.status]?.tone} size="sm">{FINDING_STATUS[f.data.status]?.label || f.data.status}</Badge> },
            {
              key: 'act',
              label: '',
              sort: false,
              align: 'right',
              render: (f) =>
                f.data.status === 'open' ? (
                  <span className="row" style={{ justifyContent: 'flex-end' }}>
                    <Button size="sm" variant="ghost" onClick={() => triageFinding({ id: f.id, status: 'false_positive' }).then(() => toast('Marked as a false positive', 'info'))}>
                      False positive
                    </Button>
                    <Button size="sm" onClick={() => triageFinding({ id: f.id, status: 'fixed' }).then(() => toast('Marked as fixed', 'success'))}>
                      Fixed
                    </Button>
                  </span>
                ) : null,
            },
          ]}
        />
      </Card>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Connect a tool"
        subtitle="Creates a webhook URL with its own secret token. Paste it into the tool's webhook settings."
        icon={Webhook}
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={async () => {
                await createHook(nf)
                toast(`${nf.name} connected — copy its URL from the list`, 'success')
                setOpen(false)
              }}
            >
              Create webhook
            </Button>
          </>
        }
      >
        <div className="stack">
          <Field label="Name">
            <TextInput value={nf.name} onChange={(v) => setNf({ ...nf, name: v })} />
          </Field>
          <Field label="Type">
            <Select value={nf.kind} onChange={(v) => setNf({ ...nf, kind: v })} allowEmpty={false} options={[{ value: 'jira', label: 'Jira (issue created)' }, { value: 'github', label: 'GitHub (pull request opened)' }, { value: 'generic', label: 'Generic JSON (ServiceNow, Azure DevOps, scripts)' }]} />
          </Field>
        </div>
      </Modal>
    </Page>
  )
}
