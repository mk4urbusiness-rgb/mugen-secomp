// Shared bits for the onboarding pages: status labels and colours, question helpers.
import type { CSSProperties } from 'react'
import { Badge, StatusPill } from '../../ui'

export const FRAMEWORK_ORDER = ['gdpr', 'uk_gdpr', 'dpdp', 'spdi', 'cert_in', 'rbi', 'eu_ai_act', 'iso27001', 'iso27701', 'iso42001', 'soc2']
export const STANDARDS = ['iso27001', 'iso27701', 'iso42001', 'soc2']
export const IN_SCOPE = ['applicable', 'likely', 'contractual', 'voluntary']
/** Most binding first — used to pick one status per framework across entities. */
export const STATUS_RANK = ['applicable', 'contractual', 'likely', 'voluntary', 'undetermined', 'not_applicable']

export const STATUS_META: Record<string, { label: string; short: string; tone: any; style: CSSProperties; help: string }> = {
  applicable: { label: 'Applicable', short: 'Applies', tone: 'primary', help: 'The law applies — its duties are in scope.', style: { background: 'var(--accent-50)', borderColor: 'var(--accent-200)', color: 'var(--accent-700)' } },
  likely: { label: 'Likely applicable', short: 'Likely', tone: 'warning', help: 'Probably applies — legal should confirm.', style: { background: 'var(--warning-bg)', borderColor: 'var(--warning-border)', color: '#92400e' } },
  undetermined: { label: 'Undetermined', short: 'Unclear', tone: 'neutral', help: 'Not enough answers yet.', style: { background: 'var(--surface-3)', borderColor: 'var(--border-strong)', color: 'var(--muted)', borderStyle: 'dashed' } },
  not_applicable: { label: 'Not applicable', short: '—', tone: 'neutral', help: 'Does not apply.', style: { background: 'transparent', borderColor: 'var(--border)', color: 'var(--muted-2)' } },
  voluntary: { label: 'Voluntary', short: 'Voluntary', tone: 'info', help: 'A standard you chose to follow.', style: { background: 'var(--info-bg)', borderColor: 'var(--info-border)', color: 'var(--info)' } },
  contractual: { label: 'Required by contract', short: 'Contract', tone: 'ai', help: 'Customers or investors ask for it.', style: { background: 'var(--ai-bg)', borderColor: 'var(--ai-border)', color: 'var(--ai)' } },
}

export const CONF_LABEL: Record<string, string> = { high: 'High confidence', medium: 'Medium confidence', low: 'Low confidence' }
export const CONF_TONE: Record<string, any> = { high: 'success', medium: 'warning', low: 'danger' }

export const SECTIONS: Array<{ key: string; title: string; text: string }> = [
  { key: 'entity', title: 'Entity and jurisdiction', text: 'Where you are, where your users are, and whether you target the EU or the UK.' },
  { key: 'regulated', title: 'Regulated status', text: 'Your sector and any licences that bring extra rules.' },
  { key: 'data', title: 'Data characteristics', text: 'What kinds of personal data you hold, and how much.' },
  { key: 'technical', title: 'Technical and commercial', text: 'Systems, tracking, AI and what customers ask of you.' },
]

/** Module-local question (also defined on the server). */
export const EXTRA_QUESTIONS = [
  {
    key: 'certified',
    section: 'technical',
    type: 'multi',
    text: 'Which certifications do you already hold?',
    help: 'A certification you hold is a voluntary commitment: you keep its controls running and pass the surveillance audits.',
    options: [
      { value: 'none', label: 'None' },
      { value: 'iso27001', label: 'ISO 27001' },
      { value: 'iso27701', label: 'ISO 27701' },
      { value: 'iso42001', label: 'ISO 42001' },
      { value: 'soc2', label: 'SOC 2' },
    ],
  },
]

export const REGIONS = [
  { value: 'india', label: 'India' },
  { value: 'eu', label: 'EU / EEA' },
  { value: 'uk', label: 'United Kingdom' },
  { value: 'us', label: 'United States' },
  { value: 'other', label: 'Other' },
]

export function allQuestions(catalog: any): any[] {
  return [...(catalog?.applicabilityQuestions || []), ...EXTRA_QUESTIONS]
}
export function isVisible(q: any, values: Record<string, any>) {
  return !q.showIf || values[q.showIf.key] === q.showIf.equals
}
export function isAnswered(v: any) {
  return !(v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0))
}
export function fmtAnswer(q: any, v: any): string {
  if (v === 'unknown') return "I don't know yet"
  if (v === true) return 'Yes'
  if (v === false) return 'No'
  const label = (x: any) => q?.options?.find((o: any) => o.value === x)?.label || String(x)
  if (Array.isArray(v)) return v.map(label).join(', ')
  if (!isAnswered(v)) return 'Not answered'
  return label(v)
}

export function effective(d: any): string {
  return d?.overriddenStatus || d?.status
}

/** One status per framework across all entities (most binding wins). */
export function bestByFramework(results: any[]) {
  const out = new Map<string, any>()
  for (const r of results) {
    const d = r.data
    const cur = out.get(d.frameworkId)
    if (!cur || STATUS_RANK.indexOf(effective(d)) < STATUS_RANK.indexOf(effective(cur.data))) out.set(d.frameworkId, r)
  }
  return FRAMEWORK_ORDER.filter((f) => out.has(f)).map((f) => out.get(f))
}

export function LawStatus({ status, size }: { status: string; size?: 'sm' | 'md' }) {
  const m = STATUS_META[status] || STATUS_META.undetermined
  return <StatusPill status={status} label={m.label} tone={m.tone} size={size} />
}

export function ConfidenceBadge({ value }: { value: string }) {
  if (!value) return null
  return (
    <Badge tone={CONF_TONE[value] || 'neutral'} size="sm">
      {CONF_LABEL[value] || value}
    </Badge>
  )
}

/** Role roll-up from the register, e.g. "6 activities as controller · 1 as joint controller". */
export function roleText(rs: Record<string, number> | undefined) {
  if (!rs) return 'No activities yet'
  const parts: string[] = []
  if (rs.controller) parts.push(`${rs.controller} as controller`)
  if (rs.joint_controller) parts.push(`${rs.joint_controller} as joint controller`)
  if (rs.processor) parts.push(`${rs.processor} as processor`)
  if (rs.unknown) parts.push(`${rs.unknown} role not confirmed`)
  if (!parts.length) return 'No activities yet'
  const total = (rs.controller || 0) + (rs.joint_controller || 0) + (rs.processor || 0) + (rs.unknown || 0)
  return `${total} ${total === 1 ? 'activity' : 'activities'}: ${parts.join(' · ')}`
}

export function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

export function daysUntil(d: string | number | Date) {
  return Math.floor((new Date(d).getTime() - Date.now()) / 86400000)
}
