// Shared bits for the discovery pages: identifier labels, source badges, diffing two scans.
import { Badge, Tag } from '../../ui'

export const ID_LABELS: Record<string, { label: string; sensitivity: 'high' | 'medium' | 'low' }> = {
  aadhaar: { label: 'Aadhaar', sensitivity: 'high' },
  pan: { label: 'PAN', sensitivity: 'medium' },
  gstin: { label: 'GSTIN', sensitivity: 'low' },
  ifsc: { label: 'IFSC', sensitivity: 'low' },
  card: { label: 'Card number', sensitivity: 'high' },
  iban: { label: 'IBAN', sensitivity: 'medium' },
  indian_mobile: { label: 'Mobile', sensitivity: 'low' },
  email: { label: 'Email', sensitivity: 'low' },
  upi: { label: 'UPI ID', sensitivity: 'medium' },
  abha: { label: 'ABHA ID', sensitivity: 'high' },
  dob: { label: 'Date of birth', sensitivity: 'medium' },
  ip: { label: 'IP address', sensitivity: 'low' },
  name: { label: 'Names', sensitivity: 'low' },
  address: { label: 'Addresses', sensitivity: 'low' },
  salary: { label: 'Salary', sensitivity: 'medium' },
  health: { label: 'Health details', sensitivity: 'high' },
  location: { label: 'Location', sensitivity: 'low' },
  device_id: { label: 'Device ID', sensitivity: 'low' },
  credential: { label: 'Passwords / tokens', sensitivity: 'high' },
  biometric: { label: 'Biometric', sensitivity: 'high' },
  voter_id: { label: 'Voter ID', sensitivity: 'medium' },
  passport: { label: 'Passport', sensitivity: 'medium' },
}

export function idLabel(t: string) {
  return ID_LABELS[t]?.label || t
}

export function IdChip({ type, count }: { type: string; count?: number }) {
  const s = ID_LABELS[type]?.sensitivity || 'low'
  return (
    <Tag tone={s === 'high' ? 'danger' : s === 'medium' ? 'warning' : undefined} title={s === 'high' ? 'Sensitive identifier' : undefined}>
      {idLabel(type)}
      {count !== undefined ? ` · ${count.toLocaleString('en-IN')}` : ''}
    </Tag>
  )
}

export function IdChips({ counts, max = 4 }: { counts: Record<string, number>; max?: number }) {
  const rank = (t: string) => ({ high: 0, medium: 1, low: 2 })[ID_LABELS[t]?.sensitivity || 'low']
  const entries = Object.entries(counts || {}).sort((a, b) => rank(a[0]) - rank(b[0]) || b[1] - a[1])
  if (!entries.length) return <span className="tiny muted">none found</span>
  return (
    <div className="row-wrap" style={{ gap: 4 }}>
      {entries.slice(0, max).map(([t, n]) => (
        <IdChip key={t} type={t} count={n} />
      ))}
      {entries.length > max && <span className="tiny muted">+{entries.length - max} more</span>}
    </div>
  )
}

export const SOURCE_LABELS: Record<string, { label: string; tone: string }> = {
  manual: { label: 'Manual', tone: 'neutral' },
  discovery: { label: 'Discovery', tone: 'info' },
  import: { label: 'Import', tone: 'primary' },
  ai_proposed: { label: 'AI-proposed', tone: 'ai' },
}

export function SourceBadge({ source }: { source?: string }) {
  const s = SOURCE_LABELS[source || 'manual'] || SOURCE_LABELS.manual
  return (
    <Badge tone={s.tone as any} size="sm">
      {s.label}
    </Badge>
  )
}

export const KIND_OPTIONS = [
  { value: 'application', label: 'Application' },
  { value: 'database', label: 'Database' },
  { value: 'file_share', label: 'File share' },
  { value: 'saas', label: 'SaaS tool' },
  { value: 'cloud_storage', label: 'Cloud storage' },
  { value: 'data_warehouse', label: 'Data warehouse' },
  { value: 'paper', label: 'Paper records' },
  { value: 'other', label: 'Other' },
]
export const HOSTING_OPTIONS = [
  { value: 'cloud', label: 'Cloud (our account)' },
  { value: 'saas', label: 'SaaS (vendor hosts it)' },
  { value: 'on_premise', label: 'On premises' },
  { value: 'hybrid', label: 'Hybrid' },
]
export function kindLabel(k?: string) {
  return KIND_OPTIONS.find((o) => o.value === k)?.label || k || '—'
}
export function hostingLabel(h?: string) {
  return { cloud: 'Cloud', saas: 'SaaS', on_premise: 'On premises', hybrid: 'Hybrid' }[h || ''] || h || '—'
}

export function fmtDate(iso?: string | null) {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function fmtBytes(n?: number | null) {
  if (!n) return '—'
  const u = ['B', 'KB', 'MB', 'GB', 'TB']
  let i = 0
  let v = n
  while (v >= 1024 && i < u.length - 1) {
    v /= 1024
    i++
  }
  return `${v >= 10 || i === 0 ? Math.round(v) : v.toFixed(1)} ${u[i]}`
}

export function sumCounts(list: Array<{ data: { counts?: Record<string, number> } }>) {
  const t: Record<string, number> = {}
  for (const f of list) for (const [k, n] of Object.entries(f.data.counts || {})) t[k] = (t[k] || 0) + n
  return t
}

export interface ScanDiff {
  added: any[]
  removed: any[]
  changed: Array<{ f: any; base: any; deltas: Record<string, number>; filesDelta: number }>
  unchanged: number
}

/** Compares two scans by location: new stores, removed ones, and changed counts. */
export function diffScans(current: any[], baseline: any[]): ScanDiff {
  const base = new Map(baseline.map((f) => [f.data.location, f]))
  const cur = new Map(current.map((f) => [f.data.location, f]))
  const added = current.filter((f) => !base.has(f.data.location))
  const removed = baseline.filter((f) => !cur.has(f.data.location))
  const changed: ScanDiff['changed'] = []
  let unchanged = 0
  for (const f of current) {
    const b = base.get(f.data.location)
    if (!b) continue
    const keys = new Set([...Object.keys(f.data.counts || {}), ...Object.keys(b.data.counts || {})])
    const deltas: Record<string, number> = {}
    for (const k of keys) {
      const d = (f.data.counts?.[k] || 0) - (b.data.counts?.[k] || 0)
      if (d) deltas[k] = d
    }
    const filesDelta = (f.data.files || 0) - (b.data.files || 0)
    if (Object.keys(deltas).length || filesDelta) changed.push({ f, base: b, deltas, filesDelta })
    else unchanged++
  }
  return { added, removed, changed, unchanged }
}
