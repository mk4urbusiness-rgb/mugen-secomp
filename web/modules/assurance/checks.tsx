// Assurance → Checks: privacy-native tests plus every module's readiness checks, run together.
import { ArrowRight, CheckCircle2, ClipboardList, FlaskConical, ListChecks, Play, ShieldAlert, ShieldCheck } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAction, useOrgPath, useRecords } from '../../api'
import { Badge, Button, Callout, Card, DateInput, EmptyState, Field, Grid, LoadingBlock, Modal, Page, ProgressBar, SearchInput, Section, Select, Sparkline, Stat, Table, Tabs, TextArea, timeAgo, toast, Toolbar, fmtDate, fmtDateTime } from '../../ui'
import { canWrite, CheckPill, HistoryDots, moduleLabel, PHASE_LABEL, useRole } from './bits'

const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10)

export function ChecksPage() {
  const { items: runs, loading } = useRecords('assurance.run')
  const { items: exceptions } = useRecords('assurance.exception', { status: 'active' })
  const { items: tasks } = useRecords('task', { refType: 'assurance.check' })
  const runAll = useAction('assurance', 'runChecks')
  const createTask = useAction('assurance', 'createTask')
  const createAll = useAction('assurance', 'createTasksForFailing')
  const role = useRole()
  const writer = canWrite(role)
  const navigate = useNavigate()
  const p = useOrgPath()
  const [tab, setTab] = useState('fail')
  const [phase, setPhase] = useState('')
  const [q, setQ] = useState('')
  const [exFor, setExFor] = useState<any>(null)

  const latest = runs[0]
  const results: any[] = latest?.data?.results || []
  const exMap = useMemo(() => new Map(exceptions.map((e) => [e.data.checkId, e])), [exceptions])
  const taskMap = useMemo(() => new Map(tasks.filter((t) => t.data.status === 'open').map((t) => [t.data.refId, t])), [tasks])
  const history = useMemo(() => {
    const h = new Map<string, Array<{ status: string; at: string }>>()
    for (const r of [...runs].reverse().slice(-10)) for (const x of r.data.results || []) h.set(x.id, [...(h.get(x.id) || []), { status: x.status, at: r.data.ranAt }])
    return h
  }, [runs])
  const since = (id: string) => {
    const hs = history.get(id) || []
    if (!hs.length) return null
    const cur = hs[hs.length - 1].status
    let i = hs.length - 1
    while (i > 0 && hs[i - 1].status === cur) i--
    return i === 0 ? null : hs[i].at
  }

  if (loading && !runs.length) return <LoadingBlock text="Loading the checks…" height={300} />

  const tests = results.filter((r) => r.kind === 'test')
  const gates = results.filter((r) => r.kind === 'gate')
  const failingGates = gates.filter((r) => r.status !== 'pass')
  const rows = gates
    .filter((r) => (tab === 'all' ? true : tab === 'pass' ? r.status === 'pass' : r.status !== 'pass'))
    .filter((r) => !phase || String(r.phase) === phase)
    .filter((r) => !q || `${r.title} ${r.detail} ${moduleLabel(r.module)}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => a.phase - b.phase || a.module.localeCompare(b.module))
  const pct = latest ? Math.round((latest.data.passed / Math.max(1, latest.data.total)) * 100) : 0
  const rate = [...runs].reverse().map((r) => Math.round((r.data.passed / Math.max(1, r.data.total)) * 100))

  const run = async () => {
    const r = await runAll()
    const d = r.run.data
    toast(`Checks finished: ${d.passed} of ${d.total} passing${r.newTasks ? ` · ${r.newTasks} new task${r.newTasks === 1 ? '' : 's'} for failing tests` : ''}`, d.failed ? 'warning' : 'success')
  }
  const task = async (r: any) => {
    await createTask({ checkId: r.id })
    toast(`Task created: fix "${r.title}"`, 'success')
  }

  return (
    <Page
      title="Checks"
      subtitle="Automatic tests that prove your privacy controls actually work, plus every module's readiness check — all run together, with history."
      actions={
        writer && (
          <Button variant="primary" icon={Play} onClick={run}>
            Run all checks now
          </Button>
        )
      }
    >
      {!latest ? (
        <Card>
          <EmptyState icon={ShieldCheck} title="The checks have not run yet" text="Run them once to see what passes today. After that they run every day on their own." action={writer && <Button variant="primary" icon={Play} onClick={run}>Run all checks now</Button>} />
        </Card>
      ) : (
        <>
          <Grid cols={4}>
            <Stat label="Checks passing" value={`${pct}%`} icon={ListChecks} tone={pct >= 80 ? 'success' : pct >= 50 ? 'primary' : 'warning'} hint={`${latest.data.passed} of ${latest.data.total} checks`} />
            <Stat label="Privacy tests passing" value={`${latest.data.testsPassed} of ${latest.data.testsTotal}`} icon={FlaskConical} tone={latest.data.testsPassed === latest.data.testsTotal ? 'success' : 'danger'} hint="real tests of the controls" />
            <Stat label="Failing now" value={latest.data.failed} icon={ShieldAlert} tone={latest.data.failed ? 'danger' : 'success'} hint={latest.data.warned ? `${latest.data.warned} more need attention` : 'nothing needs attention'} />
            <Stat label="Last run" value={timeAgo(latest.data.ranAt)} icon={CheckCircle2} hint={`by ${latest.data.by}`} />
          </Grid>

          <Section title="Privacy-native tests" subtitle="These don't just read a setting — they try the control itself, the way a regulator or a curious journalist would.">
            <Grid cols={2} min={420}>
              {tests.map((t) => {
                const ex = exMap.get(t.id)
                const open = taskMap.get(t.id)
                const s = since(t.id)
                return (
                  <Card
                    key={t.id}
                    title={t.title}
                    subtitle={`${moduleLabel(t.module)} · runs ${String(t.frequency || 'daily').toLowerCase()}`}
                    actions={<CheckPill status={t.status} excepted={!!ex && t.status !== 'pass'} />}
                    tone={t.status === 'fail' && !ex ? 'danger' : undefined}
                    footer={
                      <div className="row-between" style={{ width: '100%', flexWrap: 'wrap', gap: 8 }}>
                        <span className="row" style={{ gap: 8 }}>
                          <HistoryDots history={history.get(t.id) || []} />
                          <span className="tiny muted">{s ? `${t.status === 'pass' ? 'passing' : t.status === 'warn' ? 'needs attention' : 'failing'} since ${fmtDate(s)}` : 'last 10 runs'}</span>
                        </span>
                        <span className="row" style={{ gap: 6 }}>
                          {t.status !== 'pass' && writer && !ex && (open ? <Badge tone="info" icon={ClipboardList}>Task open</Badge> : <Button size="sm" icon={ClipboardList} onClick={() => task(t)}>Create task</Button>)}
                          {t.status !== 'pass' && writer && !ex && (
                            <Button size="sm" variant="ghost" onClick={() => setExFor(t)}>
                              Accept exception
                            </Button>
                          )}
                          {t.href && (
                            <Button size="sm" variant="ghost" iconRight={ArrowRight} to={t.href}>
                              Open {moduleLabel(t.module)}
                            </Button>
                          )}
                        </span>
                      </div>
                    }
                  >
                    <div className="stack-sm">
                      <div>{t.detail}</div>
                      {ex && (
                        <Callout tone="neutral" title={`Exception accepted by ${ex.data.by}`}>
                          {ex.data.reason} — until {fmtDate(ex.data.until)}.
                        </Callout>
                      )}
                      {!!t.evidence?.length && (
                        <ul className="small muted" style={{ margin: 0, paddingLeft: 18 }}>
                          {t.evidence.map((e: string, i: number) => (
                            <li key={i}>{e}</li>
                          ))}
                        </ul>
                      )}
                      <div className="tiny muted">
                        <strong>How it works:</strong> {t.how}
                      </div>
                    </div>
                  </Card>
                )
              })}
            </Grid>
          </Section>

          <Section
            title="Module checks"
            subtitle="Every module's readiness check (the same list as the phase checklist), tested on each run."
            actions={
              writer &&
              failingGates.length > 0 && (
                <Button
                  size="sm"
                  icon={ClipboardList}
                  onClick={async () => {
                    const r = await createAll()
                    toast(r.created ? `${r.created} task${r.created === 1 ? '' : 's'} created for failing checks` : 'Every failing check already has an open task', 'success')
                  }}
                >
                  Create tasks for all failing
                </Button>
              )
            }
          >
            <Card padded={false}>
              <div style={{ padding: '12px 16px 0' }}>
                <Toolbar right={<SearchInput value={q} onChange={setQ} placeholder="Search checks…" />}>
                  <Tabs
                    variant="pills"
                    value={tab}
                    onChange={setTab}
                    tabs={[
                      { key: 'fail', label: 'Not passing', count: failingGates.length },
                      { key: 'pass', label: 'Passing', count: gates.length - failingGates.length },
                      { key: 'all', label: 'All', count: gates.length },
                    ]}
                  />
                  <Select value={phase} onChange={setPhase} placeholder="All phases" options={[1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: PHASE_LABEL[n] }))} style={{ width: 200 }} />
                </Toolbar>
              </div>
              <Table
                rows={rows}
                rowKey={(r: any) => r.id}
                onRowClick={(r: any) => r.href && navigate(r.href)}
                empty={tab === 'fail' ? 'Every module check passes.' : 'No checks match.'}
                columns={[
                  { key: 'status', label: 'Result', width: 130, render: (r: any) => <CheckPill status={r.status} excepted={!!exMap.get(r.id) && r.status !== 'pass'} />, sort: (r: any) => r.status },
                  {
                    key: 'title',
                    label: 'Check',
                    render: (r: any) => (
                      <div>
                        <div className="strong">{r.title}</div>
                        <div className="small muted">{r.detail}</div>
                      </div>
                    ),
                  },
                  { key: 'module', label: 'Module', width: 170, render: (r: any) => (
                      <div>
                        <div>{moduleLabel(r.module)}</div>
                        <div className="tiny muted">{PHASE_LABEL[r.phase]}</div>
                      </div>
                    ), sort: (r: any) => r.phase },
                  { key: 'history', label: 'Last runs', width: 130, render: (r: any) => <HistoryDots history={history.get(r.id) || []} />, sort: false },
                  {
                    key: 'task',
                    label: '',
                    width: 130,
                    sort: false,
                    render: (r: any) =>
                      r.status === 'pass' ? null : taskMap.get(r.id) ? (
                        <Badge tone="info" size="sm">
                          Task open
                        </Badge>
                      ) : writer ? (
                        <span onClick={(e) => e.stopPropagation()}>
                          <Button size="sm" variant="ghost" icon={ClipboardList} onClick={() => task(r)}>
                            Create task
                          </Button>
                        </span>
                      ) : null,
                  },
                ]}
              />
            </Card>
          </Section>

          <Section title="Run history" subtitle="Each run stores every result, so you can show an auditor how the controls behaved over time.">
            <Card>
              <div className="row" style={{ gap: 24, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
                <div>
                  <div className="tiny muted strong">PASS RATE OVER {runs.length} RUNS</div>
                  <Sparkline values={rate} width={260} height={48} tone={rate[rate.length - 1] >= (rate[0] || 0) ? 'success' : 'danger'} />
                </div>
                <div style={{ flex: '1 1 260px' }}>
                  <ProgressBar value={latest.data.passed} max={latest.data.total} label={`Latest run: ${latest.data.passed} of ${latest.data.total} passing`} />
                </div>
              </div>
              <Table
                dense
                rows={runs.slice(0, 12)}
                columns={[
                  { key: 'ranAt', label: 'Run', render: (r: any) => fmtDateTime(r.data.ranAt) },
                  { key: 'by', label: 'Started by', render: (r: any) => (r.data.trigger === 'schedule' ? 'Daily schedule' : r.data.by) },
                  { key: 'passed', label: 'Passing', align: 'right', render: (r: any) => `${r.data.passed} of ${r.data.total}` },
                  { key: 'failed', label: 'Failing', align: 'right', render: (r: any) => r.data.failed },
                  { key: 'tests', label: 'Privacy tests', align: 'right', render: (r: any) => `${r.data.testsPassed} of ${r.data.testsTotal}` },
                ]}
              />
            </Card>
          </Section>
        </>
      )}
      <ExceptionModal check={exFor} onClose={() => setExFor(null)} />
      {latest && (
        <div className="tiny muted mt-16">
          Tip: a failing test also shows as a work item on the{' '}
          <a href={p('')} onClick={(e) => (e.preventDefault(), navigate(p('')))}>
            home page
          </a>{' '}
          until it passes or you accept an exception.
        </div>
      )}
    </Page>
  )
}

function ExceptionModal({ check, onClose }: { check: any; onClose: () => void }) {
  const accept = useAction('assurance', 'acceptException')
  const [reason, setReason] = useState('')
  const [until, setUntil] = useState(inDays(90))
  if (!check) return null
  const save = async () => {
    if (!reason.trim()) {
      toast('Say why the exception is acceptable', 'warning')
      return
    }
    await accept({ checkId: check.id, reason, until: new Date(until).toISOString() })
    toast('Exception recorded — the check no longer blocks phase 5', 'success')
    setReason('')
    onClose()
  }
  return (
    <Modal
      open={!!check}
      onClose={onClose}
      title="Accept an exception"
      subtitle={check.title}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={save}>
            Accept exception
          </Button>
        </>
      }
    >
      <Callout tone="warning">The check keeps running and stays visible. An exception only says the risk is known and accepted for a while — an auditor will ask who accepted it and why.</Callout>
      <Field label="Why is this acceptable for now?" required>
        <TextArea value={reason} onChange={setReason} rows={3} placeholder="e.g. Marketing needs four weeks to re-tag campaigns; strict mode goes live on 15 November." />
      </Field>
      <Field label="Review by">
        <DateInput value={until} onChange={setUntil} />
      </Field>
    </Modal>
  )
}
