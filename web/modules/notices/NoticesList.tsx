// Notices list: one notice per audience, its languages, status and an "out of date" badge.
import { AlertTriangle, CheckCircle2, ExternalLink, FilePen, Languages, Megaphone, Plus, Sparkles } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { runAction, useAction, useCatalog, useOrg, useOrgPath, useRecords } from '../../api'
import { Badge, Button, Callout, Card, EmptyState, Field, fmtDate, Grid, Modal, MultiSelect, Page, Select, Stat, StatusPill, Table, toast } from '../../ui'
import { AUDIENCES, audienceOf, inScope } from './logic'

export const LANG_STATUS_TONE: Record<string, string> = { published: 'success', approved: 'info', in_review: 'warning', draft: 'neutral', superseded: 'neutral' }

export function useLangName() {
  const catalog = useCatalog()
  return (code: string, short = false) => {
    const l = (catalog.languages || []).find((x: any) => x.code === code)
    if (!l) return code
    return l.code === 'en' ? 'English' : short ? l.native : `${l.native} (${l.name})`
  }
}

export function NoticesList() {
  const { org } = useOrg()
  const p = useOrgPath()
  const nav = useNavigate()
  const langName = useLangName()
  const catalog = useCatalog()
  const { items: rawNotices, loading } = useRecords('notices.notice')
  const notices = useMemo(() => [...rawNotices].sort((a, b) => AUDIENCES.findIndex((x) => x.key === a.data.audience) - AUDIENCES.findIndex((x) => x.key === b.data.audience)), [rawNotices])
  const { items: versions } = useRecords('notices.version')
  const { items: acts } = useRecords('activity')
  const create = useAction('notices', 'create')
  const [open, setOpen] = useState(false)
  const [aud, setAud] = useState('')
  const [langs, setLangs] = useState<string[]>([])

  // make sure "out of date" flags reflect the register right now
  useEffect(() => {
    runAction('notices', 'refreshStale').catch(() => {})
  }, [])

  const slug = (org?.data as any)?.slug
  const region = (org?.data as any)?.region
  const counts = useMemo(() => Object.fromEntries(AUDIENCES.map((a) => [a.key, acts.filter((x) => inScope(a, x)).length])), [acts])
  const suggested = AUDIENCES.filter((a) => counts[a.key] > 0 && !notices.some((n) => n.data.audience === a.key))
  const stale = notices.filter((n) => n.data.stale)
  const waiting = versions.filter((v) => v.data.language !== 'en' && v.data.status === 'in_review')
  const langStatus = (n: any, lang: string) => {
    const vs = versions.filter((v) => v.data.noticeId === n.id && v.data.language === lang).sort((a, b) => b.data.version - a.data.version)
    const cur = vs[0]
    if (!cur) return { status: 'none', label: 'Not translated' }
    if (cur.data.status === 'published') return { status: 'published', label: `v${cur.data.version} live` }
    const live = vs.find((v) => v.data.status === 'published')
    return { status: cur.data.status, label: `${cur.data.status === 'in_review' ? 'Needs review' : cur.data.status === 'approved' ? 'Approved' : 'Draft'}${live ? ` · v${live.data.version} live` : ''}` }
  }

  const startCreate = (key?: string) => {
    setAud(key || suggested[0]?.key || '')
    setLangs(region === 'eu' ? ['de'] : ['hi'])
    setOpen(true)
  }

  const indian = (catalog.languages || []).filter((l: any) => l.eighthSchedule)
  const others = (catalog.languages || []).filter((l: any) => !l.eighthSchedule && l.code !== 'en')

  return (
    <Page
      title="Privacy notices"
      subtitle="Each notice is a view of your register: purposes, kinds of data, recipients, transfers, retention, rights and contacts come straight from it. Translate into the 22 Indian languages, approve each one, and publish to your privacy centre. When the register changes, the notice is flagged out of date."
      actions={
        <>
          {slug && (
            <Button icon={ExternalLink} href={`/p/${slug}/notice`}>
              Public page
            </Button>
          )}
          <Button variant="primary" icon={Plus} onClick={() => startCreate()}>
            New notice
          </Button>
        </>
      }
    >
      <Grid cols={4} gap={12}>
        <Stat label="Published" value={notices.filter((n) => n.data.publishedVersion).length} icon={CheckCircle2} tone="success" hint={`of ${notices.length} notices`} />
        <Stat label="Out of date" value={stale.length} icon={AlertTriangle} tone={stale.length ? 'danger' : 'success'} good="down" hint="register changed after publishing" />
        <Stat label="Translations to review" value={waiting.length} icon={Languages} tone={waiting.length ? 'warning' : undefined} hint="need a native speaker" />
        <Stat label="Drafts" value={notices.filter((n) => !n.data.publishedVersion).length} icon={FilePen} hint="not published yet" />
      </Grid>

      {stale.map((n) => (
        <Callout key={n.id} tone="danger" title={`${n.data.title} is out of date`} className="mt-16" action={<Button size="sm" variant="primary" onClick={() => nav(p(`notices/${n.id}`))}>Open and regenerate</Button>}>
          The register changed after version {n.data.publishedVersion} was published: {(n.data.staleReasons || []).join('; ')}.
        </Callout>
      ))}

      <Card padded={false} className="mt-16">
        <Table
          loading={loading}
          rows={notices}
          onRowClick={(n) => nav(p(`notices/${n.id}`))}
          empty={<EmptyState icon={Megaphone} title="No notices yet" text="Create one for each group of people in your register." action={<Button variant="primary" icon={Plus} onClick={() => startCreate()}>New notice</Button>} />}
          columns={[
            {
              key: 'title',
              label: 'Notice',
              render: (n) => (
                <div>
                  <div className="strong">{n.data.title}</div>
                  <div className="small muted">
                    {audienceOf(n.data.audience).label} · {counts[n.data.audience] ?? 0} activit{counts[n.data.audience] === 1 ? 'y' : 'ies'} in the register
                  </div>
                </div>
              ),
            },
            {
              key: 'languages',
              label: 'Languages',
              render: (n) => (
                <div className="row-wrap gap-4">
                  {(n.data.languages || ['en']).map((l: string) => {
                    const s = langStatus(n, l)
                    return (
                      <Badge key={l} size="sm" tone={LANG_STATUS_TONE[s.status] || 'neutral'} title={`${langName(l)} — ${s.label}`}>
                        {langName(l, true)}
                      </Badge>
                    )
                  })}
                </div>
              ),
            },
            { key: 'version', label: 'Version', width: 110, render: (n) => <span>v{n.data.currentVersion}{n.data.publishedVersion && n.data.publishedVersion !== n.data.currentVersion ? <span className="small muted"> (v{n.data.publishedVersion} live)</span> : null}</span> },
            {
              key: 'status',
              label: 'Status',
              width: 200,
              render: (n) => (
                <span className="row-wrap gap-4">
                  <StatusPill status={n.data.status} />
                  {n.data.stale && (
                    <Badge tone="danger" size="sm" icon={AlertTriangle}>
                      Out of date
                    </Badge>
                  )}
                </span>
              ),
            },
            { key: 'publishedAt', label: 'Last published', width: 140, render: (n) => (n.data.publishedAt ? fmtDate(n.data.publishedAt) : <span className="muted">Never</span>) },
          ]}
        />
      </Card>

      {suggested.length > 0 && (
        <Card className="mt-16" title="Suggested from your register" subtitle="These groups of people appear in your activities but have no notice yet." icon={Sparkles}>
          <div className="stack-sm">
            {suggested.map((a) => (
              <div key={a.key} className="row-between">
                <span>
                  <strong>{a.label}</strong> <span className="muted small">· {counts[a.key]} activit{counts[a.key] === 1 ? 'y' : 'ies'}: {acts.filter((x) => inScope(a, x)).map((x) => x.data.ref).join(', ')}</span>
                </span>
                <Button size="sm" variant="ai" icon={Sparkles} onClick={() => startCreate(a.key)}>
                  Create and generate
                </Button>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="New privacy notice"
        subtitle="The AI writes the first draft from your register straight away."
        icon={Megaphone}
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="ai"
              icon={Sparkles}
              disabled={!aud}
              onClick={async () => {
                const n = await create({ audience: aud, languages: langs })
                setOpen(false)
                toast('Notice created — first draft generated from the register', 'ai')
                nav(p(`notices/${n.id}`))
              }}
            >
              Create and generate
            </Button>
          </>
        }
      >
        <div className="stack">
          <Field label="Who is it for?">
            <Select
              value={aud}
              onChange={setAud}
              options={AUDIENCES.filter((a) => !notices.some((n) => n.data.audience === a.key)).map((a) => ({ value: a.key, label: `${a.label} — ${counts[a.key] || 0} activit${counts[a.key] === 1 ? 'y' : 'ies'}` }))}
              placeholder="Choose an audience…"
            />
          </Field>
          <Field label="Languages besides English" hint="DPDP s.5(3): people can ask for the notice in English or any of the 22 Eighth Schedule languages.">
            <MultiSelect value={langs} onChange={setLangs} options={[...indian, ...others].map((l: any) => ({ value: l.code, label: `${l.native} · ${l.name}` }))} />
          </Field>
        </div>
      </Modal>
    </Page>
  )
}
