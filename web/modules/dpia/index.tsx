// Web module: dpia — DPIA assessments, the per-activity assessment (checklists, process, document, risks),
// the formula maker and the AI systems inventory (EU AI Act).
import { AlertTriangle, Bot, Calculator, CheckCircle2, ClipboardCheck, FileText, Pencil, Plus, Printer, ShieldAlert, Sparkles, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { runAction, useCatalog, useOrgPath, useRecord, useRecords } from '../../api'
import type { WebModule } from '../../shell/types'
import { AiCard, Badge, Button, Callout, Card, Checkbox, ConfirmButton, Drawer, EmptyState, Field, fmtDate, FormRow, Grid, HeatMap, KeyValue, LoadingBlock, Markdown, Modal, MultiSelect, NumberInput, Page, ProgressBar, RadioCards, Select, Stat, StatusPill, Table, Tabs, Tag, TextArea, TextInput, timeAgo, Toggle, toast, usePeopleMap } from '../../ui'
import { ScoreBadge } from '../ropa/common'
import { AI_CLASS_LABEL, AI_CLASS_TONE, AI_USE_CASES, basisChanges, classifyAi, DECISION_LABEL, DEFAULT_FORMULA, DOC_SECTIONS, FORMULA_FIELDS, isStale, PROCESS_STEPS, scoreDpia, suggestCriteria } from './formula'
import type { Formula } from './formula'

function useFormula() {
  const { items } = useRecords('dpia.formula')
  const active = items.find((f: any) => f.data.active) || items[0]
  return { versions: items, active, version: active?.data?.version || 1, config: { ...DEFAULT_FORMULA, ...(active?.data?.config || {}) } as Formula }
}

const DECISION_TONE: Record<string, string> = { not_required: 'success', recommended: 'info', required: 'warning' }

function DecisionPill({ a }: { a: any }) {
  if (!a?.assessedAt) return <StatusPill status="draft" label="Not assessed" />
  if (a.decision === 'required' && a.declined) return <StatusPill status="rejected" label="Required — declined" />
  if (a.decision === 'recommended') return <StatusPill status={a.chosen ? 'in_progress' : 'closed'} label={a.chosen === true ? 'Recommended — doing one' : a.chosen === false ? 'Recommended — not doing' : 'Recommended — decide'} />
  return <StatusPill status={a.decision === 'required' ? 'required' : 'done'} label={DECISION_LABEL[a.decision]} tone={DECISION_TONE[a.decision] as any} />
}

function ReviewDate({ at }: { at: string | null | undefined }) {
  if (!at) return <span className="muted small">—</span>
  const left = new Date(at).getTime() - Date.now()
  const days = Math.round(left / 86400000)
  return (
    <span className="row" style={{ gap: 6 }}>
      <span className="small">{fmtDate(at)}</span>
      {left < 0 ? <Badge tone="danger" size="sm">overdue</Badge> : days < 60 ? <Badge tone="warning" size="sm">in {days} days</Badge> : null}
    </span>
  )
}

// ------------------------------------------------------------------ checklists (shared by the assessment page, "Try it" and the formula page)
function Checklists({ ticks, onToggle, suggested, ai, compact }: { ticks: string[]; onToggle: (k: string, on: boolean) => void; suggested?: Record<string, string>; ai?: Record<string, string> | null; compact?: boolean }) {
  const C = useCatalog()
  const list = (kind: 'screening' | 'high_risk') => (C.dpiaCriteria || []).filter((c: any) => c.list === kind)
  const block = (kind: 'screening' | 'high_risk', title: string, sub: string) => (
    <Card title={title} subtitle={sub} compact={compact}>
      <div className="stack-sm">
        {list(kind).map((c: any) => (
          <div key={c.key} style={{ paddingBottom: 8, borderBottom: '1px solid var(--border)' }}>
            <Checkbox checked={ticks.includes(c.key)} onChange={(on) => onToggle(c.key, on)} label={<span className="strong small">{c.label}</span>} hint={compact ? undefined : c.help} />
            <div className="row-wrap" style={{ gap: 6, marginLeft: 26, marginTop: 2 }}>
              {c.combinationOnly && <Tag>only with a screening criterion</Tag>}
              {suggested?.[c.key] && <Tag tone="info" title="From the record's answers">Record suggests: {suggested[c.key]}</Tag>}
              {ai?.[c.key] && <Tag tone="ai">AI: {ai[c.key]}</Tag>}
            </div>
          </div>
        ))}
      </div>
    </Card>
  )
  return (
    <div className="stack">
      {block('screening', 'Screening criteria (8)', 'The EDPB criteria. Two or more usually mean a DPIA is required.')}
      {block('high_risk', 'High-risk items (12)', 'Any one of these means a DPIA is required.')}
    </div>
  )
}

function ScoreCard({ ticks, config, version }: { ticks: string[]; config: Formula; version: number }) {
  const C = useCatalog()
  const r = scoreDpia(ticks, C.dpiaCriteria || [], config)
  return (
    <Card title="Result" subtitle={`Formula version ${version}`} tone={r.decision === 'required' ? 'warning' : r.decision === 'recommended' ? 'info' : 'success'}>
      <div className="row" style={{ gap: 16, alignItems: 'center' }}>
        <div style={{ fontSize: 40, fontWeight: 700, lineHeight: 1 }}>{r.score}</div>
        <div>
          <div className="strong">DPIA {DECISION_LABEL[r.decision].toLowerCase()}</div>
          <div className="small muted">{r.reviewMonths ? `Review every ${r.reviewMonths} months` : 'No review cycle'} · risk {r.riskLevel}</div>
        </div>
      </div>
      <ul className="small" style={{ margin: '10px 0 0', paddingLeft: 18 }}>
        {r.lines.map((l, i) => (
          <li key={i}>{l}</li>
        ))}
      </ul>
    </Card>
  )
}

function TryChecklist({ open, onClose }: { open: boolean; onClose: () => void }) {
  const F = useFormula()
  const [ticks, setTicks] = useState<string[]>([])
  return (
    <Modal open={open} onClose={onClose} width={980} title="Try the checklist" subtitle="Tick what applies to an idea or project and see the result. Nothing is saved." icon={Calculator}>
      <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 3fr) minmax(240px, 2fr)', gap: 16, alignItems: 'start' }}>
        <Checklists compact ticks={ticks} onToggle={(k, on) => setTicks((t) => (on ? [...t, k] : t.filter((x) => x !== k)))} />
        <div style={{ position: 'sticky', top: 0 }}>
          <ScoreCard ticks={ticks} config={F.config} version={F.version} />
          <Button className="mt-8" variant="ghost" onClick={() => setTicks([])}>
            Clear
          </Button>
        </div>
      </div>
    </Modal>
  )
}

// ------------------------------------------------------------------ list
function DpiaList() {
  const { items: acts, loading } = useRecords('activity')
  const { items: assessments } = useRecords('dpia.assessment')
  const { items: docs } = useRecords('dpia.document')
  const F = useFormula()
  const p = useOrgPath()
  const navigate = useNavigate()
  const [trying, setTrying] = useState(false)
  const byAct = useMemo(() => new Map(assessments.map((a: any) => [a.data.activityId, a])), [assessments])
  const rows = [...acts].sort((a: any, b: any) => String(a.data.ref).localeCompare(String(b.data.ref), undefined, { numeric: true }))
  const assessed = rows.filter((a: any) => byAct.get(a.id)?.data?.assessedAt)
  const stale = rows.filter((a: any) => byAct.get(a.id)?.data?.assessedAt && isStale(byAct.get(a.id)!.data, a.data))
  const overdue = assessments.filter((a: any) => a.data.nextReviewAt && new Date(a.data.nextReviewAt).getTime() < Date.now())
  return (
    <Page
      title="DPIA assessments"
      subtitle="Does each activity need a data protection impact assessment? Two checklists and the organisation's formula decide — a person confirms every box."
      actions={
        <>
          <Button icon={Calculator} onClick={() => setTrying(true)}>
            Try the checklist
          </Button>
          <Button icon={ClipboardCheck} to={p('dpia/formula')}>
            Formula
          </Button>
          <Button icon={Bot} to={p('dpia/ai-systems')}>
            AI systems
          </Button>
        </>
      }
    >
      <Grid cols={4}>
        <Stat label="Activities with a decision" value={`${acts.length ? Math.round((assessed.length / acts.length) * 100) : 0}%`} hint={`${assessed.length} of ${acts.length}`} icon={ClipboardCheck} />
        <Stat label="DPIAs required" value={assessments.filter((a: any) => a.data.decision === 'required' && !a.data.declined).length} tone="warning" />
        <Stat label="Out of date" value={stale.length} tone={stale.length ? 'danger' : 'success'} icon={AlertTriangle} hint="The record changed since screening" />
        <Stat label="Reviews overdue" value={overdue.length} tone={overdue.length ? 'danger' : 'success'} />
      </Grid>
      <Card padded={false} className="mt-16">
        {loading && !acts.length ? (
          <LoadingBlock />
        ) : (
          <Table
            rows={rows}
            onRowClick={(r: any) => navigate(p(`dpia/${r.id}`))}
            columns={[
              { key: 'ref', label: 'Ref', width: 70, render: (r: any) => <span className="mono small strong">{r.data.ref}</span> },
              { key: 'name', label: 'Activity', render: (r: any) => <span className="strong" style={{ display: 'inline-block', minWidth: 170 }}>{r.data.name}</span> },
              { key: 'score', label: 'Score', width: 70, render: (r: any) => <ScoreBadge score={byAct.get(r.id)?.data?.assessedAt ? byAct.get(r.id)!.data.score : null} />, sort: (r: any) => byAct.get(r.id)?.data?.score || 0 },
              { key: 'decision', label: 'Decision', width: 190, render: (r: any) => <DecisionPill a={byAct.get(r.id)?.data} /> },
              {
                key: 'state',
                label: 'Up to date?',
                width: 140,
                render: (r: any) => {
                  const a = byAct.get(r.id)?.data
                  if (!a?.assessedAt) return <span className="muted small">—</span>
                  if (isStale(a, r.data)) return <Badge tone="danger" icon={AlertTriangle} title={`Changed: ${basisChanges(a, r.data).join(', ')}`}>Out of date</Badge>
                  if (a.formulaVersion < F.version) return <Badge tone="warning">Older formula v{a.formulaVersion}</Badge>
                  return <Badge tone="success">Current</Badge>
                },
              },
              {
                key: 'process',
                label: 'Process',
                width: 120,
                render: (r: any) => {
                  const a = byAct.get(r.id)?.data
                  if (!a?.assessedAt || !((a.decision === 'required' && !a.declined) || (a.decision === 'recommended' && a.chosen))) return <span className="muted small">—</span>
                  const done = PROCESS_STEPS.filter((s) => ['done', 'na'].includes(a.process?.[s.key]?.state)).length
                  return <ProgressBar value={done} max={PROCESS_STEPS.length} size="sm" showValue={false} label={<span className="tiny">{done}/11</span>} />
                },
              },
              { key: 'doc', label: 'Document', width: 110, render: (r: any) => { const d = docs.find((x: any) => x.data.activityId === r.id); return d ? <StatusPill status={d.data.status} size="sm" /> : <span className="muted small">—</span> } },
              { key: 'review', label: 'Next review', width: 170, render: (r: any) => <ReviewDate at={byAct.get(r.id)?.data?.nextReviewAt} />, sort: (r: any) => byAct.get(r.id)?.data?.nextReviewAt || '' },
            ]}
          />
        )}
      </Card>
      {trying && <TryChecklist open={trying} onClose={() => setTrying(false)} />}
    </Page>
  )
}

// ------------------------------------------------------------------ assessment page
function NeedsTab({ act, a }: { act: any; a: any }) {
  const C = useCatalog()
  const F = useFormula()
  const { items: ais } = useRecords('dpia.ai_system')
  const suggested = useMemo(() => suggestCriteria(act.data, { aiSystem: ais.some((s: any) => (s.data.activityIds || []).includes(act.id)) }), [act.data, ais])
  const init = () => (a?.data?.assessedAt ? a.data.ticks || [] : Object.keys(suggested))
  const [ticks, setTicks] = useState<string[]>(init)
  const [stamp, setStamp] = useState(a?.updatedAt || '')
  const [decl, setDecl] = useState({ chosen: a?.data?.chosen ?? null, declined: !!a?.data?.declined, reason: a?.data?.declineReason || '' })
  const [aiOpen, setAiOpen] = useState(false)
  if ((a?.updatedAt || '') !== stamp && !aiOpen) {
    setStamp(a?.updatedAt || '')
    setTicks(init())
    setDecl({ chosen: a?.data?.chosen ?? null, declined: !!a?.data?.declined, reason: a?.data?.declineReason || '' })
  }
  const r = scoreDpia(ticks, C.dpiaCriteria || [], F.config)
  const stale = a?.data?.assessedAt && isStale(a.data, act.data)
  const changes = a?.data ? basisChanges(a.data, act.data) : []
  const ai = a?.data?.aiSuggested || null
  const needReason = (r.decision === 'required' && decl.declined) || (r.decision === 'recommended' && decl.chosen === false)
  const save = async () => {
    await runAction('dpia', 'save', { activityId: act.id, ticks, chosen: decl.chosen, declined: decl.declined, declineReason: decl.reason })
    toast(`Saved: score ${r.score}, DPIA ${DECISION_LABEL[r.decision].toLowerCase()}`)
  }
  return (
    <div className="stack">
      {stale && (
        <Callout tone="danger" icon={AlertTriangle} title="This screening is out of date">
          The record changed since it was assessed ({changes.join(', ').toLowerCase() || 'marked for re-assessment'}). Check the boxes again and save — approval of the record is blocked until then.
        </Callout>
      )}
      {a?.data?.formulaVersion && a.data.formulaVersion < F.version && <Callout tone="warning">Scored under formula v{a.data.formulaVersion}; the organisation now uses v{F.version}. Save again to re-score.</Callout>}
      {a?.data?.note && <Callout tone="info" title="Note">{a.data.note}</Callout>}
      <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 3fr) minmax(280px, 2fr)', gap: 16, alignItems: 'start' }}>
        <div className="stack">
          <Card compact>
            <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
              <span className="small muted">Boxes are pre-ticked from the record’s answers (“record suggests”). Untick anything that does not apply — you decide.</span>
              <Button variant="ai" icon={Sparkles} onClick={async () => { await runAction('dpia', 'askAi', { activityId: act.id }); setAiOpen(true); toast('The AI has given its view', 'info') }}>
                Ask AI which apply
              </Button>
            </div>
          </Card>
          {aiOpen && ai && (
            <AiCard
              title={`The AI thinks ${Object.keys(ai).length} criteria apply (score ${a?.data?.aiScore ?? '—'})`}
              confidence={0.7}
              reason="Read from the record's purpose, data, people, volume and sources."
              acceptLabel="Tick these"
              onAccept={() => { setTicks((t) => Array.from(new Set([...t, ...Object.keys(ai)]))); setAiOpen(false); toast('Ticked — check each one, then save', 'info') }}
              onDismiss={() => setAiOpen(false)}
            >
              <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
                {Object.entries(ai).map(([k, v]: any) => (
                  <li key={k}>
                    <strong>{C.dpiaCriteria.find((c: any) => c.key === k)?.label || k}</strong> — {v}
                  </li>
                ))}
              </ul>
            </AiCard>
          )}
          <Checklists ticks={ticks} onToggle={(k, on) => setTicks((t) => (on ? [...t, k] : t.filter((x) => x !== k)))} suggested={suggested} ai={ai} />
        </div>
        <div className="stack" style={{ position: 'sticky', top: 12 }}>
          <ScoreCard ticks={ticks} config={F.config} version={F.version} />
          <Card title="Decision" compact>
            <div className="stack-sm">
              {r.decision === 'recommended' && (
                <RadioCards value={decl.chosen === true ? 'yes' : decl.chosen === false ? 'no' : ''} onChange={(v) => setDecl({ ...decl, chosen: v === 'yes' })} options={[{ value: 'yes', label: 'We will do a DPIA', hint: 'Sensible when the data is sensitive' }, { value: 'no', label: "We won't — and here's why", hint: 'Write a reason of at least 40 characters' }]} />
              )}
              {r.decision === 'required' && <Checkbox checked={decl.declined} onChange={(v) => setDecl({ ...decl, declined: v })} label="Decline anyway" hint="Only with a written reason of at least 40 characters." />}
              {r.decision === 'not_required' && <div className="small muted">No DPIA needed. Screen again if the processing changes.</div>}
              {needReason && (
                <Field label="Reason" required hint={`${decl.reason.trim().length} of 40 characters`}>
                  <TextArea value={decl.reason} onChange={(v) => setDecl({ ...decl, reason: v })} rows={3} />
                </Field>
              )}
              <Button variant="primary" block onClick={save} disabled={(needReason && decl.reason.trim().length < 40) || (r.decision === 'recommended' && decl.chosen === null)}>
                Save assessment
              </Button>
              {a?.data?.assessedAt && <div className="tiny muted">Last saved by {a.data.assessedBy}, {timeAgo(a.data.assessedAt)} · next review {a.data.nextReviewAt ? fmtDate(a.data.nextReviewAt) : '—'}</div>}
            </div>
          </Card>
        </div>
      </div>
    </div>
  )
}

function ProcessTab({ act, a }: { act: any; a: any }) {
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [advice, setAdvice] = useState<string | null>(null)
  const [followed, setFollowed] = useState(a?.data?.dpoAdvice?.followed !== false)
  if (!a?.data?.assessedAt) return <Callout tone="info">Save the DPIA needs assessment first.</Callout>
  const proc = a.data.process || {}
  const done = PROCESS_STEPS.filter((s) => ['done', 'na'].includes(proc[s.key]?.state)).length
  return (
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 3fr) minmax(280px, 2fr)', gap: 16, alignItems: 'start' }}>
      <Card title="The DPIA process — 11 steps" subtitle="GDPR Art. 35–36 and the EDPB guidance, in order.">
        <ProgressBar value={done} max={PROCESS_STEPS.length} label={<strong>{done} of 11 done</strong>} />
        <div className="stack-sm mt-16">
          {PROCESS_STEPS.map((s, i) => {
            const st = proc[s.key]?.state || 'todo'
            return (
              <div key={s.key} className="row-between" style={{ gap: 12, paddingBottom: 8, borderBottom: '1px solid var(--border)', alignItems: 'flex-start' }}>
                <div style={{ flex: 1 }}>
                  <div className="strong small">
                    {i + 1}. {s.label}
                  </div>
                  <div className="tiny muted">{s.help}</div>
                  {proc[s.key]?.note && <div className="tiny" style={{ marginTop: 2 }}>“{proc[s.key].note}”</div>}
                  {proc[s.key]?.by && <div className="tiny muted">{proc[s.key].by}, {timeAgo(proc[s.key].at)}</div>}
                </div>
                <div className="row" style={{ gap: 6 }}>
                  <TextInput value={notes[s.key] ?? ''} onChange={(v) => setNotes({ ...notes, [s.key]: v })} placeholder="Note" style={{ width: 140 }} />
                  <Select value={st} onChange={async (v) => { await runAction('dpia', 'setStep', { activityId: act.id, step: s.key, state: v, note: notes[s.key] || proc[s.key]?.note || '' }); toast(`Step ${i + 1}: ${v === 'done' ? 'done' : v === 'na' ? 'not needed' : 'to do'}`) }} options={[{ value: 'todo', label: 'To do' }, { value: 'done', label: 'Done' }, { value: 'na', label: 'Not needed' }]} allowEmpty={false} />
                </div>
              </div>
            )
          })}
        </div>
      </Card>
      <Card title="DPO advice" subtitle="The DPO must be asked (Art. 35(2)). Record the advice and whether it was followed.">
        <div className="stack-sm">
          {a.data.dpoAdvice && advice === null && (
            <Callout tone={a.data.dpoAdvice.followed ? 'success' : 'warning'} title={`${a.data.dpoAdvice.by}, ${fmtDate(a.data.dpoAdvice.at)} — ${a.data.dpoAdvice.followed ? 'followed' : 'not followed'}`}>
              {a.data.dpoAdvice.text}
            </Callout>
          )}
          <TextArea value={advice ?? (a.data.dpoAdvice ? '' : '')} onChange={setAdvice} rows={4} placeholder={a.data.dpoAdvice ? 'Update the advice…' : 'The DPO advises…'} />
          <Toggle checked={followed} onChange={setFollowed} label="The advice is followed" />
          <Button variant="primary" disabled={!advice || advice.trim().length < 10} onClick={async () => { await runAction('dpia', 'saveDpoAdvice', { activityId: act.id, advice, followed }); setAdvice(null); toast('DPO advice recorded') }}>
            Save advice
          </Button>
        </div>
      </Card>
    </div>
  )
}

function DocumentTab({ act }: { act: any }) {
  const { items } = useRecords('dpia.document', { activityId: act.id })
  const doc = items[0]
  const [edit, setEdit] = useState<Record<string, string>>({})
  const secs = doc?.data?.sections || {}
  const filled = DOC_SECTIONS.filter((s) => String(secs[s.key]?.body || '').trim()).length
  return (
    <div className="stack">
      <Card compact>
        <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
          <div className="row" style={{ gap: 10 }}>
            <FileText size={18} />
            <div>
              <div className="strong">DPIA document — {act.data.ref} {act.data.name}</div>
              <div className="small muted">Sections follow the EDPB DPIA template and GDPR Art. 35(7). {filled} of {DOC_SECTIONS.length} written.</div>
            </div>
            {doc && <StatusPill status={doc.data.status} />}
          </div>
          <div className="row" style={{ gap: 8 }}>
            <Button icon={Printer} onClick={() => window.print()}>
              Print
            </Button>
            <Button variant="primary" icon={CheckCircle2} disabled={!doc || doc.data.status === 'approved'} onClick={async () => { await runAction('dpia', 'approveDocument', { activityId: act.id }); toast('DPIA document approved') }}>
              {doc?.data?.status === 'approved' ? `Approved by ${doc.data.approvedBy}` : 'Approve document'}
            </Button>
          </div>
        </div>
      </Card>
      {DOC_SECTIONS.map((s) => {
        const sec = secs[s.key]
        const editing = s.key in edit
        return (
          <Card
            key={s.key}
            title={s.title}
            subtitle={s.help}
            actions={
              <div className="row" style={{ gap: 6 }}>
                {sec && <Badge tone={sec.origin === 'ai' ? 'ai' : sec.origin === 'ai_edited' ? 'info' : 'neutral'} size="sm">{sec.origin === 'ai' ? 'AI draft' : sec.origin === 'ai_edited' ? 'AI draft, edited' : `Written by ${sec.by}`}</Badge>}
                {!editing && (
                  <Button size="sm" icon={Pencil} onClick={() => setEdit({ ...edit, [s.key]: sec?.body || '' })}>
                    Edit
                  </Button>
                )}
                <Button size="sm" variant="ai" icon={Sparkles} onClick={async () => { await runAction('dpia', 'draftSection', { activityId: act.id, section: s.key }); toast('Section drafted with AI — check it', 'info') }}>
                  Draft with AI
                </Button>
              </div>
            }
          >
            {editing ? (
              <div className="stack-sm">
                <TextArea value={edit[s.key]} onChange={(v) => setEdit({ ...edit, [s.key]: v })} rows={10} mono />
                <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
                  <Button variant="ghost" onClick={() => { const n = { ...edit }; delete n[s.key]; setEdit(n) }}>
                    Cancel
                  </Button>
                  <Button variant="primary" onClick={async () => { await runAction('dpia', 'saveSection', { activityId: act.id, section: s.key, body: edit[s.key] }); const n = { ...edit }; delete n[s.key]; setEdit(n); toast('Section saved') }}>
                    Save section
                  </Button>
                </div>
              </div>
            ) : sec?.body ? (
              <Markdown text={sec.body} />
            ) : (
              <div className="small muted">Not written yet.</div>
            )}
          </Card>
        )
      })}
    </div>
  )
}

function RisksTab({ act }: { act: any }) {
  const { items: all } = useRecords('risk')
  const { items: flows } = useRecords('flow', { activityId: act.id })
  const { items: findings } = useRecords('finding', { entityId: act.id })
  const { name } = usePeopleMap()
  const flowIds = new Set(flows.map((f: any) => f.id))
  const fIds = new Set(findings.map((f: any) => f.id))
  const risks = all.filter((r: any) => r.data.sourceId === act.id || (r.data.sourceType === 'flow' && flowIds.has(r.data.sourceId)) || (r.data.sourceType === 'finding' && fIds.has(r.data.sourceId)))
  const proposed = risks.filter((r: any) => r.data.status === 'proposed')
  const others = risks.filter((r: any) => r.data.status !== 'proposed')
  const live = risks.filter((r: any) => !['rejected', 'closed'].includes(r.data.status))
  const grid = [5, 4, 3, 2, 1].map((L) => [1, 2, 3, 4, 5].map((I) => live.filter((r: any) => r.data.likelihood === L && r.data.impact === I).length))
  return (
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 3fr) minmax(280px, 2fr)', gap: 16, alignItems: 'start' }}>
      <div className="stack">
        <Card compact>
          <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
            <span className="small muted">Risks to people, on a 5×5 grid of likelihood × impact. AI suggestions stay “proposed” until a person accepts or rejects them — unreviewed ones block approval.</span>
            <Button variant="ai" icon={Sparkles} onClick={async () => { const r = await runAction('dpia', 'suggestRisks', { activityId: act.id }); toast(r.message, r.items.length ? 'success' : 'info') }}>
              Suggest risks with AI
            </Button>
          </div>
        </Card>
        {proposed.map((r: any) => (
          <AiCard
            key={r.id}
            title={`${r.data.title} — ${r.data.likelihood} × ${r.data.impact} = ${r.data.score}`}
            body={`${r.data.description}\n\n**Suggested treatment:** ${r.data.treatment}`}
            confidence={0.65}
            reason="Suggested from the record's data, people, vendors and flows."
            acceptLabel="Accept into the risk register"
            dismissLabel="Reject"
            onAccept={async () => { await runAction('dpia', 'reviewRisk', { id: r.id, decision: 'accept' }); toast('Risk accepted — it is now open in the register') }}
            onDismiss={async () => { await runAction('dpia', 'reviewRisk', { id: r.id, decision: 'reject' }); toast('Risk rejected', 'info') }}
          />
        ))}
        <Card title="Risks for this activity" padded={false}>
          <Table
            rows={others}
            empty="No risks recorded yet."
            columns={[
              { key: 'title', label: 'Risk', render: (r: any) => <div><div className="strong small">{r.data.title}</div><div className="tiny muted">{r.data.treatment}</div></div> },
              { key: 'score', label: 'Score', width: 90, render: (r: any) => <Badge tone={r.data.score >= 15 ? 'danger' : r.data.score >= 8 ? 'warning' : 'info'}>{r.data.likelihood}×{r.data.impact} = {r.data.score}</Badge>, sort: (r: any) => r.data.score },
              { key: 'status', label: 'Status', width: 110, render: (r: any) => <StatusPill status={r.data.status} size="sm" /> },
              { key: 'owner', label: 'Owner', width: 140, render: (r: any) => <span className="small">{name(r.data.ownerPersonId) || '—'}</span> },
              { key: 'origin', label: '', width: 70, render: (r: any) => (r.data.origin === 'ai' ? <Badge tone="ai" size="sm">AI</Badge> : null) },
            ]}
          />
        </Card>
      </div>
      <Card title="Risk grid" subtitle="Rows: likelihood 5 → 1 · columns: impact 1 → 5">
        <HeatMap rows={['5 Almost certain', '4 Likely', '3 Possible', '2 Unlikely', '1 Rare']} cols={['1', '2', '3', '4', '5']} values={grid} level={(v, ri, ci) => (v ? Math.min(5, Math.ceil(((5 - ri) * (ci + 1)) / 5)) : 0)} display={(v) => (v ? String(v) : '')} rowTitle="Likelihood" colTitle="Impact" />
      </Card>
    </div>
  )
}

function AssessmentPage() {
  const { activityId } = useParams()
  const p = useOrgPath()
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') || 'needs'
  const { rec: act, loading } = useRecord('activity', activityId)
  const { items } = useRecords('dpia.assessment', { activityId })
  const a = items[0]
  const { items: risks } = useRecords('risk', { sourceId: activityId, status: 'proposed' })
  if (loading && !act) return <LoadingBlock />
  if (!act) return <Page title="Activity not found" back={p('dpia')} />
  const needsDpia = a?.data && ((a.data.decision === 'required' && !a.data.declined) || (a.data.decision === 'recommended' && a.data.chosen))
  return (
    <Page
      title={`DPIA — ${act.data.ref} ${act.data.name}`}
      subtitle={act.data.purpose}
      badge={a?.data?.assessedAt ? <ScoreBadge score={a.data.score} /> : undefined}
      back={{ to: p('dpia'), label: 'DPIA assessments' }}
      actions={<Button to={p(`ropa/${act.id}?tab=evaluation`)}>Open the record</Button>}
    >
      <Tabs
        value={tab}
        onChange={(t) => setParams({ tab: t }, { replace: true })}
        tabs={[
          { key: 'needs', label: 'Needs assessment', badge: a?.data?.assessedAt && isStale(a.data, act.data) ? <Badge tone="danger" size="sm">out of date</Badge> : undefined },
          { key: 'process', label: 'DPIA process', badge: needsDpia ? <span className="tab-count">{PROCESS_STEPS.filter((s) => ['done', 'na'].includes(a.data.process?.[s.key]?.state)).length}/11</span> : undefined },
          { key: 'document', label: 'DPIA document' },
          { key: 'risks', label: 'Risks', badge: risks.length ? <Badge tone="ai" size="sm">{risks.length} to review</Badge> : undefined },
        ]}
      />
      <div className="mt-16">
        {tab === 'needs' && <NeedsTab act={act} a={a} />}
        {tab === 'process' && <ProcessTab act={act} a={a} />}
        {tab === 'document' && <DocumentTab act={act} />}
        {tab === 'risks' && <RisksTab act={act} />}
      </div>
    </Page>
  )
}

// ------------------------------------------------------------------ formula maker
function FormulaPage() {
  const F = useFormula()
  const p = useOrgPath()
  const [cfg, setCfg] = useState<Formula | null>(null)
  const [note, setNote] = useState('')
  const [ticks, setTicks] = useState<string[]>(['sensitive_data'])
  const c = cfg || F.config
  const dirty = !!cfg && JSON.stringify(cfg) !== JSON.stringify(F.config)
  useEffect(() => setCfg(null), [F.version])
  return (
    <Page title="DPIA formula" subtitle="How ticked boxes become a score and a decision. Each change is saved as a new version; assessments made under an older version show a notice." back={{ to: p('dpia'), label: 'DPIA assessments' }}>
      <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 16, alignItems: 'start' }}>
        <div className="stack">
          <Card title={`Version ${F.version}${dirty ? ' (edited)' : ''}`} subtitle="Scores and thresholds">
            <div className="stack-sm">
              {FORMULA_FIELDS.map((f) => (
                <div key={f.key} className="row-between" style={{ gap: 12, paddingBottom: 8, borderBottom: '1px solid var(--border)' }}>
                  <div>
                    <div className="strong small">{f.label}</div>
                    <div className="tiny muted">{f.help}</div>
                  </div>
                  {f.kind === 'bool' ? (
                    <Toggle checked={!!c[f.key]} onChange={(v) => setCfg({ ...c, [f.key]: v })} />
                  ) : (
                    <div style={{ width: f.kind === 'months' ? 150 : 96, flex: 'none' }}>
                      <NumberInput value={c[f.key] as number} onChange={(v) => setCfg({ ...c, [f.key]: v ?? 0 })} min={1} max={f.kind === 'months' ? 60 : 10} suffix={f.kind === 'months' ? 'months' : undefined} />
                    </div>
                  )}
                </div>
              ))}
              <Field label="What changed and why">
                <TextInput value={note} onChange={setNote} placeholder="e.g. One screening criterion now means a DPIA is required" />
              </Field>
              <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
                <Button variant="ghost" disabled={!dirty} onClick={() => setCfg(null)}>
                  Undo
                </Button>
                <Button variant="primary" disabled={!dirty} onClick={async () => { const r = await runAction('dpia', 'saveFormula', { config: c, note }); setNote(''); toast(`Saved as version ${r.data.version} — older assessments now show a notice`) }}>
                  Save as version {F.version + 1}
                </Button>
              </div>
            </div>
          </Card>
          <Card title="Versions" padded={false}>
            <Table
              rows={F.versions}
              empty="Only the built-in default so far (version 1)."
              columns={[
                { key: 'v', label: 'Version', width: 70, render: (r: any) => <span className="mono">v{r.data.version}</span> },
                { key: 'note', label: 'Note', render: (r: any) => <span className="small">{r.data.note || '—'}</span> },
                { key: 'by', label: 'By', width: 110, render: (r: any) => <span className="small">{r.data.createdBy}</span> },
                { key: 'at', label: 'When', width: 90, render: (r: any) => <span className="small muted">{timeAgo(r.createdAt)}</span> },
                { key: 'active', label: '', width: 110, render: (r: any) => (r.data.active ? <Badge tone="success">Active</Badge> : <Button size="sm" variant="ghost" onClick={async () => { await runAction('dpia', 'activateFormula', { id: r.id }); toast(`Version ${r.data.version} is active again`) }}>Make active</Button>) },
              ]}
            />
          </Card>
        </div>
        <div className="stack" style={{ position: 'sticky', top: 12 }}>
          <ScoreCard ticks={ticks} config={c} version={F.version} />
          <Card title="Try it" subtitle="Tick boxes to test the formula as edited." compact>
            <Checklists compact ticks={ticks} onToggle={(k, on) => setTicks((t) => (on ? [...t, k] : t.filter((x) => x !== k)))} />
          </Card>
        </div>
      </div>
    </Page>
  )
}

// ------------------------------------------------------------------ AI systems
const EMPTY_AI = { name: '', vendor: '', purpose: '', useCase: 'recommendation', medicalDevice: 'unsure', modelType: '', trainingData: '', usersInEu: true, interactsWithPeople: false, profilesPeople: true, humanOversight: '', activityIds: [] as string[] }

function AiEditor({ sys, onClose }: { sys: any; onClose: () => void }) {
  const [f, setF] = useState<any>({ ...EMPTY_AI, ...(sys?.data || {}) })
  const { items: acts } = useRecords('activity')
  const c = classifyAi(f)
  const set = (k: string, v: any) => setF({ ...f, [k]: v })
  return (
    <Modal
      open
      onClose={onClose}
      width={760}
      title={sys ? `Edit ${sys.data.name}` : 'Add an AI system'}
      subtitle="Describe what it does. The EU AI Act class is decided by rules from the use case — AI only explains it."
      icon={Bot}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!f.name.trim()} onClick={async () => { await runAction('dpia', 'saveAiSystem', { ...f, id: sys?.id }); toast(`Saved — classed as ${AI_CLASS_LABEL[c.cls].toLowerCase()}`); onClose() }}>
            Save
          </Button>
        </>
      }
    >
      <div className="stack">
        <FormRow cols={2}>
          <Field label="Name" required>
            <TextInput value={f.name} onChange={(v) => set('name', v)} />
          </Field>
          <Field label="Vendor or builder">
            <TextInput value={f.vendor} onChange={(v) => set('vendor', v)} />
          </Field>
        </FormRow>
        <Field label="What it does">
          <TextArea value={f.purpose} onChange={(v) => set('purpose', v)} rows={2} />
        </Field>
        <FormRow cols={2}>
          <Field label="Use case" hint="This decides the class">
            <Select value={f.useCase} onChange={(v) => set('useCase', v)} options={AI_USE_CASES.map((u) => ({ value: u.value, label: u.label }))} allowEmpty={false} />
          </Field>
          {f.useCase === 'medical' ? (
            <Field label="Is it a medical device (EU MDR)?">
              <Select value={f.medicalDevice} onChange={(v) => set('medicalDevice', v)} options={[{ value: 'yes', label: 'Yes — CE-marked or will be' }, { value: 'no', label: 'No — confirmed' }, { value: 'unsure', label: 'Not sure yet' }]} allowEmpty={false} />
            </Field>
          ) : (
            <Field label="Model type">
              <TextInput value={f.modelType} onChange={(v) => set('modelType', v)} />
            </Field>
          )}
        </FormRow>
        <Field label="Training data">
          <TextInput value={f.trainingData} onChange={(v) => set('trainingData', v)} />
        </Field>
        <Field label="Human oversight" hint="Who checks the output, and can they overrule it?">
          <TextArea value={f.humanOversight} onChange={(v) => set('humanOversight', v)} rows={2} />
        </Field>
        <div className="row-wrap" style={{ gap: 20 }}>
          <Toggle checked={f.usersInEu} onChange={(v) => set('usersInEu', v)} label="Used in the EU (or its output is)" />
          <Toggle checked={f.interactsWithPeople} onChange={(v) => set('interactsWithPeople', v)} label="People see or talk to it directly" />
          <Toggle checked={f.profilesPeople} onChange={(v) => set('profilesPeople', v)} label="Profiles people" />
        </div>
        <Field label="Processing activities">
          <MultiSelect value={f.activityIds} onChange={(v) => set('activityIds', v)} options={acts.map((a: any) => ({ value: a.id, label: `${a.data.ref} ${a.data.name}` }))} />
        </Field>
        <Callout tone={(AI_CLASS_TONE[c.cls] as any) || 'info'} title={`The rules say: ${AI_CLASS_LABEL[c.cls]}${c.certainty === 'likely' ? ' (likely)' : ''}`}>
          <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
            {c.reasons.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
        </Callout>
      </div>
    </Modal>
  )
}

function AiSystemsPage() {
  const { items, loading } = useRecords('dpia.ai_system')
  const { items: acts } = useRecords('activity')
  const p = useOrgPath()
  const [edit, setEdit] = useState<any>(undefined)
  const [open, setOpen] = useState<any>(null)
  const cur = open ? items.find((x: any) => x.id === open.id) || open : null
  const count = (c: string) => items.filter((x: any) => x.data.aiActClass === c).length
  return (
    <Page
      title="AI systems"
      subtitle="Every AI system or model in use, classified under the EU AI Act: prohibited, Annex III high-risk, transparency duties or minimal risk. The rules decide; AI only explains."
      back={{ to: p('dpia'), label: 'DPIA assessments' }}
      actions={
        <Button variant="primary" icon={Plus} onClick={() => setEdit(null)}>
          Add AI system
        </Button>
      }
    >
      <Grid cols={4}>
        <Stat label="AI systems" value={items.length} icon={Bot} />
        <Stat label="High-risk" value={count('high_risk')} tone="warning" icon={ShieldAlert} hint="Annex III duties from 2 Dec 2027" />
        <Stat label="Transparency duties" value={count('transparency')} tone="info" />
        <Stat label="Prohibited" value={count('prohibited')} tone={count('prohibited') ? 'danger' : 'success'} />
      </Grid>
      <Card padded={false} className="mt-16">
        {loading && !items.length ? (
          <LoadingBlock />
        ) : (
          <Table
            rows={items}
            onRowClick={setOpen}
            empty={<EmptyState icon={Bot} title="No AI systems recorded" text="Add every model or AI feature you use or build, including vendor AI features." />}
            columns={[
              { key: 'name', label: 'System', render: (r: any) => <div><div className="strong">{r.data.name}</div><div className="small muted">{r.data.vendor}</div></div> },
              { key: 'useCase', label: 'Use case', render: (r: any) => <span className="small">{AI_USE_CASES.find((u) => u.value === r.data.useCase)?.label || r.data.useCase}</span> },
              { key: 'class', label: 'EU AI Act', width: 230, render: (r: any) => <Badge tone={AI_CLASS_TONE[r.data.aiActClass]}>{AI_CLASS_LABEL[r.data.aiActClass]}{r.data.aiActCertainty === 'likely' ? ' — likely' : ''}</Badge>, sort: (r: any) => r.data.aiActClass },
              { key: 'from', label: 'Duties from', width: 110, render: (r: any) => <span className="small">{r.data.aiActAppliesFrom ? fmtDate(r.data.aiActAppliesFrom) : '—'}</span> },
              { key: 'acts', label: 'Activities', width: 140, render: (r: any) => <span className="small mono">{(r.data.activityIds || []).map((id: string) => acts.find((a: any) => a.id === id)?.data?.ref).filter(Boolean).join(', ') || '—'}</span> },
            ]}
          />
        )}
      </Card>
      {cur && (
        <Drawer open={!!cur} onClose={() => setOpen(null)} title={cur.data.name} subtitle={cur.data.vendor} width={600}>
          <div className="stack">
            <div className="row-wrap" style={{ gap: 8 }}>
              <Badge tone={AI_CLASS_TONE[cur.data.aiActClass]}>{AI_CLASS_LABEL[cur.data.aiActClass]}{cur.data.aiActCertainty === 'likely' ? ' — likely' : ''}</Badge>
              {cur.data.aiActAppliesFrom && <Badge tone="neutral">Duties from {fmtDate(cur.data.aiActAppliesFrom)}</Badge>}
            </div>
            <KeyValue cols={1} items={[{ label: 'What it does', value: cur.data.purpose }, { label: 'Model', value: cur.data.modelType }, { label: 'Training data', value: cur.data.trainingData }, { label: 'Human oversight', value: cur.data.humanOversight }, { label: 'Note', value: cur.data.note }]} />
            <Card title="Why this class (rules)" compact>
              <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
                {(cur.data.aiActReasons || []).map((r: string, i: number) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            </Card>
            <Card title="What it means" compact>
              <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
                {(cur.data.aiActObligations || []).map((r: string, i: number) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            </Card>
            {cur.data.aiExplanation ? <AiCard title="Plain-language explanation" body={cur.data.aiExplanation} reason="Explains the rule-based class; it cannot change it." /> : null}
            <div className="row" style={{ gap: 8 }}>
              <Button variant="ai" icon={Sparkles} onClick={async () => { await runAction('dpia', 'explainAiSystem', { id: cur.id }); toast('Explanation ready', 'info') }}>
                {cur.data.aiExplanation ? 'Explain again' : 'Explain with AI'}
              </Button>
              <Button icon={Pencil} onClick={() => setEdit(cur)}>
                Edit
              </Button>
              <div className="grow" />
              <ConfirmButton icon={Trash2} variant="ghost" title="Remove this AI system?" confirm="It is removed from the inventory." confirmLabel="Remove" onConfirm={async () => { await runAction('dpia', 'deleteAiSystem', { id: cur.id }); setOpen(null); toast('Removed') }}>
                Remove
              </ConfirmButton>
            </div>
          </div>
        </Drawer>
      )}
      {edit !== undefined && <AiEditor sys={edit} onClose={() => setEdit(undefined)} />}
    </Page>
  )
}

export const module: WebModule = {
  id: 'dpia',
  nav: [
    { label: 'DPIAs', path: 'dpia', group: 'phase2', icon: ClipboardCheck, order: 40 },
    { label: 'AI systems', path: 'dpia/ai-systems', group: 'phase2', icon: Bot, order: 41 },
  ],
  routes: [
    { path: 'dpia', element: <DpiaList /> },
    { path: 'dpia/formula', element: <FormulaPage /> },
    { path: 'dpia/ai-systems', element: <AiSystemsPage /> },
    { path: 'dpia/:activityId', element: <AssessmentPage /> },
  ],
}
