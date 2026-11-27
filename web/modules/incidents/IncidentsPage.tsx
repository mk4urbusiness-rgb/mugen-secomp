// Incidents list (incidents) and the intake form (incidents/new).
import { AlarmClock, CheckCircle2, Plus, ShieldAlert, Siren, Timer } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { runAction, useMe, useOrgPath, useRecords } from '../../api'
import { Badge, Button, Callout, Card, Countdown, Field, FormRow, Grid, MultiSelect, NumberInput, Page, Select, Stat, StatusPill, Table, Tag, TextArea, TextInput, Toggle, fmtDateTime, timeAgo, toast } from '../../ui'
import { CLOCK_LABEL, CLOCK_TONE, DAY, HOUR, INC_STATUS_TONE, IncidentsTabs, SEVERITY_TONE, median, nextDeadline, toLocalInput } from './shared'

export function IncidentsPage() {
  const { items, loading } = useRecords('incidents.incident')
  const { items: clocks } = useRecords('incidents.clock')
  const p = useOrgPath()
  const navigate = useNavigate()
  const byInc = useMemo(() => {
    const m = new Map<string, any[]>()
    for (const c of clocks) m.set(c.data.incidentId, [...(m.get(c.data.incidentId) || []), c])
    return m
  }, [clocks])
  const now = Date.now()
  const open = items.filter((i) => i.data.status !== 'closed')
  const running = clocks.filter((c) => c.data.status === 'pending' && open.some((i) => i.id === c.data.incidentId))
  const filed = clocks.filter((c) => c.data.status === 'filed' && c.data.dueAt)
  const onTime = filed.filter((c) => new Date(c.data.filedAt).getTime() <= new Date(c.data.dueAt).getTime()).length
  const hours = clocks
    .filter((c) => c.data.status === 'filed')
    .map((c) => {
      const inc = items.find((i) => i.id === c.data.incidentId)
      return inc ? (new Date(c.data.filedAt).getTime() - new Date(inc.data.awareAt).getTime()) / HOUR : null
    })
    .filter((h): h is number => h !== null)
  const rows = [...items].sort((a, b) => Number(a.data.status === 'closed') - Number(b.data.status === 'closed') || String(b.data.awareAt).localeCompare(String(a.data.awareAt)))

  return (
    <Page
      title="Incidents and breaches"
      subtitle="Every suspected breach is logged here. The app works out who must be told and by when, scopes the incident from the inventory and drafts the notices. People decide and file."
      actions={
        <Button variant="danger" icon={Siren} to={p('incidents/new')}>
          Report an incident
        </Button>
      }
    >
      <IncidentsTabs active="incidents" />
      {open.map((inc) => {
        const next = nextDeadline(byInc.get(inc.id) || [])
        return (
          <Card key={inc.id} tone="danger" icon={ShieldAlert} title={`${inc.data.ref} · ${inc.data.title}`} subtitle={`Aware since ${fmtDateTime(inc.data.awareAt)} (${timeAgo(inc.data.awareAt)}) · ${inc.data.status === 'contained' ? 'contained' : 'open'}`} to={p(`incidents/${inc.id}`)} actions={<Button size="sm" variant="primary" to={p(`incidents/${inc.id}`)}>Open clock board</Button>}>
            <div className="row row-wrap" style={{ gap: 10 }}>
              {next ? (
                <>
                  <span className="small muted">Next deadline:</span> <strong>{next.data.recipient}</strong> <Countdown deadline={next.data.dueAt} startedAt={inc.data.awareAt} />
                </>
              ) : (
                <span className="small muted">No running deadline.</span>
              )}
              {(byInc.get(inc.id) || []).map((c) => (
                <Tag key={c.id} tone={CLOCK_TONE[c.data.status]}>
                  {c.data.recipient}: {CLOCK_LABEL[c.data.status]}
                </Tag>
              ))}
            </div>
          </Card>
        )
      })}
      <Grid cols={4}>
        <Stat label="Open incidents" value={open.length} icon={ShieldAlert} tone={open.length ? 'danger' : 'success'} />
        <Stat label="Clocks running" value={running.length} icon={AlarmClock} tone={running.length ? 'warning' : undefined} />
        <Stat label="Filed on time" value={filed.length ? `${Math.round((onTime / filed.length) * 100)}%` : '—'} icon={CheckCircle2} tone="success" hint={`${filed.length} filings with a deadline`} />
        <Stat label="Median hours to notify" value={hours.length ? Math.round(median(hours) * 10) / 10 : '—'} icon={Timer} unit={hours.length ? 'h' : undefined} />
      </Grid>
      <Card title="Breach register" subtitle="Every breach is recorded, even when no notification was needed." padded={false}>
        <Table
          loading={loading}
          rows={rows}
          onRowClick={(r: any) => navigate(p(`incidents/${r.id}`))}
          empty="No incidents recorded."
          columns={[
            { key: 'ref', label: 'Ref', width: 140, render: (r: any) => <span className="mono small">{r.data.ref}</span> },
            { key: 'title', label: 'Incident', render: (r: any) => <strong>{r.data.title}</strong> },
            { key: 'awareAt', label: 'Aware since', render: (r: any) => fmtDateTime(r.data.awareAt), sort: (r: any) => r.data.awareAt },
            { key: 'severity', label: 'Severity', render: (r: any) => <Badge tone={SEVERITY_TONE[r.data.severity]}>{r.data.severity}</Badge> },
            { key: 'status', label: 'Status', render: (r: any) => <StatusPill status={r.data.status} tone={INC_STATUS_TONE[r.data.status]} /> },
            {
              key: 'next',
              label: 'Notifications',
              sort: false,
              render: (r: any) => {
                const cs = byInc.get(r.id) || []
                const next = nextDeadline(cs)
                const f = cs.filter((c) => c.data.status === 'filed').length
                if (r.data.status !== 'closed' && next) return <Countdown deadline={next.data.dueAt} startedAt={r.data.awareAt} compact />
                return <span className="small muted">{f} filed · {cs.filter((c) => c.data.status === 'not_required').length} not required</span>
              },
            },
          ]}
        />
      </Card>
    </Page>
  )
}

// ------------------------------------------------------------------ intake
export function NewIncidentPage() {
  const p = useOrgPath()
  const navigate = useNavigate()
  const { me } = useMe()
  const { items: systems } = useRecords('system')
  const [f, setF] = useState<any>({ awareAt: toLocalInput(new Date()), severity: 'high', isCyber: true, source: 'Vendor email', systemIds: [] })
  const [preview, setPreview] = useState<any>(null)
  const set = (k: string) => (v: any) => setF((s: any) => ({ ...s, [k]: v }))
  useEffect(() => {
    if (me?.user?.name && !f.reportedBy) setF((s: any) => ({ ...s, reportedBy: me.user!.name }))
  }, [me?.user?.name])
  useEffect(() => {
    const t = setTimeout(() => {
      runAction('incidents', 'preview', { systemIds: f.systemIds, isCyber: f.isCyber, awareAt: f.awareAt ? new Date(f.awareAt).toISOString() : undefined })
        .then(setPreview)
        .catch(() => {})
    }, 250)
    return () => clearTimeout(t)
  }, [JSON.stringify(f.systemIds), f.isCyber, f.awareAt])

  const submit = async () => {
    const rec = await runAction('incidents', 'create', { ...f, awareAt: new Date(f.awareAt).toISOString(), discoveredAt: f.discoveredAt ? new Date(f.discoveredAt).toISOString() : undefined })
    toast(`Incident ${rec.data.ref} opened — clocks started`, 'warning')
    navigate(p(`incidents/${rec.id}`))
  }
  const sc = preview?.scope
  return (
    <Page title="Report an incident" subtitle="Tell us what happened. The clocks start from the moment you became aware, so record that time carefully." back={{ to: p('incidents'), label: 'Incidents' }}>
      <Grid cols={3}>
        <div style={{ gridColumn: 'span 2' }} className="stack">
          <Card title="What happened">
            <div className="stack">
              <Field label="Short title" required>
                <TextInput value={f.title} onChange={set('title')} placeholder="e.g. Support desk vendor reports ransomware" autoFocus />
              </Field>
              <Field label="Describe it in plain words" hint="What happened, which data, what you have done so far.">
                <TextArea value={f.description} onChange={set('description')} rows={4} />
              </Field>
              <FormRow cols={2}>
                <Field label="When did you become aware?" required hint="The legal clocks run from this moment.">
                  <TextInput type="datetime-local" value={f.awareAt} onChange={set('awareAt')} />
                </Field>
                <Field label="How did you find out?">
                  <Select value={f.source} onChange={set('source')} allowEmpty={false} options={['Vendor email', 'Security alert', 'Staff report', 'Customer complaint', 'Regulator or police', 'Other']} />
                </Field>
              </FormRow>
              <FormRow cols={2}>
                <Field label="Reported by">
                  <TextInput value={f.reportedBy} onChange={set('reportedBy')} />
                </Field>
                <Field label="How serious does it look?">
                  <Select value={f.severity} onChange={set('severity')} allowEmpty={false} options={[{ value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' }, { value: 'high', label: 'High' }, { value: 'critical', label: 'Critical' }]} />
                </Field>
              </FormRow>
              <Toggle checked={f.isCyber} onChange={set('isCyber')} label="This is a cyber security incident" hint="Hacking, unauthorised access, malware, ransomware or data leaks. CERT-In must hear about these within 6 hours." />
            </div>
          </Card>
          <Card title="Which systems are affected?" subtitle="Pick from the inventory — the app works out the activities, data and people from the register.">
            <div className="stack">
              <MultiSelect value={f.systemIds} onChange={set('systemIds')} options={systems.map((s) => ({ value: s.id, label: s.data.name }))} />
              <FormRow cols={2}>
                <Field label="Roughly how many people? (optional)">
                  <NumberInput value={f.approxSubjects ?? null} onChange={set('approxSubjects')} placeholder={sc?.band ? `Register says ${sc.band}` : ''} />
                </Field>
                <Field label="What have you done so far?">
                  <TextInput value={f.measures} onChange={set('measures')} placeholder="e.g. Revoked the leaked key" />
                </Field>
              </FormRow>
            </div>
          </Card>
          <div className="row">
            <Button variant="danger" size="lg" icon={Plus} onClick={submit} disabled={!f.title || !f.awareAt}>
              Open the incident and start the clocks
            </Button>
            <Button variant="ghost" to={p('incidents')}>
              Cancel
            </Button>
          </div>
        </div>
        <div className="stack">
          <Card title="Clocks that will start" icon={AlarmClock} subtitle="From the notification rules in the law library.">
            {preview?.clocks?.length ? (
              <div className="stack-sm">
                {preview.clocks.map((c: any) => (
                  <div key={c.key} className="stack-sm" style={{ borderBottom: '1px solid var(--border, #eee)', paddingBottom: 8 }}>
                    <div className="row-between">
                      <strong className="small">{c.recipient}</strong>
                      <Badge tone={CLOCK_TONE[c.status]} size="sm">
                        {c.status === 'pending' ? (c.deadlineHours ? `${c.deadlineHours} hours` : 'Without delay') : CLOCK_LABEL[c.status]}
                      </Badge>
                    </div>
                    <div className="muted tiny">{c.reason || c.deadlineText}</div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="muted small">{f.isCyber ? 'Pick the affected systems to see which notifications apply.' : 'No clock yet. Mark it as a cyber incident or pick systems.'}</div>
            )}
          </Card>
          {sc && sc.systemIds.length > 0 && (
            <Card title="Scope from the inventory" subtitle={sc.activityRefs.join(' · ')}>
              <div className="stack-sm small">
                <div>
                  <span className="muted">Data: </span>
                  {sc.dataLabels.join(', ') || '—'}
                </div>
                <div>
                  <span className="muted">People: </span>
                  {sc.subjectLabels.join(', ') || '—'}
                  {sc.children ? ' (may include children)' : ''}
                </div>
                <div>
                  <span className="muted">Where they live: </span>
                  {sc.peopleLabels.join(', ') || '—'}
                </div>
                {sc.band && (
                  <div>
                    <span className="muted">Register volume: </span>
                    {sc.band}
                  </div>
                )}
              </div>
            </Card>
          )}
          <Callout tone="info" title="People decide">
            The app keeps the clocks and writes the drafts. Whether a notice is needed, and every filing, stays with the privacy team.
          </Callout>
        </div>
      </Grid>
    </Page>
  )
}
