// Shared bits for the governance pages.
import type { CSSProperties } from 'react'

export const RACI_META: Record<string, { label: string; text: string; style: CSSProperties }> = {
  R: { label: 'Responsible', text: 'Does the work', style: { background: 'var(--info-bg)', color: 'var(--info)', borderColor: 'var(--info-border)' } },
  A: { label: 'Accountable', text: 'Owns the outcome — one per task', style: { background: 'var(--accent-100)', color: 'var(--accent-700)', borderColor: 'var(--accent-200)' } },
  C: { label: 'Consulted', text: 'Asked before decisions', style: { background: 'var(--warning-bg)', color: '#92400e', borderColor: 'var(--warning-border)' } },
  I: { label: 'Informed', text: 'Kept up to date', style: { background: 'var(--surface-3)', color: 'var(--muted)', borderColor: 'var(--border-strong)' } },
}
export const RACI_CYCLE = ['', 'R', 'A', 'C', 'I']

export const APPT_ORDER = ['dpo', 'eu_representative', 'uk_representative', 'india_dpo', 'grievance_officer', 'dpdp_contact']

export const CONFLICT_CHECKS = [
  { key: 'no_purpose_decisions', text: 'Does not decide why or how personal data is used (not the CEO, CTO, head of marketing, HR or IT)' },
  { key: 'reports_top', text: 'Reports directly to the highest level of management' },
  { key: 'independent', text: 'Takes no instructions on how to carry out DPO tasks' },
  { key: 'protected', text: 'Cannot be dismissed or penalised for doing the DPO job' },
  { key: 'resources', text: 'Has enough time, budget and staff for the role' },
  { key: 'involved', text: 'Is involved early in every data-protection question' },
]

export const DEFAULT_BANDS = [
  { min: 1, max: 4, label: 'Low', tone: 'success' },
  { min: 5, max: 9, label: 'Medium', tone: 'warning' },
  { min: 10, max: 14, label: 'High', tone: 'orange' },
  { min: 15, max: 25, label: 'Critical', tone: 'danger' },
]

export function bandOf(score: number, bands: any[] = DEFAULT_BANDS) {
  return bands.find((b) => score >= b.min && score <= b.max) || bands[bands.length - 1]
}

export const BAND_STYLE: Record<string, CSSProperties> = {
  success: { background: '#dcfce7', color: '#166534' },
  warning: { background: '#fef9c3', color: '#854d0e' },
  orange: { background: '#fed7aa', color: '#9a3412' },
  danger: { background: '#fecaca', color: '#991b1b' },
}
/** HeatMap level (0–5) per band tone. */
export const BAND_LEVEL: Record<string, number> = { success: 1, warning: 2, orange: 4, danger: 5 }

export function scoreOf(d: any) {
  return Number(d?.score || (Number(d?.likelihood) || 0) * (Number(d?.impact) || 0) || 0)
}

export function quarterOf(d?: string | null) {
  if (!d) return 'later'
  const x = new Date(d)
  if (isNaN(x.getTime())) return 'later'
  return `${x.getUTCFullYear()}-Q${Math.floor(x.getUTCMonth() / 3) + 1}`
}
export function quarterLabel(q: string) {
  if (q === 'later') return 'Later'
  const [y, n] = q.split('-')
  return `${n} ${y}`
}
export function quarterRange(q: string) {
  if (q === 'later') return ''
  const [y, n] = q.split('-Q')
  const m = (Number(n) - 1) * 3
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  return `${names[m]} – ${names[m + 2]} ${y}`
}
export function nextQuarter(q: string) {
  const [y, n] = q.split('-Q').map(Number)
  return n === 4 ? `${y + 1}-Q1` : `${y}-Q${n + 1}`
}

export function downloadCsv(name: string, rows: any[][]) {
  const esc = (v: any) => {
    const s = v === null || v === undefined ? '' : String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const csv = rows.map((r) => r.map(esc).join(',')).join('\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  document.body.appendChild(a)
  a.click()
  setTimeout(() => {
    URL.revokeObjectURL(a.href)
    a.remove()
  }, 500)
}

export const MODULE_LABEL: Record<string, string> = {
  onboarding: 'Scope',
  governance: 'Governance',
  gap: 'Gap assessment',
  discovery: 'Discovery',
  ropa: 'Register',
  flows: 'Data flows',
  dpia: 'DPIA',
  vendors: 'Vendors',
  policies: 'Policies',
  notices: 'Notices',
  contracts: 'Contracts',
  rights: 'Rights requests',
  incidents: 'Incidents',
  consent: 'Consent',
  retention: 'Retention',
  pbd: 'Privacy by design',
  training: 'Training',
  assurance: 'Assurance',
  regwatch: 'Regulatory watch',
  committee: 'Committee',
  risk: 'Risk',
  tasks: 'Tasks',
}

export const SOURCE_LABEL: Record<string, string> = {
  gap: 'Gap assessment',
  work_item: 'Open work',
  deadline: 'Legal deadline',
  manual: 'Added by hand',
  risk: 'Risk',
  appointment: 'Appointment',
}
