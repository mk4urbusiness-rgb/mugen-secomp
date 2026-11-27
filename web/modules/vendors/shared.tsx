// Small shared pieces for the vendors pages.
import type { ReactNode } from 'react'
import { useRecords } from '../../api'
import { Badge, StatusPill } from '../../ui'
import type { Spine } from './rules'
import { DAY_MS } from './rules'

export const DPA_INFO: Record<string, [string, string]> = {
  none: ['No DPA', 'danger'],
  requested: ['Requested', 'info'],
  in_review: ['In review', 'ai'],
  signed: ['Signed', 'success'],
  not_required: ['Not needed', 'neutral'],
}

export const ASSESS_INFO: Record<string, [string, string]> = {
  draft: ['Draft', 'neutral'],
  sent: ['Sent — not opened', 'info'],
  in_progress: ['Vendor answering', 'primary'],
  submitted: ['Answered — to review', 'ai'],
  reviewed: ['Reviewed', 'success'],
}

export const DECISION_INFO: Record<string, [string, string]> = {
  approved: ['Approved', 'success'],
  remediation: ['Remediation', 'warning'],
  offboarding: ['Offboarding', 'danger'],
}

export const RISK_INFO: Record<string, [string, string]> = {
  low: ['Low', 'success'],
  medium: ['Medium', 'warning'],
  high: ['High', 'danger'],
}

export function TierBadge({ tier, size }: { tier: string | null | undefined; size?: 'sm' | 'md' }) {
  if (!tier) return <Badge size={size}>No tier</Badge>
  const tone = tier === '1' ? 'danger' : tier === '2' ? 'warning' : 'info'
  return (
    <Badge tone={tone} size={size}>
      Tier {tier}
    </Badge>
  )
}

export function DpaPill({ status }: { status: string | null | undefined }) {
  const [label, tone] = DPA_INFO[status || 'none'] || DPA_INFO.none
  return <StatusPill status={status || 'none'} label={label} tone={tone as any} />
}

export function AssessmentPill({ status }: { status: string | null | undefined }) {
  if (!status) return null
  const [label, tone] = ASSESS_INFO[status] || [status, 'neutral']
  return <StatusPill status={status} label={label} tone={tone as any} />
}

export function DecisionPill({ decision }: { decision: string | null | undefined }) {
  if (!decision) return <span className="muted small">No decision yet</span>
  const [label, tone] = DECISION_INFO[decision] || [decision, 'neutral']
  return <StatusPill status={decision} label={label} tone={tone as any} />
}

export function RiskPill({ level }: { level: string | null | undefined }) {
  if (!level) return <span className="muted small">Not set</span>
  const [label, tone] = RISK_INFO[level] || [level, 'neutral']
  return <StatusPill status={level} label={label} tone={tone as any} />
}

/** "in 12 days" / "3 days ago" / "today" */
export function relDays(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = Math.round((new Date(iso).getTime() - Date.now()) / DAY_MS)
  if (d === 0) return 'today'
  if (d === 1) return 'tomorrow'
  if (d === -1) return 'yesterday'
  return d > 0 ? `in ${d} days` : `${-d} days ago`
}

export function dueTone(iso: string | null | undefined, soonDays = 30): 'danger' | 'warning' | 'neutral' {
  if (!iso) return 'neutral'
  const d = (new Date(iso).getTime() - Date.now()) / DAY_MS
  return d < 0 ? 'danger' : d <= soonDays ? 'warning' : 'neutral'
}

/** Activities, flows and systems — what the tier rules look at. */
export function useSpine(): { spine: Spine; loading: boolean } {
  const a = useRecords('activity')
  const f = useRecords('flow')
  const s = useRecords('system')
  return { spine: { activities: a.items, flows: f.items, systems: s.items }, loading: a.loading || f.loading || s.loading }
}

const CSS = `.vx-split{display:grid;grid-template-columns:minmax(0,2fr) minmax(280px,1fr);gap:16px;align-items:start}
.vx-split.vx-split-l{grid-template-columns:minmax(280px,1fr) minmax(0,2fr)}
@media (max-width:1050px){.vx-split,.vx-split.vx-split-l{grid-template-columns:minmax(0,1fr)}}
.vx-rule{display:flex;gap:10px;align-items:flex-start;padding:9px 0;border-bottom:1px solid var(--border,#e5e7eb)}
.vx-rule:last-child{border-bottom:0}
.vx-rule-icon{flex:none;margin-top:1px}
.vx-q{padding:14px 0;border-bottom:1px solid var(--border,#e5e7eb)}
.vx-q:last-child{border-bottom:0}
.vx-q-num{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:50%;background:var(--accent-50,#eef2ff);color:var(--accent,#4f46e5);font-size:12px;font-weight:600;margin-right:8px;flex:none}
.vx-scroll{max-height:520px;overflow:auto;padding-right:6px}
.vx-doc{border:1px solid var(--border,#e5e7eb);border-radius:8px;padding:12px 14px;background:var(--surface,#fff)}
.vx-row-sel{outline:2px solid var(--accent,#4f46e5);outline-offset:-2px;background:var(--accent-50,#eef2ff)}
.vx-flow{display:block;width:100%;text-align:left;border:1px solid var(--border,#e5e7eb);border-radius:8px;padding:10px 12px;background:var(--surface,#fff);cursor:pointer;margin-bottom:8px;font:inherit;color:inherit}
.vx-flow:hover{border-color:var(--accent,#4f46e5)}
.vx-flow.is-active{border-color:var(--accent,#4f46e5);box-shadow:0 0 0 2px var(--accent-50,#eef2ff)}
.vx-quote{border-left:3px solid var(--border,#e5e7eb);padding:2px 0 2px 10px;color:var(--muted,#6b7280);font-style:italic}
.vx-redline{border-left:3px solid var(--warning,#d97706);padding:4px 0 4px 10px;background:var(--warning-bg,#fffbeb);border-radius:0 6px 6px 0}`

export function VxStyles() {
  return <style>{CSS}</style>
}

export function Split({ children, narrowFirst }: { children: ReactNode; narrowFirst?: boolean }) {
  return (
    <>
      <VxStyles />
      <div className={narrowFirst ? 'vx-split vx-split-l' : 'vx-split'}>{children}</div>
    </>
  )
}

/** Download text as a file (CSV / Markdown exports). */
export function downloadText(filename: string, text: string, type = 'text/plain') {
  const blob = new Blob([text], { type: `${type};charset=utf-8` })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function csvCell(v: any): string {
  const s = v === null || v === undefined ? '' : String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
