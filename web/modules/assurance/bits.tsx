// Small shared pieces for the assurance, regwatch and firm pages.
import { CheckCircle2, CircleAlert, XCircle } from 'lucide-react'
import type { ReactNode } from 'react'
import { useOrg } from '../../api'
import { Badge, fmtDate } from '../../ui'

export const MODULE_LABEL: Record<string, string> = {
  onboarding: 'Setup',
  governance: 'Governance',
  gap: 'Gap assessment',
  discovery: 'Discovery',
  ropa: 'Register (ROPA)',
  flows: 'Data flows',
  dpia: 'DPIA',
  vendors: 'Vendors',
  policies: 'Policies',
  notices: 'Notices',
  contracts: 'Contracts',
  rights: 'Privacy requests',
  incidents: 'Incidents',
  consent: 'Consent',
  retention: 'Retention',
  pbd: 'Privacy by design',
  training: 'Training',
  assurance: 'Assurance',
  regwatch: 'Law updates',
  firm: 'Firm',
}
export const moduleLabel = (id: string) => MODULE_LABEL[id] || String(id || '').replace(/^\w/, (c) => c.toUpperCase())

export const PHASE_LABEL: Record<number, string> = { 1: '1 · Scope', 2: '2 · Discover & assess', 3: '3 · Design', 4: '4 · Operate', 5: '5 · Assure' }

export type CheckStatus = 'pass' | 'fail' | 'warn'

export const STATUS_WORD: Record<string, string> = { pass: 'Passing', fail: 'Failing', warn: 'Needs attention' }
export const STATUS_TONE: Record<string, 'success' | 'danger' | 'warning'> = { pass: 'success', fail: 'danger', warn: 'warning' }

export function CheckPill({ status, excepted }: { status: string; excepted?: boolean }) {
  if (excepted) return <Badge tone="neutral">Exception accepted</Badge>
  const Icon = status === 'pass' ? CheckCircle2 : status === 'fail' ? XCircle : CircleAlert
  return (
    <Badge tone={STATUS_TONE[status] || 'neutral'} icon={Icon}>
      {STATUS_WORD[status] || status}
    </Badge>
  )
}

const DOT: Record<string, string> = { pass: 'var(--success)', fail: 'var(--danger)', warn: 'var(--warning)' }

/** Oldest → newest status dots, e.g. the last 8 runs of a check. */
export function HistoryDots({ history, size = 9 }: { history: Array<{ status: string; at: string }>; size?: number }) {
  if (!history.length) return <span className="muted tiny">—</span>
  return (
    <span style={{ display: 'inline-flex', gap: 3, alignItems: 'center' }}>
      {history.map((h, i) => (
        <span key={i} title={`${fmtDate(h.at)}: ${STATUS_WORD[h.status] || h.status}`} style={{ width: size, height: size, borderRadius: 3, background: DOT[h.status] || 'var(--muted-2)', opacity: i === history.length - 1 ? 1 : 0.55 + (0.45 * i) / Math.max(1, history.length - 1), display: 'inline-block' }} />
      ))}
    </span>
  )
}

/** Role of the signed-in user in the current client. */
export function useRole() {
  const { org, role } = useOrg()
  return (role || (org as any)?.role || '') as string
}

export const canWrite = (role: string) => !['auditor', 'executive'].includes(role)

export function Muted({ children }: { children: ReactNode }) {
  return <span className="muted small">{children}</span>
}

/** Trigger a file download in the browser from text. */
export function downloadText(name: string, text: string, type = 'text/plain') {
  const blob = new Blob([text], { type })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export function fmtMetric(value: any, unit?: string) {
  if (value === null || value === undefined || value === '') return '—'
  const n = Number(value)
  const v = Number.isFinite(n) ? (Number.isInteger(n) ? n.toLocaleString('en-IN') : n.toFixed(1)) : String(value)
  if (!unit) return v
  return unit === '%' ? `${v}%` : `${v} ${unit}`
}
