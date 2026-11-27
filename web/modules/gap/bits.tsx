// Small shared pieces for the gap pages: data hook, maturity meter, score boxes, law badges, CSV download.
import { useMemo } from 'react'
import { useCatalog, useRecord, useRecords } from '../../api'
import { Badge, StatusPill } from '../../ui'
import { buildView, CONTROL_STATUS_LABELS, maturityLabel, REQ_STATUS_LABELS, STATUS_TONES } from './logic'
import type { ControlStatus, GapAssessment, GapExclusion, GapResult, GapSnapshot, GapView, ReqStatus } from './logic'

export function useGapData(assessmentId: string | undefined) {
  const catalog = useCatalog()
  const { rec: assessment, loading } = useRecord<GapAssessment>('gap.assessment', assessmentId)
  const { items: results, loading: rLoading } = useRecords<GapResult>('gap.result', assessmentId ? { assessmentId } : null)
  const { items: exclusions, loading: eLoading } = useRecords<GapExclusion>('gap.exclusion', assessmentId ? { assessmentId } : null)
  const { items: snapshots } = useRecords<GapSnapshot>('gap.snapshot', assessmentId ? { assessmentId } : null)
  const ready = !!assessment && catalog.ready && !rLoading && !eLoading
  const view: GapView | null = useMemo(
    () => (ready && assessment ? buildView(catalog, assessment.data, results, exclusions, new Date()) : null),
    [ready, assessment, catalog, results, exclusions],
  )
  return { catalog, assessment, results, exclusions, snapshots, view, loading: loading || !ready }
}

const METER = ['#dc2626', '#dc2626', '#d97706', '#65a30d', '#16a34a', '#15803d']

export function MaturityMeter({ value, showLabel }: { value: number | null | undefined; showLabel?: boolean }) {
  if (value === null || value === undefined) return <span className="muted small">—</span>
  const v = Math.max(0, Math.min(5, Math.round(value)))
  const color = METER[v]
  return (
    <span title={`Maturity ${value} of 5 — ${maturityLabel(value)}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 3, whiteSpace: 'nowrap' }}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} style={{ width: 9, height: 9, borderRadius: 2.5, background: i <= v ? color : 'var(--border)' }} />
      ))}
      <span className="small strong" style={{ marginLeft: 5 }}>
        {Number.isInteger(value) ? value : value.toFixed(1)}
      </span>
      {showLabel && <span className="small muted">{maturityLabel(value)}</span>}
    </span>
  )
}

export function ScoreBoxes({ design, operating, maturity, compare }: { design: number | null | undefined; operating: number | null | undefined; maturity: number | null | undefined; compare?: { designScore: number; operatingScore: number; maturity: number } | null }) {
  const box = (label: string, v: number | null | undefined, hint: string, was?: number) => (
    <div style={{ flex: 1, minWidth: 120, border: '1px solid var(--border)', borderRadius: 8, padding: '10px 12px', background: 'var(--surface)' }}>
      <div className="tiny muted" style={{ textTransform: 'uppercase', letterSpacing: 0.4, fontWeight: 600 }}>
        {label}
      </div>
      <div style={{ fontSize: 22, fontWeight: 700, lineHeight: 1.2, marginTop: 2 }}>
        {v ?? '—'}
        <span className="small muted" style={{ fontWeight: 500 }}>
          {' '}
          / 5
        </span>
        {was !== undefined && was !== v && (
          <span className="tiny muted" style={{ marginLeft: 6, fontWeight: 500 }}>
            AI said {was}
          </span>
        )}
      </div>
      <div className="tiny muted">{hint}</div>
    </div>
  )
  return (
    <div className="row-wrap" style={{ gap: 10, alignItems: 'stretch' }}>
      {box('Design', design, 'Is it set up the right way?', compare?.designScore)}
      {box('Operating', operating, 'Does it work in practice?', compare?.operatingScore)}
      {box('Maturity', maturity, maturityLabel(maturity), compare?.maturity)}
    </div>
  )
}

export function ControlStatusPill({ status }: { status: ControlStatus }) {
  return <StatusPill status={status} label={CONTROL_STATUS_LABELS[status]} tone={STATUS_TONES[status] as any} size="sm" />
}

export function ReqStatusPill({ status }: { status: ReqStatus }) {
  return <StatusPill status={status} label={REQ_STATUS_LABELS[status]} tone={STATUS_TONES[status] as any} size="sm" />
}

const FW_TONES: Record<string, string> = { gdpr: 'info', uk_gdpr: 'info', dpdp: 'warning', iso27001: 'success', iso27701: 'success', soc2: 'primary', cert_in: 'danger', rbi: 'danger', spdi: 'neutral', eu_ai_act: 'ai', iso42001: 'ai' }

export function FwBadge({ id, label, count }: { id: string; label: string; count?: number }) {
  return (
    <Badge tone={(FW_TONES[id] || 'neutral') as any} size="sm">
      {label}
      {count !== undefined ? ` · ${count}` : ''}
    </Badge>
  )
}

export function PriorityBadge({ p }: { p: string }) {
  return (
    <Badge tone={p === 'high' ? 'danger' : p === 'medium' ? 'warning' : 'neutral'} size="sm">
      {p === 'high' ? 'High' : p === 'medium' ? 'Medium' : 'Low'}
    </Badge>
  )
}

export function VerdictBadge({ v }: { v: string }) {
  const tone = v === 'acceptable' ? 'success' : v === 'weak' ? 'warning' : 'danger'
  const label = v === 'acceptable' ? 'Acceptable' : v === 'weak' ? 'Weak' : 'Reject'
  return (
    <Badge tone={tone} size="sm">
      AI: {label}
    </Badge>
  )
}

export function fmtShortDate(iso?: string | null) {
  if (!iso) return '—'
  const d = new Date(iso.length === 10 ? iso + 'T00:00:00' : iso)
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function daysLeft(iso: string) {
  return Math.ceil((new Date(iso + 'T00:00:00').getTime() - Date.now()) / 86400000)
}

/** Heat-map level for maturity (high maturity = green, low = red, -1/-2 = grey). */
export function heatLevel(v: number) {
  if (v < 0) return 0
  return Math.max(1, Math.min(5, 6 - Math.round(v)))
}

export function downloadCsv(filename: string, rows: Array<Array<string | number | null | undefined>>) {
  const esc = (v: any) => {
    const s = v === null || v === undefined ? '' : String(v)
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const text = '﻿' + rows.map((r) => r.map(esc).join(',')).join('\n')
  const blob = new Blob([text], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
