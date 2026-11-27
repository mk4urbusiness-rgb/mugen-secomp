// Assurance → Audits: audit workspaces with an evidence list (PBC — "prepared by client") built from the
// controls in scope and the evidence already in the modules, plus findings raised by auditors on any record.
import { ArrowRight, CheckCircle2, ClipboardCheck, ClipboardList, FileSearch, Flag, Link2, Plus, RefreshCw, RotateCcw, Sparkles, Undo2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, records, useAction, useCatalog, useMe, useOrg, useOrgPath, useRecord, useRecords } from '../../api'
import { AiCard, Badge, Button, Callout, Card, DateInput, Drawer, EmptyState, Field, FormRow, Grid, KeyValue, LoadingBlock, Modal, MultiSelect, Page, ProgressBar, SearchInput, Select, Stat, StatusPill, Stepper, Table, Tabs, Tag, TextArea, TextInput, Timeline, toast, Toolbar, fmtDate } from '../../ui'
import { useRole } from './bits'

const PBC_TONE: Record<string, any> = { requested: 'warning', provided: 'info', accepted: 'success', returned: 'danger' }
const PBC_WORD: Record<string, string> = { requested: 'Evidence needed', provided: 'Waiting for auditor', accepted: 'Accepted', returned: 'Returned' }
const STEPS = [
  { key: 'planning', label: 'Planning' },
  { key: 'fieldwork', label: 'Fieldwork' },
  { key: 'reporting', label: 'Reporting' },
  { key: 'closed', label: 'Closed' },
]
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10)
const isAuditorRole = (role: string) => ['auditor', 'firm_admin', 'consultant'].includes(role)
const isTeamRole = (role: string) => !['auditor', 'executive'].includes(role)

function pbcCounts(pbc: any[]) {
  const c = { total: pbc.length, requested: 0, provided: 0, accepted: 0, returned: 0 } as Record<string, number>
  for (const p of pbc) c[p.status] = (c[p.status] || 0) + 1
  return c
}

export function AuditsPage({ initialTab = 'audits' }: { initialTab?: string }) {
  const { findingId } = useParams()
  const [tab, setTab] = useState(findingId ? 'findings' : initialTab)
  const { items: audits, loading } = useRecords('assurance.audit')
  const { items: findings } = useRecords('finding')
  const role = useRole()
  const [open, setOpen] = useState(false)
  const p = useOrgPath()
  const navigate = useNavigate()
  const openFindings = findings.filter((f) => f.data.status !== 'closed').length

  return (
    <Page
      title="Audits"
      subtitle="Run an audit in one place: the auditor gets an evidence list built from your controls and the records already in Secomp, and raises findings on any record."
      actions={
        tab === 'audits' && isTeamRole(role) ? (
          <Button variant="primary" icon={Plus} onClick={() => setOpen(true)}>
            New audit
          </Button>
        ) : undefined
      }
    >
      <Tabs
        value={tab}
        onChange={(k) => {
          setTab(k)
          if (k === 'audits' && findingId) navigate(p('assurance/audits'))
        }}
        tabs={[
          { key: 'audits', label: 'Audits', count: audits.length, icon: ClipboardCheck },
          { key: 'findings', label: 'Findings', count: openFindings, icon: Flag },
        ]}
      />
      {tab === 'audits' ? (
        loading && !audits.length ? (
          <LoadingBlock />
        ) : !audits.length ? (
          <Card>
            <EmptyState icon={ClipboardCheck} title="No audits yet" text="Set one up: choose the laws in scope, the period and the auditor. The evidence list builds itself." action={isTeamRole(role) && <Button variant="primary" icon={Plus} onClick={() => setOpen(true)}>New audit</Button>} />
          </Card>
        ) : (
          <div className="stack">
            {audits.map((a) => (
              <AuditCard key={a.id} a={a} />
            ))}
          </div>
        )
      ) : (
        <FindingsTab findings={findings} focusId={findingId} />
      )}
      <NewAuditModal open={open} onClose={() => setOpen(false)} />
    </Page>
  )
}

function AuditCard({ a }: { a: any }) {
  const p = useOrgPath()
  const c = pbcCounts(a.data.pbc || [])
  const done = c.accepted
  return (
    <Card
      to={p(`assurance/audits/${a.id}`)}
      title={a.data.title}
      subtitle={`${a.data.scopeLabel} · ${fmtDate(a.data.periodStart)} – ${fmtDate(a.data.periodEnd)} · auditor ${a.data.auditorName}`}
      icon={ClipboardCheck}
      actions={<StatusPill status={a.data.status === 'fieldwork' ? 'in_progress' : a.data.status} label={STEPS.find((s) => s.key === a.data.status)?.label} />}
    >
      <div className="row" style={{ gap: 24, flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 320px' }}>
          <ProgressBar value={done} max={c.total} label={`${done} of ${c.total} evidence requests accepted`} />
        </div>
        <div className="row-wrap" style={{ gap: 6 }}>
          {c.requested > 0 && <Badge tone="warning">{c.requested} need evidence</Badge>}
          {c.returned > 0 && <Badge tone="danger">{c.returned} returned</Badge>}
          {c.provided > 0 && <Badge tone="info">{c.provided} waiting for the auditor</Badge>}
        </div>
        <Button size="sm" iconRight={ArrowRight} to={p(`assurance/audits/${a.id}`)}>
          Open
        </Button>
      </div>
    </Card>
  )
}

function NewAuditModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const catalog = useCatalog()
  const { orgId, org } = useOrg()
  const create = useAction('assurance', 'createAudit')
  const navigate = useNavigate()
  const p = useOrgPath()
  const [members, setMembers] = useState<any[]>([])
  const fwDefault: string[] = ((org as any)?.data?.frameworks || ['dpdp']).filter((f: string) => ['gdpr', 'dpdp', 'uk_gdpr'].includes(f))
  const [f, setF] = useState({ title: `Privacy audit ${new Date().getFullYear()}`, frameworks: fwDefault.length ? fwDefault : ['dpdp'], periodStart: inDays(0), periodEnd: inDays(45), auditorUserId: '' })
  useEffect(() => {
    if (!open || !orgId) return
    api.get(`/orgs/${orgId}/members`, { quiet: true }).then((r: any) => {
      setMembers(r.items || [])
      const aud = (r.items || []).find((m: any) => m.role === 'auditor') || (r.items || []).find((m: any) => m.kind === 'firm' && m.role === 'consultant')
      if (aud) setF((s) => ({ ...s, auditorUserId: s.auditorUserId || aud.userId }))
    })
  }, [open, orgId])
  const set = (k: string) => (v: any) => setF((s) => ({ ...s, [k]: v }))
  const fwOptions = (catalog.frameworks || []).map((x: any) => ({ value: x.id, label: x.shortName }))
  const save = async () => {
    if (!f.frameworks.length) {
      toast('Choose at least one law or standard', 'warning')
      return
    }
    const rec = await create(f)
    toast(`Audit created with ${rec.data.pbc.length} evidence requests`, 'success')
    onClose()
    navigate(p(`assurance/audits/${rec.id}`))
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New audit"
      subtitle="The evidence list is built from every control mapped to the laws you choose."
      width={620}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={save}>
            Create audit
          </Button>
        </>
      }
    >
      <Field label="Name" required>
        <TextInput value={f.title} onChange={set('title')} />
      </Field>
      <Field label="Laws and standards in scope">
        <MultiSelect value={f.frameworks} onChange={set('frameworks')} options={fwOptions} />
      </Field>
      <FormRow>
        <Field label="Period from">
          <DateInput value={f.periodStart} onChange={set('periodStart')} />
        </Field>
        <Field label="to" hint="The auditor's access window">
          <DateInput value={f.periodEnd} onChange={set('periodEnd')} />
        </Field>
      </FormRow>
      <Field label="Auditor" hint="Client auditors and Secomp consultants can be named.">
        <Select value={f.auditorUserId} onChange={set('auditorUserId')} options={members.map((m) => ({ value: m.userId, label: `${m.name} — ${String(m.role).replace(/_/g, ' ')}` }))} placeholder="Choose the auditor…" />
      </Field>
    </Modal>
  )
}

// ------------------------------------------------------------------ one audit
export function AuditPage() {
  const { auditId } = useParams()
  const { rec: a, loading } = useRecord('assurance.audit', auditId)
  const p = useOrgPath()
  const role = useRole()
  const update = useAction('assurance', 'updatePbc')
  const setStatus = useAction('assurance', 'setAuditStatus')
  const refresh = useAction('assurance', 'refreshPbc')
  const inspect = useAction('assurance', 'mockInspection')
  const decide = useAction('assurance', 'decideInspection')
  const pbcTask = useAction('assurance', 'pbcTask')
  const catalog = useCatalog()
  const [status, setFilter] = useState('')
  const [domain, setDomain] = useState('')
  const [q, setQ] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  const [note, setNote] = useState('')

  const pbc: any[] = a?.data?.pbc || []
  const rows = useMemo(() => pbc.filter((x) => (!status || x.status === status) && (!domain || x.domain === domain) && (!q || `${x.ref} ${x.title} ${x.request} ${x.refs.join(' ')}`.toLowerCase().includes(q.toLowerCase()))), [pbc, status, domain, q])
  const item = pbc.find((x) => x.id === openId)
  useEffect(() => setNote(item?.note || ''), [openId])
  if (loading && !a) return <LoadingBlock text="Opening the audit…" height={300} />
  if (!a) return <Page title="Audit not found" back={p('assurance/audits')} />
  const c = pbcCounts(pbc)
  const domains = [...new Set(pbc.map((x) => x.domain))]
  const domainLabel = (d: string) => (catalog.domains || []).find((x: any) => x.id === d)?.title || d
  const stepIdx = Math.max(0, STEPS.findIndex((s) => s.key === a.data.status))
  const next = STEPS[stepIdx + 1]
  const auditor = isAuditorRole(role)
  const team = isTeamRole(role)

  const act = async (st: string, msg: string) => {
    await update({ auditId: a.id, itemId: item.id, status: st, note })
    toast(msg, 'success')
  }

  return (
    <Page
      title={a.data.title}
      back={{ to: p('assurance/audits'), label: 'All audits' }}
      subtitle={`${a.data.scopeLabel} · auditor ${a.data.auditorName} · access ${fmtDate(a.data.periodStart)} – ${fmtDate(a.data.periodEnd)}`}
      actions={
        <>
          {team && (
            <Button
              icon={RefreshCw}
              onClick={async () => {
                await refresh({ auditId: a.id })
                toast('Evidence links refreshed from the modules', 'success')
              }}
            >
              Refresh evidence
            </Button>
          )}
          {next && (team || auditor) && (
            <Button
              variant="primary"
              onClick={async () => {
                await setStatus({ auditId: a.id, status: next.key })
                toast(`Audit moved to ${next.label.toLowerCase()}`, 'success')
              }}
            >
              {next.key === 'closed' ? 'Close the audit' : `Move to ${next.label.toLowerCase()}`}
            </Button>
          )}
        </>
      }
    >
      <Card>
        <Stepper steps={STEPS} current={a.data.status} />
      </Card>
      <Grid cols={4}>
        <Stat label="Evidence requests" value={c.total} icon={ClipboardList} hint={`${domains.length} control areas`} />
        <Stat label="Accepted" value={c.accepted} tone="success" icon={CheckCircle2} hint={`${Math.round((c.accepted / Math.max(1, c.total)) * 100)}% done`} />
        <Stat label="Waiting for the auditor" value={c.provided} tone="info" icon={FileSearch} />
        <Stat label="Still needed" value={c.requested + c.returned} tone={c.requested + c.returned ? 'warning' : 'success'} icon={Flag} hint={c.returned ? `${c.returned} returned with a note` : 'none returned'} />
      </Grid>

      {a.data.inspection && a.data.inspection.status !== 'dismissed' ? (
        <AiCard
          title="Practice questions from a regulator"
          body={a.data.inspection.md}
          confidence={0.7}
          reason="Built from today's failing checks, the open evidence requests and the audit scope."
          status={a.data.inspection.status === 'accepted' ? 'accepted' : null}
          acceptLabel="Keep for the team"
          onAccept={async () => {
            await decide({ auditId: a.id, accept: true })
            toast('Saved with the audit', 'success')
          }}
          onDismiss={async () => {
            await decide({ auditId: a.id, accept: false })
          }}
          onRegenerate={async () => {
            await inspect({ auditId: a.id })
          }}
        />
      ) : (
        <Callout
          tone="ai"
          title="Get ready for the hard questions"
          action={
            <Button
              variant="ai"
              size="sm"
              icon={Sparkles}
              onClick={async () => {
                await inspect({ auditId: a.id })
                toast('Practice questions drafted', 'ai')
              }}
            >
              Practice regulator questions
            </Button>
          }
        >
          AI drafts the questions a regulator would likely ask, based on the gaps it can see today.
        </Callout>
      )}

      <Card title="Evidence list (PBC)" subtitle="One request per control in scope. Evidence already in Secomp is linked automatically; the auditor accepts or returns each item." padded={false}>
        <div style={{ padding: '12px 16px 0' }}>
          <Toolbar right={<SearchInput value={q} onChange={setQ} placeholder="Search requests…" />}>
            <Select value={status} onChange={setFilter} placeholder="Any status" options={Object.keys(PBC_WORD).map((k) => ({ value: k, label: `${PBC_WORD[k]} (${c[k] || 0})` }))} style={{ width: 210 }} />
            <Select value={domain} onChange={setDomain} placeholder="All control areas" options={domains.map((d) => ({ value: d, label: domainLabel(d) }))} style={{ width: 230 }} />
          </Toolbar>
        </div>
        <Table
          rows={rows}
          rowKey={(r: any) => r.id}
          onRowClick={(r: any) => setOpenId(r.id)}
          columns={[
            { key: 'ref', label: 'Ref', width: 80, render: (r: any) => <span className="mono">{r.ref}</span> },
            {
              key: 'title',
              label: 'Request',
              render: (r: any) => (
                <div>
                  <div className="strong">{r.title}</div>
                  <div className="row-wrap" style={{ gap: 4, marginTop: 3 }}>
                    {r.refs.slice(0, 3).map((x: string) => (
                      <Tag key={x}>{x}</Tag>
                    ))}
                  </div>
                </div>
              ),
            },
            { key: 'evidence', label: 'Evidence linked', render: (r: any) => (r.evidence.length ? <span className="small">{r.evidence[0].label}{r.evidence.length > 1 ? <span className="muted"> +{r.evidence.length - 1} more</span> : null}</span> : <span className="small muted">Nothing yet</span>) },
            { key: 'status', label: 'Status', width: 170, render: (r: any) => <StatusPill status={r.status} tone={PBC_TONE[r.status]} label={PBC_WORD[r.status]} /> },
          ]}
        />
      </Card>

      <Drawer
        open={!!item}
        onClose={() => setOpenId(null)}
        title={item ? `${item.ref} · ${item.title}` : ''}
        subtitle={item ? domainLabel(item.domain) : ''}
        width={560}
        footer={
          item && (
            <div className="row-wrap" style={{ gap: 8, width: '100%', justifyContent: 'flex-end' }}>
              {team && item.status !== 'accepted' && (
                <Button
                  variant="ghost"
                  icon={ClipboardList}
                  onClick={async () => {
                    await pbcTask({ auditId: a.id, itemId: item.id })
                    toast('Task created for the privacy team', 'success')
                  }}
                >
                  Create task
                </Button>
              )}
              {team && ['requested', 'returned'].includes(item.status) && (
                <Button variant="primary" onClick={() => act('provided', 'Marked as provided — the auditor will review it')}>
                  Mark as provided
                </Button>
              )}
              {auditor && item.status !== 'accepted' && (
                <Button variant="danger" icon={Undo2} onClick={() => (note.trim() ? act('returned', 'Returned with your note') : toast('Add a note so the team knows what is missing', 'warning'))}>
                  Return
                </Button>
              )}
              {auditor && item.status !== 'accepted' && (
                <Button variant="primary" icon={CheckCircle2} onClick={() => act('accepted', 'Evidence accepted')}>
                  Accept
                </Button>
              )}
              {auditor && item.status === 'accepted' && (
                <Button variant="ghost" icon={RotateCcw} onClick={() => act('provided', 'Reopened')}>
                  Reopen
                </Button>
              )}
            </div>
          )
        }
      >
        {item && (
          <div className="stack">
            <div className="row-wrap" style={{ gap: 6 }}>
              <StatusPill status={item.status} tone={PBC_TONE[item.status]} label={PBC_WORD[item.status]} />
              {item.refs.map((x: string) => (
                <Tag key={x}>{x}</Tag>
              ))}
            </div>
            <KeyValue cols={1} items={[{ label: 'What the auditor needs to see', value: item.request }]} />
            <div>
              <div className="tiny muted strong" style={{ marginBottom: 6 }}>
                EVIDENCE ALREADY IN SECOMP
              </div>
              {item.evidence.length ? (
                <div className="stack-sm">
                  {item.evidence.map((e: any, i: number) => (
                    <div key={i} className="row" style={{ gap: 8 }}>
                      <Link2 size={14} className="muted" />
                      {e.href ? <Link to={e.href}>{e.label}</Link> : <span>{e.label}</span>}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="small muted">Nothing linked yet — upload or link the evidence in the module, then refresh the evidence list.</div>
              )}
            </div>
            <Field label={auditor ? 'Note to the team' : 'Note for the auditor'}>
              <TextArea value={note} onChange={setNote} rows={3} placeholder={auditor ? 'What is missing or needs changing?' : 'Where to find it, or what is coming'} />
            </Field>
            <div>
              <div className="tiny muted strong" style={{ marginBottom: 6 }}>
                HISTORY
              </div>
              <Timeline items={[...(item.history || [])].reverse().map((h: any) => ({ title: h.text, actor: h.by, at: h.at }))} empty="No activity yet." />
            </div>
          </div>
        )}
      </Drawer>
    </Page>
  )
}

// ------------------------------------------------------------------ findings
function FindingsTab({ findings, focusId }: { findings: any[]; focusId?: string }) {
  const { items: acts } = useRecords('activity')
  const role = useRole()
  const auditor = isAuditorRole(role)
  const team = isTeamRole(role)
  const [openId, setOpenId] = useState<string | null>(focusId || null)
  const [newOpen, setNewOpen] = useState(false)
  const [resp, setResp] = useState('')
  const p = useOrgPath()
  useEffect(() => {
    if (focusId) setOpenId(focusId)
  }, [focusId])
  const f = findings.find((x) => x.id === openId)
  useEffect(() => setResp(f?.data?.response || ''), [openId])
  const about = (x: any) => {
    if (x.data.entityType === 'activity') {
      const a = acts.find((y) => y.id === x.data.entityId)
      return a ? { label: `${a.data.ref} ${a.data.name}`, href: p(`ropa/${a.id}`) } : { label: 'Processing activity', href: null }
    }
    return { label: x.data.entityLabel || String(x.data.entityType || 'General').replace(/[._]/g, ' '), href: null }
  }
  const update = (id: string, patch: any) => records.update('finding', id, patch)
  return (
    <>
      <Toolbar
        right={
          auditor && (
            <Button variant="primary" icon={Flag} onClick={() => setNewOpen(true)}>
              Raise a finding
            </Button>
          )
        }
      >
        <span className="muted small">Findings stay open until the auditor closes them. The privacy team answers each one with a management response.</span>
      </Toolbar>
      <Card padded={false}>
        <Table
          rows={findings}
          rowKey={(r: any) => r.id}
          onRowClick={(r: any) => setOpenId(r.id)}
          empty="No findings — nothing raised by the auditors."
          columns={[
            { key: 'severity', label: 'Severity', width: 110, render: (r: any) => <StatusPill status={r.data.severity || 'medium'} /> },
            { key: 'text', label: 'Finding', render: (r: any) => <span>{r.data.text}</span> },
            { key: 'about', label: 'About', width: 220, render: (r: any) => <span className="small">{about(r).label}</span> },
            { key: 'raisedBy', label: 'Raised by', width: 140, render: (r: any) => r.data.raisedBy || '—' },
            { key: 'status', label: 'Status', width: 120, render: (r: any) => <StatusPill status={r.data.status} /> },
          ]}
        />
      </Card>
      <Drawer
        open={!!f}
        onClose={() => setOpenId(null)}
        title="Finding"
        subtitle={f ? `Raised by ${f.data.raisedBy || 'the auditor'} · ${fmtDate(f.createdAt)}` : ''}
        footer={
          f && (
            <div className="row-wrap" style={{ gap: 8, justifyContent: 'flex-end', width: '100%' }}>
              {team && f.data.status !== 'closed' && (
                <Button
                  variant="primary"
                  onClick={async () => {
                    if (!resp.trim()) return toast('Write the management response first', 'warning')
                    await update(f.id, { response: resp, status: 'responded', respondedAt: new Date().toISOString() })
                    toast('Response sent to the auditor', 'success')
                  }}
                >
                  Send response
                </Button>
              )}
              {auditor && f.data.status !== 'closed' && (
                <Button
                  icon={CheckCircle2}
                  onClick={async () => {
                    await update(f.id, { status: 'closed', closedAt: new Date().toISOString() })
                    toast('Finding closed', 'success')
                  }}
                >
                  Close finding
                </Button>
              )}
              {auditor && f.data.status === 'closed' && (
                <Button
                  icon={RotateCcw}
                  onClick={async () => {
                    await update(f.id, { status: 'open' })
                    toast('Finding reopened')
                  }}
                >
                  Reopen
                </Button>
              )}
            </div>
          )
        }
      >
        {f && (
          <div className="stack">
            <div className="row-wrap" style={{ gap: 6 }}>
              <StatusPill status={f.data.severity || 'medium'} />
              <StatusPill status={f.data.status} />
            </div>
            <div style={{ fontSize: 15 }}>{f.data.text}</div>
            <KeyValue
              cols={1}
              items={[
                {
                  label: 'About',
                  value: about(f).href ? (
                    <Link to={about(f).href!}>
                      {about(f).label} <ArrowRight size={12} />
                    </Link>
                  ) : (
                    about(f).label
                  ),
                },
              ]}
            />
            <Field label="Management response">
              <TextArea value={resp} onChange={setResp} rows={4} disabled={!team || f.data.status === 'closed'} placeholder="What will be done, by whom and by when" />
            </Field>
          </div>
        )}
      </Drawer>
      <NewFindingModal open={newOpen} onClose={() => setNewOpen(false)} acts={acts} />
    </>
  )
}

function NewFindingModal({ open, onClose, acts }: { open: boolean; onClose: () => void; acts: any[] }) {
  const { me } = useMe()
  const [about, setAbout] = useState('')
  const [severity, setSeverity] = useState('medium')
  const [text, setText] = useState('')
  const save = async () => {
    if (!text.trim()) return toast('Describe the finding', 'warning')
    const a = acts.find((x) => x.id === about)
    await records.create('finding', { entityType: a ? 'activity' : 'general', entityId: a?.id || null, entityLabel: a ? `${a.data.ref} ${a.data.name}` : 'General', severity, text, status: 'open', raisedBy: me?.user?.name || 'Auditor', response: '' })
    toast('Finding raised — the privacy team has been asked to respond', 'success')
    setText('')
    onClose()
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Raise a finding"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={save}>
            Raise finding
          </Button>
        </>
      }
    >
      <FormRow>
        <Field label="About">
          <Select value={about} onChange={setAbout} placeholder="General (whole programme)" options={acts.map((a) => ({ value: a.id, label: `${a.data.ref} ${a.data.name}` }))} />
        </Field>
        <Field label="Severity">
          <Select value={severity} onChange={setSeverity} allowEmpty={false} options={[{ value: 'high', label: 'High' }, { value: 'medium', label: 'Medium' }, { value: 'low', label: 'Low' }]} />
        </Field>
      </FormRow>
      <Field label="Finding" required>
        <TextArea value={text} onChange={setText} rows={4} placeholder="What did you find, and why does it matter?" />
      </Field>
    </Modal>
  )
}
