// Shared bits for the retention pages.
import { useOrgPath } from '../../api'
import { Tabs } from '../../ui'
import type { Tone } from '../../ui'

export const DAY = 86400000

export const RETENTION_TABS = [
  { key: 'rules', label: 'Retention rules', path: 'retention' },
  { key: 'certificates', label: 'Deletion certificates', path: 'retention/certificates' },
  { key: 'inactivity', label: 'Rule 8 inactivity', path: 'retention/inactivity' },
  { key: 'safeguards', label: 'Security safeguards', path: 'retention/safeguards' },
]

export function RetentionTabs({ active }: { active: string }) {
  const p = useOrgPath()
  return (
    <div className="mb-16">
      <Tabs tabs={RETENTION_TABS.map((t) => ({ key: t.key, label: t.label, to: p(t.path) }))} value={active} />
    </div>
  )
}

export const TRIGGERS: Record<string, string> = {
  from_collection: 'from collection',
  from_last_interaction: 'after the last activity',
  from_account_closure: 'after the account is closed',
  from_unsubscribe: 'after unsubscribing',
  from_contract_end: 'after the contract ends',
  from_transaction: 'after the transaction',
  statutory: 'as the law requires',
}
export const TRIGGER_OPTIONS = Object.entries(TRIGGERS).map(([value, label]) => ({ value, label: label[0].toUpperCase() + label.slice(1) }))
export const ACTION_LABEL: Record<string, string> = { delete: 'Delete', anonymise: 'Anonymise', review: 'Review' }
export const ACTION_TONE: Record<string, Tone> = { delete: 'danger', anonymise: 'ai', review: 'info' }
export const LOG_CATEGORIES = ['system_logs', 'traffic_data']

export function daysText(n: number | null | undefined) {
  if (!n && n !== 0) return '—'
  if (n % 365 === 0 && n >= 365) return `${n / 365} year${n === 365 ? '' : 's'}`
  if (n % 30 === 0 && n >= 60) return `${n / 30} months`
  if (n === 395) return '13 months'
  if (n === 760) return '25 months'
  return `${n} day${n === 1 ? '' : 's'}`
}

export function ruleSummary(r: any) {
  return `Keep ${daysText(r.retentionDays)} ${TRIGGERS[r.trigger] || ''}, then ${String(ACTION_LABEL[r.action] || r.action).toLowerCase()}`
}

export async function sha256Hex(text: string): Promise<string | null> {
  try {
    if (!globalThis.crypto?.subtle) return null
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
  } catch {
    return null
  }
}

export function downloadFile(name: string, text: string, type = 'text/html') {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
