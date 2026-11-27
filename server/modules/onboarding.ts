// Server module: onboarding — the setup wizard, the applicability engine (entity × law × status) and the
// readiness data behind the org home. Record types:
//   onboarding.setup       one per org: wizard progress { step, values, completedAt, completedBy }
//   onboarding.answers     one per org: { values, origin, ai, unknown, changedAt }
//   onboarding.suggestion  AI pre-fill proposals { key, value, confidence, reason, status, origin:'ai' }
//   onboarding.result      one per entity × framework { status, confidence, reasons, basis, triggers, notes, flags, override… }
//   onboarding.signoff     legal sign-off { signedBy, signedAt, answersHash, valuesAtSignOff, stale, staleReason }
//   onboarding.review      AI second opinion { body, concerns, questions, status, origin:'ai' }
import { ApiError, defineServerModule, nowIso } from '../core/module'
import type { Ctx, Rec } from '../core/module'

export const T_SETUP = 'onboarding.setup'
export const T_ANS = 'onboarding.answers'
export const T_SUG = 'onboarding.suggestion'
export const T_RES = 'onboarding.result'
export const T_SIGN = 'onboarding.signoff'
export const T_REV = 'onboarding.review'

const DAY = 86400000
const iso = (ms: number) => new Date(ms).toISOString()
const ago = (d: number, h = 0) => iso(Date.now() - d * DAY - h * 3600000)
const ahead = (d: number, h = 0) => iso(Date.now() + d * DAY + h * 3600000)

/** Column order of the applicability matrix. */
export const FRAMEWORK_ORDER = ['gdpr', 'uk_gdpr', 'dpdp', 'spdi', 'cert_in', 'rbi', 'eu_ai_act', 'iso27001', 'iso27701', 'iso42001', 'soc2']
export const STANDARDS = ['iso27001', 'iso27701', 'iso42001', 'soc2']
/** Statuses that put a framework in scope. */
export const IN_SCOPE = ['applicable', 'likely', 'contractual', 'voluntary']

export type Status = 'applicable' | 'likely' | 'undetermined' | 'not_applicable' | 'voluntary' | 'contractual'
export type Confidence = 'high' | 'medium' | 'low'

const STATUS_WORD: Record<string, string> = {
  applicable: 'applicable',
  likely: 'likely applicable',
  undetermined: 'undetermined',
  not_applicable: 'not applicable',
  voluntary: 'voluntary',
  contractual: 'required by contract',
}

/** One module-local question on top of the catalog's: certifications already held (voluntary standards). */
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

export interface AnswersData {
  values: Record<string, any>
  origin: Record<string, 'human' | 'ai'>
  ai: Record<string, { confidence: Confidence; reason: string }>
  unknown: Record<string, { taskId?: string; personId?: string; askedAt?: string }>
  changedAt: string | null
  changedBy?: string
}

// ------------------------------------------------------------------ small helpers
const yes = (v: any) => v === true || v === 'yes'
const no = (v: any) => v === false || v === 'no'
const has = (arr: any, x: string) => Array.isArray(arr) && arr.includes(x)
export const isAnswered = (v: any) => !(v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0))

export function allQuestions(ctx: Ctx): any[] {
  return [...((ctx.catalog.applicabilityQuestions as any[]) || []), ...EXTRA_QUESTIONS]
}
export function visibleQuestions(qs: any[], values: Record<string, any>) {
  return qs.filter((q) => !q.showIf || values[q.showIf.key] === q.showIf.equals)
}

function fmtAnswer(q: any, v: any): string {
  if (v === 'unknown') return "I don't know yet"
  if (v === true) return 'Yes'
  if (v === false) return 'No'
  const label = (x: any) => q?.options?.find((o: any) => o.value === x)?.label || String(x)
  if (Array.isArray(v)) return v.map(label).join(', ')
  if (v === undefined || v === null || v === '') return 'Not answered'
  return label(v)
}

function audit(ctx: Ctx, action: string, recType: string, recId: string, summary: string, at?: string) {
  ctx.store.create('audit', ctx.org!.id, { action, recType, recId, actor: ctx.actor, summary }, { silent: true, at })
}

export function readAnswers(ctx: Ctx, orgId = ctx.org!.id): AnswersData {
  const rec = ctx.store.find<AnswersData>(T_ANS, orgId, () => true)
  return { values: {}, origin: {}, ai: {}, unknown: {}, changedAt: null, ...(rec?.data || {}) }
}

function answersRec(ctx: Ctx): Rec<AnswersData> {
  const orgId = ctx.org!.id
  return ctx.store.find<AnswersData>(T_ANS, orgId, () => true) || ctx.store.create<AnswersData>(T_ANS, orgId, { values: {}, origin: {}, ai: {}, unknown: {}, changedAt: null }, { silent: true })
}

export function latestSignoff(ctx: Ctx, orgId = ctx.org!.id) {
  return ctx.store.list<any>(T_SIGN, orgId)[0] || null
}

function deadlineDate(ctx: Ctx, key: string, fallback: string) {
  return (ctx.catalog.deadlines as any[]).find((d) => d.key === key)?.date || fallback
}

function country(ctx: Ctx, code: string) {
  return ctx.catalog.countries.find((c) => c.code === code)
}
const isEea = (ctx: Ctx, code: string) => !!country(ctx, code)?.eea
const countryName = (ctx: Ctx, code: string) => country(ctx, code)?.name || code || 'an unknown country'

function entitiesOf(ctx: Ctx): Array<{ id: string; name: string; country: string; kind: string }> {
  const list = ctx.store
    .list<any>('entity', ctx.org!.id)
    .sort((a, b) => (a.data.kind === 'parent' ? -1 : b.data.kind === 'parent' ? 1 : a.createdAt.localeCompare(b.createdAt)))
    .map((e) => ({ id: e.id, name: e.data.name, country: e.data.country, kind: e.data.kind }))
  if (list.length) return list
  const o = ctx.org!.data
  return [{ id: ctx.org!.id, name: o.legalName || o.name, country: o.country || 'IN', kind: 'parent' }]
}

// ------------------------------------------------------------------ the rules engine (pure, deterministic)
interface Computed {
  entityId: string
  entityName: string
  entityCountry: string
  entityKind: string
  frameworkId: string
  frameworkName: string
  shortName: string
  status: Status
  confidence: Confidence
  reasons: string[]
  basis: string[]
  triggers: Array<{ key: string; question: string; answer: string }>
  notes: Array<{ tone: 'info' | 'warning'; text: string }>
  flags: Record<string, any>
  roleSummary: Record<string, number>
  computedAt: string
}

const HIGH_RISK_AI: Record<string, string> = {
  credit: 'credit scoring',
  recruitment: 'hiring and managing staff',
  health: 'medical or health decisions',
  biometric: 'biometric identification',
  education: 'education and exams',
}

export function computeAll(ctx: Ctx, values: Record<string, any>): Computed[] {
  const orgId = ctx.org!.id
  const qs = allQuestions(ctx)
  const qByKey = new Map(qs.map((q) => [q.key, q]))
  const entities = entitiesOf(ctx)
  const parentId = entities[0]?.id
  const acts = ctx.store.list<any>('activity', orgId)
  const fw = new Map((ctx.catalog.frameworks || []).map((f) => [f.id, f]))
  const now = ctx.now.getTime()
  const dpdpDate = deadlineDate(ctx, 'dpdp_full', '2027-05-13')
  const spdiSunset = deadlineDate(ctx, 'spdi_sunset', '2027-05-13')
  const aiHighRiskDate = deadlineDate(ctx, 'eu_ai_high_risk', '2027-12-02')
  const v = values || {}
  const t = (key: string) => ({ key, question: qByKey.get(key)?.text || key, answer: fmtAnswer(qByKey.get(key), v[key]) })
  const trig = (...keys: string[]) => keys.filter((k) => isAnswered(v[k])).map(t)
  const euBranch = yes(v.eu_establishment) || entities.some((e) => isEea(ctx, e.country) && ['parent', 'branch', 'liaison_office'].includes(e.kind))
  const ukEntity = entities.some((e) => e.country === 'GB')
  const sensitive = ['health', 'financial', 'card', 'biometric'].filter((x) => has(v.data_types, x))
  const bigVolume = ['1m_10m', 'gt_10m'].includes(v.volume)
  const midVolume = ['100k_1m', '1m_10m', 'gt_10m'].includes(v.volume)

  const out: Computed[] = []
  for (const e of entities) {
    const inIndia = e.country === 'IN'
    const inEea = isEea(ctx, e.country)
    const mine = acts.filter((a) => (a.data.entityId || parentId) === e.id)
    const roleSummary: Record<string, number> = { controller: 0, processor: 0, joint_controller: 0, unknown: 0 }
    for (const a of mine) roleSummary[a.data.recordType in roleSummary ? a.data.recordType : 'unknown']++

    const push = (frameworkId: string, r: { status: Status; confidence: Confidence; reasons: string[]; basis: string[]; triggers?: any[]; notes?: any[]; flags?: any }) => {
      const f = fw.get(frameworkId)
      out.push({
        entityId: e.id,
        entityName: e.name,
        entityCountry: e.country,
        entityKind: e.kind,
        frameworkId,
        frameworkName: f?.name || frameworkId,
        shortName: f?.shortName || frameworkId,
        status: r.status,
        confidence: r.confidence,
        reasons: r.reasons,
        basis: r.basis,
        triggers: r.triggers || [],
        notes: r.notes || [],
        flags: r.flags || {},
        roleSummary,
        computedAt: nowIso(),
      })
    }

    // ---- GDPR (Art. 3 territorial scope, Art. 27 representative)
    {
      const a = yes(v.eu_offering)
      const b = yes(v.eu_monitoring)
      if (inEea) {
        push('gdpr', { status: 'applicable', confidence: 'high', reasons: [`${e.name} is based in ${countryName(ctx, e.country)}, inside the EU/EEA.`, 'GDPR applies to everything this entity does with personal data, wherever the people are (Art. 3(1)).'], basis: ['GDPR Art. 3(1)'], triggers: trig('eu_establishment', 'operating_countries') })
      } else if (a || b) {
        const reasons: string[] = []
        if (a) reasons.push('It offers its app or services to people in the EU (Art. 3(2)(a)).')
        if (b) reasons.push('It tracks or analyses how people in the EU use it, for example with analytics SDKs (Art. 3(2)(b)).')
        reasons.push('Targeting and monitoring are legal judgments, so legal should confirm them (EDPB Guidelines 3/2018).')
        const basis = [a && 'GDPR Art. 3(2)(a)', b && 'GDPR Art. 3(2)(b)'].filter(Boolean) as string[]
        const flags: any = {}
        if (!euBranch) {
          flags.representativeRequired = true
          reasons.push('There is no office in the EU, so you must appoint an EU representative in writing (Art. 27).')
          basis.push('GDPR Art. 27')
        } else reasons.push('The organisation has its own establishment in the EU, which can act as the contact point, so no separate EU representative is needed.')
        push('gdpr', { status: 'likely', confidence: a && b ? 'medium' : 'low', reasons, basis, triggers: trig('eu_offering', 'eu_monitoring', 'eu_establishment', 'customer_countries'), flags })
      } else if (v.eu_offering === 'unknown' || v.eu_monitoring === 'unknown' || ((!isAnswered(v.eu_offering) || !isAnswered(v.eu_monitoring)) && !(no(v.eu_offering) && no(v.eu_monitoring)) && (has(v.customer_countries, 'eu') || !isAnswered(v.customer_countries)))) {
        push('gdpr', { status: 'undetermined', confidence: 'low', reasons: [has(v.customer_countries, 'eu') ? 'You have users in the EU, but it is not yet clear whether you offer them services or monitor them.' : 'The questions about the EU are not answered yet.', 'Answer the two Art. 3(2) questions to settle this.'], basis: ['GDPR Art. 3(2)'], triggers: trig('customer_countries', 'eu_offering', 'eu_monitoring') })
      } else {
        push('gdpr', { status: 'not_applicable', confidence: 'high', reasons: ['No office in the EU, and no offering to or monitoring of people in the EU.'], basis: ['GDPR Art. 3'], triggers: trig('eu_establishment', 'eu_offering', 'eu_monitoring') })
      }
    }

    // ---- UK GDPR
    {
      if (e.country === 'GB') {
        push('uk_gdpr', { status: 'applicable', confidence: 'high', reasons: [`${e.name} is based in the United Kingdom (UK GDPR Art. 3(1)).`], basis: ['UK GDPR Art. 3(1)'], triggers: trig('operating_countries') })
      } else if (yes(v.uk_targeting)) {
        const flags: any = {}
        const reasons = ['It offers goods or services to, or monitors, people in the UK (UK GDPR Art. 3(2)).']
        const basis = ['UK GDPR Art. 3(2)']
        if (!ukEntity) {
          flags.ukRepresentativeRequired = true
          reasons.push('There is no UK office, so a UK representative is needed (UK GDPR Art. 27).')
          basis.push('UK GDPR Art. 27')
        }
        push('uk_gdpr', { status: 'likely', confidence: 'medium', reasons, basis, triggers: trig('uk_targeting', 'customer_countries'), flags })
      } else if (v.uk_targeting === 'unknown' || (has(v.customer_countries, 'uk') && !no(v.uk_targeting)) || (!isAnswered(v.uk_targeting) && !isAnswered(v.customer_countries))) {
        push('uk_gdpr', { status: 'undetermined', confidence: 'low', reasons: [has(v.customer_countries, 'uk') ? 'You have users in the UK, but it is not yet clear whether you target or monitor them.' : 'The UK question is not answered yet.'], basis: ['UK GDPR Art. 3(2)'], triggers: trig('uk_targeting', 'customer_countries') })
      } else {
        push('uk_gdpr', { status: 'not_applicable', confidence: 'high', reasons: ['No UK office, and no offering to or monitoring of people in the UK.'], basis: ['UK GDPR Art. 3'], triggers: trig('uk_targeting') })
      }
    }

    // ---- DPDP Act 2023
    {
      let r: any
      if (inIndia) r = { status: 'applicable', confidence: 'high', reasons: [`${e.name} processes personal data in India (DPDP Act s.3(a)).`], basis: ['DPDP Act s.3(a)'], triggers: trig('incorporation', 'india_processing') }
      else if (e.kind === 'liaison_office') r = { status: 'not_applicable', confidence: 'medium', reasons: ['This office supports people outside India and does not offer goods or services to people in India.'], basis: ['DPDP Act s.3(b)'], triggers: trig('india_processing') }
      else if (yes(v.india_processing) || has(v.customer_countries, 'india')) r = { status: 'applicable', confidence: 'medium', reasons: ['It offers goods or services to people in India from outside India (DPDP Act s.3(b)).'], basis: ['DPDP Act s.3(b)'], triggers: trig('india_processing', 'customer_countries') }
      else if (!isAnswered(v.india_processing) || v.india_processing === 'unknown') r = { status: 'undetermined', confidence: 'low', reasons: ['Answer whether you process data in India or offer services to people in India.'], basis: ['DPDP Act s.3'], triggers: [] }
      else r = { status: 'not_applicable', confidence: 'high', reasons: ['No processing in India and no offering to people in India.'], basis: ['DPDP Act s.3'], triggers: trig('india_processing') }
      if (r.status === 'applicable') {
        r.notes = []
        r.flags = {}
        if (yes(v.children)) {
          r.flags.children = true
          r.reasons.push("Children's data: verifiable consent from a parent for anyone under 18, and no tracking or targeted advertising aimed at children (s.9, Rule 10).")
          r.basis.push('DPDP Act s.9', 'DPDP Rules 2025, Rule 10')
          r.triggers.push(...trig('children'))
        }
        if (yes(v.sdf_notified)) {
          r.flags.sdfNotified = true
          r.reasons.push('You have been notified as a Significant Data Fiduciary: appoint a DPO based in India, an independent data auditor, and run periodic DPIAs and audits (s.10).')
          r.basis.push('DPDP Act s.10')
          r.triggers.push(...trig('sdf_notified'))
        } else {
          const signals: string[] = []
          if (bigVolume) signals.push('more than a million people')
          else if (midVolume && (yes(v.sensitive_core) || sensitive.length)) signals.push('sensitive data about hundreds of thousands of people')
          if (yes(v.children) && midVolume) signals.push("children's data at scale")
          if (signals.length) {
            r.flags.sdfSignal = true
            r.notes.push({ tone: 'warning', text: `Possible Significant Data Fiduciary (${signals.join(' and ')}). Only a Government notification makes you one (s.10); none has been issued yet.` })
            r.triggers.push(...trig('volume', 'sensitive_core'))
          }
        }
        r.reasons.push(`Most duties apply from ${fmtDay(dpdpDate)} (DPDP Rules 2025, 18-month transition).`)
      }
      push('dpdp', r)
    }

    // ---- SPDI Rules 2011 (IT Act s.43A) — until the DPDP Act replaces them
    {
      if (now >= new Date(spdiSunset).getTime()) push('spdi', { status: 'not_applicable', confidence: 'high', reasons: [`Replaced by the DPDP Act on ${fmtDay(spdiSunset)}.`], basis: ['DPDP Act s.44(2)'] })
      else if (!inIndia) push('spdi', { status: 'not_applicable', confidence: 'high', reasons: ['Applies only to bodies corporate in India.'], basis: ['IT Act s.43A'] })
      else if (sensitive.length || yes(v.sensitive_core)) {
        push('spdi', {
          status: 'applicable',
          confidence: 'high',
          reasons: [`Handles sensitive personal data (${sensitive.length ? sensitive.join(', ') : 'health or similar'}) as a body corporate in India.`, `Written consent, a published privacy policy and reasonable security practices are needed until ${fmtDay(spdiSunset)}, when the DPDP Act takes over.`],
          basis: ['IT Act s.43A', 'SPDI Rules 2011, Rules 3–8'],
          triggers: trig('data_types', 'sensitive_core'),
          flags: { transitionUntil: spdiSunset },
          notes: [{ tone: 'info', text: `Transition: stops applying on ${fmtDay(spdiSunset)}.` }],
        })
      } else if (!isAnswered(v.data_types)) push('spdi', { status: 'undetermined', confidence: 'low', reasons: ['Answer which kinds of data you handle.'], basis: ['SPDI Rules 2011, Rule 3'], flags: { transitionUntil: spdiSunset } })
      else push('spdi', { status: 'not_applicable', confidence: 'medium', reasons: ['No sensitive personal data under SPDI Rule 3 — but reasonable security practices are still expected.'], basis: ['SPDI Rules 2011, Rule 3'], triggers: trig('data_types'), flags: { transitionUntil: spdiSunset } })
    }

    // ---- CERT-In Directions (28 April 2022)
    {
      if (inIndia || (e.id === parentId && yes(v.india_systems))) push('cert_in', { status: 'applicable', confidence: 'high', reasons: ['Runs computer systems, apps or cloud accounts that serve India.', 'Report cyber incidents to CERT-In within 6 hours and keep system logs in India for 180 days.'], basis: ['CERT-In Directions of 28 April 2022', 'IT Act s.70B'], triggers: trig('india_systems', 'incorporation') })
      else push('cert_in', { status: 'not_applicable', confidence: 'high', reasons: ['No systems or services in India.'], basis: ['IT Act s.70B'], triggers: trig('india_systems') })
    }

    // ---- RBI directions
    {
      const typeLabel: Record<string, string> = { bank: 'a bank', nbfc: 'an NBFC', pa: 'a payment aggregator', ppi: 'a PPI issuer', aa: 'an account aggregator' }
      if (inIndia && yes(v.rbi_regulated)) {
        const reasons = [`Regulated by the Reserve Bank of India${v.rbi_entity_type ? ` as ${typeLabel[v.rbi_entity_type] || v.rbi_entity_type}` : ''}.`, 'RBI IT governance and outsourcing directions apply, with data stored in India.']
        const basis = ['RBI Master Direction on IT Governance (2023)']
        if (yes(v.digital_lending)) {
          reasons.push('Digital lending: collect only what you need, take explicit consent, never access contacts or media, and store data in India.')
          basis.push('RBI (Digital Lending) Directions 2025')
        }
        push('rbi', { status: 'applicable', confidence: 'high', reasons, basis, triggers: trig('rbi_regulated', 'rbi_entity_type', 'digital_lending') })
      } else if (inIndia && !isAnswered(v.rbi_regulated) && ['banking', 'nbfc', 'payments'].includes(v.sector)) {
        push('rbi', { status: 'likely', confidence: 'medium', reasons: ['Your sector is usually regulated by the RBI — confirm your licence.'], basis: ['RBI Act 1934'], triggers: trig('sector') })
      } else push('rbi', { status: 'not_applicable', confidence: 'high', reasons: [inIndia ? 'Not regulated by the Reserve Bank of India.' : 'RBI directions apply only to entities regulated in India.'], basis: ['RBI Act 1934'], triggers: trig('rbi_regulated') })
    }

    // ---- EU AI Act
    {
      if (!isAnswered(v.ai_systems) || v.ai_systems === 'unknown') push('eu_ai_act', { status: 'undetermined', confidence: 'low', reasons: ['Answer whether you build or use AI systems that affect people.'], basis: ['EU AI Act Art. 2'] })
      else if (!yes(v.ai_systems)) push('eu_ai_act', { status: 'not_applicable', confidence: 'high', reasons: ['No AI systems that make or support decisions about people.'], basis: ['EU AI Act Art. 2'], triggers: trig('ai_systems') })
      else {
        const euNexus = inEea || yes(v.eu_offering) || yes(v.eu_monitoring)
        if (!euNexus) push('eu_ai_act', { status: 'not_applicable', confidence: 'medium', reasons: ['Uses AI, but not with people in the EU.'], basis: ['EU AI Act Art. 2(1)'], triggers: trig('ai_systems', 'eu_offering') })
        else {
          const hr = HIGH_RISK_AI[v.ai_use_case]
          const reasons = ['Builds or uses AI systems whose output reaches people in the EU (Art. 2(1)).']
          const flags: any = {}
          if (hr) {
            flags.highRiskAi = true
            reasons.push(`AI for ${hr} is high-risk under Annex III — those duties apply from ${fmtDay(aiHighRiskDate)}.`)
          }
          reasons.push('The AI register in the DPIA module refines this for each system.')
          push('eu_ai_act', { status: 'likely', confidence: 'medium', reasons, basis: ['EU AI Act Art. 2(1)', ...(hr ? ['Art. 6(2) and Annex III'] : [])], triggers: trig('ai_systems', 'ai_use_case', 'eu_offering'), flags })
        }
      }
    }

    // ---- Standards: voluntary / contractual
    for (const sid of STANDARDS) {
      const name = fw.get(sid)?.shortName || sid
      if (has(v.customer_demands, sid)) push(sid, { status: 'contractual', confidence: 'high', reasons: [`Customers or investors ask you for ${name}, so it becomes a contractual commitment.`], basis: [`${name} (customer contracts)`], triggers: trig('customer_demands') })
      else if (has(v.certified, sid)) push(sid, { status: 'voluntary', confidence: 'high', reasons: [`You already hold ${name}. Keep its controls running and pass the surveillance audits.`], basis: [`${name} certification`], triggers: trig('certified') })
      else if (!isAnswered(v.customer_demands) && !isAnswered(v.certified)) push(sid, { status: 'undetermined', confidence: 'low', reasons: ['Answer the two certification questions (what customers ask for, and what you already hold).'], basis: [name] })
      else if (sid === 'iso42001' && yes(v.ai_systems)) push(sid, { status: 'not_applicable', confidence: 'medium', reasons: ['Optional — but worth considering because you build or use AI.'], basis: ['ISO/IEC 42001:2023'], triggers: trig('ai_systems') })
      else push(sid, { status: 'not_applicable', confidence: 'medium', reasons: ['Optional — nobody is asking you for it yet.'], basis: [name], triggers: trig('customer_demands') })
    }
  }
  // keep the column order stable
  return out.sort((a, b) => (a.entityId === b.entityId ? FRAMEWORK_ORDER.indexOf(a.frameworkId) - FRAMEWORK_ORDER.indexOf(b.frameworkId) : 0))
}

function fmtDay(d: string) {
  return new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
}

// ------------------------------------------------------------------ results, overrides, staleness
export function effectiveStatus(d: any): Status {
  return (d?.overriddenStatus || d?.status) as Status
}

export function resultsOf(ctx: Ctx, orgId = ctx.org!.id) {
  return ctx.store.list<any>(T_RES, orgId)
}

/** Frameworks in scope for the org (any entity applicable/likely/contractual/voluntary), in matrix order. */
export function frameworksInScope(ctx: Ctx, orgId = ctx.org!.id): string[] {
  const set = new Set(resultsOf(ctx, orgId).filter((r) => IN_SCOPE.includes(effectiveStatus(r.data))).map((r) => r.data.frameworkId))
  return FRAMEWORK_ORDER.filter((f) => set.has(f))
}

function hashAnswers(ctx: Ctx, values: Record<string, any>) {
  return ctx.hash(values || {})
}

function updateStale(ctx: Ctx) {
  const s = latestSignoff(ctx)
  if (!s) return
  const values = readAnswers(ctx).values
  const changed = Object.keys({ ...(s.data.valuesAtSignOff || {}), ...values }).filter((k) => JSON.stringify(values[k] ?? null) !== JSON.stringify(s.data.valuesAtSignOff?.[k] ?? null))
  const stale = hashAnswers(ctx, values) !== s.data.answersHash || !!s.data.overrideAfter
  if (stale === !!s.data.stale && JSON.stringify(changed) === JSON.stringify(s.data.changedKeys || [])) return
  const qs = new Map(allQuestions(ctx).map((q) => [q.key, q]))
  const words = changed.map((k) => `“${shortQ(qs.get(k)?.text || k)}”`)
  ctx.store.update(
    s.id,
    {
      stale,
      changedKeys: changed,
      staleSince: stale ? s.data.staleSince || nowIso() : null,
      staleReason: stale ? (changed.length ? `Changed after sign-off: ${words.slice(0, 3).join(', ')}${words.length > 3 ? ` and ${words.length - 3} more` : ''}` : s.data.overrideAfter ? 'A result was overridden after sign-off' : 'Answers changed after sign-off') : '',
    },
    { silent: true },
  )
}

function shortQ(text: string) {
  const s = String(text).replace(/\?$/, '')
  return s.length > 60 ? s.slice(0, 57) + '…' : s
}

/** Other code (the governance module) can react after every recompute — e.g. to refresh appointment requirements. */
export const afterRecompute: Array<(ctx: Ctx) => void> = []

/** Re-run the engine from the stored answers; keeps overrides; marks the sign-off stale when answers moved. */
export function recompute(ctx: Ctx, opts: { at?: string } = {}) {
  const orgId = ctx.org!.id
  const values = readAnswers(ctx).values
  const computed = computeAll(ctx, values)
  const existing = resultsOf(ctx)
  const key = (d: any) => `${d.entityId}|${d.frameworkId}`
  const map = new Map(existing.map((r) => [key(r.data), r]))
  const seen = new Set<string>()
  computed.forEach((c, i) => {
    const k = key(c)
    seen.add(k)
    const cur = map.get(k)
    if (cur) ctx.store.update(cur.id, c, { silent: true })
    else ctx.store.create(T_RES, orgId, { ...c, order: i, overriddenStatus: null, overrideReason: '', overriddenBy: null, overriddenAt: null }, { silent: true, at: opts.at ? iso(new Date(opts.at).getTime() - i * 1000) : undefined })
  })
  for (const r of existing) if (!seen.has(key(r.data))) ctx.store.remove(r.id, { silent: true })
  updateStale(ctx)
  for (const fn of afterRecompute) {
    try {
      fn(ctx)
    } catch (e: any) {
      console.error('[onboarding] afterRecompute hook failed:', e?.message || e)
    }
  }
  return resultsOf(ctx)
}

function setValues(ctx: Ctx, patch: Record<string, any>, origin: 'human' | 'ai', meta?: Record<string, { confidence: Confidence; reason: string }>) {
  const rec = answersRec(ctx)
  const d = { ...rec.data, values: { ...rec.data.values }, origin: { ...rec.data.origin }, ai: { ...rec.data.ai }, unknown: { ...rec.data.unknown } }
  const changed: string[] = []
  for (const [k, val] of Object.entries(patch || {})) {
    if (JSON.stringify(d.values[k] ?? null) === JSON.stringify(val ?? null)) continue
    changed.push(k)
    if (val === undefined || val === null || val === '' || (Array.isArray(val) && !val.length)) delete d.values[k]
    else d.values[k] = val
    d.origin[k] = origin
    if (origin === 'ai' && meta?.[k]) d.ai[k] = meta[k]
    else delete d.ai[k]
    if (val !== 'unknown') delete d.unknown[k]
  }
  if (!changed.length) return { rec, changed }
  d.changedAt = nowIso()
  d.changedBy = ctx.actor
  return { rec: ctx.store.update<AnswersData>(rec.id, d, { silent: true }), changed }
}

function inScopeSummary(ctx: Ctx) {
  const ids = frameworksInScope(ctx)
  const fw = new Map(ctx.catalog.frameworks.map((f) => [f.id, f]))
  return ids.map((id) => fw.get(id)?.shortName || id)
}

// ------------------------------------------------------------------ AI pre-fill (mock builds answers from the org's own records)
const ANALYTICS_HINT = /analytic|amplitude|mixpanel|segment|firebase|hotjar|clevertap|moengage|amplio|pixel|tracking/i
const AI_HINT = /\b(ml|ai|machine learning|model|predict\w*|scor(e|es|ing|ecard)|vertex|early-warning)\b/i

function regionOf(ctx: Ctx, code: string): string {
  if (code === 'IN') return 'india'
  if (code === 'GB') return 'uk'
  if (code === 'US') return 'us'
  if (isEea(ctx, code)) return 'eu'
  return 'other'
}

export function inferAnswers(ctx: Ctx, text?: string): Array<{ key: string; value: any; confidence: Confidence; reason: string }> {
  const orgId = ctx.org!.id
  const o = ctx.org!.data
  const desc = `${text || ''} ${o.description || ''}`
  const systems = ctx.store.list<any>('system', orgId)
  const vendors = ctx.store.list<any>('vendor', orgId)
  const flows = ctx.store.list<any>('flow', orgId)
  const entities = entitiesOf(ctx)
  const facts = o.facts || {}
  const out: Array<{ key: string; value: any; confidence: Confidence; reason: string }> = []
  const add = (key: string, value: any, confidence: Confidence, reason: string) => out.push({ key, value, confidence, reason })
  const quote = (re: RegExp) => {
    const m = desc.match(re)
    return m ? `“${m[0].trim()}”` : ''
  }

  add('entity_name', o.legalName || o.name, 'high', 'Taken from the client profile.')
  add('incorporation', regionOf(ctx, o.country || 'IN'), 'high', `The client profile says the company is based in ${o.city ? o.city + ', ' : ''}${countryName(ctx, o.country || 'IN')}.`)
  add('group_entities', entities.length > 1, 'medium', entities.length > 1 ? `${entities.length} legal entities are listed: ${entities.map((e) => e.name).join('; ')}.` : 'Only one legal entity is listed in the profile.')
  const opRegions = [...new Set(entities.map((e) => regionOf(ctx, e.country)))]
  add('operating_countries', opRegions, 'medium', `Offices from the entity list: ${entities.map((e) => countryName(ctx, e.country)).join(', ')}.`)

  const cust = new Set<string>()
  if (/india|pune|bengaluru|bangalore|mumbai|delhi|indian/i.test(desc) || o.country === 'IN') cust.add('india')
  const euMatch = /\b(eu|europe|european|germany|german|france|french|spain|spanish|italy|netherlands|ireland)\b/i.test(desc) || facts.usersEu
  if (euMatch) cust.add('eu')
  if (/\b(uk|united kingdom|britain|london)\b/i.test(desc)) cust.add('uk')
  if (/\b(us|usa|united states|america)\b/.test(desc)) cust.add('us')
  add('customer_countries', [...cust], euMatch ? 'high' : 'medium', euMatch ? `The description mentions users in Europe: ${quote(/[^.]*\b(EU|Germany|France|Spain|Europe)[^.]*/i) || 'EU users'}.` : 'The description mentions only Indian users.')
  add('india_processing', o.country === 'IN' || cust.has('india'), 'high', o.country === 'IN' ? 'The company is based in India.' : 'The description mentions users in India.')
  const eeaEntity = entities.some((e) => isEea(ctx, e.country))
  add('eu_establishment', eeaEntity, 'medium', eeaEntity ? `An entity is listed in the EU: ${entities.find((e) => isEea(ctx, e.country))!.name}.` : 'No office or entity in the EU is listed.')
  add('eu_offering', !!euMatch, euMatch ? 'medium' : 'low', euMatch ? 'People in the EU use the service, and nothing suggests they reach it by accident.' : 'Nothing suggests an offering to people in the EU.')
  const analytics = systems.filter((s) => ANALYTICS_HINT.test(`${s.data.name} ${s.data.description}`) || has(s.data.dataCategories, 'behavioural'))
  add('eu_monitoring', !!euMatch && analytics.length > 0, 'medium', analytics.length ? `${analytics[0].data.name} collects usage data in the product${euMatch ? ', and EU users use it too' : ''}.` : 'No analytics or tracking tools are listed.')
  add('uk_targeting', cust.has('uk'), 'low', cust.has('uk') ? 'The description mentions the UK.' : 'Nothing in the description points to UK users.')
  if (o.sector) add('sector', ['healthcare', 'digital_health', 'banking', 'nbfc', 'payments', 'insurance', 'saas', 'ecommerce'].includes(o.sector) ? o.sector : 'other', 'high', 'Taken from the client profile.')
  const rbi = ['banking', 'nbfc', 'payments'].includes(o.sector) || /\b(nbfc|lender|lending|loan|rbi)\b/i.test(desc)
  add('rbi_regulated', rbi, 'medium', rbi ? `The description says ${quote(/[^.]*\b(lender|lending|loans?|NBFC)\b[^.]*/i) || 'it lends money'}.` : 'Nothing suggests an RBI licence.')
  if (rbi) {
    add('rbi_entity_type', o.sector === 'banking' ? 'bank' : o.sector === 'payments' ? 'pa' : 'nbfc', 'medium', o.facts?.regulatedEntity ? `Profile: ${o.facts.regulatedEntity}.` : 'Digital lenders are usually NBFCs.')
    add('digital_lending', /\bapp\b|digital|online/i.test(desc), 'medium', 'Loans are offered through an app.')
  }
  add('public_body', false, 'high', 'A private limited company, not a public authority.')
  add('sdf_notified', false, 'high', 'No Significant Data Fiduciary has been notified by the Government yet.')

  const cats = new Set<string>(systems.flatMap((s) => s.data.dataCategories || []))
  const types: string[] = []
  if (cats.has('health') || cats.has('reproductive_health') || /health|medical|hospital|patient|clinic/i.test(desc)) types.push('health')
  if (cats.has('financial') || cats.has('credit')) types.push('financial')
  if (cats.has('payment_card')) types.push('card')
  if (cats.has('biometric')) types.push('biometric')
  if (cats.has('government_id')) types.push('gov_id')
  if (cats.has('location')) types.push('location')
  types.push('customer_personal')
  add('data_types', types, 'medium', `From the systems in the inventory (${systems.slice(0, 3).map((s) => s.data.name).join(', ')}${systems.length > 3 ? '…' : ''}).`)
  const kids = /\b(age 1[0-7]|from 1[0-7]|children|child|minors?|teen|students?|under 18)\b/i.test(desc) || (facts.minimumAge && facts.minimumAge < 18)
  add('children', !!kids, kids ? 'medium' : 'low', kids ? (facts.minimumAge ? `Users can join from age ${facts.minimumAge}.` : `The description says ${quote(/[^.]*\b(children|minors|students|age 1\d)\b[^.]*/i)}.`) : 'Nothing suggests users under 18.')
  const nums = [...desc.matchAll(/(\d[\d,]{3,})/g)].map((m) => Number(m[1].replace(/,/g, ''))).filter((n) => Number.isFinite(n))
  const people = Math.max(0, ...nums, Number(facts.usersIndia || 0) + Number(facts.usersEu || 0), Number(facts.borrowers || 0))
  if (people) add('volume', people > 10000000 ? 'gt_10m' : people > 1000000 ? '1m_10m' : people > 100000 ? '100k_1m' : people > 10000 ? '10k_100k' : 'lt_10k', 'medium', `About ${people.toLocaleString('en-IN')} people, from the description.`)
  add('sensitive_core', types.includes('health') || types.includes('biometric'), 'medium', types.includes('health') ? 'Health data is at the heart of the service.' : 'Sensitive data is not the core of the business.')
  add('processor_for_others', false, 'low', 'The company runs its own service rather than processing data for clients.')
  const processors = vendors.filter((x) => x.data.role === 'processor')
  add('uses_processors', processors.length > 0, 'high', processors.length ? `${processors.length} vendors are listed as processors, e.g. ${processors.slice(0, 2).map((x) => x.data.name).join(' and ')}.` : 'No processors are listed yet.')
  const tr: string[] = []
  if (flows.some((f) => f.data.sourceCountry === 'IN' && f.data.destCountry && f.data.destCountry !== 'IN')) tr.push('out_of_india')
  if (flows.some((f) => isEea(ctx, f.data.sourceCountry) && f.data.destCountry && !isEea(ctx, f.data.destCountry))) tr.push('out_of_eea')
  if (!tr.length && systems.some((s) => s.data.country && s.data.country !== o.country)) tr.push(o.country === 'IN' ? 'out_of_india' : 'out_of_eea')
  add('transfers', tr.length ? tr : ['none'], 'medium', tr.length ? 'The data-flow map shows data leaving the country it was collected in.' : 'All listed systems are in the same country.')
  add('india_systems', systems.some((s) => s.data.country === 'IN') || o.country === 'IN', 'high', 'Systems are hosted in India.')
  const regions = [...new Set(systems.map((s) => regionOf(ctx, s.data.country)).filter((r) => r !== 'other'))]
  if (regions.length) add('hosting_regions', regions, 'high', `From where the listed systems are hosted (${regions.join(', ')}).`)
  add('tracking', analytics.length > 0, 'medium', analytics.length ? `${analytics.map((s) => s.data.name).slice(0, 2).join(' and ')} track usage in the product.` : 'No analytics or advertising tools are listed.')
  const acts = ctx.store.list<any>('activity', orgId)
  const aiSys = [...systems, ...acts].filter((s) => AI_HINT.test(`${s.data.name} ${s.data.description}`))
  add('ai_systems', aiSys.length > 0, 'medium', aiSys.length ? `${aiSys[0].data.name}: ${String(aiSys[0].data.description || '').slice(0, 90)}` : 'No AI systems are listed.')
  if (aiSys.length) add('ai_use_case', types.includes('health') ? 'health' : rbi ? 'credit' : 'other', 'low', types.includes('health') ? 'The AI works with health data.' : rbi ? 'Lenders usually use AI for credit decisions.' : 'No high-risk use is mentioned.')
  const certText = String(facts.certifications || '')
  const demands = ['iso27001', 'iso27701', 'iso42001', 'soc2'].filter((s) => new RegExp(`ask[^.]*${s === 'soc2' ? 'soc ?2' : s.replace('iso', 'iso ?')}`, 'i').test(certText))
  add('customer_demands', demands.length ? demands : ['none'], 'low', demands.length ? `Profile: “${certText}”.` : 'No customer asks are recorded.')
  const held = ['iso27001', 'iso27701', 'iso42001', 'soc2'].filter((s) => new RegExp(`${s === 'soc2' ? 'soc ?2' : s.replace('iso', 'iso ?')}\\s+(since|certified)`, 'i').test(certText))
  add('certified', held.length ? held : ['none'], held.length ? 'medium' : 'low', held.length ? `Profile: “${certText}”.` : 'No certifications are recorded.')
  const staff = Number(o.employees || facts.staff || 0)
  if (staff) add('headcount', staff < 50 ? 'lt_50' : staff <= 250 ? '50_250' : staff <= 1000 ? '250_1000' : 'gt_1000', 'high', `About ${staff} people work there.`)
  return out
}

// ------------------------------------------------------------------ AI second opinion (mock built from the results)
function buildReview(ctx: Ctx) {
  const orgId = ctx.org!.id
  const v = readAnswers(ctx).values
  const res = resultsOf(ctx).map((r) => r.data)
  const by = (fid: string) => res.filter((r) => r.frameworkId === fid)
  const concerns: string[] = []
  const questions: string[] = []
  const gdpr = by('gdpr')
  if (gdpr.some((r) => effectiveStatus(r) === 'likely')) {
    concerns.push('GDPR rests on Art. 3(2) targeting and monitoring. Before signing off, collect the evidence: which app stores list the app in the EU, which languages and currencies it uses, and how EU users are marketed to.')
    questions.push('Is the app listed in EU app stores and translated into EU languages, and is there any marketing aimed at EU users?')
  }
  if (gdpr.some((r) => r.flags?.representativeRequired)) {
    const appt = ctx.store.find<any>('governance.appointment', orgId, { kind: 'eu_representative' })
    if (!appt || appt.data.status !== 'appointed') concerns.push('An EU representative is required (Art. 27) but is not appointed yet. Supervisory authorities can fine for this alone.')
    questions.push('Who will act as the EU representative, and in which member state (usually where most EU users live)?')
  }
  const dp = by('dpdp')
  if (dp.some((r) => r.flags?.children)) {
    concerns.push("Children's data: DPDP s.9 forbids tracking, behavioural monitoring and targeted ads aimed at children. Check that analytics SDKs are switched off for users under 18.")
    questions.push('How does the app check a user’s age, and how is a parent’s consent verified for users under 18?')
  }
  if (dp.some((r) => r.flags?.sdfSignal)) concerns.push('The Significant Data Fiduciary signals are strong. If notified, you will need a DPO based in India, an independent data auditor and periodic DPIAs — plan for it now.')
  if (has(v.data_types, 'health') && v.ai_use_case === 'health' && !has(v.other_regulators, 'cdsco')) {
    concerns.push('An AI feature that flags possible medical conditions may count as software as a medical device (CDSCO in India; MDR and the AI Act in the EU). The answers say no CDSCO licence.')
    questions.push('Does the AI feature claim to detect or diagnose a condition, or only suggest seeing a doctor?')
  }
  if (by('spdi').some((r) => effectiveStatus(r) === 'applicable')) concerns.push('Until 13 May 2027 the SPDI Rules still apply alongside DPDP planning: written consent for sensitive data and a published privacy policy (Rules 4–5).')
  const restricted = ctx.store.list<any>('flow', orgId).filter((f) => f.data.transferStatus === 'restricted' && f.data.sourceCountry === 'IN' && f.data.destCountry && f.data.destCountry !== 'IN')
  if (restricted.length && by('cert_in').some((r) => effectiveStatus(r) === 'applicable')) concerns.push(`CERT-In: logs must stay in India for 180 days, but the flow map marks ${restricted[0].data.sourceLabel || 'a system'} → ${restricted[0].data.destLabel || 'abroad'} as restricted.`)
  if (!isAnswered(v.uk_targeting) || has(v.customer_countries, 'uk')) questions.push('Do you have users or marketing in the United Kingdom?')
  if (has(v.customer_demands, 'soc2')) questions.push('Which customers ask for SOC 2, and do they need a Type I or a Type II report?')
  if (!concerns.length) concerns.push('No obvious gaps: the results follow the answers. Double-check the group structure and any joint-controller arrangements.')
  questions.push('Are there any group companies, partners or joint products that share personal data with this entity?')
  const body = `### Concerns\n${concerns.map((c) => `- ${c}`).join('\n')}\n\n### Questions to ask the client\n${questions.map((q, i) => `${i + 1}. ${q}`).join('\n')}\n\n_A second opinion only — it never changes a result. Use **Override** if you agree with a point._`
  return { body, concerns, questions }
}

// ------------------------------------------------------------------ setup wizard → spine records
const SOFTWARE: Array<{ re: RegExp; name: string; provider: string; country: string; kind: string; services: string; cats: string[]; tracking?: boolean }> = [
  { re: /google workspace|gmail|g ?suite/i, name: 'Google Workspace', provider: 'Google', country: 'US', kind: 'saas', services: 'Email, calendar and documents', cats: ['identity', 'contact', 'communications'] },
  { re: /microsoft 365|office 365|outlook|ms teams|teams|sharepoint/i, name: 'Microsoft 365', provider: 'Microsoft', country: 'US', kind: 'saas', services: 'Email, files and chat', cats: ['identity', 'contact', 'communications'] },
  { re: /slack/i, name: 'Slack', provider: 'Slack Technologies (Salesforce)', country: 'US', kind: 'saas', services: 'Team chat', cats: ['identity', 'communications'] },
  { re: /zoom/i, name: 'Zoom', provider: 'Zoom Video Communications', country: 'US', kind: 'saas', services: 'Video meetings', cats: ['identity', 'communications'] },
  { re: /salesforce/i, name: 'Salesforce', provider: 'Salesforce', country: 'US', kind: 'saas', services: 'CRM', cats: ['identity', 'contact'] },
  { re: /hubspot/i, name: 'HubSpot', provider: 'HubSpot', country: 'US', kind: 'saas', services: 'CRM and marketing email', cats: ['identity', 'contact', 'behavioural'], tracking: true },
  { re: /zoho people/i, name: 'Zoho People', provider: 'Zoho Corporation', country: 'IN', kind: 'saas', services: 'HR management', cats: ['identity', 'employment'] },
  { re: /zoho/i, name: 'Zoho CRM', provider: 'Zoho Corporation', country: 'IN', kind: 'saas', services: 'CRM', cats: ['identity', 'contact'] },
  { re: /freshdesk|freshworks/i, name: 'Freshdesk', provider: 'Freshworks', country: 'IN', kind: 'saas', services: 'Customer support desk', cats: ['identity', 'contact', 'communications'] },
  { re: /zendesk/i, name: 'Zendesk', provider: 'Zendesk', country: 'US', kind: 'saas', services: 'Customer support desk', cats: ['identity', 'contact', 'communications'] },
  { re: /intercom/i, name: 'Intercom', provider: 'Intercom', country: 'IE', kind: 'saas', services: 'In-app chat and support', cats: ['identity', 'contact', 'communications'] },
  { re: /google analytics|\bga4\b/i, name: 'Google Analytics', provider: 'Google', country: 'US', kind: 'saas', services: 'Website and app analytics', cats: ['device', 'behavioural'], tracking: true },
  { re: /mixpanel/i, name: 'Mixpanel', provider: 'Mixpanel', country: 'US', kind: 'saas', services: 'Product analytics', cats: ['device', 'behavioural'], tracking: true },
  { re: /amplitude/i, name: 'Amplitude', provider: 'Amplitude', country: 'US', kind: 'saas', services: 'Product analytics', cats: ['device', 'behavioural'], tracking: true },
  { re: /firebase/i, name: 'Firebase', provider: 'Google', country: 'US', kind: 'saas', services: 'App analytics, crash reports and push messages', cats: ['device', 'behavioural', 'system_logs'], tracking: true },
  { re: /sentry/i, name: 'Sentry', provider: 'Functional Software (Sentry)', country: 'US', kind: 'saas', services: 'Error monitoring', cats: ['device', 'system_logs'] },
  { re: /clevertap/i, name: 'CleverTap', provider: 'CleverTap', country: 'IN', kind: 'saas', services: 'Customer engagement and analytics', cats: ['device', 'behavioural', 'contact'], tracking: true },
  { re: /moengage/i, name: 'MoEngage', provider: 'MoEngage', country: 'IN', kind: 'saas', services: 'Customer engagement and analytics', cats: ['device', 'behavioural', 'contact'], tracking: true },
  { re: /razorpay/i, name: 'Razorpay', provider: 'Razorpay Software', country: 'IN', kind: 'saas', services: 'Payments', cats: ['payment_transaction', 'financial'] },
  { re: /stripe/i, name: 'Stripe', provider: 'Stripe', country: 'US', kind: 'saas', services: 'Payments', cats: ['payment_transaction', 'payment_card'] },
  { re: /\baws\b|amazon web services/i, name: 'Amazon Web Services', provider: 'Amazon Web Services', country: 'IN', kind: 'cloud_storage', services: 'Cloud hosting', cats: ['identity', 'contact'] },
  { re: /azure/i, name: 'Microsoft Azure', provider: 'Microsoft', country: 'IN', kind: 'cloud_storage', services: 'Cloud hosting', cats: ['identity', 'contact'] },
  { re: /\bgcp\b|google cloud/i, name: 'Google Cloud', provider: 'Google Cloud', country: 'IN', kind: 'cloud_storage', services: 'Cloud hosting', cats: ['identity', 'contact'] },
  { re: /keka/i, name: 'Keka HRMS', provider: 'Keka Technologies', country: 'IN', kind: 'saas', services: 'HR and payroll', cats: ['identity', 'employment', 'financial', 'government_id'] },
  { re: /darwinbox/i, name: 'Darwinbox', provider: 'Darwinbox Digital Solutions', country: 'IN', kind: 'saas', services: 'HR and payroll', cats: ['identity', 'employment', 'financial'] },
  { re: /mailchimp/i, name: 'Mailchimp', provider: 'Intuit Mailchimp', country: 'US', kind: 'saas', services: 'Email marketing', cats: ['identity', 'contact', 'behavioural'], tracking: true },
  { re: /sendgrid/i, name: 'SendGrid', provider: 'Twilio SendGrid', country: 'US', kind: 'saas', services: 'Transactional email', cats: ['contact'] },
  { re: /twilio/i, name: 'Twilio', provider: 'Twilio', country: 'US', kind: 'saas', services: 'SMS and calls', cats: ['contact', 'communications'] },
  { re: /msg91/i, name: 'MSG91', provider: 'Walkover Web Solutions', country: 'IN', kind: 'saas', services: 'SMS and OTP', cats: ['contact'] },
  { re: /jira|confluence|atlassian/i, name: 'Jira and Confluence', provider: 'Atlassian', country: 'US', kind: 'saas', services: 'Work tracking and wiki', cats: ['identity'] },
  { re: /notion/i, name: 'Notion', provider: 'Notion Labs', country: 'US', kind: 'saas', services: 'Docs and wiki', cats: ['identity'] },
  { re: /okta/i, name: 'Okta', provider: 'Okta', country: 'US', kind: 'saas', services: 'Staff sign-in', cats: ['identity'] },
  { re: /whatsapp/i, name: 'WhatsApp Business', provider: 'Meta', country: 'US', kind: 'saas', services: 'Customer messaging', cats: ['contact', 'communications'] },
  { re: /hyperverge|signzy|digio|idfy/i, name: 'KYC verification service', provider: 'KYC provider', country: 'IN', kind: 'saas', services: 'ID verification (KYC)', cats: ['identity', 'government_id', 'biometric'] },
]

function parseSoftware(text: string) {
  return String(text || '')
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 30)
}

function proposeFromSoftware(ctx: Ctx, list: string[], hosting: string[]) {
  const orgId = ctx.org!.id
  const sysNames = new Set(ctx.store.list<any>('system', orgId).flatMap((s) => [String(s.data.name).toLowerCase(), String(s.data.provider || '').toLowerCase()]).filter(Boolean))
  const venNames = new Map(ctx.store.list<any>('vendor', orgId).map((x) => [String(x.data.name).toLowerCase(), x]))
  const created = { systems: [] as string[], vendors: [] as string[], tracking: false }
  for (const raw of list) {
    const hit = SOFTWARE.find((s) => s.re.test(raw))
    const name = hit?.name || raw
    if (hit?.tracking) created.tracking = true
    const cloudCountry = hit && hit.kind === 'cloud_storage' ? (has(hosting, 'india') ? 'IN' : has(hosting, 'eu') ? 'DE' : 'US') : hit?.country || ''
    if (sysNames.has(name.toLowerCase()) || (hit && sysNames.has(hit.provider.toLowerCase()) && hit.kind !== 'cloud_storage')) continue
    let vendor = venNames.get(String(hit?.provider || raw).toLowerCase()) || venNames.get(name.toLowerCase())
    if (!vendor) {
      vendor = ctx.store.create('vendor', orgId, { name: hit?.provider || raw, website: '', country: cloudCountry, services: hit?.services || 'Software used by the company (from the setup questions)', role: 'processor', tier: null, dpaStatus: 'none', status: 'proposed', contactName: '', contactEmail: '', source: 'ai_proposed', origin: 'ai', systemIds: [] }, { silent: true })
      venNames.set(String(hit?.provider || raw).toLowerCase(), vendor)
      created.vendors.push(vendor.data.name)
    }
    sysNames.add(name.toLowerCase())
    const sys = ctx.store.create('system', orgId, { name, kind: hit?.kind || 'saas', provider: hit?.provider || raw, country: cloudCountry, region: '', ownerPersonId: null, hosting: hit?.kind === 'cloud_storage' ? 'cloud' : 'saas', source: 'ai_proposed', origin: 'ai', vendorId: vendor.id, dataCategories: hit?.cats || [], description: hit ? `${hit.services}. Suggested from the software list in the setup questions — please confirm.` : 'Suggested from the software list in the setup questions — please confirm what it does and who owns it.' }, { silent: true })
    ctx.store.update(vendor.id, { systemIds: [...(vendor.data.systemIds || []), sys.id] }, { silent: true })
    created.systems.push(name)
  }
  return created
}

function regionsToCountry(r: string) {
  return r === 'india' ? 'IN' : r === 'eu' ? 'DE' : r === 'uk' ? 'GB' : r === 'us' ? 'US' : ''
}

/** Setup-wizard values → applicability answers (human where the client said it, AI where we inferred it). */
function answersFromSetup(ctx: Ctx, w: any, entities: Array<{ country: string; name: string }>) {
  const human: Record<string, any> = {}
  const ai: Record<string, any> = {}
  const meta: Record<string, { confidence: Confidence; reason: string }> = {}
  const users: string[] = w.userCountries || []
  const ents = entities.length ? entities : [{ country: ctx.org!.data.country || 'IN', name: w.companyName }]
  human.entity_name = w.legalName || ents[0]?.name || w.companyName
  human.incorporation = regionOf(ctx, ents[0]?.country || 'IN')
  human.group_entities = ents.length > 1
  human.operating_countries = [...new Set(ents.map((e) => regionOf(ctx, e.country)))]
  if (users.length) human.customer_countries = users
  if (w.sector) human.sector = w.sector
  const regs: string[] = w.regulators || []
  if (regs.includes('rbi')) human.rbi_regulated = true
  else if (['banking', 'nbfc', 'payments'].includes(w.sector)) {
    // the regulator question is optional — a bank, NBFC or payment company is almost always RBI-licensed
    ai.rbi_regulated = true
    meta.rbi_regulated = { confidence: 'medium', reason: 'Banks, NBFCs and payment companies are licensed by the Reserve Bank of India — please confirm.' }
  } else human.rbi_regulated = false
  const others = regs.filter((r) => ['sebi', 'irdai', 'cdsco'].includes(r))
  human.other_regulators = others.length ? others : ['none']
  if (w.employees) human.headcount = w.employees
  if (w.hosting?.length) human.hosting_regions = w.hosting
  const types = new Set<string>(w.dataTypes || [])
  if (w.health) types.add('health')
  if (w.payments) types.add('financial')
  if (types.size) human.data_types = [...types]
  if (typeof w.children === 'boolean') human.children = w.children
  // inferred
  const eeaEnt = ents.some((e) => isEea(ctx, e.country))
  human.eu_establishment = eeaEnt
  human.india_processing = users.includes('india') || ents.some((e) => e.country === 'IN')
  if (users.includes('eu') && !eeaEnt) {
    ai.eu_offering = true
    meta.eu_offering = { confidence: 'medium', reason: 'You said some of your users live in the EU.' }
  } else if (!users.includes('eu')) human.eu_offering = false
  if (users.includes('uk')) {
    ai.uk_targeting = true
    meta.uk_targeting = { confidence: 'medium', reason: 'You said some of your users live in the UK.' }
  } else human.uk_targeting = false
  const sw = parseSoftware(w.software)
  const tracking = sw.some((s) => SOFTWARE.find((x) => x.re.test(s))?.tracking)
  ai.tracking = tracking
  meta.tracking = { confidence: tracking ? 'high' : 'low', reason: tracking ? `Your software list includes analytics tools (${sw.filter((s) => SOFTWARE.find((x) => x.re.test(s))?.tracking).join(', ')}).` : 'No analytics tools in your software list.' }
  if (users.includes('eu')) {
    ai.eu_monitoring = tracking
    meta.eu_monitoring = { confidence: 'medium', reason: tracking ? 'Analytics tools run for all users, including those in the EU.' : 'No analytics tools in your software list.' }
  }
  if (sw.length) {
    ai.uses_processors = true
    meta.uses_processors = { confidence: 'high', reason: `You use outside software such as ${sw.slice(0, 3).join(', ')}.` }
  }
  ai.india_systems = (w.hosting || []).includes('india') || ents.some((e) => e.country === 'IN')
  meta.india_systems = { confidence: 'high', reason: 'Your systems serve India.' }
  const hosting: string[] = w.hosting || []
  const tr: string[] = []
  if (users.includes('india') && hosting.some((h) => h !== 'india')) tr.push('out_of_india')
  if (users.includes('eu') && hosting.some((h) => h !== 'eu')) tr.push('out_of_eea')
  if (users.includes('uk') && hosting.some((h) => h !== 'uk' && h !== 'eu')) tr.push('out_of_uk')
  ai.transfers = tr.length ? tr : ['none']
  meta.transfers = { confidence: 'medium', reason: tr.length ? 'Your data is hosted outside the countries where your users live.' : 'Your data is hosted where your users live.' }
  if ((w.dataTypes || []).includes('health') || w.health) {
    ai.sensitive_core = true
    meta.sensitive_core = { confidence: 'medium', reason: 'You handle health data as part of your service.' }
  }
  return { human, ai, meta }
}

// ------------------------------------------------------------------ seeds
const NV_ANSWERS: Record<string, any> = {
  entity_name: 'Nirvaya Health Technologies Private Limited',
  incorporation: 'india',
  group_entities: false,
  operating_countries: ['india'],
  customer_countries: ['india', 'eu'],
  india_processing: true,
  eu_establishment: false,
  eu_offering: true,
  eu_monitoring: true,
  uk_targeting: false,
  sector: 'digital_health',
  rbi_regulated: false,
  other_regulators: ['none'],
  public_body: false,
  sdf_notified: false,
  data_types: ['health', 'location', 'customer_personal', 'financial', 'gov_id'],
  children: true,
  volume: '100k_1m',
  sensitive_core: true,
  processor_for_others: false,
  uses_processors: true,
  transfers: ['out_of_india', 'out_of_eea'],
  india_systems: true,
  hosting_regions: ['india', 'eu', 'us'],
  tracking: true,
  ai_systems: true,
  ai_use_case: 'health',
  customer_demands: ['soc2'],
  headcount: '50_250',
  certified: ['iso27001'],
}

const KV_ANSWERS: Record<string, any> = {
  entity_name: 'Kaveri Lifeline Hospitals Limited',
  incorporation: 'india',
  group_entities: true,
  operating_countries: ['india', 'eu'],
  customer_countries: ['india', 'eu'],
  india_processing: true,
  eu_establishment: true,
  eu_offering: true,
  eu_monitoring: false,
  uk_targeting: false,
  sector: 'healthcare',
  rbi_regulated: false,
  other_regulators: ['none'],
  public_body: false,
  sdf_notified: false,
  data_types: ['health', 'card', 'gov_id', 'customer_personal'],
  children: true,
  volume: '1m_10m',
  sensitive_core: true,
  processor_for_others: true,
  uses_processors: true,
  transfers: ['out_of_eea'],
  india_systems: true,
  hosting_regions: ['india', 'eu'],
  tracking: false,
  ai_systems: false,
  customer_demands: ['soc2'],
  headcount: 'gt_1000',
  certified: ['iso27001'],
}

function seedAnswers(ctx: Ctx, values: Record<string, any>, at: string, aiKeys: Record<string, { confidence: Confidence; reason: string }> = {}) {
  const origin: Record<string, 'human' | 'ai'> = {}
  for (const k of Object.keys(values)) origin[k] = aiKeys[k] ? 'ai' : 'human'
  return ctx.store.create<AnswersData>(T_ANS, ctx.org!.id, { values, origin, ai: aiKeys, unknown: {}, changedAt: at, changedBy: ctx.actor }, { silent: true, at })
}

function seedSignoff(ctx: Ctx, at: string, by: { name: string; userId: string; title: string }, note: string) {
  const values = readAnswers(ctx).values
  return ctx.store.create(T_SIGN, ctx.org!.id, { signedBy: by.name, signedByUserId: by.userId, title: by.title, signedAt: at, note, answersHash: hashAnswers(ctx, values), valuesAtSignOff: values, inScope: frameworksInScope(ctx), stale: false, changedKeys: [], staleReason: '' }, { silent: true, at })
}

async function seed(ctx: Ctx) {
  const O = ctx.org!.id
  if (O === 'org_nirvaya') {
    ctx.store.create(T_SETUP, O, { step: 11, values: { companyName: 'Nirvaya Health', legalName: 'Nirvaya Health Technologies Private Limited', website: 'https://nirvaya.demo', description: ctx.org!.data.description, sector: 'digital_health', regulators: [], employees: '50_250', userCountries: ['india', 'eu'], hosting: ['india', 'eu'], signIn: 'google', software: 'Google Workspace\nGoogle Cloud\nAmplio Analytics\nCrashLens\nHelpHub\nKeka\nPostwave', dataTypes: ['health', 'location', 'customer_personal'], children: true, health: true, payments: false }, completedAt: ago(74, 2), completedBy: 'Anil Kumar' }, { silent: true, at: ago(74, 5) })
    seedAnswers(ctx, NV_ANSWERS, ago(19, 4), {
      eu_monitoring: { confidence: 'medium', reason: 'Amplio Analytics SDK collects usage events in the app, which EU users also use.' },
      tracking: { confidence: 'medium', reason: 'Amplio Analytics and CrashLens SDKs run inside the iOS and Android apps.' },
    })
    recompute(ctx, { at: ago(19, 3) })
    ctx.store.create(T_REV, O, { ...buildReview(ctx), status: 'accepted', origin: 'ai', reviewedBy: 'Ananya Iyer', reviewedAt: ago(18, 6) }, { silent: true, at: ago(19, 2) })
    seedSignoff(ctx, ago(18, 3), { name: 'Ananya Iyer', userId: 'usr_ananya', title: 'Data Protection Officer' }, 'Reviewed with Anil Kumar (Secomp Advisory). GDPR via Art. 3(2) confirmed: the app is listed in the German, French and Spanish app stores and translated. EU representative to be appointed.')
    audit(ctx, 'update', T_ANS, O, 'Answered the 30 applicability questions (2 answers inferred by AI)', ago(19, 4))
    audit(ctx, 'create', T_REV, O, 'Ran the AI second opinion on which laws apply', ago(19, 2))
    audit(ctx, 'sign', T_SIGN, O, 'Signed off which laws apply: GDPR (likely), DPDP, SPDI, CERT-In, EU AI Act (likely), ISO 27001, SOC 2', ago(18, 3))
  } else if (O === 'org_kaveri') {
    ctx.store.create(T_SETUP, O, { step: 11, values: { companyName: 'Kaveri Lifeline Hospitals', website: 'https://kaveri.demo', description: ctx.org!.data.description, sector: 'healthcare', employees: 'gt_1000', userCountries: ['india', 'eu'], hosting: ['india', 'eu'], signIn: 'microsoft', software: 'Microsoft 365\nTrialDesk\nPayNest', dataTypes: ['health', 'card', 'gov_id'], children: true, health: true, payments: true }, completedAt: ago(54), completedBy: 'Anil Kumar' }, { silent: true, at: ago(54, 4) })
    seedAnswers(ctx, KV_ANSWERS, ago(22))
    recompute(ctx, { at: ago(22) })
    seedSignoff(ctx, ago(20), { name: 'Dr. Lakshmi Rao', userId: 'usr_lakshmi', title: 'Chief Privacy Officer' }, 'Frankfurt liaison office confirmed as an EU establishment.')
    // answers changed after sign-off → stale
    setValues(ctx, { ai_systems: true, ai_use_case: 'health' }, 'human')
    const rec = ctx.store.find<AnswersData>(T_ANS, O, () => true)!
    ctx.store.update(rec.id, { changedAt: ago(6) }, { silent: true })
    recompute(ctx)
    const so = latestSignoff(ctx)
    if (so) ctx.store.update(so.id, { staleSince: ago(6) }, { silent: true })
    audit(ctx, 'sign', T_SIGN, O, 'Signed off which laws apply', ago(20))
    audit(ctx, 'update', T_ANS, O, 'Changed an applicability answer: AI systems → Yes (SepsisWatch)', ago(6))
  } else if (O === 'org_peridot') {
    ctx.store.create(T_SETUP, O, { step: 4, values: { companyName: 'Peridot Credit', legalName: 'Peridot Credit Private Limited', website: 'https://peridot.demo', description: ctx.org!.data.description, sector: 'nbfc' }, completedAt: null }, { silent: true, at: ago(34) })
    seedAnswers(ctx, { entity_name: 'Peridot Credit Private Limited', incorporation: 'india', india_processing: true, sector: 'nbfc', rbi_regulated: true, rbi_entity_type: 'nbfc', digital_lending: true }, ago(30))
    recompute(ctx, { at: ago(30) })
  }
}

// ------------------------------------------------------------------ module
export default defineServerModule({
  id: 'onboarding',

  actions: {
    /** Save wizard progress (resumable). */
    saveSetup(ctx, body) {
      const O = ctx.org!.id
      const cur = ctx.store.find<any>(T_SETUP, O, () => true)
      const data = { step: Number(body?.step) || 0, values: { ...(cur?.data.values || {}), ...(body?.values || {}) } }
      return cur ? ctx.store.update(cur.id, data, { silent: true }) : ctx.store.create(T_SETUP, O, { ...data, completedAt: null }, { silent: true })
    },

    /** Finish the wizard: profile, entities, answers, applicability, suggested systems and vendors, first tasks. */
    async completeSetup(ctx, body) {
      const O = ctx.org!.id
      const w = { ...(ctx.store.find<any>(T_SETUP, O, () => true)?.data.values || {}), ...(body?.values || {}) }
      if (!String(w.companyName || '').trim()) throw new ApiError(400, 'Please enter the company name')
      // 1. profile
      const employeesMap: Record<string, string> = { lt_50: '1-50', '50_250': '50-250', '250_1000': '250-1000', gt_1000: '1000+' }
      ctx.store.update(O, { name: String(w.companyName).trim(), legalName: w.legalName || ctx.org!.data.legalName || w.companyName, website: w.website || '', description: w.description || '', sector: w.sector || ctx.org!.data.sector, size: employeesMap[w.employees] || ctx.org!.data.size, signInTool: w.signIn || null, hostingRegions: w.hosting || [] }, { silent: true })
      // 2. entities
      const existing = ctx.store.list<any>('entity', O)
      for (const e of (w.entities || []) as any[]) {
        if (!String(e?.name || '').trim()) continue
        const cur = e.id ? existing.find((x) => x.id === e.id) : existing.find((x) => x.data.name.toLowerCase() === String(e.name).trim().toLowerCase())
        if (cur) ctx.store.update(cur.id, { name: String(e.name).trim(), country: e.country || cur.data.country, kind: e.kind || cur.data.kind }, { silent: true })
        else ctx.store.create('entity', O, { name: String(e.name).trim(), country: e.country || 'IN', kind: e.kind || (existing.length ? 'subsidiary' : 'parent') }, { silent: true })
      }
      if (!ctx.store.list('entity', O).length) ctx.store.create('entity', O, { name: w.legalName || w.companyName, country: ctx.org!.data.country || 'IN', kind: 'parent' }, { silent: true })
      const ents = ctx.store.list<any>('entity', O).map((e) => ({ name: e.data.name, country: e.data.country }))
      // 3. answers + applicability
      const fresh = { ...ctx, org: ctx.store.get(O) } as Ctx
      const { human, ai, meta } = answersFromSetup(fresh, w, ents)
      const prev = readAnswers(fresh)
      // AI-inferred answers never overwrite what a person already answered
      const aiOnly = Object.fromEntries(Object.entries(ai).filter(([k]) => !isAnswered(prev.values[k]) || prev.origin[k] === 'ai'))
      setValues(fresh, human, 'human')
      setValues(fresh, aiOnly, 'ai', meta)
      recompute(fresh)
      // 4. software → suggested systems and vendors
      const proposed = proposeFromSoftware(fresh, parseSoftware(w.software), w.hosting || [])
      // 5. scope + flags
      const inScope = frameworksInScope(fresh)
      ctx.store.update(O, { setupComplete: true, frameworks: inScope }, { silent: true })
      const setup = ctx.store.find<any>(T_SETUP, O, () => true)
      if (setup) ctx.store.update(setup.id, { values: w, completedAt: nowIso(), completedBy: ctx.actor }, { silent: true })
      else ctx.store.create(T_SETUP, O, { step: 11, values: w, completedAt: nowIso(), completedBy: ctx.actor }, { silent: true })
      // 6. first tasks
      const tasks = [
        ctx.task({ title: 'Confirm which laws apply', detail: 'Check the applicability results and get legal sign-off.', module: 'onboarding', refType: 'org', refId: O, assigneeUserId: ctx.user?.id, dueAt: ahead(3), priority: 'high' }),
        ctx.task({ title: 'Invite your privacy team', detail: 'Add the privacy manager, analyst and auditor under Settings → Members.', module: 'onboarding', refType: 'org', refId: O, assigneeUserId: ctx.user?.id, dueAt: ahead(5), priority: 'normal' }),
      ]
      if (proposed.systems.length) tasks.push(ctx.task({ title: `Check the ${proposed.systems.length} suggested systems and vendors`, detail: `Suggested from your software list: ${proposed.systems.slice(0, 6).join(', ')}.`, module: 'onboarding', refType: 'org', refId: O, assigneeUserId: ctx.user?.id, dueAt: ahead(7), priority: 'normal' }))
      for (const t of ctx.store.list<any>('task', O, { module: 'onboarding', refType: 'org', status: 'open' })) if (/finish setting up/i.test(t.data.title)) ctx.store.update(t.id, { status: 'done', completedAt: nowIso(), completedBy: ctx.actor }, { silent: true })
      audit(fresh, 'update', T_SETUP, O, `Finished the setup questions — in scope: ${inScopeSummary(fresh).join(', ') || 'nothing yet'}`)
      const res = resultsOf(fresh).map((r) => r.data)
      const fw = new Map(ctx.catalog.frameworks.map((f) => [f.id, f]))
      const requirements = inScope.reduce((n, id) => n + (fw.get(id)?.requirements?.length || 0), 0)
      const best = (fid: string) => {
        const rank = ['applicable', 'contractual', 'likely', 'voluntary', 'undetermined', 'not_applicable']
        return res.filter((r) => r.frameworkId === fid).map((r) => effectiveStatus(r)).sort((a, b) => rank.indexOf(a) - rank.indexOf(b))[0]
      }
      return {
        ok: true,
        laws: FRAMEWORK_ORDER.map((id) => ({ id, shortName: fw.get(id)?.shortName || id, status: best(id) })).filter((l) => l.status),
        inScope: inScope.map((id) => fw.get(id)?.shortName || id),
        requirements,
        systems: proposed.systems,
        vendors: proposed.vendors,
        tasks: tasks.map((t) => t.data.title),
      }
    },

    /** Save answers from the questionnaire (origin human) and recompute. body: { values: {key: value} } */
    saveAnswers(ctx, body) {
      const { changed } = setValues(ctx, body?.values || {}, 'human')
      recompute(ctx)
      if (changed.length) {
        const qs = new Map(allQuestions(ctx).map((q) => [q.key, q]))
        audit(ctx, 'update', T_ANS, ctx.org!.id, `Updated ${changed.length} applicability answer${changed.length === 1 ? '' : 's'}: ${changed.slice(0, 3).map((k) => `“${shortQ(qs.get(k)?.text || k)}”`).join(', ')}${changed.length > 3 ? '…' : ''}`)
      }
      return { changed, results: resultsOf(ctx).length }
    },

    /** Confirm an AI-inferred answer as a person's answer (removes the "Inferred by AI" label). */
    confirmAnswer(ctx, body) {
      const rec = answersRec(ctx)
      const k = String(body?.key || '')
      if (!k) throw new ApiError(400, 'Which answer?')
      const origin = { ...rec.data.origin, [k]: 'human' as const }
      const ai = { ...rec.data.ai }
      delete ai[k]
      return ctx.store.update(rec.id, { origin, ai }, { silent: true })
    },

    /** "I don't know" — record it and create a task for whoever should find out. */
    dontKnow(ctx, body) {
      const k = String(body?.key || '')
      const q = allQuestions(ctx).find((x) => x.key === k)
      if (!q) throw new ApiError(400, 'Unknown question')
      setValues(ctx, { [k]: 'unknown' }, 'human')
      const person = body?.personId ? ctx.store.get<any>(body.personId) : null
      const t = ctx.task({ title: `Find out: ${q.text}`, detail: `Needed to work out which laws apply. ${q.help || ''}`.trim(), module: 'onboarding', refType: 'org', refId: ctx.org!.id, assigneePersonId: person?.id, assigneeUserId: person ? person.data.userId || undefined : ctx.user?.id, dueAt: ahead(5), priority: 'normal' })
      const rec = answersRec(ctx)
      ctx.store.update(rec.id, { unknown: { ...rec.data.unknown, [k]: { taskId: t.id, personId: person?.id || null, askedAt: nowIso() } } }, { silent: true })
      if (person?.data?.email) ctx.mail(person.data.email, `${ctx.org!.data.name}: can you help with one question?`, `Hi ${String(person.data.name).replace(/^(Dr|Mr|Mrs|Ms|Prof)\.?\s+/i, '').split(' ')[0]},\n\n${ctx.actor} is working out which privacy laws apply to ${ctx.org!.data.name} and needs your help with one question:\n\n> **${q.text}**\n\nPlease reply to this email with what you know.\n\nThank you,\nThe ${ctx.org!.data.name} privacy team`, { kind: 'question' })
      recompute(ctx)
      return { ok: true, taskId: t.id }
    },

    /** Pre-fill with AI: suggestions for unanswered (or different) answers, each needing Accept. */
    async prefill(ctx, body) {
      const O = ctx.org!.id
      const text = String(body?.description || '')
      if (text && text.trim().length < 40) throw new ApiError(400, 'Please paste a description of at least 40 characters')
      const cur = readAnswers(ctx)
      const qs = allQuestions(ctx)
      const inferred = await ctx.ai.json<any[]>({
        task: 'onboarding.prefillAnswers',
        prompt: `Suggest answers to these applicability questions for the company below. Return a JSON array of {key, value, confidence ('high'|'medium'|'low'), reason}. Use only option values given.\n\nCompany: ${ctx.org!.data.name}\nDescription: ${text || ctx.org!.data.description}\nWebsite: ${ctx.org!.data.website}\n\nQuestions: ${JSON.stringify(qs.map((q) => ({ key: q.key, text: q.text, type: q.type, options: q.options?.map((o: any) => o.value) })))}`,
        fallback: () => inferAnswers(ctx, text),
      })
      const visibleKeys = new Set(qs.map((q) => q.key))
      for (const s of ctx.store.list(T_SUG, O, { status: 'proposed' })) ctx.store.remove(s.id, { silent: true })
      const made: any[] = []
      for (const s of Array.isArray(inferred) ? inferred : []) {
        if (!s || !visibleKeys.has(s.key)) continue
        const have = cur.values[s.key]
        if (isAnswered(have) && have !== 'unknown' && JSON.stringify(have) === JSON.stringify(s.value)) continue
        if (isAnswered(have) && have !== 'unknown' && cur.origin[s.key] === 'human') continue // never second-guess a person's answer here
        made.push(ctx.store.create(T_SUG, O, { key: s.key, value: s.value, confidence: s.confidence || 'medium', reason: s.reason || '', status: 'proposed', origin: 'ai' }, { silent: true }))
      }
      audit(ctx, 'create', T_SUG, O, made.length ? `AI suggested ${made.length} applicability answers` : 'AI pre-fill found nothing new')
      return { count: made.length, items: made }
    },

    acceptSuggestion(ctx, body) {
      const ids: string[] = body?.all ? ctx.store.list<any>(T_SUG, ctx.org!.id, { status: 'proposed' }).map((s) => s.id) : [String(body?.id || '')]
      let n = 0
      for (const id of ids) {
        const s = ctx.store.get<any>(id)
        if (!s || s.orgId !== ctx.org!.id || s.data.status !== 'proposed') continue
        setValues(ctx, { [s.data.key]: s.data.value }, 'ai', { [s.data.key]: { confidence: s.data.confidence, reason: s.data.reason } })
        ctx.store.update(id, { status: 'accepted', decidedBy: ctx.actor, decidedAt: nowIso() }, { silent: true })
        n++
      }
      recompute(ctx)
      if (n) audit(ctx, 'update', T_ANS, ctx.org!.id, `Accepted ${n} AI-suggested answer${n === 1 ? '' : 's'} (marked “Inferred by AI”)`)
      return { accepted: n }
    },

    dismissSuggestion(ctx, body) {
      const ids: string[] = body?.all ? ctx.store.list<any>(T_SUG, ctx.org!.id, { status: 'proposed' }).map((s) => s.id) : [String(body?.id || '')]
      for (const id of ids) {
        const s = ctx.store.get<any>(id)
        if (s && s.orgId === ctx.org!.id) ctx.store.update(id, { status: 'dismissed', decidedBy: ctx.actor, decidedAt: nowIso() }, { silent: true })
      }
      return { dismissed: ids.length }
    },

    compute(ctx) {
      recompute(ctx)
      return { results: resultsOf(ctx).length, inScope: inScopeSummary(ctx) }
    },

    /** Override a result: new status + written reason (≥ 30 characters). The engine's result is kept. */
    override(ctx, body) {
      const r = ctx.store.get<any>(String(body?.id || ''))
      if (!r || r.orgId !== ctx.org!.id || r.type !== T_RES) throw new ApiError(404, 'Result not found')
      const status = String(body?.status || '')
      if (!['applicable', 'likely', 'undetermined', 'not_applicable', 'voluntary', 'contractual'].includes(status)) throw new ApiError(400, 'Choose a status')
      const reason = String(body?.reason || '').trim()
      if (reason.length < 30) throw new ApiError(400, 'Please explain the override in at least 30 characters')
      const out = ctx.store.update(r.id, { overriddenStatus: status, overrideReason: reason, overriddenBy: ctx.actor, overriddenAt: nowIso() }, { silent: true })
      const s = latestSignoff(ctx)
      if (s) ctx.store.update(s.id, { overrideAfter: true }, { silent: true })
      updateStale(ctx)
      for (const fn of afterRecompute) fn(ctx)
      audit(ctx, 'update', T_RES, r.id, `Overrode ${r.data.shortName} for ${r.data.entityName}: ${STATUS_WORD[r.data.status]} → ${STATUS_WORD[status]} (“${reason.slice(0, 80)}”)`)
      return out
    },

    clearOverride(ctx, body) {
      const r = ctx.store.get<any>(String(body?.id || ''))
      if (!r || r.orgId !== ctx.org!.id || r.type !== T_RES) throw new ApiError(404, 'Result not found')
      const out = ctx.store.update(r.id, { overriddenStatus: null, overrideReason: '', overriddenBy: null, overriddenAt: null }, { silent: true })
      for (const fn of afterRecompute) fn(ctx)
      audit(ctx, 'update', T_RES, r.id, `Removed the override on ${r.data.shortName} for ${r.data.entityName}`)
      return out
    },

    /** Legal sign-off: records who signed off and a hash of the answers (later changes make it stale). */
    signOff(ctx, body) {
      const O = ctx.org!.id
      recompute(ctx)
      const values = readAnswers(ctx).values
      const inScope = frameworksInScope(ctx)
      const user = ctx.user ? ctx.store.get<any>(ctx.user.id) : null
      const rec = ctx.store.create(T_SIGN, O, { signedBy: ctx.actor, signedByUserId: ctx.user?.id || null, title: user?.data?.title || '', signedAt: nowIso(), note: String(body?.note || ''), answersHash: hashAnswers(ctx, values), valuesAtSignOff: values, inScope, stale: false, changedKeys: [], staleReason: '' }, { silent: true })
      ctx.store.update(O, { frameworks: inScope }, { silent: true })
      for (const t of ctx.store.list<any>('task', O, { module: 'onboarding', status: 'open' })) if (/confirm which laws apply/i.test(t.data.title)) ctx.store.update(t.id, { status: 'done', completedAt: nowIso(), completedBy: ctx.actor }, { silent: true })
      audit(ctx, 'sign', T_SIGN, rec.id, `Signed off which laws apply: ${inScopeSummary(ctx).join(', ')}`)
      return rec
    },

    /** AI second opinion: concerns and questions to ask. Never changes a result. */
    async review(ctx) {
      const O = ctx.org!.id
      const draft = buildReview(ctx)
      const body = await ctx.ai.text({
        task: 'onboarding.reviewApplicability',
        prompt: `Give a second opinion on these applicability results for ${ctx.org!.data.name}. List concerns (missed obligations, weak reasoning) and questions to ask the client. Do not change any result.\n\nAnswers: ${JSON.stringify(readAnswers(ctx).values)}\n\nResults: ${JSON.stringify(resultsOf(ctx).map((r) => ({ entity: r.data.entityName, law: r.data.shortName, status: effectiveStatus(r.data), reasons: r.data.reasons })))}`,
        fallback: () => draft.body,
      })
      for (const r of ctx.store.list(T_REV, O, { status: 'proposed' })) ctx.store.update(r.id, { status: 'dismissed' }, { silent: true })
      const rec = ctx.store.create(T_REV, O, { body, concerns: draft.concerns, questions: draft.questions, status: 'proposed', origin: 'ai' }, { silent: true })
      audit(ctx, 'create', T_REV, rec.id, 'Ran the AI second opinion on which laws apply')
      return rec
    },

    decideReview(ctx, body) {
      const r = ctx.store.get<any>(String(body?.id || ''))
      if (!r || r.orgId !== ctx.org!.id) throw new ApiError(404, 'Review not found')
      return ctx.store.update(r.id, { status: body?.accept ? 'accepted' : 'dismissed', reviewedBy: ctx.actor, reviewedAt: nowIso() }, { silent: true })
    },
  },

  gates(ctx) {
    const O = ctx.org!.id
    const v = readAnswers(ctx).values
    const vis = visibleQuestions(allQuestions(ctx), v)
    const answered = vis.filter((q) => isAnswered(v[q.key]) && v[q.key] !== 'unknown').length
    const s = latestSignoff(ctx)
    return [
      { phase: 1 as const, label: 'Setup questions finished', ok: !!ctx.org!.data.setupComplete, href: `/o/${O}/setup` },
      { phase: 1 as const, label: 'Applicability questions answered', ok: answered === vis.length, detail: `${answered} of ${vis.length} answered`, href: `/o/${O}/applicability?tab=questions` },
      { phase: 1 as const, label: 'Laws signed off by legal', ok: !!s && !s.data.stale, detail: s ? (s.data.stale ? `Stale — ${s.data.staleReason}` : `Signed off by ${s.data.signedBy}`) : 'Not signed off yet', href: `/o/${O}/applicability` },
    ]
  },

  workItems(ctx) {
    const O = ctx.org!.id
    const items: any[] = []
    const href = `/o/${O}/applicability`
    const setup = ctx.store.find<any>(T_SETUP, O, () => true)
    if (!ctx.org!.data.setupComplete) items.push({ title: 'Finish the setup questions', severity: 'high', href: `/o/${O}/setup`, due: setup ? iso(new Date(setup.createdAt).getTime() + 40 * DAY) : undefined })
    const a = readAnswers(ctx)
    const vis = visibleQuestions(allQuestions(ctx), a.values)
    const open = vis.filter((q) => !isAnswered(a.values[q.key])).length
    const unknown = vis.filter((q) => a.values[q.key] === 'unknown').length
    if (open) items.push({ title: `Answer ${open} open applicability question${open === 1 ? '' : 's'}`, severity: 'medium', href: `${href}?tab=questions` })
    if (unknown) items.push({ title: `Find out ${unknown} answer${unknown === 1 ? '' : 's'} marked “I don’t know”`, severity: 'medium', href: `${href}?tab=questions` })
    const sug = ctx.store.count(T_SUG, O, { status: 'proposed' })
    if (sug) items.push({ title: `Review ${sug} AI-suggested answer${sug === 1 ? '' : 's'}`, severity: 'low', href: `${href}?tab=questions` })
    const s = latestSignoff(ctx)
    if (!s && resultsOf(ctx).length && ctx.org!.data.setupComplete) items.push({ title: 'Get legal sign-off on which laws apply', severity: 'high', href })
    if (s?.data.stale) items.push({ title: 'Sign off which laws apply again — answers changed after sign-off', severity: 'high', href, due: s.data.staleSince ? iso(new Date(s.data.staleSince).getTime() + 7 * DAY) : undefined })
    if (ctx.store.count(T_REV, O, { status: 'proposed' })) items.push({ title: 'Read the AI second opinion on applicability', severity: 'low', href })
    return items
  },

  metrics(ctx) {
    const v = readAnswers(ctx).values
    const vis = visibleQuestions(allQuestions(ctx), v)
    const answered = vis.filter((q) => isAnswered(v[q.key]) && v[q.key] !== 'unknown').length
    return [
      { key: 'frameworks_in_scope', label: 'Laws & standards in scope', value: frameworksInScope(ctx).length },
      { key: 'applicability_answered', label: 'Applicability answered', value: vis.length ? Math.round((answered / vis.length) * 100) : 0, unit: '%', good: 'up' as const },
    ]
  },

  seed,

  onOrgCreated(ctx) {
    const O = ctx.org!.id
    if (!ctx.store.find(T_SETUP, O, () => true)) ctx.store.create(T_SETUP, O, { step: 0, values: { companyName: ctx.org!.data.name, website: ctx.org!.data.website || '', description: ctx.org!.data.description || '' }, completedAt: null }, { silent: true })
  },
})
