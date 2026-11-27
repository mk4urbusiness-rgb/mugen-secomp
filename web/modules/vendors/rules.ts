// Vendor rules — plain functions shared by the server module (server/modules/vendors.ts)
// and the web pages, so the tier shown on screen and the tier stored on the record agree.
// No imports on purpose: this file is bundled for the browser and run by the server.

type R = { id: string; data: any; orgId?: string | null; createdAt?: string; updatedAt?: string }

export const DAY_MS = 86400000

/** Reassessment cadence by tier. */
export const TIER_CADENCE_DAYS: Record<string, number> = { '1': 365, '2': 730, '3': 1095 }
export const TIER_CADENCE_LABEL: Record<string, string> = { '1': 'every year', '2': 'every 2 years', '3': 'every 3 years' }
export const TIER_LABEL: Record<string, string> = { '1': 'Tier 1 · high', '2': 'Tier 2 · medium', '3': 'Tier 3 · low' }

export const BAND_LABEL: Record<string, string> = {
  lt_1k: 'fewer than 1,000 people',
  '1k_10k': '1,000 – 10,000 people',
  '10k_100k': '10,000 – 100,000 people',
  '100k_1m': '100,000 – 1 million people',
  gt_1m: 'more than 1 million people',
}
const BAND_ORDER = ['lt_1k', '1k_10k', '10k_100k', '100k_1m', 'gt_1m']
export const BIG_BANDS = ['100k_1m', 'gt_1m']

export const DOC_KIND_LABEL: Record<string, string> = {
  soc2: 'SOC 2 report',
  iso_cert: 'ISO certificate',
  dpa: 'Data processing agreement',
  privacy_policy: 'Privacy policy',
  subprocessor_list: 'Sub-processor list',
  pen_test: 'Penetration test summary',
  other: 'Other document',
}

export const ROLE_LABEL: Record<string, string> = {
  processor: 'Processor',
  sub_processor: 'Sub-processor',
  controller: 'Independent controller',
  joint_controller: 'Joint controller',
}

export function addDays(from: string | number | Date, days: number): string {
  return new Date(new Date(from).getTime() + days * DAY_MS).toISOString()
}

export function daysUntil(iso: string | null | undefined, now: number = Date.now()): number | null {
  if (!iso) return null
  return Math.ceil((new Date(iso).getTime() - now) / DAY_MS)
}

export function countryOf(catalog: any, code: string | null | undefined): any {
  if (!code) return null
  return (catalog?.countries || []).find((c: any) => c.code === code) || null
}

export function countryName(catalog: any, code: string | null | undefined): string {
  if (!code) return '—'
  return countryOf(catalog, code)?.name || code
}

/** Short label for a data category: "Health and medical data", without the bracketed examples. */
export function catLabel(catalog: any, key: string): string {
  const c = (catalog?.dataCategories || []).find((x: any) => x.key === key)
  if (!c) return key.replace(/_/g, ' ')
  return String(c.label).replace(/\s*\(.*\)\s*$/, '')
}

export function isSpecialCat(catalog: any, key: string): boolean {
  return !!(catalog?.dataCategories || []).find((x: any) => x.key === key)?.special
}

function joinList(items: string[]): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

// ------------------------------------------------------------------ transfers
/**
 * Why a flow counts as a transfer without adequacy (or null when it does not).
 * EU/EEA source → destination needs full EU adequacy; UK source → UK adequacy;
 * India (DPDP) → allowed unless restricted (s.16 negative list, sector rules such as CERT-In logs).
 */
export function adequacyGap(flow: any, catalog: any, vendor?: any): string | null {
  const s = flow?.sourceCountry
  const d = flow?.destCountry
  if (!s || !d || s === d) return null
  const cs = countryOf(catalog, s)
  const cd = countryOf(catalog, d)
  const sName = cs?.name || s
  const dName = cd?.name || d
  const fromUk = s === 'GB' || flow.regime === 'uk_gdpr'
  const fromEu = !fromUk && (cs?.eea || flow.regime === 'gdpr')
  if (fromUk) {
    if (cd?.ukAdequacy === 'full' || cd?.eea) return null
    return `${sName} → ${dName}: ${dName} has ${cd?.ukAdequacy === 'partial' ? 'only partial' : 'no'} UK adequacy.`
  }
  if (fromEu) {
    if (cd?.eea || cd?.euAdequacy === 'full') return null
    if (cd?.euAdequacy === 'partial' && vendor?.dpfCertified) return null
    return `${sName} → ${dName}: ${cd?.euAdequacy === 'partial' ? `${dName} is only partly adequate (certified companies only)` : `${dName} has no EU adequacy decision`}.`
  }
  if (flow.transferStatus === 'restricted') return `${sName} → ${dName}: ${flow.restrictionReason || 'this transfer is restricted.'}`
  return null
}

/** Does this flow need standard contractual clauses (EU) or an IDTA / UK Addendum (UK)? */
export function transferNeedsClauses(flow: any, catalog: any): { needs: boolean; kind: 'scc' | 'idta'; reason: string } {
  const s = flow?.sourceCountry
  const d = flow?.destCountry
  const cs = countryOf(catalog, s)
  const cd = countryOf(catalog, d)
  if (!s || !d || s === d) return { needs: false, kind: 'scc', reason: 'The data stays in one country.' }
  const fromUk = s === 'GB' || flow.regime === 'uk_gdpr'
  const fromEu = !fromUk && (cs?.eea || flow.regime === 'gdpr')
  if (fromUk) {
    if (cd?.ukAdequacy === 'full' || cd?.eea) return { needs: false, kind: 'idta', reason: `${cd?.name || d} has a UK data bridge.` }
    return { needs: true, kind: 'idta', reason: `UK data going to ${cd?.name || d}, which has no full UK adequacy — use the IDTA or the UK Addendum.` }
  }
  if (fromEu) {
    if (cd?.eea || cd?.euAdequacy === 'full') return { needs: false, kind: 'scc', reason: `${cd?.name || d} is adequate for the EU.` }
    return { needs: true, kind: 'scc', reason: `EU data going to ${cd?.name || d}, which ${cd?.euAdequacy === 'partial' ? 'is only partly adequate' : 'has no EU adequacy decision'} — Art. 46 safeguards (SCCs) are needed.` }
  }
  return { needs: false, kind: 'scc', reason: 'Indian data: DPDP allows transfers unless the country is restricted (s.16); no SCCs needed.' }
}

// ------------------------------------------------------------------ what a vendor touches
export interface Spine {
  activities: R[]
  flows: R[]
  systems: R[]
}

export interface VendorFacts {
  systems: R[]
  activities: R[]
  flows: R[]
  dataCategories: string[]
  special: string[]
  childActivities: R[]
  maxBand: string | null
  bigActivities: R[]
  transfers: Array<{ flowId: string; text: string }>
  countries: string[]
  personalData: boolean
}

export function vendorFacts(v: R, spine: Spine, catalog: any): VendorFacts {
  const d = v.data || {}
  const sysIds: string[] = d.systemIds || []
  const systems = spine.systems.filter((s) => s.data?.vendorId === v.id || sysIds.includes(s.id))
  const activities = spine.activities.filter((a) => (a.data?.vendorIds || []).includes(v.id))
  const flows = spine.flows.filter(
    (f) => (f.data?.destType === 'vendor' && f.data?.destId === v.id) || (f.data?.sourceType === 'vendor' && f.data?.sourceId === v.id),
  )
  const cats = new Set<string>()
  for (const s of systems) for (const c of s.data?.dataCategories || []) cats.add(c)
  for (const f of flows) for (const c of f.data?.dataCategories || []) cats.add(c)
  for (const c of d.dataCategories || []) cats.add(c)
  if (!cats.size) for (const a of activities) for (const c of a.data?.dataCategories || []) cats.add(c)
  const dataCategories = [...cats]
  const special = dataCategories.filter((c) => isSpecialCat(catalog, c))
  const childActivities = activities.filter((a) => a.data?.children || (a.data?.subjectCategories || []).includes('children'))
  let maxBand: string | null = d.peopleBand || null
  for (const a of activities) {
    const b = a.data?.volumeBand
    if (b && (!maxBand || BAND_ORDER.indexOf(b) > BAND_ORDER.indexOf(maxBand))) maxBand = b
  }
  const bigActivities = activities.filter((a) => BIG_BANDS.includes(a.data?.volumeBand))
  const transfers: Array<{ flowId: string; text: string }> = []
  for (const f of flows) {
    const gap = adequacyGap(f.data, catalog, d)
    if (gap) transfers.push({ flowId: f.id, text: gap })
  }
  const countries = [...new Set([d.country, ...flows.map((f) => f.data?.destCountry), ...systems.map((s) => s.data?.country)].filter(Boolean))] as string[]
  const intake = Array.isArray(d.tierReasons) && d.tierReasons.length > 0
  const personalData = d.personalData === false ? false : dataCategories.length > 0 || activities.length > 0 || !!d.productionAccess || d.personalData === true || intake
  return { systems, activities, flows, dataCategories, special, childActivities, maxBand, bigActivities, transfers, countries, personalData }
}

export interface TierRule {
  key: string
  label: string
  met: boolean
  detail: string
}

export interface TierResult {
  tier: '1' | '2' | '3'
  rules: TierRule[]
  summary: string
  facts: VendorFacts
}

/**
 * Tier 1 if special/sensitive or children's data, more than 100,000 people, access to production
 * systems, or a transfer without adequacy. Tier 3 if no personal data. Otherwise Tier 2.
 */
export function computeTier(v: R, spine: Spine, catalog: any): TierResult {
  const f = vendorFacts(v, spine, catalog)
  const act = (a: R) => `${a.data?.ref ? a.data.ref + ' ' : ''}${a.data?.name || ''}`.trim()
  const rules: TierRule[] = [
    {
      key: 'special',
      label: 'Special or sensitive data',
      met: f.special.length > 0,
      detail: f.special.length
        ? `Handles ${joinList(f.special.map((c) => catLabel(catalog, c).toLowerCase()))}.`
        : 'No special-category data in its systems or flows.',
    },
    {
      key: 'children',
      label: "Children's data",
      met: f.childActivities.length > 0,
      detail: f.childActivities.length ? `${joinList(f.childActivities.map(act))} include${f.childActivities.length === 1 ? 's' : ''} children.` : 'None of its activities involve children.',
    },
    {
      key: 'volume',
      label: 'More than 100,000 people',
      met: f.bigActivities.length > 0 || BIG_BANDS.includes(v.data?.peopleBand),
      detail: f.bigActivities.length
        ? `${act(f.bigActivities[0])} covers ${BAND_LABEL[f.bigActivities[0].data.volumeBand]}.`
        : f.maxBand
          ? `Covers ${BAND_LABEL[f.maxBand] || f.maxBand}.`
          : 'No volume recorded for its activities.',
    },
    {
      key: 'production',
      label: 'Access to production systems',
      met: !!v.data?.productionAccess,
      detail: v.data?.productionAccess ? v.data?.productionAccessNote || 'Its staff can reach our production systems.' : 'No access to our production systems.',
    },
    {
      key: 'transfer',
      label: 'Transfer without adequacy',
      met: f.transfers.length > 0,
      detail: f.transfers.length ? f.transfers.map((t) => t.text).join(' ') : 'No transfer to a country without adequacy.',
    },
  ]
  // Tier reasons recorded by another part of the app (e.g. the purchase-request intake in privacy by design).
  if (Array.isArray(v.data?.tierReasons) && v.data.tierReasons.length)
    rules.push({ key: 'intake', label: 'Purchase request answers', met: v.data.tier === '1', detail: v.data.tierReasons.join(' ') })
  const met = rules.filter((r) => r.met)
  const tier: '1' | '2' | '3' = met.length ? '1' : f.personalData ? '2' : '3'
  const summary =
    tier === '1'
      ? `Tier 1 because of: ${joinList(met.map((r) => r.label.charAt(0).toLowerCase() + r.label.slice(1)))}.`
      : tier === '2'
        ? 'Tier 2: it handles personal data, but none of the Tier 1 triggers apply.'
        : 'Tier 3: it does not handle personal data.'
  return { tier, rules, summary, facts: f }
}

// ------------------------------------------------------------------ questionnaires
export interface Question {
  key: string
  text: string
  type: 'boolean' | 'text' | 'single'
  options?: string[]
  riskIf?: any
}

export function questionnaireKey(tier: string | null | undefined): 'tier1' | 'tier2' | 'tier3' {
  return tier === '1' ? 'tier1' : tier === '3' ? 'tier3' : 'tier2'
}

export function isAnswered(ans: any): boolean {
  return !(ans === undefined || ans === null || ans === '')
}

export function isRisk(q: Question, ans: any): boolean {
  if (!isAnswered(ans) || q.riskIf === undefined) return false
  if (Array.isArray(q.riskIf)) return q.riskIf.includes(ans)
  return ans === q.riskIf
}

export function answerText(q: Question, ans: any): string {
  if (!isAnswered(ans)) return '—'
  if (q.type === 'boolean') return ans ? 'Yes' : 'No'
  return String(ans)
}

export function scoreAnswers(questions: Question[], answers: Record<string, any>) {
  const answered = questions.filter((q) => isAnswered(answers?.[q.key]))
  const flags = questions.filter((q) => isRisk(q, answers?.[q.key])).map((q) => ({ key: q.key, text: q.text, answer: answerText(q, answers[q.key]) }))
  const score = answered.length ? Math.round((100 * (answered.length - flags.length)) / answered.length) : 0
  return { total: questions.length, answered: answered.length, flags, score }
}

export function nextReassessment(tier: string | null | undefined, reviewedAt: string | null | undefined): string | null {
  if (!reviewedAt) return null
  return addDays(reviewedAt, TIER_CADENCE_DAYS[tier || '2'] || 730)
}
