// Shared web helpers for the ropa, flows and dpia modules: a live action hook, CSV download, the questionnaire.
import { Check, HelpCircle, Sparkles } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { onMutate, useOrg } from '../../api'
import { Badge, Button, Card, Checkbox, cx, Field, MultiSelect, ProgressBar, Select, StatusPill, Tag, TextArea, TextInput, toast } from '../../ui'
import { answersPatch, progressOf, questionValue, SECTION_LABEL, SECTION_ORDER, signatureState, STATUS_LABEL } from './logic'
import type { Question } from './logic'

/**
 * POST an action and keep the result fresh: refetches after any change in the app.
 * Uses fetch directly (no change event), so it never loops.
 */
export function useLiveAction<T = any>(module: string, action: string, body: any, opts: { link?: string; skip?: boolean } = {}) {
  const { orgId } = useOrg()
  const key = JSON.stringify(body ?? {})
  const url = opts.skip ? null : opts.link ? `/api/links/${opts.link}/actions/${module}/${action}` : orgId ? `/api/orgs/${orgId}/actions/${module}/${action}` : null
  const [state, setState] = useState<{ data: T | null; loading: boolean; error: string | null }>({ data: null, loading: !!url, error: null })
  const seq = useRef(0)
  const load = useCallback(async () => {
    if (!url) return
    const n = ++seq.current
    try {
      const res = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: key })
      const data = await res.json().catch(() => null)
      if (n !== seq.current) return
      if (res.ok) setState({ data, loading: false, error: null })
      else setState((s) => ({ ...s, loading: false, error: data?.error || `Request failed (${res.status})` }))
    } catch {
      if (n === seq.current) setState((s) => ({ ...s, loading: false, error: 'Cannot reach the server' }))
    }
  }, [url, key])
  useEffect(() => {
    setState((s) => ({ ...s, loading: true }))
    load()
  }, [load])
  useEffect(() => onMutate(() => load()), [load])
  return { data: state.data, loading: state.loading && !state.data, error: state.error, reload: load }
}

/** Label of a lawful basis: the catalog list first, then the ROPA question's own options (e.g. "not applicable"). */
export function basisLabel(catalog: any, key: string | null | undefined): string {
  if (!key) return ''
  const hit = (catalog.lawfulBases || []).find((x: any) => x.key === key)
  if (hit) return hit.label
  for (const q of catalog.ropaQuestions || []) {
    const o = (q.options || []).find((x: any) => x.value === key)
    if (o && /lawful_basis/.test(q.key)) return o.label
  }
  return String(key).replace(/_/g, ' ')
}

export function downloadCsv(filename: string, csv: string) {
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export function ActivityStatus({ act }: { act: any }) {
  if (!act) return null
  const sig = signatureState(act)
  if (sig === 'signed_then_edited') return <StatusPill status="needs_update" label="Signed, then edited" />
  return <StatusPill status={act.status} label={STATUS_LABEL[act.status] || act.status} />
}

export function refName(a: any) {
  return a ? `${a.ref ? a.ref + ' ' : ''}${a.name || ''}` : ''
}

export function ScoreBadge({ score }: { score: number | null | undefined }) {
  if (score === null || score === undefined) return <span className="muted small">—</span>
  const tone = score >= 5 ? 'danger' : score >= 3 ? 'warning' : score >= 2 ? 'info' : 'success'
  return (
    <Badge tone={tone} title={`DPIA score ${score}`}>
      {score}
    </Badge>
  )
}

// ------------------------------------------------------------------ the questionnaire
const YES_NO = [
  { value: 'yes', label: 'Yes' },
  { value: 'no', label: 'No' },
]

function initValues(act: any, questions: Question[]) {
  const v: Record<string, any> = {}
  for (const q of questions) v[q.key] = questionValue(act, q) ?? (q.type === 'multi' ? [] : q.type === 'boolean' ? null : '')
  return v
}

function CountryPicker({ value, onChange, options, disabled }: { value: string[]; onChange: (v: string[]) => void; options: Array<{ value: string; label: string }>; disabled?: boolean }) {
  const cur = Array.isArray(value) ? value : []
  return (
    <div className="stack-sm">
      <div className="row-wrap" style={{ gap: 6 }}>
        {cur.length ? cur.map((c) => <Tag key={c} onRemove={disabled ? undefined : () => onChange(cur.filter((x) => x !== c))}>{options.find((o) => o.value === c)?.label || c}</Tag>) : <span className="muted small">No countries yet</span>}
      </div>
      {!disabled && <Select value="" onChange={(v) => v && onChange(Array.from(new Set([...cur, v])))} options={options.filter((o) => !cur.includes(o.value))} placeholder="Add a country…" />}
    </div>
  )
}

/**
 * The ROPA questionnaire in 7 sections, with "I don't know" and "X of Y answered".
 * onSave(values, unknown) persists; `drafted` (AI) values can be merged in by the parent.
 */
export function Questionnaire({ act, questions, onSave, readOnly, footer, drafted, onDraftApplied }: { act: any; questions: Question[]; onSave: (values: Record<string, any>, unknown: string[]) => Promise<any>; readOnly?: boolean; footer?: (state: { dirty: boolean; complete: boolean; save: () => Promise<any> }) => ReactNode; drafted?: Record<string, any> | null; onDraftApplied?: () => void }) {
  const [values, setValues] = useState<Record<string, any>>(() => initValues(act, questions))
  const [unknown, setUnknown] = useState<string[]>(() => (Array.isArray(act?.unknownKeys) ? act.unknownKeys : []))
  const [aiKeys, setAiKeys] = useState<string[]>([])
  const [dirty, setDirty] = useState(false)
  const stamp = `${act?.ref}|${questions.length}|${act?.status}`
  const lastStamp = useRef(stamp)
  // Re-initialise when the record is reloaded from outside and there are no local edits.
  useEffect(() => {
    if (!dirty || lastStamp.current !== stamp) {
      setValues(initValues(act, questions))
      setUnknown(Array.isArray(act?.unknownKeys) ? act.unknownKeys : [])
      lastStamp.current = stamp
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [act, questions.length])
  useEffect(() => {
    if (!drafted) return
    const keys: string[] = []
    setValues((v) => {
      const n = { ...v }
      for (const [k, val] of Object.entries(drafted)) {
        const q = questions.find((x) => x.key === k)
        if (!q) continue
        const empty = q.type === 'multi' ? !(n[k] || []).length : q.type === 'boolean' ? n[k] === null || n[k] === undefined : !String(n[k] ?? '').trim()
        if (empty) {
          n[k] = val
          keys.push(k)
        }
      }
      return n
    })
    setAiKeys((a) => Array.from(new Set([...a, ...keys])))
    setDirty(true)
    onDraftApplied?.()
    toast(`AI draft applied to empty answers — check them, then save`, 'info')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drafted])

  const merged = useMemo(() => ({ ...act, ...answersPatch(act, questions, values, unknown) }), [act, questions, values, unknown])
  const prog = progressOf(merged, questions)
  const set = (k: string, v: any) => {
    setValues((s) => ({ ...s, [k]: v }))
    if (unknown.includes(k)) setUnknown((u) => u.filter((x) => x !== k))
    setDirty(true)
  }
  const toggleUnknown = (k: string, on: boolean) => {
    setUnknown((u) => (on ? Array.from(new Set([...u, k])) : u.filter((x) => x !== k)))
    setDirty(true)
  }
  const save = async () => {
    const changed: Record<string, any> = {}
    for (const q of questions) changed[q.key] = values[q.key]
    await onSave(changed, unknown)
    setDirty(false)
    setAiKeys([])
  }

  const renderControl = (q: Question) => {
    const v = values[q.key]
    const dis = readOnly || unknown.includes(q.key)
    if (q.key === 'destination_countries') return <CountryPicker value={v || []} onChange={(x) => set(q.key, x)} options={q.options || []} disabled={dis} />
    switch (q.type) {
      case 'textarea':
        return <TextArea value={v || ''} onChange={(x) => set(q.key, x)} rows={3} disabled={dis} />
      case 'single':
        return <Select value={v || ''} onChange={(x) => set(q.key, x)} options={q.options || []} disabled={dis} />
      case 'multi':
        return <MultiSelect value={v || []} onChange={(x) => set(q.key, x)} options={q.options || []} disabled={dis} />
      case 'boolean':
        return <Select value={v === true ? 'yes' : v === false ? 'no' : ''} onChange={(x) => set(q.key, x === 'yes' ? true : x === 'no' ? false : null)} options={YES_NO} disabled={dis} />
      default:
        return <TextInput value={v || ''} onChange={(x) => set(q.key, x)} disabled={dis} />
    }
  }

  return (
    <div className="stack">
      <Card compact>
        <div className="row-between" style={{ gap: 16, flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 260px' }}>
            <ProgressBar value={prog.answered} max={prog.total} label={<strong>{prog.answered} of {prog.total} answered</strong>} />
          </div>
          <div className="row-wrap" style={{ gap: 8 }}>
            {prog.requiredMissing.length ? <Badge tone="warning">{prog.requiredMissing.length} required still empty</Badge> : <Badge tone="success" icon={Check}>All required answered</Badge>}
            {prog.unknown.length > 0 && <Badge tone="neutral" icon={HelpCircle}>{prog.unknown.length} “I don’t know”</Badge>}
            {dirty && <Badge tone="info">Unsaved changes</Badge>}
          </div>
        </div>
      </Card>
      {SECTION_ORDER.map((sec, si) => {
        const qsIn = questions.filter((q) => q.section === sec)
        if (!qsIn.length) return null
        const done = qsIn.filter((q) => {
          const p = progressOf(merged, [q])
          return p.answered === 1
        }).length
        return (
          <Card key={sec} title={`${si + 1}. ${SECTION_LABEL[sec] || sec}`} subtitle={`${done} of ${qsIn.length} answered`}>
            <div className="stack">
              {qsIn.map((q) => {
                const isUnknown = unknown.includes(q.key)
                return (
                  <div key={q.key} className={cx('q-row')} style={{ paddingBottom: 12, borderBottom: '1px solid var(--border)' }}>
                    <Field
                      label={
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          {q.text}
                          {aiKeys.includes(q.key) && (
                            <Badge tone="ai" size="sm" icon={Sparkles}>
                              AI draft
                            </Badge>
                          )}
                        </span>
                      }
                      required={q.required}
                      hint={q.help}
                    >
                      {isUnknown ? <div className="muted small" style={{ padding: '6px 0' }}>Marked “I don’t know” — the privacy team will follow up.{q.key === 'record_type' ? ' Until someone confirms, the stricter controller rules apply.' : ''}</div> : renderControl(q)}
                    </Field>
                    {!readOnly && q.key !== 'name' && (
                      <div style={{ marginTop: 4 }}>
                        <Checkbox checked={isUnknown} onChange={(on) => toggleUnknown(q.key, on)} label={<span className="small muted">I don’t know</span>} />
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </Card>
        )
      })}
      {!readOnly && (
        <div className="q-savebar" style={{ position: 'sticky', bottom: 0, zIndex: 5, background: 'var(--bg)', padding: '10px 0', borderTop: '1px solid var(--border)' }}>
          <div className="row-between" style={{ gap: 12, flexWrap: 'wrap' }}>
            <span className="small muted">
              {prog.answered} of {prog.total} answered{prog.requiredMissing.length ? ` · ${prog.requiredMissing.length} required still empty` : ''}
            </span>
            <div className="row-wrap" style={{ gap: 8 }}>
              {footer ? footer({ dirty, complete: prog.complete, save }) : (
                <Button variant="primary" onClick={async () => { await save(); toast('Answers saved') }} disabled={!dirty}>
                  Save answers
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
