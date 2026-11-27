// Formatting helpers shared by the UI kit and pages.

const LABELS: Record<string, string> = {
  tia_required: 'TIA required',
  tia_concluded: 'TIA concluded',
  tia_draft: 'TIA draft',
  dpdp_permitted: 'Allowed under DPDP',
  intra_country: 'Same country',
  scc: 'SCCs',
  bcr: 'BCRs',
  idta: 'IDTA',
  uk_addendum: 'UK Addendum',
  needs_update: 'Needs update',
  in_progress: 'In progress',
  in_review: 'In review',
  flow_mapping: 'Flow mapping',
  not_required: 'Not required',
  firm_admin: 'Firm admin',
  consultant: 'Consultant',
  privacy_manager: 'Privacy manager',
  privacy_analyst: 'Privacy analyst',
  auditor: 'Auditor',
  executive: 'Executive',
  joint_controller: 'Joint controller',
  sub_processor: 'Sub-processor',
  self_serve: 'Self-serve',
  liaison_office: 'Liaison office',
  dpo: 'DPO',
  eu_representative: 'EU representative',
  uk_representative: 'UK representative',
  grievance_officer: 'Grievance officer',
  privacy_contact: 'Privacy contact',
  dpia: 'DPIA',
  ropa: 'ROPA',
  pbd: 'Privacy by design',
  regwatch: 'Regulatory watch',
  lt_1k: 'Under 1,000',
  '1k_10k': '1,000–10,000',
  '10k_100k': '10,000–100,000',
  '100k_1m': '100,000–1 million',
  gt_1m: 'Over 1 million',
}

/** 'flow_mapping' → 'Flow mapping' (with a few nicer special cases). */
export function humanize(s: any): string {
  if (s === null || s === undefined) return ''
  const str = String(s)
  if (LABELS[str]) return LABELS[str]
  const t = str.replace(/[._]+/g, ' ').replace(/\s+/g, ' ').trim()
  return t.charAt(0).toUpperCase() + t.slice(1)
}

export function roleLabel(role: string | null | undefined): string {
  return role ? humanize(role) : ''
}

function toDate(v: any): Date | null {
  if (!v) return null
  const d = v instanceof Date ? v : new Date(v)
  return isNaN(d.getTime()) ? null : d
}

/** 21 Oct 2026 */
export function fmtDate(v: any): string {
  const d = toDate(v)
  if (!d) return ''
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

/** 21 Oct 2026, 14:05 */
export function fmtDateTime(v: any): string {
  const d = toDate(v)
  if (!d) return ''
  return `${fmtDate(d)}, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`
}

/** "3 hours ago", "in 2 days" */
export function timeAgo(v: any): string {
  const d = toDate(v)
  if (!d) return ''
  const diff = d.getTime() - Date.now()
  const abs = Math.abs(diff)
  const m = Math.round(abs / 60000)
  const h = Math.round(abs / 3600000)
  const days = Math.round(abs / 86400000)
  let s: string
  if (m < 1) return 'just now'
  if (m < 60) s = `${m} min`
  else if (h < 24) s = `${h} hour${h === 1 ? '' : 's'}`
  else if (days < 31) s = `${days} day${days === 1 ? '' : 's'}`
  else return fmtDate(d)
  return diff < 0 ? `${s} ago` : `in ${s}`
}

/** "5h 12m" style duration from milliseconds. */
export function fmtDuration(ms: number): string {
  const abs = Math.abs(ms)
  const d = Math.floor(abs / 86400000)
  const h = Math.floor((abs % 86400000) / 3600000)
  const m = Math.floor((abs % 3600000) / 60000)
  if (d > 0) return `${d}d ${h}h`
  if (h > 0) return `${h}h ${m}m`
  return `${Math.max(m, 1)}m`
}

export function initials(name: string): string {
  const parts = String(name || '?')
    .replace(/^(Dr|Mr|Mrs|Ms)\.?\s+/i, '')
    .split(/\s+/)
    .filter(Boolean)
  if (!parts.length) return '?'
  return ((parts[0][0] || '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase()
}

export function fmtNumber(n: any): string {
  const v = Number(n)
  return Number.isFinite(v) ? v.toLocaleString('en-IN') : String(n ?? '')
}

export function maskEmail(email: string): string {
  const [u, d] = String(email || '').split('@')
  if (!d) return email
  return `${u.charAt(0)}•••@${d}`
}

export function isIsoDate(v: any): boolean {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:?\d{2})?)?$/.test(v)
}

/** Plain-text display of any value (tables, key/value lists). */
export function displayValue(v: any): string {
  if (v === null || v === undefined || v === '') return ''
  if (typeof v === 'boolean') return v ? 'Yes' : 'No'
  if (Array.isArray(v)) return v.map((x) => (typeof x === 'object' ? x?.name || x?.label || x?.title || JSON.stringify(x) : humanizeMaybe(x))).join(', ')
  if (typeof v === 'number') return fmtNumber(v)
  if (isIsoDate(v)) return String(v).length > 10 ? fmtDateTime(v) : fmtDate(v)
  if (typeof v === 'object') return v.name || v.label || v.title || JSON.stringify(v)
  return String(v)
}

function humanizeMaybe(x: any) {
  const s = String(x)
  return /^[a-z0-9]+(_[a-z0-9]+)+$/.test(s) ? humanize(s) : s
}

/** Stable colour index for a string (avatars, tags). */
export function hashIndex(s: string, n: number): number {
  let h = 0
  for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return h % n
}

export function cx(...parts: any[]): string {
  return parts.filter(Boolean).join(' ')
}
