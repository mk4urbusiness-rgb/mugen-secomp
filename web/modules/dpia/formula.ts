// DPIA rules shared by server/modules/dpia.ts, server/modules/ropa.ts and the web pages:
// the scoring formula, pre-ticks from the record, staleness, the 11-step process, the document sections
// and the EU AI Act classification rules. Pure TypeScript — no React.

export interface Formula {
  noneScore: number
  oneScreeningScore: number
  twoScreeningScore: number
  highRiskScore: number
  recommendedAt: number
  requiredAt: number
  reviewMonthsRequired: number
  reviewMonthsHigh: number
  comboNeedsScreening: boolean
}

export const DEFAULT_FORMULA: Formula = {
  noneScore: 1,
  oneScreeningScore: 2,
  twoScreeningScore: 3,
  highRiskScore: 5,
  recommendedAt: 2,
  requiredAt: 3,
  reviewMonthsRequired: 18,
  reviewMonthsHigh: 12,
  comboNeedsScreening: true,
}

export const FORMULA_FIELDS: Array<{ key: keyof Formula; label: string; help: string; kind: 'score' | 'months' | 'bool' }> = [
  { key: 'noneScore', label: 'Score when nothing is ticked', help: 'No screening criterion and no high-risk item.', kind: 'score' },
  { key: 'oneScreeningScore', label: 'Score for one screening criterion', help: 'Exactly one of the 8 screening criteria.', kind: 'score' },
  { key: 'twoScreeningScore', label: 'Score for two or more screening criteria', help: 'The EDPB rule of thumb: two criteria usually mean a DPIA.', kind: 'score' },
  { key: 'highRiskScore', label: 'Score for any high-risk item', help: 'Any of the 12 high-risk items.', kind: 'score' },
  { key: 'recommendedAt', label: 'A DPIA is recommended from score', help: 'The organisation decides, and writes down why.', kind: 'score' },
  { key: 'requiredAt', label: 'A DPIA is required from score', help: 'Declining needs a reason of at least 40 characters.', kind: 'score' },
  { key: 'reviewMonthsRequired', label: 'Review every (months) when required', help: 'For required DPIAs below the high-risk score.', kind: 'months' },
  { key: 'reviewMonthsHigh', label: 'Review every (months) when high risk', help: 'For the high-risk score.', kind: 'months' },
  { key: 'comboNeedsScreening', label: '"Combination" items count only with a screening criterion', help: 'EDPB: some items only matter together with another criterion.', kind: 'bool' },
]

export interface Criterion {
  key: string
  list: 'screening' | 'high_risk'
  label: string
  help?: string
  combinationOnly?: boolean
  suggestedBy?: string[]
}

export type Decision = 'not_required' | 'recommended' | 'required'

export interface ScoreResult {
  score: number
  decision: Decision
  riskLevel: 'low' | 'medium' | 'high'
  reviewMonths: number | null
  screening: string[]
  highRisk: string[]
  ignored: string[]
  lines: string[]
}

export const DECISION_LABEL: Record<string, string> = {
  not_required: 'Not required',
  recommended: 'Recommended',
  required: 'Required',
}

export function scoreDpia(ticked: string[] | Record<string, any>, criteria: Criterion[], f: Formula = DEFAULT_FORMULA): ScoreResult {
  const keys = Array.isArray(ticked) ? ticked : Object.keys(ticked || {}).filter((k) => (ticked as any)[k])
  const byKey = new Map(criteria.map((c) => [c.key, c]))
  const screening = keys.filter((k) => byKey.get(k)?.list === 'screening')
  const hrAll = keys.filter((k) => byKey.get(k)?.list === 'high_risk')
  const ignored = f.comboNeedsScreening && !screening.length ? hrAll.filter((k) => byKey.get(k)?.combinationOnly) : []
  const highRisk = hrAll.filter((k) => !ignored.includes(k))
  let score = f.noneScore
  const lines: string[] = []
  if (highRisk.length) {
    score = f.highRiskScore
    lines.push(`${highRisk.length} high-risk item${highRisk.length > 1 ? 's' : ''} ticked → score ${score}.`)
  } else if (screening.length >= 2) {
    score = f.twoScreeningScore
    lines.push(`${screening.length} screening criteria ticked → score ${score}.`)
  } else if (screening.length === 1) {
    score = f.oneScreeningScore
    lines.push(`One screening criterion ticked → score ${score}.`)
  } else lines.push(`Nothing ticked → score ${score}.`)
  for (const k of ignored) lines.push(`"${byKey.get(k)?.label}" only counts together with a screening criterion, so it is not counted.`)
  const decision: Decision = score >= f.requiredAt ? 'required' : score >= f.recommendedAt ? 'recommended' : 'not_required'
  const riskLevel = score >= f.highRiskScore ? 'high' : decision === 'required' ? 'medium' : 'low'
  const reviewMonths = decision === 'required' ? (score >= f.highRiskScore ? f.reviewMonthsHigh : f.reviewMonthsRequired) : null
  if (decision === 'required') lines.push(`A DPIA is required. Review it every ${reviewMonths} months.`)
  else if (decision === 'recommended') lines.push('A DPIA is recommended: the organisation decides, and writes down why.')
  else lines.push('No DPIA is needed. Screen again if the processing changes.')
  return { score, decision, riskLevel, reviewMonths, screening, highRisk, ignored, lines }
}

const HIGH_VOLUME = ['100k_1m', 'gt_1m']
const SPECIAL = ['health', 'reproductive_health', 'genetic', 'biometric', 'sex_life', 'racial_ethnic', 'religious', 'political', 'trade_union', 'criminal']
const VOLUME_LABEL: Record<string, string> = { lt_1k: 'fewer than 1,000', '1k_10k': '1,000–10,000', '10k_100k': '10,000–100,000', '100k_1m': '100,000–1 million', gt_1m: 'more than 1 million' }

/** "The record suggests …" — pre-ticks with a plain reason, from the activity's own answers. */
export function suggestCriteria(act: any, opts: { aiSystem?: boolean } = {}): Record<string, string> {
  const s: Record<string, string> = {}
  if (!act) return s
  const cats: string[] = act.dataCategories || []
  const subj: string[] = act.subjectCategories || []
  const sources: string[] = act.sources || []
  const special = cats.filter((c) => SPECIAL.includes(c))
  const large = HIGH_VOLUME.includes(act.volumeBand)
  const ai = opts.aiSystem || /machine.learning|\bml\b|\bai\b|model|algorithm|score/i.test(`${act.description || ''} ${act.name || ''}`)
  const tracking = cats.includes('location') || cats.includes('behavioural')
  const vulnerable = act.children ? 'children' : subj.find((x) => ['children', 'patients', 'employees'].includes(x))
  if (act.profiling) s.evaluation_scoring = 'The record says people are profiled.'
  if (act.automatedDecisions) {
    s.automated_decisions = 'The record says decisions are made automatically.'
    s.prevents_rights = 'Automated decisions can stop someone getting a service.'
  }
  if (act.profiling || tracking) s.systematic_monitoring = tracking ? 'Location or behavioural data is recorded.' : 'People are profiled over time.'
  if (act.specialCategories || special.length || cats.includes('financial') || cats.includes('location'))
    s.sensitive_data = special.length ? `Special category data is recorded (${special.map((x) => x.replace(/_/g, ' ')).join(', ')}).` : 'Highly personal data (financial or location) is recorded.'
  if (large) s.large_scale = `About ${VOLUME_LABEL[act.volumeBand]} people.`
  if (vulnerable) s.vulnerable_subjects = vulnerable === 'children' ? "Children's data is included." : `The people concerned include ${vulnerable}.`
  if (ai) s.innovative_technology = 'The description mentions a model, an algorithm or AI.'
  if (act.profiling && act.automatedDecisions) s.extensive_profiling = 'Profiling is used together with automated decisions.'
  if ((act.specialCategories || special.length) && large) s.large_scale_special = 'Special category data about many people.'
  if (cats.includes('images') && sources.includes('devices')) s.public_monitoring = 'Camera images collected by devices — for example CCTV.'
  if (ai) s.innovative_tech_combo = 'New technology combined with another criterion.'
  if (act.automatedDecisions && (act.specialCategories || act.profiling)) s.access_decisions = 'Automated decisions may decide access to a service.'
  if (act.profiling && large) s.large_scale_profiling = 'Profiling of many people.'
  if (cats.includes('biometric') || cats.includes('genetic')) s.biometric_genetic = 'Biometric or genetic data is recorded.'
  if (sources.length > 1) s.data_matching = `Data comes from ${sources.length} sources.`
  if (sources.some((x) => ['another_controller', 'third_party', 'public_source'].includes(x))) s.invisible_processing = 'Some data comes from another organisation, not the person.'
  if (tracking || act.profiling) s.tracking = tracking ? 'Location or behavioural data is tracked.' : 'Behaviour is profiled.'
  if (act.children && act.profiling) s.children_profiling = "Children's data is used for profiling."
  if (cats.includes('reproductive_health') || cats.includes('sex_life')) s.physical_harm = 'Reproductive-health data could put people at risk if it leaked.'
  return s
}

/** The facts a DPIA screening depends on. If these change, the assessment goes stale. */
export const BASIS_FIELDS: Array<[string, string]> = [
  ['purpose', 'Purpose'],
  ['dataCategories', 'Kinds of data'],
  ['subjectCategories', 'People concerned'],
  ['volumeBand', 'Number of people'],
  ['sources', 'Sources'],
  ['automatedDecisions', 'Automated decisions'],
  ['profiling', 'Profiling'],
  ['children', "Children's data"],
  ['specialCategories', 'Sensitive data'],
]

export function basisOf(act: any): Record<string, any> {
  const out: Record<string, any> = {}
  for (const [k] of BASIS_FIELDS) {
    const v = act?.[k]
    out[k] = Array.isArray(v) ? [...v].sort() : v === undefined ? null : v
  }
  return out
}

function same(a: any, b: any) {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
}

/** Labels of the screening facts that changed since the assessment. */
export function basisChanges(assessment: any, act: any): string[] {
  const b = assessment?.basis
  if (!b || !act) return []
  const now = basisOf(act)
  return BASIS_FIELDS.filter(([k]) => !same(b[k], now[k])).map(([, l]) => l)
}

export function isStale(assessment: any, act: any): boolean {
  if (!assessment) return false
  if (assessment.stale) return true
  return basisChanges(assessment, act).length > 0
}

export const PROCESS_STEPS: Array<{ key: string; label: string; help: string }> = [
  { key: 'describe', label: 'Describe the processing', help: 'What happens, why, with which data and systems (Art. 35(7)(a)).' },
  { key: 'processors', label: 'Check processors and their contracts', help: 'Every vendor that touches the data has a DPA.' },
  { key: 'consultation', label: 'Ask the people affected, or their representatives', help: 'User research, a works council or a patient group (Art. 35(9)).' },
  { key: 'dpo_advice', label: "Get the DPO's advice", help: 'The DPO must be asked (Art. 35(2)).' },
  { key: 'necessity', label: 'Check necessity and proportionality', help: 'Is every data item needed? Is there a less intrusive way?' },
  { key: 'risk_assessment', label: 'Assess the risks to people', help: 'Likelihood × impact on a 5×5 grid.' },
  { key: 'measures', label: 'Choose measures to reduce the risks', help: 'Link each risk to the measure that treats it.' },
  { key: 'record_outcome', label: 'Record the outcome', help: 'Including any disagreement with the DPO and why.' },
  { key: 'implement', label: 'Put the measures in place', help: 'Owners and dates for each measure.' },
  { key: 'prior_consultation', label: 'Consult the regulator if high risk remains', help: 'Art. 36 prior consultation — only when residual risk stays high.' },
  { key: 'keep_under_review', label: 'Keep it under review', help: 'Set the review date; re-screen when the processing changes.' },
]

export const DOC_SECTIONS: Array<{ key: string; title: string; help: string }> = [
  { key: 'description', title: '1. Systematic description of the processing', help: 'Nature, scope, context and purposes; data, people, systems, recipients, retention.' },
  { key: 'necessity', title: '2. Necessity and proportionality', help: 'Lawful basis, data minimisation, accuracy, retention, information to people, their rights, processors, transfers.' },
  { key: 'risks', title: '3. Risks to the rights and freedoms of people', help: 'Each risk with its likelihood, severity and source.' },
  { key: 'measures', title: '4. Measures to address the risks', help: 'Safeguards, security measures and mechanisms, linked to the risks they treat.' },
  { key: 'residual', title: '5. Residual risk and conclusion', help: 'What risk remains after the measures, and whether the regulator must be consulted.' },
  { key: 'dpo', title: "6. DPO's advice", help: "The DPO's advice and whether it was followed." },
  { key: 'signoff', title: '7. Sign-off', help: 'Who accepted the residual risk, and when.' },
]

// ------------------------------------------------------------------ EU AI Act classification (rules decide; AI only explains)
export const AI_CLASS_LABEL: Record<string, string> = {
  prohibited: 'Prohibited',
  high_risk: 'High-risk (Annex III / Annex I)',
  transparency: 'Transparency duties',
  minimal: 'Minimal risk',
}
export const AI_CLASS_TONE: Record<string, string> = { prohibited: 'danger', high_risk: 'warning', transparency: 'info', minimal: 'success' }

export const AI_USE_CASES: Array<{ value: string; label: string; cls: string; ref?: string }> = [
  { value: 'social_scoring', label: 'Social scoring of people', cls: 'prohibited', ref: 'Art. 5(1)(c)' },
  { value: 'emotion_work', label: 'Emotion recognition at work or in education', cls: 'prohibited', ref: 'Art. 5(1)(f)' },
  { value: 'manipulation', label: 'Manipulative or exploitative techniques', cls: 'prohibited', ref: 'Art. 5(1)(a)–(b)' },
  { value: 'biometric_id', label: 'Biometric identification or categorisation', cls: 'high_risk', ref: 'Annex III point 1' },
  { value: 'credit_scoring', label: 'Credit scoring or creditworthiness checks', cls: 'high_risk', ref: 'Annex III point 5(b)' },
  { value: 'insurance_pricing', label: 'Life or health insurance pricing', cls: 'high_risk', ref: 'Annex III point 5(c)' },
  { value: 'recruitment', label: 'Recruitment, promotion or worker monitoring', cls: 'high_risk', ref: 'Annex III point 4' },
  { value: 'education', label: 'Admissions, grading or exam proctoring', cls: 'high_risk', ref: 'Annex III point 3' },
  { value: 'emergency_triage', label: 'Emergency triage or dispatch', cls: 'high_risk', ref: 'Annex III point 5(d)' },
  { value: 'medical', label: 'Diagnosis, clinical decision support or health insights', cls: 'medical' },
  { value: 'chatbot', label: 'Chatbot or assistant that talks to people', cls: 'transparency', ref: 'Art. 50(1)' },
  { value: 'generated_content', label: 'Generates text, images, audio or video', cls: 'transparency', ref: 'Art. 50(2)' },
  { value: 'fraud', label: 'Fraud detection', cls: 'minimal' },
  { value: 'recommendation', label: 'Predictions, recommendations or analytics', cls: 'minimal' },
  { value: 'other', label: 'Something else', cls: 'minimal' },
]

export interface AiClassification {
  cls: 'prohibited' | 'high_risk' | 'transparency' | 'minimal'
  certainty: 'certain' | 'likely'
  reasons: string[]
  obligations: string[]
  appliesFrom: string
}

export function classifyAi(sys: any): AiClassification {
  const uc = AI_USE_CASES.find((u) => u.value === sys?.useCase) || AI_USE_CASES[AI_USE_CASES.length - 1]
  const reasons: string[] = []
  const obligations: string[] = []
  let cls: AiClassification['cls'] = 'minimal'
  let certainty: AiClassification['certainty'] = 'certain'
  let appliesFrom = ''
  if (uc.cls === 'prohibited') {
    cls = 'prohibited'
    reasons.push(`"${uc.label}" is a banned practice under ${uc.ref} of the EU AI Act.`)
    obligations.push('Stop using it in the EU. The ban has applied since 2 February 2025.')
    appliesFrom = '2025-02-02'
  } else if (uc.cls === 'high_risk') {
    cls = 'high_risk'
    reasons.push(`"${uc.label}" is listed as high-risk in ${uc.ref}.`)
    if (sys?.profilesPeople !== false) reasons.push('It profiles people, so the Art. 6(3) exemption for narrow or preparatory tasks cannot be used.')
    appliesFrom = '2027-12-02'
  } else if (uc.cls === 'medical') {
    if (sys?.medicalDevice === 'yes') {
      cls = 'high_risk'
      reasons.push('It is (part of) a medical device under the EU MDR, so it is high-risk under Art. 6(1) and Annex I.')
      appliesFrom = '2028-08-02'
    } else if (sys?.medicalDevice === 'unsure') {
      cls = 'high_risk'
      certainty = 'likely'
      reasons.push('Health software that flags a possible condition often qualifies as a medical device under the EU MDR (Rule 11). If it does, it is high-risk under Art. 6(1) and Annex I.')
      reasons.push('If it does not qualify as a medical device, transparency duties still apply because people see the AI output directly (Art. 50).')
      reasons.push('Confirm the MDR qualification with a regulatory adviser — that decides the class.')
      appliesFrom = '2028-08-02'
    } else {
      cls = sys?.interactsWithPeople ? 'transparency' : 'minimal'
      reasons.push('The team confirmed it is not a medical device, so Annex I does not apply.')
      if (sys?.interactsWithPeople) reasons.push('People see its output directly, so they must be told they are dealing with AI (Art. 50).')
      appliesFrom = sys?.interactsWithPeople ? '2026-08-02' : ''
    }
  } else if (uc.cls === 'transparency') {
    cls = 'transparency'
    reasons.push(`"${uc.label}" carries transparency duties under ${uc.ref}: people must know they are dealing with AI, and generated content must be marked.`)
    appliesFrom = '2026-08-02'
  } else {
    cls = sys?.interactsWithPeople ? 'transparency' : 'minimal'
    reasons.push(uc.value === 'fraud' ? 'Fraud detection is expressly left out of the credit-scoring item in Annex III point 5(b).' : 'The use case is not on the prohibited list or in Annex III.')
    if (sys?.interactsWithPeople) {
      reasons.push('People interact with it directly, so the Art. 50 transparency duty applies.')
      appliesFrom = '2026-08-02'
    }
  }
  if (!sys?.usersInEu) reasons.push('Note: the AI Act applies when the system or its output is used in the EU. This system is marked as not used in the EU.')
  if (cls === 'high_risk')
    obligations.push('Risk management system (Art. 9)', 'Data governance for training data (Art. 10)', 'Human oversight (Art. 14)', 'Deployer duties: logs, monitoring, informing people (Art. 26)', 'Fundamental rights impact assessment where required (Art. 27)')
  if (cls === 'transparency') obligations.push('Tell people they are dealing with AI (Art. 50(1))', 'Mark generated content as AI-generated (Art. 50(2))')
  if (cls === 'minimal') obligations.push('AI literacy for staff who use it (Art. 4)', 'Voluntary codes of conduct')
  return { cls, certainty, reasons, obligations, appliesFrom }
}
