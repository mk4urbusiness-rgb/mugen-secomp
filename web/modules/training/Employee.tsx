// training — employee portal pages (/e/:orgSlug/...): my tasks, the training player, policies to accept, raise a concern.
import { ArrowLeft, Award, BookOpen, CheckCircle2, Circle, Clock, FileCheck2, GraduationCap, MessageSquareWarning, Printer, RotateCcw, Send } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { employeeApi, useCatalog, useEmployee } from '../../api'
import type { Rec } from '../../shell/types'
import { Badge, Button, Callout, Card, Checkbox, Countdown, EmptyState, Field, fmtDate, LoadingBlock, Markdown, Modal, Page, ProgressBar, RadioCards, Ring, Stepper, TextArea, TextInput, toast } from '../../ui'
import { allModules, attestationDocs, attestedCurrent, attestedOlder, CONCERN_CATEGORIES, effStatus, PASS_MARK } from './rules'
import type { TrainingModule } from './rules'

function useMine() {
  const emp = useEmployee()!
  const api = employeeApi(emp.slug)
  const pid = emp.person.id
  const catalog = useCatalog()
  const { items: assignments, loading: l1 } = api.useRecords('training.assignment', { personId: pid })
  const { items: docs, loading: l2 } = api.useRecords('document', { status: 'published' })
  const { items: atts } = api.useRecords('training.attestation', { personId: pid })
  const { items: own } = api.useRecords('training.module')
  const modules = useMemo(() => allModules(catalog.trainingModules || [], own), [catalog, own])
  const policies = attestationDocs(docs)
    .sort((a, b) => String(b.data.publishedAt || '').localeCompare(String(a.data.publishedAt || '')))
    .map((doc) => ({ doc, accepted: attestedCurrent(atts, pid, doc), older: attestedOlder(atts, pid, doc) }))
  const trainings = assignments
    .map((a) => ({ a, m: modules.find((m) => m.ref === a.data.moduleRef) || null, status: effStatus(a.data) }))
    .sort((x, y) => (x.status === 'completed' ? 1 : 0) - (y.status === 'completed' ? 1 : 0) || String(x.a.data.dueAt).localeCompare(String(y.a.data.dueAt)))
  const total = policies.length + trainings.length
  const done = policies.filter((p) => p.accepted).length + trainings.filter((t) => t.status === 'completed').length
  return { emp, api, pid, catalog, assignments, docs, atts, modules, policies, trainings, total, done, loading: l1 || l2 || !catalog.ready }
}

// ------------------------------------------------------------------ My tasks
export function MyTasksPage() {
  const d = useMine()
  const [reading, setReading] = useState<Rec<any> | null>(null)
  const pct = d.total ? Math.round((d.done / d.total) * 100) : 100
  const base = `/e/${d.emp.slug}`
  if (d.loading && !d.total) return <LoadingBlock />
  return (
    <Page title="My privacy tasks" subtitle={`What ${d.emp.org.name} needs from you. Most of it takes a few minutes.`}>
      <Card>
        <div className="row" style={{ gap: 20 }}>
          <Ring value={pct} size={84} stroke={9} tone={pct === 100 ? 'success' : 'primary'} label={`${pct}%`} />
          <div className="grow">
            <div className="strong" style={{ fontSize: 20 }}>
              {d.done} of {d.total} tasks completed
            </div>
            <div className="small muted mt-8">{d.done === d.total ? 'All done — thank you! New tasks appear here when a policy changes or training is assigned.' : `${d.total - d.done} still to do: ${d.policies.filter((p) => !p.accepted).length} ${d.policies.filter((p) => !p.accepted).length === 1 ? 'policy' : 'policies'} to accept and ${d.trainings.filter((t) => t.status !== 'completed').length} training ${d.trainings.filter((t) => t.status !== 'completed').length === 1 ? 'module' : 'modules'}.`}</div>
            <div className="mt-8">
              <ProgressBar value={pct} showValue={false} tone={pct === 100 ? 'success' : 'primary'} size="sm" />
            </div>
          </div>
        </div>
      </Card>

      <Card title="Policies to accept" icon={FileCheck2} subtitle="Read each one and confirm. When a policy changes, you are asked again.">
        {!d.policies.length ? (
          <div className="small muted">No policy needs your acceptance right now.</div>
        ) : (
          <div className="stack-sm">
            {d.policies.map(({ doc, accepted, older }) => (
              <TaskRow
                key={doc.id}
                done={!!accepted}
                title={`${doc.data.title} (version ${doc.data.version || 1})`}
                sub={accepted ? `Accepted on ${fmtDate(accepted.data.attestedAt)}` : older ? `You accepted version ${older.data.version}. This new version needs your OK.` : `Published ${fmtDate(doc.data.publishedAt || doc.createdAt)}`}
                action={
                  accepted ? (
                    <Button size="sm" variant="ghost" onClick={() => setReading(doc)}>
                      Read again
                    </Button>
                  ) : (
                    <Button size="sm" variant="primary" onClick={() => setReading(doc)}>
                      Read & accept
                    </Button>
                  )
                }
                badge={older && !accepted ? <Badge size="sm" tone="warning">New version</Badge> : null}
              />
            ))}
          </div>
        )}
      </Card>

      <Card title="Training" icon={GraduationCap} subtitle={`Read a short module, then answer a few questions. You need ${PASS_MARK}% to pass.`}>
        {!d.trainings.length ? (
          <div className="small muted">No training assigned to you right now.</div>
        ) : (
          <div className="stack-sm">
            {d.trainings.map(({ a, m, status }) => (
              <TaskRow
                key={a.id}
                done={status === 'completed'}
                title={a.data.moduleTitle || m?.title || 'Training'}
                sub={status === 'completed' ? `Passed with ${a.data.score}% on ${fmtDate(a.data.completedAt)} · certificate ${a.data.certificateId}` : `${m?.minutes || 10} minutes`}
                badge={status === 'completed' ? null : <Countdown deadline={a.data.dueAt} compact label="Due" />}
                action={
                  <Button size="sm" variant={status === 'completed' ? 'ghost' : 'primary'} to={`${base}/training?module=${encodeURIComponent(a.data.moduleRef)}`}>
                    {status === 'completed' ? 'View certificate' : 'Start'}
                  </Button>
                }
              />
            ))}
          </div>
        )}
      </Card>

      <Callout tone="neutral" icon={MessageSquareWarning} title="Something worrying you?" action={<Button size="sm" to={`${base}/concern`}>Raise a privacy concern</Button>}>
        A wrong email, a lost phone, data shared where it shouldn't be — tell the privacy team. You can stay anonymous.
      </Callout>
      <PolicyModal doc={reading} onClose={() => setReading(null)} accepted={!!reading && !!d.policies.find((p) => p.doc.id === reading.id)?.accepted} />
    </Page>
  )
}

function TaskRow({ done, title, sub, action, badge }: { done: boolean; title: string; sub: string; action: any; badge?: any }) {
  return (
    <div className="row-between" style={{ padding: '10px 12px', border: '1px solid var(--border)', borderRadius: 10, background: done ? 'var(--surface-2)' : 'var(--surface)' }}>
      <div className="row" style={{ alignItems: 'flex-start', minWidth: 0 }}>
        {done ? <CheckCircle2 size={18} color="var(--success)" style={{ flexShrink: 0, marginTop: 1 }} /> : <Circle size={18} color="var(--muted-2)" style={{ flexShrink: 0, marginTop: 1 }} />}
        <div style={{ minWidth: 0 }}>
          <div className="strong small" style={{ textDecoration: done ? 'none' : undefined }}>
            {title} {badge}
          </div>
          <div className="tiny muted">{sub}</div>
        </div>
      </div>
      {action}
    </div>
  )
}

function PolicyModal({ doc, onClose, accepted }: { doc: Rec<any> | null; onClose: () => void; accepted: boolean }) {
  const emp = useEmployee()!
  const attest = employeeApi(emp.slug).useAction('training', 'attest')
  const [ok, setOk] = useState(false)
  if (!doc) return null
  return (
    <Modal
      open={!!doc}
      onClose={() => {
        setOk(false)
        onClose()
      }}
      width={760}
      icon={FileCheck2}
      title={doc.data.title}
      subtitle={`Version ${doc.data.version || 1} · published ${fmtDate(doc.data.publishedAt || doc.createdAt)}`}
      footer={
        !doc.data.requiresAttestation ? (
          <Button onClick={onClose}>Close</Button>
        ) : accepted ? (
          <Badge tone="success" icon={CheckCircle2}>
            You accepted this version
          </Badge>
        ) : (
          <>
            <div className="grow">
              <Checkbox checked={ok} onChange={setOk} label={`I have read and understood the ${doc.data.title}, version ${doc.data.version || 1}`} />
            </div>
            <Button
              variant="primary"
              disabled={!ok}
              onClick={async () => {
                await attest({ documentId: doc.id })
                toast(`Thank you — your acceptance of ${doc.data.title} is recorded`, 'success')
                setOk(false)
                onClose()
              }}
            >
              Accept
            </Button>
          </>
        )
      }
    >
      <div style={{ maxHeight: '55vh', overflow: 'auto', paddingRight: 6 }}>
        <Markdown text={doc.data.bodyMd || ''} />
      </div>
    </Modal>
  )
}

// ------------------------------------------------------------------ Training player
export function TrainingPage() {
  const d = useMine()
  const [params, setParams] = useSearchParams()
  const ref = params.get('module')
  if (d.loading && !d.modules.length) return <LoadingBlock />
  if (ref) {
    const m = d.modules.find((x) => x.ref === ref)
    if (!m) return <EmptyState title="This module is not available" action={<Button onClick={() => setParams({})}>Back to my training</Button>} />
    const a = d.assignments.find((x) => x.data.moduleRef === ref) || null
    return <Player key={ref} m={m} assignment={a} onBack={() => setParams({})} />
  }
  const assigned = new Set(d.assignments.map((a) => a.data.moduleRef))
  const extra = d.modules.filter((m) => !assigned.has(m.ref))
  return (
    <Page title="Training" subtitle={`Short modules from ${d.emp.org.name}'s privacy team. Read, answer a few questions, get a certificate.`}>
      <Card title="Assigned to you" icon={GraduationCap}>
        {!d.trainings.length ? (
          <div className="small muted">Nothing assigned right now.</div>
        ) : (
          <div className="stack-sm">
            {d.trainings.map(({ a, m, status }) => (
              <TaskRow
                key={a.id}
                done={status === 'completed'}
                title={a.data.moduleTitle || m?.title || 'Training'}
                sub={status === 'completed' ? `Passed with ${a.data.score}% · ${fmtDate(a.data.completedAt)}` : m?.summary || ''}
                badge={status === 'completed' ? null : <Countdown deadline={a.data.dueAt} compact label="Due" />}
                action={
                  <Button size="sm" variant={status === 'completed' ? 'ghost' : 'primary'} onClick={() => setParams({ module: a.data.moduleRef })}>
                    {status === 'completed' ? 'View certificate' : 'Start'}
                  </Button>
                }
              />
            ))}
          </div>
        )}
      </Card>
      {extra.length > 0 && (
        <Card title="More you can take" icon={BookOpen} subtitle="Optional — anything you complete counts on your record.">
          <div className="stack-sm">
            {extra.map((m) => (
              <TaskRow key={m.ref} done={false} title={m.title} sub={`${m.minutes} minutes · ${m.summary}`} action={<Button size="sm" onClick={() => setParams({ module: m.ref })}>Open</Button>} />
            ))}
          </div>
        </Card>
      )}
    </Page>
  )
}

function Player({ m, assignment, onBack }: { m: TrainingModule; assignment: Rec<any> | null; onBack: () => void }) {
  const emp = useEmployee()!
  const complete = employeeApi(emp.slug).useAction('training', 'completeTraining')
  const done = assignment?.data?.status === 'completed'
  const [step, setStep] = useState<'read' | 'quiz' | 'result'>(done ? 'result' : 'read')
  const [answers, setAnswers] = useState<Array<number | null>>(() => m.quiz.map(() => null))
  const [result, setResult] = useState<any>(
    done ? { passed: true, score: assignment!.data.score, certificate: { certificateId: assignment!.data.certificateId, certificateHash: assignment!.data.certificateHash, completedAt: assignment!.data.completedAt, score: assignment!.data.score, title: m.title, name: emp.person.data.name } } : null,
  )
  const all = answers.every((x) => x !== null)

  const submit = async () => {
    const r = await complete({ moduleRef: m.ref, answers })
    setResult(r)
    setStep('result')
    toast(r.passed ? `Passed with ${r.score}% — certificate issued` : `You scored ${r.score}%. ${PASS_MARK}% is needed — try again.`, r.passed ? 'success' : 'warning')
  }

  return (
    <Page title={m.title} subtitle={<span className="row small muted"><Clock size={13} /> {m.minutes} minutes · {m.quiz.length} questions · pass mark {PASS_MARK}%</span>}>
      <div className="row-between">
        <Button variant="ghost" size="sm" icon={ArrowLeft} onClick={onBack}>
          My training
        </Button>
        <div style={{ minWidth: 320 }}>
          <Stepper steps={['Read', 'Quiz', 'Certificate']} current={step === 'read' ? 0 : step === 'quiz' ? 1 : 2} />
        </div>
      </div>
      {step === 'read' && (
        <Card>
          <Markdown text={m.body} />
          <div className="row mt-16" style={{ justifyContent: 'flex-end' }}>
            <Button variant="primary" size="lg" onClick={() => setStep('quiz')}>
              I've read it — start the quiz
            </Button>
          </div>
        </Card>
      )}
      {step === 'quiz' && (
        <Card title="Quick check" subtitle={`${m.quiz.length} questions. Choose one answer for each.`}>
          <div className="stack-lg">
            {m.quiz.map((q, i) => (
              <Field key={i} label={`${i + 1}. ${q.q}`}>
                <RadioCards value={answers[i] === null ? '' : String(answers[i])} onChange={(v) => setAnswers(answers.map((x, j) => (j === i ? Number(v) : x)))} options={q.options.map((o, j) => ({ value: String(j), label: o }))} />
              </Field>
            ))}
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <Button variant="ghost" onClick={() => setStep('read')}>
                Read again
              </Button>
              <Button variant="primary" size="lg" icon={Send} disabled={!all} onClick={submit}>
                Submit answers
              </Button>
            </div>
          </div>
        </Card>
      )}
      {step === 'result' && result && (
        result.passed && result.certificate ? (
          <>
            <Certificate c={result.certificate} org={emp.org.name} />
            <div className="row" style={{ justifyContent: 'center' }}>
              <Button icon={Printer} onClick={() => window.print()}>
                Print
              </Button>
              <Button variant="ghost" icon={BookOpen} onClick={() => setStep('read')}>
                Read the module again
              </Button>
              <Button variant="primary" to={`/e/${emp.slug}/tasks`}>
                Back to my tasks
              </Button>
            </div>
          </>
        ) : (
          <Card>
            <div className="stack">
              <Callout tone="warning" title={`You scored ${result.score}% — ${PASS_MARK}% is needed`}>
                {result.correct} of {result.total} right. Have another look at question{result.wrong.length === 1 ? '' : 's'} {result.wrong.map((i: number) => i + 1).join(', ')}, then try again.
              </Callout>
              <div className="row">
                <Button variant="ghost" icon={BookOpen} onClick={() => setStep('read')}>
                  Read again
                </Button>
                <Button
                  variant="primary"
                  icon={RotateCcw}
                  onClick={() => {
                    setAnswers(m.quiz.map(() => null))
                    setStep('quiz')
                  }}
                >
                  Try again
                </Button>
              </div>
            </div>
          </Card>
        )
      )}
    </Page>
  )
}

function Certificate({ c, org }: { c: any; org: string }) {
  return (
    <div style={{ border: '2px solid var(--accent-200)', borderRadius: 14, padding: '28px 24px', textAlign: 'center', background: 'linear-gradient(180deg, var(--accent-50), var(--surface))', boxShadow: 'var(--shadow)' }}>
      <Award size={44} color="var(--accent)" />
      <div className="tiny muted mt-8" style={{ letterSpacing: 1.2, textTransform: 'uppercase' }}>
        Certificate of completion
      </div>
      <div style={{ fontSize: 26, fontWeight: 700, margin: '10px 0 4px' }}>{c.name}</div>
      <div>
        has completed <strong>{c.title}</strong>
      </div>
      <div className="small muted mt-8">
        Score {c.score}% · {fmtDate(c.completedAt)} · {org}
      </div>
      <div className="mono tiny muted mt-16">
        {c.certificateId} · verification {String(c.certificateHash || '').slice(0, 16)}…
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ Policies
export function PoliciesPage() {
  const d = useMine()
  const [reading, setReading] = useState<Rec<any> | null>(null)
  const others = d.docs.filter((doc) => !doc.data.requiresAttestation && ['policy', 'standard', 'procedure', 'notice'].includes(doc.data.kind))
  return (
    <Page title="Policies" subtitle="The privacy policies that apply to you. Accepting one records your name, the version and the time.">
      <Card title="Needs your acceptance" icon={FileCheck2}>
        {!d.policies.length ? (
          <div className="small muted">Nothing to accept right now.</div>
        ) : (
          <div className="stack-sm">
            {d.policies.map(({ doc, accepted, older }) => (
              <TaskRow
                key={doc.id}
                done={!!accepted}
                title={`${doc.data.title} (version ${doc.data.version || 1})`}
                sub={accepted ? `Accepted on ${fmtDate(accepted.data.attestedAt)}` : older ? `You accepted version ${older.data.version}; this version changed.` : 'Not accepted yet'}
                badge={older && !accepted ? <Badge size="sm" tone="warning">New version</Badge> : null}
                action={
                  <Button size="sm" variant={accepted ? 'ghost' : 'primary'} onClick={() => setReading(doc)}>
                    {accepted ? 'Read' : 'Read & accept'}
                  </Button>
                }
              />
            ))}
          </div>
        )}
      </Card>
      {others.length > 0 && (
        <Card title="For reference" icon={BookOpen}>
          <div className="stack-sm">
            {others.map((doc) => (
              <TaskRow key={doc.id} done={false} title={doc.data.title} sub={`Version ${doc.data.version || 1}`} action={<Button size="sm" variant="ghost" onClick={() => setReading(doc)}>Read</Button>} />
            ))}
          </div>
        </Card>
      )}
      <PolicyModal doc={reading} onClose={() => setReading(null)} accepted={!!d.policies.find((p) => p.doc.id === reading?.id)?.accepted} />
    </Page>
  )
}

// ------------------------------------------------------------------ Raise a concern
export function ConcernPage() {
  const emp = useEmployee()!
  const raise = employeeApi(emp.slug).useAction('training', 'raiseConcern')
  const [f, setF] = useState({ category: '', description: '', where: '', anonymous: false })
  const [sent, setSent] = useState<{ ref: string } | null>(null)

  if (sent)
    return (
      <Page title="Raise a privacy concern">
        <Callout tone="success" icon={CheckCircle2} title={`Thank you — your concern ${sent.ref} reached the privacy team`}>
          {f.anonymous ? 'It was sent without your name.' : 'They may contact you if they need more detail.'} {f.category === 'possible_breach' ? 'Because something may have leaked, it was marked urgent — the team checks it today.' : 'The team usually replies within a few working days.'}
        </Callout>
        <div className="row">
          <Button
            onClick={() => {
              setSent(null)
              setF({ category: '', description: '', where: '', anonymous: false })
            }}
          >
            Raise another
          </Button>
          <Button variant="primary" to={`/e/${emp.slug}/tasks`}>
            Back to my tasks
          </Button>
        </div>
      </Page>
    )

  return (
    <Page title="Raise a privacy concern" subtitle="If something about personal data worries you, tell us. There are no wrong reasons — asking early is always better.">
      <Card>
        <div className="stack">
          <Field label="What is it about?" required>
            <RadioCards value={f.category} onChange={(v) => setF({ ...f, category: v })} options={CONCERN_CATEGORIES} cols={1} />
          </Field>
          {f.category === 'possible_breach' && (
            <Callout tone="warning" title="Please send this now">
              Some incidents must be reported to the authorities within hours (CERT-In: 6 hours), so every minute helps.
            </Callout>
          )}
          <Field label="What happened?" required>
            <TextArea value={f.description} onChange={(v) => setF({ ...f, description: v })} rows={5} placeholder="Describe what you saw, when, and who or what was involved." />
          </Field>
          <Field label="Where? (optional)" hint="A system, a team or a place.">
            <TextInput value={f.where} onChange={(v) => setF({ ...f, where: v })} placeholder="e.g. Support desk, a shared drive, a WhatsApp group" />
          </Field>
          <Checkbox checked={f.anonymous} onChange={(v) => setF({ ...f, anonymous: v })} label="Send without my name" hint="The privacy team will not see who raised it." />
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <Button
              variant="primary"
              size="lg"
              icon={Send}
              disabled={!f.category || !f.description.trim()}
              onClick={async () => {
                const r = await raise(f)
                setSent(r)
              }}
            >
              Send to the privacy team
            </Button>
          </div>
        </div>
      </Card>
    </Page>
  )
}
