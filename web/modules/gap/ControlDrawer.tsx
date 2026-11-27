// The control drawer: requirements it covers (by law), current practice, evidence, "Save & assess with AI",
// the AI result card (accept / dismiss), the agreed scores with a consultant override, and the actions.
import { CalendarClock, CheckCircle2, FileText, ListChecks, Paperclip, Save, Sparkles, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useAction, useMe } from '../../api'
import { AiCard, Badge, Button, Callout, Divider, Drawer, Field, NumberInput, PersonSelect, Select, Tag, TextArea, toast } from '../../ui'
import { daysLeft, fmtShortDate, MaturityMeter, PriorityBadge, ScoreBoxes } from './bits'
import { groupByLaw, IMPL_LABELS, isUpcoming } from './logic'
import type { ControlRow, GapAction, GapResult, Impl } from './logic'

const IMPL_OPTIONS = (Object.keys(IMPL_LABELS) as Impl[]).map((k) => ({ value: k, label: IMPL_LABELS[k] }))

function ListBlock({ title, items, icon }: { title: string; items?: string[]; icon?: any }) {
  if (!items?.length) return null
  return (
    <div className="stack-sm">
      <div className="small strong row" style={{ gap: 6 }}>
        {icon}
        {title}
      </div>
      <ul style={{ margin: 0, paddingLeft: 18 }} className="small">
        {items.map((g, i) => (
          <li key={i} style={{ marginBottom: 3 }}>
            {g}
          </li>
        ))}
      </ul>
    </div>
  )
}

function ActionsList({ actions, onOwner, onTask, onDone }: { actions: GapAction[]; onOwner?: (i: number, personId: string) => any; onTask?: (i: number) => any; onDone?: (i: number, done: boolean) => any }) {
  if (!actions?.length) return null
  return (
    <div className="stack-sm">
      <div className="small strong row" style={{ gap: 6 }}>
        <ListChecks size={14} /> Actions
      </div>
      {actions.map((a, i) => (
        <div key={i} style={{ border: '1px solid var(--border)', borderRadius: 8, padding: '8px 10px', background: a.status === 'done' ? 'var(--surface-2)' : 'var(--surface)' }}>
          <div className="row" style={{ alignItems: 'flex-start' }}>
            <PriorityBadge p={a.priority} />
            <div className="small grow" style={{ textDecoration: a.status === 'done' ? 'line-through' : undefined }}>
              {a.text}
            </div>
          </div>
          {(onOwner || onTask) && (
            <div className="row-wrap" style={{ marginTop: 8, gap: 8 }}>
              {onOwner && (
                <div style={{ minWidth: 200, flex: 1 }}>
                  <PersonSelect value={a.ownerPersonId || ''} onChange={(v) => onOwner(i, v)} placeholder="No owner yet — choose one" employeesOnly />
                </div>
              )}
              {a.dueAt && (
                <span className="tiny muted row" style={{ gap: 4 }}>
                  <CalendarClock size={12} /> due {fmtShortDate(a.dueAt)}
                </span>
              )}
              {onTask &&
                (a.taskId ? (
                  <Badge tone="success" size="sm" icon={CheckCircle2}>
                    Task created
                  </Badge>
                ) : (
                  <Button size="sm" variant="ghost" onClick={() => onTask(i)}>
                    Create task
                  </Button>
                ))}
              {onDone && (
                <Button size="sm" variant="ghost" onClick={() => onDone(i, a.status !== 'done')}>
                  {a.status === 'done' ? 'Reopen' : 'Mark done'}
                </Button>
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

export function ControlDrawer({ row, assessmentId, open, onClose, canEdit = true }: { row: ControlRow | null; assessmentId: string; open: boolean; onClose: () => void; canEdit?: boolean }) {
  const r: GapResult | null = row?.result?.data || null
  const resultId = row?.result?.id || null
  const [practice, setPractice] = useState('')
  const [evidence, setEvidence] = useState('')
  const [impl, setImpl] = useState<Impl>('not_started')
  const [override, setOverride] = useState<{ d: number | null; o: number | null; m: number | null; notes: string } | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const aiRef = useRef<HTMLDivElement>(null)
  const { me } = useMe()
  const save = useAction('gap', 'saveControl')
  const assess = useAction('gap', 'assessControl')
  const accept = useAction('gap', 'acceptProposal')
  const dismiss = useAction('gap', 'dismissProposal')
  const overrideScores = useAction('gap', 'overrideScores')
  const attach = useAction('gap', 'attachEvidence')
  const removeEvidence = useAction('gap', 'removeEvidence')
  const updateAction = useAction('gap', 'updateAction')
  const toTask = useAction('gap', 'actionToTask')
  const [busyAi, setBusyAi] = useState(false)

  const controlId = row?.control.id
  useEffect(() => {
    setPractice(r?.currentPractice || '')
    setEvidence(r?.evidenceNote || '')
    setImpl((r?.implementation as Impl) || 'not_started')
    setOverride(null)
    // reset only when another control is opened
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controlId, open, resultId])

  if (!row) return null
  const groups = groupByLaw(row.reqs)
  const now = new Date()
  const dirty = practice !== (r?.currentPractice || '') || evidence !== (r?.evidenceNote || '') || impl !== (r?.implementation || 'not_started')
  const body = { assessmentId, controlId: row.control.id, currentPractice: practice, evidenceNote: evidence, implementation: impl }
  const isConsultant = !!me?.firmRole

  const doAssess = async () => {
    if (!practice.trim()) {
      toast('Describe the current practice first — the AI scores what you write.', 'warning')
      return
    }
    setBusyAi(true)
    setTimeout(() => aiRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)
    try {
      await assess(body)
      toast(impl === 'not_applicable' ? 'Saved as not applicable' : 'AI assessment ready — review it below', impl === 'not_applicable' ? 'success' : 'ai')
    } finally {
      setBusyAi(false)
    }
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      width={720}
      title={row.control.title}
      subtitle={
        <span className="row-wrap" style={{ gap: 6 }}>
          <span>{row.domain.title}</span>
          <span className="muted">·</span>
          <span className="mono tiny">{row.control.id}</span>
        </span>
      }
      footer={
        canEdit ? (
          <div className="row" style={{ width: '100%' }}>
            <span className="tiny muted grow">{r?.assessedAt ? `Last assessed ${fmtShortDate(r.assessedAt)} by ${r.assessedBy}` : 'Not assessed yet'}</span>
            <Button icon={Save} disabled={!dirty} onClick={async () => { await save(body); toast('Saved') }}>
              Save
            </Button>
            <Button variant="ai" icon={Sparkles} loading={busyAi} onClick={doAssess}>
              Save & assess with AI
            </Button>
          </div>
        ) : undefined
      }
    >
      <div className="stack-lg">
        <div className="small" style={{ color: 'var(--text-2)' }}>
          {row.control.description}
        </div>

        <div className="stack-sm">
          <div className="small strong">
            Requirements it covers — answer once, it counts for all {row.reqs.length}
          </div>
          {groups.map((g) => (
            <div key={g.fw.id} style={{ border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden' }}>
              <div className="row small strong" style={{ padding: '6px 10px', background: 'var(--surface-2)', borderBottom: '1px solid var(--border)' }}>
                <span className="grow">{g.fw.name}</span>
                <Badge size="sm">{g.reqs.length}</Badge>
              </div>
              {g.reqs.map((q) => (
                <div key={q.id} className="row small" style={{ padding: '6px 10px', alignItems: 'flex-start', borderTop: '1px solid var(--surface-3)' }} title={q.text}>
                  <span className="mono tiny" style={{ minWidth: 84, paddingTop: 1 }}>
                    {q.ref}
                  </span>
                  <span className="grow">{q.title}</span>
                  {isUpcoming(q, now) && (
                    <Badge tone="warning" size="sm" icon={CalendarClock} title={`Applies from ${fmtShortDate(q.effectiveFrom)}`}>
                      Upcoming · {daysLeft(q.effectiveFrom!)}d
                    </Badge>
                  )}
                </div>
              ))}
            </div>
          ))}
        </div>

        <Divider label="Your answer" />
        <Field label="Current practice" hint="What happens today? Be specific — names, systems, how often.">
          <TextArea value={practice} onChange={setPractice} rows={4} disabled={!canEdit} placeholder="e.g. A data protection policy approved by the board in 2025, reviewed every year by the DPO…" />
        </Field>
        <Field label="How far is it in place?">
          <Select value={impl} onChange={(v) => setImpl(v as Impl)} options={IMPL_OPTIONS} allowEmpty={false} disabled={!canEdit} />
        </Field>
        <Field label="Evidence available" hint="A policy proves the design; dated records, logs and reports prove it operates.">
          <TextArea value={evidence} onChange={setEvidence} rows={2} disabled={!canEdit} placeholder="e.g. Board minutes of 12 Nov 2025; access review tickets for Q2 and Q3" />
        </Field>
        <div className="stack-sm">
          <div className="row">
            <span className="small strong grow">Evidence files</span>
            {canEdit && (
              <>
                <input
                  ref={fileRef}
                  type="file"
                  style={{ display: 'none' }}
                  onChange={async (e) => {
                    const f = e.target.files?.[0]
                    e.target.value = ''
                    if (!f) return
                    await attach({ assessmentId, controlId: row.control.id, name: f.name })
                    toast(`Attached ${f.name} (demo: only the file name is kept)`)
                  }}
                />
                <Button size="sm" icon={Paperclip} onClick={() => fileRef.current?.click()}>
                  Attach a file
                </Button>
              </>
            )}
          </div>
          {r?.evidenceFiles?.length ? (
            <div className="row-wrap" style={{ gap: 6 }}>
              {r.evidenceFiles.map((f) => (
                <Tag key={f.name} icon={FileText} title={`Added ${fmtShortDate(f.addedAt)} by ${f.addedBy}`} onRemove={canEdit && resultId ? () => removeEvidence({ resultId, name: f.name }) : undefined}>
                  {f.name}
                </Tag>
              ))}
            </div>
          ) : (
            <div className="tiny muted">No files yet. A file attached here counts as evidence for every requirement above.</div>
          )}
        </div>

        <div ref={aiRef} />
        {(busyAi || r?.proposal) && (
          <AiCard
            title="AI assessment"
            loading={busyAi}
            confidence={r?.proposal?.confidence}
            reason={r?.proposal?.reason}
            acceptLabel="Accept scores"
            onAccept={resultId ? async () => { await accept({ resultId }); toast('Scores accepted and saved') } : undefined}
            onDismiss={resultId ? async () => { await dismiss({ resultId }); toast('AI result dismissed', 'info') } : undefined}
            onRegenerate={canEdit ? doAssess : undefined}
          >
            {r?.proposal && (
              <div className="stack">
                <ScoreBoxes design={r.proposal.designScore} operating={r.proposal.operatingScore} maturity={r.proposal.maturity} />
                <div className="small">{r.proposal.summary.replace(/\*\*/g, '')}</div>
                <ListBlock title="Gaps" items={r.proposal.gaps} />
                <ActionsList actions={r.proposal.actions} />
                <ListBlock title="Evidence to request" items={r.proposal.evidenceToRequest} />
                <ListBlock title="Questions to ask" items={r.proposal.questions} />
              </div>
            )}
          </AiCard>
        )}

        {r && r.maturity !== null && r.maturity !== undefined && (
          <div className="stack">
            <Divider label="Agreed result" />
            <div className="row-wrap" style={{ gap: 8 }}>
              <MaturityMeter value={r.maturity} showLabel />
              <div className="grow" />
              {r.aiState === 'overridden' ? (
                <Badge tone="primary" size="sm">
                  Scores changed by {r.assessedBy}
                </Badge>
              ) : (
                <Badge tone="ai" size="sm" icon={Sparkles}>
                  AI scores accepted by {r.assessedBy}
                </Badge>
              )}
            </div>
            <ScoreBoxes design={r.designScore} operating={r.operatingScore} maturity={r.maturity} compare={r.aiState === 'overridden' ? r.aiScores : null} />
            {r.consultantNotes && (
              <Callout tone="neutral" title="Consultant notes">
                {r.consultantNotes}
              </Callout>
            )}
            {canEdit &&
              (override ? (
                <div style={{ border: '1px dashed var(--border-strong)', borderRadius: 8, padding: 12 }} className="stack">
                  <div className="small strong">Change the scores</div>
                  <div className="row-wrap" style={{ gap: 10 }}>
                    <Field label="Design (0–5)">
                      <NumberInput value={override.d} onChange={(v) => setOverride({ ...override, d: v })} min={0} max={5} />
                    </Field>
                    <Field label="Operating (0–5)">
                      <NumberInput value={override.o} onChange={(v) => setOverride({ ...override, o: v })} min={0} max={5} />
                    </Field>
                    <Field label="Maturity (0–5)" hint="Empty = average of the two">
                      <NumberInput value={override.m} onChange={(v) => setOverride({ ...override, m: v })} min={0} max={5} />
                    </Field>
                  </div>
                  <Field label="Why you changed them">
                    <TextArea value={override.notes} onChange={(v) => setOverride({ ...override, notes: v })} rows={2} placeholder="e.g. BigQuery admin access has not been reviewed since July." />
                  </Field>
                  <div className="row">
                    <div className="grow" />
                    <Button variant="ghost" icon={X} onClick={() => setOverride(null)}>
                      Cancel
                    </Button>
                    <Button
                      variant="primary"
                      onClick={async () => {
                        await overrideScores({ resultId, designScore: override.d, operatingScore: override.o, maturity: override.m, consultantNotes: override.notes })
                        setOverride(null)
                        toast('Scores updated')
                      }}
                    >
                      Save scores
                    </Button>
                  </div>
                </div>
              ) : (
                <div>
                  <Button size="sm" variant="secondary" onClick={() => setOverride({ d: r.designScore, o: r.operatingScore, m: null, notes: r.consultantNotes || '' })}>
                    {isConsultant ? 'Override scores (consultant)' : 'Change scores'}
                  </Button>
                </div>
              ))}
            <ListBlock title="Gaps" items={r.gaps} />
            <ActionsList
              actions={r.actions}
              onOwner={canEdit && resultId ? async (i, personId) => { await updateAction({ resultId, index: i, ownerPersonId: personId }); toast('Owner set') } : undefined}
              onTask={canEdit && resultId ? async (i) => { await toTask({ resultId, index: i }); toast('Task created and assigned') } : undefined}
              onDone={canEdit && resultId ? async (i, done) => { await updateAction({ resultId, index: i, status: done ? 'done' : 'open' }); toast(done ? 'Action marked done' : 'Action reopened') } : undefined}
            />
            <ListBlock title="Evidence to request" items={r.evidenceToRequest} />
            <ListBlock title="Questions to ask" items={r.questions} />
          </div>
        )}
        {r?.implementation === 'not_applicable' && (r.maturity === null || r.maturity === undefined) && (
          <Callout tone="neutral" title="Not applicable">
            {r.summary || 'This control is marked not applicable. It does not count towards the requirements it maps to.'}
          </Callout>
        )}
      </div>
    </Drawer>
  )
}
