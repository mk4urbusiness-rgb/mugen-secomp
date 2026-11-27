// The residency engine: simple, deterministic transfer rules per law. Shared by server/modules/flows.ts and the web pages.
// GDPR Chapter V (EEA origin), UK GDPR (UK origin), DPDP s.16 (India origin), Indian sector localisation rules, domestic flows.

export type Outcome = 'allowed' | 'allowed_with_safeguards' | 'tia_required' | 'restricted' | 'prohibited'

export const OUTCOME_ORDER: Outcome[] = ['allowed', 'allowed_with_safeguards', 'tia_required', 'restricted', 'prohibited']
export const OUTCOME_LABEL: Record<string, string> = {
  allowed: 'Allowed',
  allowed_with_safeguards: 'Allowed with safeguards',
  tia_required: 'TIA required',
  restricted: 'Restricted',
  prohibited: 'Prohibited',
}
/** Lower-case labels for inline text ("GDPR: TIA required"). */
export const OUTCOME_SHORT: Record<string, string> = {
  allowed: 'allowed',
  allowed_with_safeguards: 'allowed with safeguards',
  tia_required: 'TIA required',
  restricted: 'restricted',
  prohibited: 'prohibited',
}
export const OUTCOME_TONE: Record<string, 'success' | 'info' | 'warning' | 'danger'> = {
  allowed: 'success',
  allowed_with_safeguards: 'info',
  tia_required: 'warning',
  restricted: 'danger',
  prohibited: 'danger',
}
export const OUTCOME_COLOR: Record<string, string> = {
  allowed: '#059669',
  allowed_with_safeguards: '#2563eb',
  tia_required: '#d97706',
  restricted: '#dc2626',
  prohibited: '#7f1d1d',
}

export const MECHANISMS = [
  { value: 'none', label: 'None yet' },
  { value: 'adequacy', label: 'Adequacy decision (incl. EU–US Data Privacy Framework)' },
  { value: 'scc', label: 'Standard contractual clauses (SCCs)' },
  { value: 'bcr', label: 'Binding corporate rules (BCRs)' },
  { value: 'idta', label: 'UK International Data Transfer Agreement (IDTA)' },
  { value: 'uk_addendum', label: 'UK Addendum to the EU SCCs' },
  { value: 'dpdp_permitted', label: 'DPDP s.16 — no restriction needed' },
  { value: 'intra_country', label: 'Same country (no transfer)' },
]
export const MECHANISM_SHORT: Record<string, string> = {
  none: 'None',
  adequacy: 'Adequacy / DPF',
  scc: 'SCCs',
  bcr: 'BCRs',
  idta: 'IDTA',
  uk_addendum: 'UK Addendum',
  dpdp_permitted: 'DPDP s.16',
  intra_country: 'Domestic',
}

/** Countries India's Government has restricted under DPDP s.16. None have been notified yet. */
export const DPDP_RESTRICTED: string[] = []

/** Which org sectors a localisation rule applies to (missing = every organisation). */
const RULE_SECTORS: Record<string, string[]> = {
  rbi_payment_data: ['banking', 'nbfc', 'payments'],
  rbi_digital_lending: ['banking', 'nbfc'],
  irdai_records: ['insurance'],
}

export interface RegimeResult {
  regime: string
  label: string
  outcome: Outcome
  reasons: string[]
  needsTia?: boolean
  rule?: string
}

export interface FlowAssessment {
  crossBorder: boolean
  regimes: RegimeResult[]
  outcome: Outcome
  needsTia: boolean
  tiaConcluded: boolean
  transferStatus: 'allowed' | 'tia_required' | 'tia_concluded' | 'restricted'
  summary: string
  computedAt?: string
  catalogVersion?: string
}

interface EngineInput {
  countries: Array<{ code: string; name: string; eea: boolean; euAdequacy: string; ukAdequacy: string; lawNotes?: string }>
  localisationRules: Array<{ key: string; regime: string; title: string; dataCategories: string[]; effect: string; detail: string }>
  sector?: string
  tiaConcluded?: boolean
}

export function countryName(countries: EngineInput['countries'], code: string | null | undefined): string {
  if (!code) return '—'
  return countries.find((c) => c.code === code)?.name || code
}

function worst(list: Outcome[]): Outcome {
  let i = 0
  for (const o of list) i = Math.max(i, OUTCOME_ORDER.indexOf(o))
  return OUTCOME_ORDER[i]
}

export function assessFlow(flow: any, input: EngineInput): FlowAssessment {
  const { countries, localisationRules } = input
  const src = flow?.sourceCountry || ''
  const dst = flow?.destCountry || ''
  const S = countries.find((c) => c.code === src)
  const D = countries.find((c) => c.code === dst)
  const sName = countryName(countries, src)
  const dName = countryName(countries, dst)
  const mech = flow?.mechanism || 'none'
  const tiaDone = !!input.tiaConcluded
  const regimes: RegimeResult[] = []

  if (!src || !dst) {
    return { crossBorder: false, regimes: [{ regime: 'missing', label: 'Countries', outcome: 'restricted', reasons: ['Both countries are needed before the rules can judge this flow.'] }], outcome: 'restricted', needsTia: false, tiaConcluded: false, transferStatus: 'restricted', summary: 'Countries missing' }
  }

  if (src === dst) {
    regimes.push({ regime: 'domestic', label: 'Domestic', outcome: 'allowed', reasons: [`Both ends are in ${sName}, so this is not a cross-border transfer.`] })
    return { crossBorder: false, regimes, outcome: 'allowed', needsTia: false, tiaConcluded: false, transferStatus: 'allowed', summary: 'Domestic — no transfer rules' }
  }

  const mechLabel = MECHANISMS.find((m) => m.value === mech)?.label || mech

  // GDPR Chapter V — data leaving the EEA
  if (S?.eea) {
    const r: RegimeResult = { regime: 'gdpr', label: 'GDPR', outcome: 'allowed', reasons: [] }
    if (D?.eea) r.reasons.push(`${dName} is in the EEA, so the GDPR transfer rules don't apply.`)
    else if (D?.euAdequacy === 'full') r.reasons.push(`The EU has an adequacy decision for ${dName} (Art. 45). No extra paperwork is needed.`)
    else if (D?.euAdequacy === 'partial' && mech === 'adequacy') {
      r.reasons.push(`${dName} has only partial adequacy. This flow relies on the importer being certified (for the US: the EU–US Data Privacy Framework). Check the importer is on the list.`)
      if (dst === 'US') r.reasons.push('Flag for re-review: the Data Privacy Framework is under legal challenge.')
    } else if (mech === 'scc' || mech === 'bcr') {
      r.needsTia = true
      if (tiaDone) {
        r.outcome = 'allowed_with_safeguards'
        r.reasons.push(`${mechLabel} are in place and the transfer impact assessment is concluded.`)
      } else {
        r.outcome = 'tia_required'
        r.reasons.push(`${dName} has ${D?.euAdequacy === 'partial' ? 'only partial' : 'no'} EU adequacy. ${mechLabel} are in place (Art. 46), but a transfer impact assessment is needed before relying on them (Schrems II).`)
      }
    } else if (mech === 'idta' || mech === 'uk_addendum') {
      r.outcome = 'restricted'
      r.reasons.push(`${mechLabel} is a UK tool. Data leaving the EEA needs EU SCCs or BCRs.`)
    } else {
      r.outcome = 'restricted'
      r.reasons.push(`${dName} has no EU adequacy decision and no Art. 46 safeguard (SCCs or BCRs) is recorded. The transfer can't continue as it is.`)
    }
    regimes.push(r)
  }

  // UK GDPR — data leaving the UK
  if (src === 'GB') {
    const r: RegimeResult = { regime: 'uk_gdpr', label: 'UK GDPR', outcome: 'allowed', reasons: [] }
    if (D?.eea || D?.ukAdequacy === 'full') r.reasons.push(`UK adequacy regulations cover ${dName}.`)
    else if (D?.ukAdequacy === 'partial' && mech === 'adequacy') r.reasons.push(`Relies on the importer's certification under the UK Extension to the Data Privacy Framework.`)
    else if (mech === 'idta' || mech === 'uk_addendum' || mech === 'bcr') {
      r.needsTia = true
      if (tiaDone) {
        r.outcome = 'allowed_with_safeguards'
        r.reasons.push(`${mechLabel} in place and the transfer risk assessment is concluded.`)
      } else {
        r.outcome = 'tia_required'
        r.reasons.push(`${dName} has no UK adequacy. ${mechLabel} is in place, but a transfer risk assessment is needed.`)
      }
    } else {
      r.outcome = 'restricted'
      r.reasons.push(`${dName} has no UK adequacy. Use the IDTA or the UK Addendum to the EU SCCs${mech === 'scc' ? ' — EU SCCs alone are not valid for UK transfers' : ''}.`)
    }
    regimes.push(r)
  }

  // DPDP s.16 — data leaving India, plus sector localisation rules
  if (src === 'IN') {
    const r: RegimeResult = { regime: 'dpdp', label: 'DPDP', outcome: 'allowed', reasons: [] }
    if (DPDP_RESTRICTED.includes(dst)) {
      r.outcome = 'prohibited'
      r.reasons.push(`The Government has restricted transfers to ${dName} under DPDP s.16.`)
    } else r.reasons.push(`DPDP s.16 allows transfers to any country the Government hasn't restricted. ${dName} is not restricted (no country is yet).`)
    regimes.push(r)

    const cats: string[] = flow?.dataCategories || []
    for (const rule of localisationRules || []) {
      const sectors = RULE_SECTORS[rule.key]
      if (sectors && !sectors.includes(input.sector || '')) continue
      const hit = (rule.dataCategories || []).filter((c) => cats.includes(c))
      if (!hit.length) continue
      const lr: RegimeResult = { regime: rule.regime, label: rule.regime === 'cert_in' ? 'CERT-In' : rule.regime.toUpperCase(), outcome: 'restricted', reasons: [], rule: rule.key }
      if (rule.effect === 'local_copy' && flow?.localCopy) {
        lr.outcome = 'allowed'
        lr.reasons.push(`${rule.title}. A copy is kept in India, so the rule is met.`)
      } else {
        lr.reasons.push(`${rule.title}.`, rule.detail)
        if (rule.effect === 'local_copy') lr.reasons.push('Fix: keep a copy in India (then tick "A copy stays in India" on the flow).')
      }
      regimes.push(lr)
    }
  }

  if (!regimes.length) {
    regimes.push({ regime: 'other', label: 'Transfer rules', outcome: 'allowed', reasons: [`GDPR, UK GDPR and DPDP don't restrict data leaving ${sName}.`] })
  }

  const outcome = worst(regimes.map((r) => r.outcome))
  const needsTia = regimes.some((r) => r.needsTia)
  const transferStatus = outcome === 'restricted' || outcome === 'prohibited' ? 'restricted' : outcome === 'tia_required' ? 'tia_required' : needsTia && tiaDone ? 'tia_concluded' : 'allowed'
  const summary = regimes.map((r) => `${r.label}: ${OUTCOME_SHORT[r.outcome]}`).join(' · ')
  return { crossBorder: true, regimes, outcome, needsTia, tiaConcluded: needsTia && tiaDone, transferStatus, summary }
}
