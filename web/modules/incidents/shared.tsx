// Shared labels and the sub-navigation for the incidents module.
import { useOrgPath } from '../../api'
import { Tabs } from '../../ui'
import type { Tone } from '../../ui'

export const HOUR = 3600000
export const DAY = 86400000

export const CLOCK_LABEL: Record<string, string> = {
  pending: 'Clock running',
  decision: 'Decision needed',
  filed: 'Filed',
  not_required: 'Not required',
  not_in_force: 'Not in force yet',
}
export const CLOCK_TONE: Record<string, Tone> = { pending: 'warning', decision: 'ai', filed: 'success', not_required: 'neutral', not_in_force: 'neutral' }

export const SEVERITY_TONE: Record<string, Tone> = { low: 'info', medium: 'warning', high: 'danger', critical: 'danger' }
export const INC_STATUS_TONE: Record<string, Tone> = { open: 'danger', contained: 'warning', closed: 'neutral' }

export const LANG_NAME: Record<string, string> = { en: 'English', hi: 'Hindi', mr: 'Marathi', de: 'German', fr: 'French', es: 'Spanish' }
export const PEOPLE_LANG: Record<string, string[]> = { dpdp_principals: ['en', 'hi', 'mr'], gdpr_subjects: ['en', 'de', 'fr', 'es'], uk_subjects: ['en'] }
export const langsFor = (ruleKey: string) => PEOPLE_LANG[ruleKey] || ['en']

export const REGIME_LABEL: Record<string, string> = { cert_in: 'CERT-In', rbi: 'RBI', dpdp: 'DPDP', gdpr: 'GDPR', uk_gdpr: 'UK GDPR', contract: 'Contract' }
export const JURIS_LABEL: Record<string, string> = { IN: 'India', EU: 'European Union', UK: 'United Kingdom' }

export function IncidentsTabs({ active }: { active: 'incidents' | 'regulators' | 'tabletop' | 'protocol' }) {
  const p = useOrgPath()
  return (
    <Tabs
      value={active}
      tabs={[
        { key: 'incidents', label: 'Incidents', to: p('incidents') },
        { key: 'regulators', label: 'Regulator register', to: p('incidents/regulators') },
        { key: 'tabletop', label: 'Tabletop exercises', to: p('incidents/tabletop') },
        { key: 'protocol', label: 'Protocol', to: p('incidents/protocol') },
      ]}
    />
  )
}

/** The earliest running deadline of an incident. */
export function nextDeadline(clocks: any[]) {
  return clocks
    .filter((c) => c.data.status === 'pending' && c.data.dueAt)
    .sort((a, b) => String(a.data.dueAt).localeCompare(String(b.data.dueAt)))[0]
}

export function median(nums: number[]) {
  if (!nums.length) return 0
  const s = [...nums].sort((a, b) => a - b)
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2
}

/** yyyy-mm-ddThh:mm in local time, for <input type="datetime-local">. */
export function toLocalInput(d: Date) {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}
