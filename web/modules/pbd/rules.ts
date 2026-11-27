// Privacy-by-design rules, shared by the server module (server/modules/pbd.ts) and the web pages.
// Pure functions only — no React, no server imports — so both sides can use them.

export type Outcome = 'no_impact' | 'review' | 'vendor_assessment' | 'dpia_screening'
export const OUTCOME_ORDER: Outcome[] = ['no_impact', 'review', 'vendor_assessment', 'dpia_screening']

export const OUTCOME_LABEL: Record<Outcome, string> = {
  no_impact: 'No privacy impact',
  review: 'Privacy review',
  vendor_assessment: 'Vendor assessment',
  dpia_screening: 'DPIA screening',
}

export const OUTCOME_TONE: Record<Outcome, 'success' | 'info' | 'warning' | 'danger'> = {
  no_impact: 'success',
  review: 'info',
  vendor_assessment: 'warning',
  dpia_screening: 'danger',
}

export const OUTCOME_HELP: Record<Outcome, string> = {
  no_impact: 'Nothing changes for personal data. The screening closes by itself and the team can carry on.',
  review: 'The privacy team takes a short look and the register gets a draft change before the feature ships.',
  vendor_assessment: 'A new vendor or SDK will receive personal data. It goes into vendor onboarding for an assessment and a DPA.',
  dpia_screening: 'AI, automated decisions, children or sensitive data are involved. A DPIA screening is requested before build.',
}

export interface Answers {
  newData: boolean
  newPurpose: boolean
  newVendor: boolean
  aiDecisions: boolean
  childrenSensitive: boolean
}

export const EMPTY_ANSWERS: Answers = { newData: false, newPurpose: false, newVendor: false, aiDecisions: false, childrenSensitive: false }

export const QUESTIONS: Array<{ key: keyof Answers; short: string; text: string; help: string; yes: string }> = [
  {
    key: 'newData',
    short: 'New personal data',
    text: 'Will it collect or use personal data we do not use today?',
    help: 'New form fields, new events sent to analytics, new uploads — or existing data used in a new place.',
    yes: 'Opens a draft change in the register',
  },
  {
    key: 'newPurpose',
    short: 'New purpose',
    text: 'Will personal data be used for a new purpose?',
    help: 'For example support chats used to train a model, or cycle data used for marketing.',
    yes: 'Opens a draft change in the register',
  },
  {
    key: 'newVendor',
    short: 'New vendor or SDK',
    text: 'Does it add a new vendor, SDK or outside service?',
    help: 'Any third party that will receive or store personal data — free SDKs and APIs count too.',
    yes: 'Adds the vendor to onboarding for an assessment',
  },
  {
    key: 'aiDecisions',
    short: 'AI or automated decisions',
    text: 'Does it use AI or make automated decisions about people?',
    help: 'Scores, predictions, recommendations or flags that change what a person sees or gets.',
    yes: 'Requests a DPIA screening',
  },
  {
    key: 'childrenSensitive',
    short: 'Children or sensitive data',
    text: "Does it involve children's data or sensitive data?",
    help: 'Health or reproductive health, biometrics, precise location, financial details, government IDs — or users under 18.',
    yes: 'Requests a DPIA screening',
  },
]

export function outcomeRank(o: Outcome | string | null | undefined): number {
  const i = OUTCOME_ORDER.indexOf(o as Outcome)
  return i < 0 ? 0 : i
}

/** The higher of two outcomes. AI triage can raise the rule's outcome, never lower it. */
export function maxOutcome(a: Outcome, b?: Outcome | string | null): Outcome {
  if (!b || !OUTCOME_ORDER.includes(b as Outcome)) return a
  return outcomeRank(b) > outcomeRank(a) ? (b as Outcome) : a
}

export type FollowUp = 'review_task' | 'draft_activity' | 'vendor_onboarding' | 'dpia_screening' | 'reopen_dpia'

export const FOLLOW_UP_LABEL: Record<FollowUp, string> = {
  review_task: 'A review task for the privacy team',
  draft_activity: 'A draft change in the register (ROPA)',
  vendor_onboarding: 'The vendor added to onboarding, with a tier',
  dpia_screening: 'A DPIA screening request',
  reopen_dpia: 'The DPIA review reopened for activities that use the systems touched',
}

/** The deterministic rule: which outcome and which follow-ups the five answers lead to. */
export function ruleOutcome(a: Partial<Answers>, opts: { systemsTouched?: number } = {}): { outcome: Outcome; reasons: string[]; followUps: FollowUp[] } {
  const reasons: string[] = []
  const followUps: FollowUp[] = []
  let outcome: Outcome = 'no_impact'
  if (a.newData) reasons.push('It uses personal data we do not use today.')
  if (a.newPurpose) reasons.push('Personal data would be used for a new purpose.')
  if (a.newData || a.newPurpose) {
    outcome = maxOutcome(outcome, 'review')
    followUps.push('draft_activity')
  }
  if (a.newVendor) {
    reasons.push('A new vendor or SDK would receive personal data.')
    outcome = maxOutcome(outcome, 'vendor_assessment')
    followUps.push('vendor_onboarding')
  }
  if (a.aiDecisions) reasons.push('AI or automated decisions about people are involved.')
  if (a.childrenSensitive) reasons.push("Children's data or sensitive data is involved.")
  if (a.aiDecisions || a.childrenSensitive) {
    outcome = maxOutcome(outcome, 'dpia_screening')
    followUps.push('dpia_screening')
  }
  if (opts.systemsTouched && opts.systemsTouched > 0) {
    reasons.push(`It changes ${opts.systemsTouched === 1 ? 'a system' : `${opts.systemsTouched} systems`} already used by processing activities.`)
    outcome = maxOutcome(outcome, 'review')
    followUps.push('reopen_dpia')
  }
  if (outcome !== 'no_impact') followUps.unshift('review_task')
  if (!reasons.length) reasons.push('All five answers are "no" — nothing changes for personal data.')
  return { outcome, reasons, followUps }
}

// ------------------------------------------------------------------ vendor tier (same rules as the vendors module)
export type Volume = 'none' | 'lt_1k' | '1k_100k' | 'gt_100k'
export const VOLUME_OPTIONS: Array<{ value: Volume; label: string }> = [
  { value: 'none', label: 'No personal data' },
  { value: 'lt_1k', label: 'Fewer than 1,000 people' },
  { value: '1k_100k', label: '1,000 – 100,000 people' },
  { value: 'gt_100k', label: 'More than 100,000 people' },
]

export interface TierInput {
  dataCategories: string[]
  children?: boolean
  volume?: Volume | string | null
  productionAccess?: boolean
  countries: string[]
  homeCountry?: string | null
}

type CatalogLike = { dataCategories: Array<{ key: string; label: string; special: boolean }>; countries: Array<{ code: string; name: string; eea: boolean; euAdequacy: string }> }

/** Tier 1 if sensitive or children's data, more than 100k people, production access, or a transfer to a country without full adequacy; Tier 3 if no personal data; else Tier 2. */
export function vendorTier(input: TierInput, catalog: CatalogLike): { tier: '1' | '2' | '3'; reasons: string[] } {
  const cats = input.dataCategories || []
  if (!cats.length && (!input.volume || input.volume === 'none')) return { tier: '3', reasons: ['It will not touch personal data.'] }
  const reasons: string[] = []
  const special = cats.map((k) => catalog.dataCategories.find((c) => c.key === k)).filter((c) => c && c.special) as Array<{ label: string }>
  if (special.length) reasons.push(`Sensitive data: ${special.map((c) => c.label).join(', ')}.`)
  if (input.children) reasons.push("It involves children's data.")
  if (input.volume === 'gt_100k') reasons.push('More than 100,000 people are affected.')
  if (input.productionAccess) reasons.push('The vendor gets access to our production systems.')
  const home = String(input.homeCountry || 'IN').toUpperCase()
  const abroad = (input.countries || []).filter((c) => c && c.toUpperCase() !== home)
  const noAdequacy = abroad
    .map((code) => catalog.countries.find((c) => c.code === code.toUpperCase()) || { code, name: code, eea: false, euAdequacy: 'none' })
    .filter((c) => !c.eea && c.euAdequacy !== 'full')
  if (noAdequacy.length) reasons.push(`Personal data goes abroad to ${noAdequacy.map((c) => c.name).join(', ')}, without a full adequacy decision.`)
  if (reasons.length) return { tier: '1', reasons }
  return { tier: '2', reasons: ['Personal data, but nothing sensitive, fewer than 100,000 people, no production access and no transfer to a country without adequacy.'] }
}

export const TIER_LABEL: Record<string, string> = { '1': 'Tier 1 — high', '2': 'Tier 2 — medium', '3': 'Tier 3 — low' }
export const TIER_TONE: Record<string, 'danger' | 'warning' | 'info'> = { '1': 'danger', '2': 'warning', '3': 'info' }
export const TIER_CADENCE: Record<string, string> = { '1': 'Reassessed every year', '2': 'Reassessed every 2 years', '3': 'Reassessed every 3 years' }

// ------------------------------------------------------------------ purchase request checklist
export interface ChecklistItem {
  key: string
  label: string
  ok: boolean
  blocking: boolean
  detail: string
}

const ASSESSED_STATUSES = ['reviewed', 'approved', 'completed', 'done']

/** True when the vendor has a reviewed assessment (vendors module record or the spine hint fields). */
export function vendorAssessed(vendor: any, assessments: Array<{ data: any }> = []): boolean {
  const d = vendor?.data || vendor || {}
  if (ASSESSED_STATUSES.includes(String(d.assessmentStatus || '').toLowerCase())) return true
  if (d.lastAssessedAt || d.assessedAt) return true
  const id = vendor?.id
  return assessments.some((a) => a.data?.vendorId === id && ASSESSED_STATUSES.includes(String(a.data?.status || '').toLowerCase()))
}

export function dpaOk(vendor: any, tier?: string): boolean {
  const s = String((vendor?.data || vendor || {}).dpaStatus || 'none')
  return s === 'signed' || (s === 'not_required' && tier === '3')
}

export function purchaseChecklist(p: any, vendor: any, assessments: Array<{ data: any }> = []): { items: ChecklistItem[]; ready: boolean; approved: boolean; label: string; tone: 'success' | 'danger' | 'warning' | 'info'; blockedBy: 'dpa' | 'assessment' | null } {
  const d = p?.data || p || {}
  const v = vendor?.data || {}
  const assessed = vendorAssessed(vendor, assessments)
  const dpa = dpaOk(vendor, d.tier)
  const sent = !!(d.questionnaireSentAt || v.questionnaireSentAt) || assessed
  const items: ChecklistItem[] = [
    { key: 'screened', label: 'Privacy screening done', ok: true, blocking: false, detail: d.screeningRef ? `Screening ${d.screeningRef}` : 'Screened at intake' },
    { key: 'vendor', label: 'Vendor in the register', ok: !!vendor, blocking: true, detail: vendor ? `${v.name} · ${v.status === 'onboarding' ? 'in onboarding' : v.status || 'active'}` : 'Vendor record missing' },
    { key: 'tier', label: 'Tier set by the rules', ok: !!d.tier, blocking: false, detail: d.tier ? `${TIER_LABEL[d.tier]} · ${TIER_CADENCE[d.tier]}` : 'Not tiered yet' },
    { key: 'questionnaire', label: 'Questionnaire sent to the vendor', ok: sent, blocking: false, detail: sent ? (d.questionnaireSentAt || v.questionnaireSentAt ? 'Private link sent to the vendor contact' : 'Covered by the reviewed assessment') : 'Not sent yet' },
    { key: 'assessment', label: 'Assessment reviewed', ok: assessed, blocking: true, detail: assessed ? 'The privacy team reviewed the answers' : 'Waiting for the vendor answers and a review' },
    { key: 'dpa', label: 'Data processing agreement signed', ok: dpa, blocking: true, detail: dpa ? 'Signed' : `DPA status: ${String(v.dpaStatus || 'none').replace(/_/g, ' ')}` },
    { key: 'register', label: 'Register updated', ok: !!d.activityId, blocking: false, detail: d.activityId ? 'Linked to a processing activity' : 'Recommended: add the vendor to an activity' },
  ]
  const approved = d.status === 'po_approved'
  const ready = !!vendor && assessed && dpa
  const blockedBy = ready ? null : !dpa ? 'dpa' : 'assessment'
  const label = approved ? 'Purchase order approved' : ready ? 'Ready for PO approval' : blockedBy === 'dpa' ? 'Blocked — needs DPA' : 'Blocked — needs assessment'
  const tone = approved ? 'info' : ready ? 'success' : 'danger'
  return { items, ready, approved, label, tone, blockedBy }
}

export const SOURCE_LABEL: Record<string, string> = { form: 'Form', jira: 'Jira', github: 'GitHub', webhook: 'Webhook', procurement: 'Purchase request', change: 'Change ticket' }

export const FINDING_KIND_LABEL: Record<string, string> = {
  new_pii_field: 'New personal-data field',
  new_sdk: 'New third-party SDK',
  pii_in_logs: 'Personal data in logs',
}
