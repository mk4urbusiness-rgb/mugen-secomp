// Shared labels and small components for the rights module.
import { useOrgPath } from '../../api'
import { StatusPill, Tabs } from '../../ui'
import type { Tone } from '../../ui'

export const DAY = 86400000

export const TYPE_LABEL: Record<string, string> = {
  access: 'Access',
  rectification: 'Correction',
  correction: 'Correction',
  erasure: 'Erasure',
  restriction: 'Restriction',
  portability: 'Portability',
  objection: 'Objection',
  automated_decision: 'Automated decision review',
  withdraw_consent: 'Consent withdrawal',
  grievance: 'Grievance',
  nomination: 'Nomination',
  complaint: 'Complaint',
}

/** How the person says it on the portal. */
export const PORTAL_LABEL: Record<string, { label: string; hint: string }> = {
  access: { label: 'See the data you hold about me', hint: 'A copy of your data and how it is used' },
  rectification: { label: 'Correct my data', hint: 'Fix something that is wrong or out of date' },
  correction: { label: 'Correct or update my data', hint: 'Fix, complete or update something' },
  erasure: { label: 'Delete my data', hint: 'Erase your account and the data we hold' },
  restriction: { label: 'Limit how my data is used', hint: 'Pause some uses while something is checked' },
  portability: { label: 'Get my data in a reusable format', hint: 'A file you can take to another service' },
  objection: { label: 'Object to how my data is used', hint: 'For example to analytics or marketing' },
  automated_decision: { label: 'Ask a person to review an automated decision', hint: 'A human looks at a decision made by software' },
  withdraw_consent: { label: 'Withdraw my consent', hint: 'Stop a use you agreed to earlier' },
  grievance: { label: 'Raise a grievance', hint: 'Tell us about a problem with how we handled your data' },
  nomination: { label: 'Nominate someone to act for me', hint: 'Someone who can use your rights if you cannot' },
  complaint: { label: 'Make a complaint', hint: 'We acknowledge every complaint within 30 days' },
}

export const LAW_LABEL: Record<string, string> = { dpdp: 'DPDP · India', gdpr: 'GDPR · EU', uk_gdpr: 'UK GDPR' }
export const LAW_TONE: Record<string, Tone> = { dpdp: 'warning', gdpr: 'info', uk_gdpr: 'primary' }

export const STATUS_LABEL: Record<string, string> = {
  unverified: 'Waiting for code',
  verified: 'Verified',
  in_progress: 'Searching systems',
  on_hold: 'On hold',
  awaiting_requester: 'Waiting for requester',
  review: 'Response in review',
  approved: 'Approved',
  completed: 'Completed',
  refused: 'Refused',
  closed_unverified: 'Closed · unverified',
}
export const STATUS_TONE: Record<string, Tone> = {
  unverified: 'neutral',
  verified: 'info',
  in_progress: 'primary',
  on_hold: 'warning',
  awaiting_requester: 'info',
  review: 'ai',
  approved: 'success',
  completed: 'success',
  refused: 'danger',
  closed_unverified: 'neutral',
}
export const OPEN = new Set(['unverified', 'verified', 'in_progress', 'on_hold', 'awaiting_requester', 'review', 'approved'])

export const CHANNEL_LABEL: Record<string, string> = { portal: 'Privacy portal', email: 'Email', phone: 'Phone', in_app: 'In the app', letter: 'Letter', api: 'API' }
export const RELATIONSHIP_LABEL: Record<string, string> = { self: 'For themselves', parent_guardian: 'Parent or guardian of a child', nominee: 'Nominee (DPDP s.14)', agent: 'Authorised agent' }

export function RequestStatus({ status, size }: { status: string; size?: 'sm' | 'md' }) {
  return <StatusPill status={status} label={STATUS_LABEL[status] || status} tone={STATUS_TONE[status]} size={size} />
}

export function typeLabel(t: string) {
  return TYPE_LABEL[t] || t
}

/** The clock rule in plain words. */
export function clockRule(regime: string, publishedDays: number) {
  if (regime === 'dpdp') return `DPDP: answer within the period you publish — ${publishedDays} days (the law allows at most 90). Include the DPO's contact details in every reply.`
  if (regime === 'uk_gdpr') return 'UK GDPR: one calendar month from receipt, extendable by two more months for complex requests. The clock stops while you wait for ID or clarification.'
  return 'GDPR: one calendar month from receipt. For complex or many requests you can extend by up to two more months if you tell the person within the first month.'
}

const EEA = ['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'IS', 'LI', 'NO']

export function regimeFor(country: string, orgRegion?: string): 'dpdp' | 'gdpr' | 'uk_gdpr' {
  const c = String(country || '').toUpperCase()
  if (c === 'IN') return 'dpdp'
  if (c === 'GB') return 'uk_gdpr'
  if (EEA.includes(c)) return 'gdpr'
  return orgRegion === 'eu' ? 'gdpr' : 'dpdp'
}

/** Country options: the markets first, then the rest of the EEA, then UK and "elsewhere". */
export function countryOptions(catalog: any) {
  const name = (code: string) => catalog.countries?.find((c: any) => c.code === code)?.name || code
  const top = ['IN', 'DE', 'FR', 'ES', 'GB']
  const rest = (catalog.countries || []).filter((c: any) => c.eea && !top.includes(c.code)).map((c: any) => c.code)
  return [...top.map((c) => ({ value: c, label: name(c) })), ...rest.map((c: string) => ({ value: c, label: name(c) })), { value: 'OTHER', label: 'Somewhere else' }]
}

export function rightsFor(catalog: any, regime: string): Array<{ code: string; label: string; ref: string }> {
  return catalog.dsrRules?.find((r: any) => r.regime === regime)?.rights || []
}

/** Who the person is to us — choices depend on the organisation's sector. */
export function categoryOptions(sector: string) {
  const all: Record<string, string> = {
    app_users: 'I use the app or website',
    customers: 'I am a customer',
    patients: 'I am a patient (or was one)',
    borrowers: 'I applied for or have a loan',
    employees: 'I work or worked here (or at an employer customer)',
    clinicians: 'I work at a partner clinic or hospital',
    research_participants: 'I took part in research or a trial',
    prospects: 'I get newsletters or marketing',
    children: 'I am the parent or guardian of a child user',
  }
  const s = String(sector || '').toLowerCase()
  let keys = Object.keys(all)
  if (/hospital|healthcare|care/.test(s) && !/digital/.test(s)) keys = ['patients', 'customers', 'employees', 'clinicians', 'research_participants']
  else if (/digital|app|health/.test(s)) keys = ['app_users', 'employees', 'clinicians', 'research_participants', 'prospects', 'children']
  else if (/lend|credit|fin|bank|nbfc/.test(s)) keys = ['borrowers', 'customers', 'employees']
  return keys.map((k) => ({ value: k, label: all[k] }))
}

export function RightsTabs({ active }: { active: 'requests' | 'complaints' }) {
  const p = useOrgPath()
  return (
    <Tabs
      value={active}
      tabs={[
        { key: 'requests', label: 'Requests', to: p('rights') },
        { key: 'complaints', label: 'UK complaints', to: p('rights/complaints') },
      ]}
    />
  )
}

export function median(nums: number[]) {
  if (!nums.length) return 0
  const s = [...nums].sort((a, b) => a - b)
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2
}
