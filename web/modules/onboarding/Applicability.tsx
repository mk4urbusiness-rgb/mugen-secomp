// Applicability — the questions (with AI pre-fill and "I don't know"), the entity × law matrix, result cards
// with reasons, legal basis and triggering answers, overrides with a reason, legal sign-off and the AI second opinion.
import { AlertTriangle, BadgeCheck, CheckCircle2, ClipboardList, FileSignature, HelpCircle, PenLine, RotateCcw, Save, Scale, Sparkles, Undo2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAction, useCatalog, useMe, useOrg, useRecords } from '../../api'
import { AiCard, Badge, Button, Callout, Card, ConfirmButton, Drawer, EmptyState, Field, fmtDate, fmtDateTime, Grid, LoadingBlock, Modal, MultiSelect, Page, PersonSelect, Select, Stat, Tabs, Tag, TextArea, TextInput, toast } from '../../ui'
import { allQuestions, ConfidenceBadge, effective, FRAMEWORK_ORDER, fmtAnswer, isAnswered, isVisible, LawStatus, roleText, SECTIONS, STATUS_META } from './shared'

const STATUS_OPTIONS = [
  { value: 'applicable', label: 'Applicable' },
  { value: 'likely', label: 'Likely applicable' },
  { value: 'undetermined', label: 'Undetermined' },
  { value: 'not_applicable', label: 'Not applicable' },
  { value: 'voluntary', label: 'Voluntary' },
  { value: 'contractual', label: 'Required by contract' },
]

export function ApplicabilityPage() {
  const { org } = useOrg()
  const { me } = useMe()
  const catalog = useCatalog()
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'questions' ? 'questions' : 'results'
  const setTab = (t: string) => setParams(t === 'results' ? {} : { tab: t }, { replace: true })
  const { items: answersRecs, loading: aLoading } = useRecords('onboarding.answers')
  const { items: results, loading: rLoading } = useRecords('onboarding.result')
  const { items: signoffs } = useRecords('onboarding.signoff')
  const { items: reviews } = useRecords('onboarding.review')
  const { items: suggestions } = useRecords('onboarding.suggestion', { status: 'proposed' })
  const { items: entities } = useRecords('entity')
  const signOff = useAction('onboarding', 'signOff')
  const runReview = useAction('onboarding', 'review')
  const decideReview = useAction('onboarding', 'decideReview')
  const [prefillOpen, setPrefillOpen] = useState(false)
  const [signOpen, setSignOpen] = useState(false)
  const [note, setNote] = useState('')
  const [showOldReview, setShowOldReview] = useState(false)

  const answers = answersRecs[0]?.data || { values: {}, origin: {}, ai: {}, unknown: {} }
  const qs = allQuestions(catalog)
  const visible = qs.filter((q) => isVisible(q, answers.values || {}))
  const answered = visible.filter((q) => isAnswered(answers.values?.[q.key]) && answers.values[q.key] !== 'unknown').length
  const signoff = signoffs[0]
  const review = reviews[0]
  const ordered = useMemo(() => [...results].sort((a, b) => FRAMEWORK_ORDER.indexOf(a.data.frameworkId) - FRAMEWORK_ORDER.indexOf(b.data.frameworkId)), [results])
  const inScope = new Set(ordered.filter((r) => ['applicable', 'likely', 'contractual', 'voluntary'].includes(effective(r.data))).map((r) => r.data.frameworkId))
  const likely = new Set(ordered.filter((r) => effective(r.data) === 'likely').map((r) => r.data.frameworkId))
  const unclear = new Set(ordered.filter((r) => effective(r.data) === 'undetermined').map((r) => r.data.frameworkId))
  const canSign = ['privacy_manager', 'firm_admin', 'consultant'].includes(String(org?.role)) || !!me?.firmRole

  return (
    <Page
      title="Which laws apply"
      subtitle={`Answer the questions and the rules work out, for each legal entity, which laws and standards apply to ${org?.data?.name || 'you'} — with the reasons and the legal basis.`}
      actions={
        <>
          <Button variant="ai" icon={Sparkles} onClick={() => setPrefillOpen(true)}>
            Pre-fill with AI
          </Button>
          <Button
            icon={ClipboardList}
            onClick={async () => {
              await runReview()
              toast('The AI second opinion is ready', 'ai')
              setTab('results')
            }}
          >
            Run AI review
          </Button>
          {canSign && (
            <Button variant={signoff && !signoff.data.stale ? 'secondary' : 'primary'} icon={FileSignature} onClick={() => setSignOpen(true)} disabled={!results.length}>
              {signoff ? 'Sign off again' : 'Legal sign-off'}
            </Button>
          )}
        </>
      }
    >
      {/* sign-off banner */}
      {signoff ? (
        signoff.data.stale ? (
          <Callout tone="warning" title={`Sign-off is out of date — ${signoff.data.signedBy} signed off on ${fmtDate(signoff.data.signedAt)}`} icon={AlertTriangle} action={canSign ? <Button size="sm" variant="primary" icon={FileSignature} onClick={() => setSignOpen(true)}>Sign off again</Button> : undefined}>
            {signoff.data.staleReason || 'Answers changed after sign-off.'} Check the results, then sign off again.
          </Callout>
        ) : (
          <Callout tone="success" title={`Signed off by ${signoff.data.signedBy}${signoff.data.title ? ` (${signoff.data.title})` : ''} on ${fmtDate(signoff.data.signedAt)}`} icon={BadgeCheck}>
            {signoff.data.note || 'The results below are confirmed by legal.'} Changing an answer will mark this sign-off as out of date.
          </Callout>
        )
      ) : (
        <Callout tone="info" title="Not signed off yet" icon={FileSignature}>
          When the answers are complete, legal checks the results — especially anything marked “likely” — and signs them off. This closes the first item of the Phase 1 checklist.
        </Callout>
      )}

      <Grid cols={4} gap={12}>
        <Stat label="In scope" value={inScope.size} hint="Laws and standards that apply" icon={Scale} tone="primary" />
        <Stat label="Likely — needs legal" value={likely.size} hint={[...likely].map((f) => ordered.find((r) => r.data.frameworkId === f)?.data.shortName).join(', ') || 'None'} icon={HelpCircle} tone={likely.size ? 'warning' : undefined} />
        <Stat label="Unclear" value={unclear.size} hint={unclear.size ? 'Answer more questions' : 'Nothing unclear'} icon={AlertTriangle} tone={unclear.size ? 'warning' : 'success'} />
        <Stat label="Questions answered" value={`${answered}/${visible.length}`} hint={suggestions.length ? `${suggestions.length} AI suggestions waiting` : answered === visible.length ? 'All answered' : 'Some still open'} icon={ClipboardList} onClick={() => setTab('questions')} />
      </Grid>

      {review && review.data.status === 'proposed' && (
        <AiCard
          title="AI second opinion — concerns and questions to ask"
          body={review.data.body}
          reason="Built from your answers, the results and the data-flow map. It never changes a result."
          confidence="medium"
          acceptLabel="Noted"
          onAccept={async () => {
            await decideReview({ id: review.id, accept: true })
            toast('Marked as noted', 'success')
          }}
          onDismiss={async () => {
            await decideReview({ id: review.id, accept: false })
          }}
        />
      )}
      {review && review.data.status === 'accepted' && (
        <div>
          <Button variant="ghost" size="sm" icon={Sparkles} onClick={() => setShowOldReview(!showOldReview)}>
            {showOldReview ? 'Hide' : 'Show'} the last AI second opinion ({fmtDate(review.createdAt)}, noted by {review.data.reviewedBy || 'the team'})
          </Button>
          {showOldReview && <AiCard title="AI second opinion" body={review.data.body} status="accepted" />}
        </div>
      )}

      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { key: 'results', label: 'Results', icon: Scale, count: inScope.size },
          { key: 'questions', label: 'Questions', icon: ClipboardList, count: visible.length - answered || undefined, badge: suggestions.length ? <Badge tone="ai" size="sm">{suggestions.length} AI</Badge> : undefined },
        ]}
      />

      {tab === 'results' ? (
        rLoading && !results.length ? (
          <LoadingBlock />
        ) : results.length ? (
          <Results results={ordered} entities={entities} />
        ) : (
          <EmptyState icon={Scale} title="No results yet" text="Answer the questions to see which laws apply." action={<Button variant="primary" onClick={() => setTab('questions')}>Answer the questions</Button>} />
        )
      ) : aLoading && !answersRecs.length ? (
        <LoadingBlock />
      ) : (
        <Questions questions={qs} answers={answers} suggestions={suggestions} />
      )}

      <PrefillModal open={prefillOpen} onClose={() => setPrefillOpen(false)} onDone={() => setTab('questions')} />
      <Modal
        open={signOpen}
        onClose={() => setSignOpen(false)}
        title="Legal sign-off"
        subtitle="You confirm that the results below are right for every entity, including anything marked “likely”."
        icon={FileSignature}
        footer={
          <>
            <Button variant="ghost" onClick={() => setSignOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              icon={FileSignature}
              onClick={async () => {
                await signOff({ note })
                setSignOpen(false)
                setNote('')
                toast('Signed off — the laws in scope are confirmed', 'success')
              }}
            >
              Sign off
            </Button>
          </>
        }
      >
        <div className="stack">
          <div className="row-wrap">
            {[...inScope].map((f) => {
              const r = ordered.find((x) => x.data.frameworkId === f)
              return (
                <Tag key={f} tone={STATUS_META[effective(r?.data)]?.tone}>
                  {r?.data.shortName} · {STATUS_META[effective(r?.data)]?.short}
                </Tag>
              )
            })}
          </div>
          {answered < visible.length && (
            <Callout tone="warning" title={`${visible.length - answered} question${visible.length - answered === 1 ? ' is' : 's are'} still open`}>
              You can sign off now, but the results may change when they are answered.
            </Callout>
          )}
          <Field label="Note (optional)" hint="For example, what evidence you checked for GDPR targeting.">
            <TextArea value={note} onChange={setNote} rows={3} placeholder="Reviewed the app-store listings and translations…" />
          </Field>
          <div className="small muted">Signed as {me?.user?.name}. The answers are fingerprinted — if they change later, this sign-off is marked out of date.</div>
        </div>
      </Modal>
    </Page>
  )
}

// ------------------------------------------------------------------ results: matrix + cards
function Results({ results, entities }: { results: any[]; entities: any[] }) {
  const [open, setOpen] = useState<any>(null)
  const ents = useMemo(() => {
    const ids: string[] = []
    for (const r of results) if (!ids.includes(r.data.entityId)) ids.push(r.data.entityId)
    return ids.map((id) => {
      const r = results.find((x) => x.data.entityId === id)!
      const e = entities.find((x) => x.id === id)
      return { id, name: e?.data?.name || r.data.entityName, country: e?.data?.country || r.data.entityCountry, kind: e?.data?.kind || r.data.entityKind, roleSummary: r.data.roleSummary }
    })
  }, [results, entities])
  const fws = FRAMEWORK_ORDER.filter((f) => results.some((r) => r.data.frameworkId === f))
  const [entityId, setEntityId] = useState<string>('')
  const curEnt = entityId || ents[0]?.id
  const cell = (eid: string, fid: string) => results.find((r) => r.data.entityId === eid && r.data.frameworkId === fid)
  const forEntity = results.filter((r) => r.data.entityId === curEnt)
  const inScope = forEntity.filter((r) => ['applicable', 'likely', 'contractual', 'voluntary'].includes(effective(r.data)))
  const rest = forEntity.filter((r) => !inScope.includes(r))
  const openRec = open ? results.find((r) => r.id === open) : null

  return (
    <>
      <Card title="Entity × law matrix" subtitle="Rows are legal entities, columns are laws and standards. Click a cell for the reasons." padded={false}>
        <div style={{ overflowX: 'auto' }}>
          <table className="table" style={{ minWidth: 900, tableLayout: 'fixed', width: '100%' }}>
            <thead>
              <tr>
                <th style={{ width: 200 }}>Entity</th>
                {fws.map((f) => (
                  <th key={f} style={{ textAlign: 'center', whiteSpace: 'normal', padding: '8px 4px', lineHeight: 1.2 }}>
                    {results.find((r) => r.data.frameworkId === f)?.data.shortName}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ents.map((e) => (
                <tr key={e.id}>
                  <td>
                    <div className="strong" style={{ lineHeight: 1.3 }}>{e.name}</div>
                    <div className="tiny muted">
                      {e.country} · {String(e.kind || '').replace(/_/g, ' ')}
                    </div>
                    <div className="tiny" style={{ color: 'var(--text-2)', marginTop: 2 }}>{roleText(e.roleSummary)}</div>
                  </td>
                  {fws.map((f) => {
                    const r = cell(e.id, f)
                    if (!r) return <td key={f} />
                    const st = effective(r.data)
                    const m = STATUS_META[st] || STATUS_META.undetermined
                    return (
                      <td key={f} style={{ textAlign: 'center', padding: '8px 3px' }}>
                        <button
                          type="button"
                          onClick={() => setOpen(r.id)}
                          title={`${r.data.shortName}: ${m.label}${r.data.overriddenStatus ? ' (overridden)' : ''}`}
                          style={{ ...m.style, border: `1px solid`, borderColor: (m.style as any).borderColor, borderStyle: (m.style as any).borderStyle || 'solid', borderRadius: 8, padding: '6px 2px', width: '100%', maxWidth: 78, cursor: 'pointer', font: 'inherit', fontSize: 12, fontWeight: 650, lineHeight: 1.2 }}
                        >
                          {m.short}
                          {st !== 'not_applicable' && (
                            <div style={{ fontSize: 10.5, fontWeight: 500, opacity: 0.8 }}>
                              {r.data.overriddenStatus ? 'overridden' : r.data.confidence}
                            </div>
                          )}
                        </button>
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="row-wrap" style={{ padding: '10px 16px 14px', gap: 14, borderTop: '1px solid var(--border)' }}>
          {Object.entries(STATUS_META).map(([k, m]) => (
            <span key={k} className="row tiny" style={{ gap: 6 }}>
              <span style={{ ...m.style, width: 14, height: 14, borderRadius: 4, border: '1px solid', borderColor: (m.style as any).borderColor, borderStyle: (m.style as any).borderStyle || 'solid', display: 'inline-block' }} />
              {m.label}
            </span>
          ))}
        </div>
      </Card>

      {ents.length > 1 && <Tabs variant="pills" value={curEnt} onChange={setEntityId} tabs={ents.map((e) => ({ key: e.id, label: `${e.name} (${e.country})` }))} />}

      <Grid cols={2} gap={14}>
        {inScope.map((r) => (
          <ResultCard key={r.id} r={r} onOpen={() => setOpen(r.id)} />
        ))}
      </Grid>
      {rest.length > 0 && (
        <Card title="Not in scope or not clear yet" subtitle="Click one to see why" compact>
          <div className="stack-sm">
            {rest.map((r) => (
              <button key={r.id} type="button" onClick={() => setOpen(r.id)} className="row-between" style={{ background: 'none', border: 0, padding: '6px 0', borderBottom: '1px solid var(--border)', cursor: 'pointer', font: 'inherit', textAlign: 'left', color: 'inherit' }}>
                <span>
                  <span className="strong">{r.data.shortName}</span> <span className="small muted">— {r.data.reasons?.[0]}</span>
                </span>
                <LawStatus status={effective(r.data)} size="sm" />
              </button>
            ))}
          </div>
        </Card>
      )}

      <Drawer open={!!openRec} onClose={() => setOpen(null)} title={openRec ? `${openRec.data.shortName} — ${openRec.data.entityName}` : ''} subtitle={openRec?.data.frameworkName} width={600}>
        {openRec && <ResultDetail r={openRec} />}
      </Drawer>
    </>
  )
}

function ResultCard({ r, onOpen }: { r: any; onOpen: () => void }) {
  const d = r.data
  return (
    <Card
      title={d.shortName}
      subtitle={d.frameworkName}
      icon={Scale}
      tone={STATUS_META[effective(d)]?.tone}
      actions={<LawStatus status={effective(d)} size="sm" />}
      footer={
        <div className="row-between" style={{ width: '100%' }}>
          <div className="row-wrap" style={{ gap: 4 }}>
            {(d.basis || []).slice(0, 4).map((b: string) => (
              <Tag key={b}>{b}</Tag>
            ))}
          </div>
          <Button size="sm" variant="ghost" icon={PenLine} onClick={onOpen}>
            Details & override
          </Button>
        </div>
      }
    >
      <div className="stack-sm">
        <div className="row-wrap" style={{ gap: 6 }}>
          <ConfidenceBadge value={d.confidence} />
          {d.flags?.representativeRequired && <Badge tone="danger">EU representative required</Badge>}
          {d.flags?.ukRepresentativeRequired && <Badge tone="danger">UK representative required</Badge>}
          {d.flags?.sdfSignal && <Badge tone="warning">Possible SDF</Badge>}
          {d.flags?.children && <Badge tone="warning">Children's data</Badge>}
          {d.flags?.transitionUntil && <Badge tone="info">Until {fmtDate(d.flags.transitionUntil)}</Badge>}
          {d.flags?.highRiskAi && <Badge tone="ai">High-risk AI use</Badge>}
          {d.overriddenStatus && <Badge tone="ai" icon={PenLine}>Overridden by {d.overriddenBy}</Badge>}
        </div>
        <ul style={{ margin: 0, paddingLeft: 18 }} className="small">
          {(d.reasons || []).map((x: string, i: number) => (
            <li key={i} style={{ marginBottom: 3 }}>
              {x}
            </li>
          ))}
        </ul>
        {(d.notes || []).map((n: any, i: number) => (
          <div key={i} className="small" style={{ background: n.tone === 'warning' ? 'var(--warning-bg)' : 'var(--info-bg)', border: `1px solid ${n.tone === 'warning' ? 'var(--warning-border)' : 'var(--info-border)'}`, borderRadius: 8, padding: '6px 10px' }}>
            {n.text}
          </div>
        ))}
        {d.overriddenStatus && (
          <div className="small muted">
            Original result kept: <strong>{STATUS_META[d.status]?.label}</strong> ({d.confidence}). Reason: “{d.overrideReason}”
          </div>
        )}
        {d.triggers?.length > 0 && (
          <details className="small">
            <summary className="muted" style={{ cursor: 'pointer' }}>
              Triggered by {d.triggers.length} answer{d.triggers.length === 1 ? '' : 's'}
            </summary>
            <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
              {d.triggers.map((t: any) => (
                <li key={t.key}>
                  {t.question} — <strong>{t.answer}</strong>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </Card>
  )
}

function ResultDetail({ r }: { r: any }) {
  const d = r.data
  const override = useAction('onboarding', 'override')
  const clear = useAction('onboarding', 'clearOverride')
  const [status, setStatus] = useState(d.overriddenStatus || '')
  const [reason, setReason] = useState('')
  useEffect(() => {
    setStatus(d.overriddenStatus || '')
    setReason('')
  }, [r.id])
  return (
    <div className="stack">
      <div className="row-wrap">
        <LawStatus status={effective(d)} />
        <ConfidenceBadge value={d.confidence} />
        {d.overriddenStatus && <Badge tone="ai">Overridden</Badge>}
      </div>
      <div>
        <div className="small strong" style={{ marginBottom: 4 }}>
          Why
        </div>
        <ul style={{ margin: 0, paddingLeft: 18 }}>
          {(d.reasons || []).map((x: string, i: number) => (
            <li key={i}>{x}</li>
          ))}
        </ul>
      </div>
      {(d.notes || []).map((n: any, i: number) => (
        <Callout key={i} tone={n.tone === 'warning' ? 'warning' : 'info'}>
          {n.text}
        </Callout>
      ))}
      <div>
        <div className="small strong" style={{ marginBottom: 4 }}>
          Legal basis
        </div>
        <div className="row-wrap" style={{ gap: 6 }}>
          {(d.basis || []).map((b: string) => (
            <Tag key={b}>{b}</Tag>
          ))}
        </div>
      </div>
      <div>
        <div className="small strong" style={{ marginBottom: 4 }}>
          Answers that triggered it
        </div>
        {d.triggers?.length ? (
          <div className="stack-sm">
            {d.triggers.map((t: any) => (
              <div key={t.key} className="small" style={{ borderLeft: '3px solid var(--accent-200)', paddingLeft: 10 }}>
                <div className="muted">{t.question}</div>
                <div className="strong">{t.answer}</div>
              </div>
            ))}
          </div>
        ) : (
          <div className="small muted">Based on where the entity is ({d.entityCountry}).</div>
        )}
      </div>
      <div className="tiny muted">Worked out {fmtDateTime(d.computedAt)} by the rules engine.</div>

      <Card title="Override this result" subtitle="If legal disagrees, record the new status and why. The rules engine's original result is kept alongside." compact>
        {d.overriddenStatus ? (
          <div className="stack-sm">
            <div className="small">
              <strong>{d.overriddenBy}</strong> changed it from <strong>{STATUS_META[d.status]?.label}</strong> to <strong>{STATUS_META[d.overriddenStatus]?.label}</strong> on {fmtDate(d.overriddenAt)}.
            </div>
            <div className="small muted">“{d.overrideReason}”</div>
            <div>
              <ConfirmButton variant="secondary" icon={Undo2} confirm="Go back to the rules engine's result?" confirmLabel="Remove override" onConfirm={async () => {
                await clear({ id: r.id })
                toast('Override removed', 'success')
              }}>
                Remove override
              </ConfirmButton>
            </div>
          </div>
        ) : (
          <div className="stack-sm">
            <Field label="New status">
              <Select value={status} onChange={setStatus} options={STATUS_OPTIONS.filter((o) => o.value !== d.status)} placeholder="Choose…" />
            </Field>
            <Field label="Reason" hint={`${reason.trim().length}/30 characters minimum`} required>
              <TextArea value={reason} onChange={setReason} rows={3} placeholder="e.g. The app is not listed in any EU app store and EU users can't sign up…" />
            </Field>
            <div>
              <Button
                variant="primary"
                icon={PenLine}
                disabled={!status || reason.trim().length < 30}
                onClick={async () => {
                  await override({ id: r.id, status, reason })
                  toast('Override saved — the original result is kept', 'success')
                }}
              >
                Save override
              </Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  )
}

// ------------------------------------------------------------------ questions
function Questions({ questions, answers, suggestions }: { questions: any[]; answers: any; suggestions: any[] }) {
  const save = useAction('onboarding', 'saveAnswers')
  const accept = useAction('onboarding', 'acceptSuggestion')
  const dismiss = useAction('onboarding', 'dismissSuggestion')
  const confirm = useAction('onboarding', 'confirmAnswer')
  const [draft, setDraft] = useState<Record<string, any>>({})
  const [askKey, setAskKey] = useState<string | null>(null)
  const values = { ...(answers.values || {}), ...draft }
  const changed = Object.keys(draft).filter((k) => JSON.stringify(draft[k] ?? null) !== JSON.stringify(answers.values?.[k] ?? null))
  const set = (k: string, v: any) => setDraft((d) => ({ ...d, [k]: v }))
  const sugByKey = new Map(suggestions.map((s) => [s.data.key, s]))

  return (
    <div className="stack-lg">
      {suggestions.length > 0 && (
        <Callout tone="ai" title={`${suggestions.length} answers suggested by AI`} icon={Sparkles} action={
          <div className="row">
            <Button size="sm" variant="ghost" onClick={async () => {
              await dismiss({ all: true })
              toast('Suggestions dismissed')
            }}>
              Dismiss all
            </Button>
            <Button size="sm" variant="ai" onClick={async () => {
              const r = await accept({ all: true })
              toast(`${r.accepted} answers accepted — marked “Inferred by AI”`, 'ai')
            }}>
              Accept all
            </Button>
          </div>
        }>
          Each suggestion sits under its question with a confidence level and a reason. Accepted answers are labelled “Inferred by AI” until someone confirms them.
        </Callout>
      )}
      {SECTIONS.map((sec) => {
        const list = questions.filter((q) => q.section === sec.key && isVisible(q, values))
        if (!list.length) return null
        const done = list.filter((q) => isAnswered(values[q.key]) && values[q.key] !== 'unknown').length
        return (
          <Card key={sec.key} title={sec.title} subtitle={sec.text} actions={<Badge tone={done === list.length ? 'success' : 'neutral'}>{done}/{list.length} answered</Badge>}>
            <div className="stack" style={{ gap: 0 }}>
              {list.map((q, i) => {
                const v = values[q.key]
                const isAi = answers.origin?.[q.key] === 'ai' && !(q.key in draft)
                const meta = answers.ai?.[q.key]
                const sug = sugByKey.get(q.key)
                const unknown = answers.unknown?.[q.key]
                const dirty = changed.includes(q.key)
                return (
                  <div key={q.key} style={{ padding: '14px 0', borderTop: i ? '1px solid var(--border)' : 0 }}>
                    <div className="row-between" style={{ alignItems: 'flex-start' }}>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div className="strong" style={{ lineHeight: 1.4 }}>
                          {q.text}
                        </div>
                        {q.help && <div className="small muted" style={{ marginTop: 2 }}>{q.help}</div>}
                      </div>
                      <div className="row" style={{ gap: 6, flex: 'none' }}>
                        {dirty && <Badge tone="warning" size="sm">Unsaved</Badge>}
                        {isAi && (
                          <span title={meta?.reason}>
                            <Badge tone="ai" icon={Sparkles} size="sm">
                              Inferred by AI
                            </Badge>
                          </span>
                        )}
                        {isAi && (
                          <Button size="sm" variant="ghost" icon={CheckCircle2} onClick={async () => {
                            await confirm({ key: q.key })
                            toast('Answer confirmed', 'success')
                          }}>
                            Confirm
                          </Button>
                        )}
                      </div>
                    </div>
                    <div style={{ marginTop: 10 }}>
                      <AnswerInput q={q} value={v} onChange={(x) => set(q.key, x)} onDontKnow={() => setAskKey(q.key)} />
                    </div>
                    {isAi && meta?.reason && <div className="tiny muted" style={{ marginTop: 6 }}>AI reason: {meta.reason}</div>}
                    {v === 'unknown' && !(q.key in draft) && (
                      <div className="tiny" style={{ marginTop: 6, color: 'var(--warning)' }}>
                        Someone is finding out{unknown?.askedAt ? ` — asked ${fmtDate(unknown.askedAt)}` : ''}. A task is on the Tasks page.
                      </div>
                    )}
                    {sug && (
                      <div style={{ marginTop: 10 }}>
                        <AiCard
                          compact
                          title={`Suggested answer: ${fmtAnswer(q, sug.data.value)}`}
                          confidence={sug.data.confidence}
                          reason={sug.data.reason}
                          onAccept={async () => {
                            await accept({ id: sug.id })
                            setDraft((d) => {
                              const n = { ...d }
                              delete n[q.key]
                              return n
                            })
                            toast('Answer accepted — marked “Inferred by AI”', 'ai')
                          }}
                          onDismiss={async () => {
                            await dismiss({ id: sug.id })
                          }}
                        />
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </Card>
        )
      })}

      {changed.length > 0 ? (
      <div style={{ position: 'sticky', bottom: 12, zIndex: 5 }}>
        <div className="card" style={{ padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 12, boxShadow: 'var(--shadow-md)', borderColor: 'var(--accent-200)' }}>
          <span className="small grow">{`${changed.length} unsaved change${changed.length === 1 ? '' : 's'}. Saving recomputes which laws apply straight away.`}</span>
          <Button variant="ghost" icon={RotateCcw} onClick={() => setDraft({})}>
            Discard
          </Button>
          <Button
            variant="primary"
            icon={Save}
            disabled={!changed.length}
            onClick={async () => {
              const patch: Record<string, any> = {}
              for (const k of changed) patch[k] = draft[k]
              await save({ values: patch })
              setDraft({})
              toast('Answers saved — results recomputed', 'success')
            }}
          >
            Save answers
          </Button>
        </div>
      </div>
      ) : (
        <div className="small muted" style={{ textAlign: 'center' }}>All answers are saved. Change any answer to recompute which laws apply.</div>
      )}
      <DontKnowModal qkey={askKey} question={questions.find((q) => q.key === askKey)} onClose={() => setAskKey(null)} />
    </div>
  )
}

function AnswerInput({ q, value, onChange, onDontKnow }: { q: any; value: any; onChange: (v: any) => void; onDontKnow: () => void }) {
  if (q.type === 'boolean') {
    return (
      <div className="row-wrap" style={{ gap: 6 }}>
        <Button size="sm" variant={value === true ? 'primary' : 'secondary'} onClick={() => onChange(true)}>
          Yes
        </Button>
        <Button size="sm" variant={value === false ? 'primary' : 'secondary'} onClick={() => onChange(false)}>
          No
        </Button>
        <Button size="sm" variant={value === 'unknown' ? 'primary' : 'ghost'} icon={HelpCircle} onClick={onDontKnow}>
          I don't know
        </Button>
      </div>
    )
  }
  if (q.type === 'multi') return <MultiSelect value={Array.isArray(value) ? value : []} onChange={onChange} options={q.options || []} />
  if (q.type === 'single')
    return (
      <div className="row" style={{ maxWidth: 520 }}>
        <Select value={value === 'unknown' ? '' : value} onChange={onChange} options={q.options || []} placeholder="Choose…" />
        <Button size="sm" variant={value === 'unknown' ? 'primary' : 'ghost'} icon={HelpCircle} onClick={onDontKnow}>
          I don't know
        </Button>
      </div>
    )
  return (
    <div style={{ maxWidth: 520 }}>
      <TextInput value={value} onChange={onChange} />
    </div>
  )
}

function DontKnowModal({ qkey, question, onClose }: { qkey: string | null; question: any; onClose: () => void }) {
  const dontKnow = useAction('onboarding', 'dontKnow')
  const [personId, setPersonId] = useState('')
  return (
    <Modal
      open={!!qkey}
      onClose={onClose}
      title="“I don't know” is a real answer"
      subtitle="Choose who should find out. They get a task and an email."
      icon={HelpCircle}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={async () => {
              await dontKnow({ key: qkey, personId: personId || undefined })
              toast('Task created — we will come back to this question', 'success')
              setPersonId('')
              onClose()
            }}
          >
            Create the task
          </Button>
        </>
      }
    >
      <div className="stack">
        <div className="strong">{question?.text}</div>
        <Field label="Who should find out?" hint="Leave empty to give the task to yourself.">
          <PersonSelect value={personId} onChange={setPersonId} employeesOnly />
        </Field>
      </div>
    </Modal>
  )
}

function PrefillModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const { org } = useOrg()
  const prefill = useAction('onboarding', 'prefill')
  const [text, setText] = useState('')
  useEffect(() => {
    if (open) setText(org?.data?.description || '')
  }, [open])
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Pre-fill with AI"
      subtitle="Paste a description of the company. The AI also reads the profile, systems, vendors and data flows already in the workspace."
      icon={Sparkles}
      width={620}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="ai"
            icon={Sparkles}
            disabled={text.trim().length < 40}
            onClick={async () => {
              const r = await prefill({ description: text })
              onClose()
              if (r.count) {
                toast(`${r.count} answers suggested — accept or dismiss each one`, 'ai')
                onDone()
              } else toast('Nothing new to suggest — every question already has an answer from a person', 'info')
            }}
          >
            Suggest answers
          </Button>
        </>
      }
    >
      <div className="stack-sm">
        <TextArea value={text} onChange={setText} rows={6} placeholder="What the company does, who its users are and where they live…" />
        <div className="tiny muted">{text.trim().length} characters (at least 40). Suggestions never overwrite an answer a person gave — each one needs Accept.</div>
      </div>
    </Modal>
  )
}
