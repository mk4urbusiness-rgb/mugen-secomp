// Server module: vendors — tiering by rules, questionnaires through private links, document reviews,
// sub-processors, residual risk and the approve / remediate / offboard decision. See docs/MODULES.md §8.
import { ApiError, daysAgo, daysFromNow, defineServerModule, nowIso } from '../core/module'
import type { Ctx, Rec } from '../core/module'
import {
  addDays,
  computeTier,
  DAY_MS,
  daysUntil,
  DOC_KIND_LABEL,
  nextReassessment,
  questionnaireKey,
  scoreAnswers,
  TIER_CADENCE_LABEL,
} from '../../web/modules/vendors/rules'
import type { Question, Spine, TierResult } from '../../web/modules/vendors/rules'
import { reviewClauses } from '../../web/modules/contracts/rules'
import { AMPLIO_DPA_TEXT, fullDpaText, vendorTemplateDpa } from '../../web/modules/contracts/samples'

const A = 'vendors.assessment'
const D = 'vendors.document'
const S = 'vendors.subprocessor'
const DEC = 'vendors.decision'
const OPEN = ['draft', 'sent', 'in_progress']
const DONE = ['submitted', 'reviewed']

const oid = (ctx: Ctx) => ctx.org!.id
const href = (ctx: Ctx, rel = '') => `/o/${oid(ctx)}/vendors${rel ? '/' + rel : ''}`
const fmt = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—')
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

function spine(ctx: Ctx): Spine {
  const o = oid(ctx)
  return { activities: ctx.store.list<any>('activity', o), flows: ctx.store.list<any>('flow', o), systems: ctx.store.list<any>('system', o) }
}

function own(ctx: Ctx, type: string, id: string, what = 'Record'): Rec {
  const r = id ? ctx.store.get(id) : null
  if (!r || r.type !== type || r.orgId !== oid(ctx)) throw new ApiError(404, `${what} not found`)
  return r
}
const getVendor = (ctx: Ctx, id: string) => own(ctx, 'vendor', id, 'Vendor')

function questions(ctx: Ctx, key: string): Question[] {
  return ((ctx.catalog as any).vendorQuestionnaires?.[key] || []) as Question[]
}

function assessmentsOf(ctx: Ctx, vendorId: string): Rec[] {
  return ctx.store.list<any>(A, oid(ctx), { vendorId })
}

function lastReviewed(ctx: Ctx, vendorId: string): Rec | null {
  return (
    assessmentsOf(ctx, vendorId)
      .filter((a) => a.data.status === 'reviewed' && a.data.reviewedAt)
      .sort((a, b) => String(b.data.reviewedAt).localeCompare(String(a.data.reviewedAt)))[0] || null
  )
}

function privacyEmail(ctx: Ctx): string {
  const c = ctx.store.find('contact', oid(ctx), (d: any) => d.kind === 'privacy_contact') || ctx.store.find('contact', oid(ctx), (d: any) => d.kind === 'dpo')
  return c?.data?.email || ctx.user?.email || 'privacy@example.demo'
}

function personForUser(ctx: Ctx): string | null {
  if (!ctx.user) return null
  return ctx.store.find('person', oid(ctx), (d: any) => d.userId === ctx.user!.id)?.id || null
}

/** Recompute the tier by the rules and store it (with the explanation) on the vendor. */
function retier(ctx: Ctx, v: Rec, sp: Spine = spine(ctx)): TierResult {
  const t = computeTier(v, sp, ctx.catalog)
  const rules = t.rules.map((r) => ({ key: r.key, label: r.label, met: r.met, detail: r.detail }))
  const last = lastReviewed(ctx, v.id)
  const next = last ? nextReassessment(t.tier, last.data.reviewedAt) : null
  const patch: any = { tier: t.tier, tierSummary: t.summary, tierRules: rules, touches: t.facts.dataCategories, tierComputedAt: nowIso() }
  if (next) patch.nextReassessmentAt = next
  const same = v.data.tier === t.tier && v.data.tierSummary === t.summary && JSON.stringify(v.data.tierRules || []) === JSON.stringify(rules) && (!next || v.data.nextReassessmentAt === next)
  if (!same) ctx.store.update<any>(v.id, patch)
  return t
}

function activeVendors(ctx: Ctx): Rec[] {
  return ctx.store.list<any>('vendor', oid(ctx), (d: any) => d.status !== 'offboarded')
}

/** When the vendor was last assessed: a reviewed assessment, or a review recorded elsewhere (lastAssessedAt). */
function lastAssessedAt(ctx: Ctx, v: Rec): string | null {
  return lastReviewed(ctx, v.id)?.data?.reviewedAt || v.data.lastAssessedAt || null
}

/** Reviewed and not past the reassessment date. */
function isAssessed(ctx: Ctx, v: Rec, now = Date.now()): boolean {
  const at = lastAssessedAt(ctx, v)
  if (!at) return false
  const next = nextReassessment(v.data.tier, at)
  return !next || new Date(next).getTime() > now
}

// ------------------------------------------------------------------ AI drafts (mock fallbacks built from the record data)
function residualRiskDraft(ctx: Ctx, v: Rec) {
  const t = computeTier(v, spine(ctx), ctx.catalog)
  const latest = assessmentsOf(ctx, v.id)[0]
  const sc = latest ? scoreAnswers(questions(ctx, latest.data.questionnaireKey), latest.data.answers || {}) : null
  const docs = ctx.store.list<any>(D, oid(ctx), { vendorId: v.id })
  const exceptions = docs.flatMap((d) => (d.data.aiReview?.kind === 'soc2' ? d.data.aiReview.exceptions || [] : []))
  const dpa = v.data.dpaStatus || 'none'
  const reasons: string[] = []
  const actions: string[] = []
  let pts = 0
  if (t.tier === '1') {
    pts += 1
    reasons.push(`${t.summary}`)
  }
  if (sc && sc.flags.length) {
    pts += sc.flags.length >= 3 ? 2 : 1
    reasons.push(`${plural(sc.flags.length, 'questionnaire answer')} raised a flag: ${sc.flags.map((f) => `"${f.text}" → ${f.answer}`).join('; ')}.`)
    for (const f of sc.flags) {
      if (f.key === 'india_logs') actions.push(`Ask ${v.data.name} to keep a copy of logs in India for 180 days (CERT-In), or mirror them to your Mumbai log store.`)
      else if (f.key === 'breach_notice') actions.push('Get a 24-hour breach-notice commitment into the DPA.')
      else if (f.key === 'sub_processors_listed') actions.push('Ask for the sub-processor list and advance notice of changes.')
      else actions.push(`Follow up the answer to "${f.text}".`)
    }
  }
  if (exceptions.length) {
    pts += exceptions.length >= 3 ? 2 : 1
    reasons.push(`The SOC 2 report lists ${plural(exceptions.length, 'exception')} (${exceptions.map((e: any) => e.control).join('; ')}).`)
    actions.push('Get written confirmation that the SOC 2 exceptions are fixed, or a bridge letter covering the months since the report.')
  }
  if (dpa === 'none') {
    pts += 2
    reasons.push('No data processing agreement is in place.')
    actions.push('Sign a DPA with the Art. 28(3) terms before more data is shared.')
  } else if (dpa === 'requested' || dpa === 'in_review') {
    pts += 1
    reasons.push(`The DPA is not signed yet (${dpa === 'requested' ? 'requested from the vendor' : 'in review'}).`)
    actions.push('Finish the DPA review and sign it.')
  }
  if (t.facts.transfers.length) {
    pts += 1
    reasons.push(`Transfers: ${t.facts.transfers.map((x) => x.text).join(' ')}`)
    actions.push('Make sure each transfer has a signed safeguard (SCCs or IDTA) and a finished transfer assessment.')
  }
  if (v.data.productionAccess) actions.push('Replace standing production access with just-in-time access that is logged and reviewed.')
  if (!latest || !DONE.includes(latest.data.status)) {
    pts += 1
    reasons.push(latest ? 'The questionnaire is not finished yet, so some answers are missing.' : 'No questionnaire has been answered yet.')
    if (!latest) actions.push(`Send the Tier ${t.tier} questionnaire.`)
  }
  if (!reasons.length) reasons.push('Clean questionnaire, signed DPA and no exceptions in the documents on file.')
  if (!actions.length) actions.push(`Keep the reassessment date (${TIER_CADENCE_LABEL[t.tier]}) and watch for sub-processor changes.`)
  const level = pts <= 2 ? 'low' : pts <= 5 ? 'medium' : 'high'
  const L = level.charAt(0).toUpperCase() + level.slice(1)
  const body = `**Proposed residual risk: ${L}**\n\n**Why**\n${reasons.map((r) => `- ${r}`).join('\n')}\n\n**What would lower it**\n${actions.map((r) => `- ${r}`).join('\n')}`
  return { level, points: pts, reasons, actions, body, confidence: 0.72 }
}

function hashNum(s: string): number {
  let h = 0
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return h
}

const EXCEPTION_POOL = [
  { control: 'CC6.2 — Access reviews', text: 'One quarterly access review of production systems was completed late.', response: 'Management completed the review the following month and added a reminder control.' },
  { control: 'CC7.2 — Monitoring', text: 'Alerts for failed log-ins were not reviewed for 9 days in one sampled month.', response: 'An on-call rota now covers alert review.' },
  { control: 'CC8.1 — Change management', text: '1 of 40 sampled production changes had no recorded approval.', response: 'Approvals are now enforced in the deployment pipeline.' },
]

function documentReviewDraft(ctx: Ctx, doc: Rec, v: Rec): any {
  const d = doc.data
  const f = d.facts || {}
  const orgName = ctx.org?.data?.name || 'the company'
  if (d.kind === 'soc2') {
    const h = hashNum(d.name || doc.id)
    const end = new Date(new Date(d.uploadedAt || doc.createdAt).getTime() - 60 * DAY_MS)
    const start = new Date(end.getTime() - 364 * DAY_MS)
    const exceptions = f.exceptions || EXCEPTION_POOL.slice(0, h % 2)
    const cuecs = f.userEntityControls || [
      `Decide who at ${orgName} can use ${v.data.name}, and review that list every quarter`,
      'Use single sign-on with multi-factor authentication for your accounts',
      'Do not send more personal data than the service needs',
    ]
    const scope = f.scope || `${v.data.services || v.data.name} — production environment and supporting processes`
    const period = f.period || `${fmt(start.toISOString())} – ${fmt(end.toISOString())}`
    const auditor = f.auditor || ['Prescient Assurance LLP', 'A-LIGN Assurance', 'Johanson Group LLP'][h % 3]
    const opinion = f.opinion || (exceptions.length ? `Unqualified, with ${plural(exceptions.length, 'exception')} noted in testing` : 'Unqualified, no exceptions noted')
    const summary = `${opinion}. Period: ${period}. Scope: ${scope}. ${exceptions.length ? `${plural(exceptions.length, 'exception')} to follow up` : 'Nothing to follow up'}, and ${plural(cuecs.length, 'control')} ${orgName} must run itself.`
    return { kind: 'soc2', scope, period, auditor, opinion, exceptions, userEntityControls: cuecs, summary, confidence: exceptions.length ? 0.84 : 0.88 }
  }
  if (d.kind === 'iso_cert') {
    const validUntil = d.validUntil || addDays(d.uploadedAt || doc.createdAt, 700)
    const scope = f.scope || `Information security management system for ${v.data.services || v.data.name}`
    const certBody = f.certBody || ['BSI Group', 'TÜV SÜD', 'Bureau Veritas'][hashNum(d.name || doc.id) % 3]
    const left = daysUntil(validUntil)
    const summary = `ISO/IEC 27001:2022 certificate issued by ${certBody}. Scope: ${scope}. Valid until ${fmt(validUntil)}${left !== null && left < 90 ? ` — only ${plural(Math.max(0, left), 'day')} left, ask for the renewed certificate` : ''}.`
    return { kind: 'iso_cert', standard: 'ISO/IEC 27001:2022', scope, certBody, validUntil, summary, confidence: 0.86 }
  }
  if (d.kind === 'dpa') {
    const text = d.text || vendorTemplateDpa(v.data.name)
    const r = reviewClauses(text, (ctx.catalog as any).dpaClauses || [], v.data.name, orgName)
    return { kind: 'dpa', checklist: r.items, counts: r.counts, summary: `Checked against GDPR Art. 28(3) and DPDP s.8. ${r.summary}`, confidence: d.text ? 0.8 : 0.62 }
  }
  return {
    kind: 'other',
    summary: `${DOC_KIND_LABEL[d.kind] || 'Document'} from ${v.data.name}. Nothing in it changes the tier. Keep it on file and check it again at the next reassessment.`,
    confidence: 0.6,
  }
}

/** The demo version of "pre-fill from the vendor's trust centre": keyword rules over the pasted text. */
function prefillDraft(qs: Question[], text: string) {
  const t = String(text || '').toLowerCase()
  const sentencesOf = String(text || '').split(/(?<=[.!?])\s+|\n+/)
  const ev = (re: RegExp) => (sentencesOf.find((s) => re.test(s.toLowerCase())) || '').trim().slice(0, 200)
  const out: Array<{ key: string; answer: any; evidence: string }> = []
  const add = (key: string, answer: any, re: RegExp) => {
    if (qs.find((q) => q.key === key)) out.push({ key, answer, evidence: ev(re) })
  }
  const soc = /soc ?2/.test(t)
  const iso = /iso\s?\/?(iec)?\s?27001/.test(t)
  if (soc || iso) add('certifications', soc && iso ? 'Both' : soc ? 'SOC 2 Type II' : 'ISO 27001', /soc ?2|27001/)
  if (/united states|\bus-(east|west)|virginia|oregon|\bu\.s\./.test(t)) add('data_location', 'United States', /united states|us-(east|west)|virginia|oregon|u\.s\./)
  else if (/frankfurt|ireland|dublin|\beu\b|european union|eea/.test(t)) add('data_location', 'EU / EEA', /frankfurt|ireland|dublin|\beu\b|european|eea/)
  else if (/india|mumbai|hyderabad/.test(t)) add('data_location', 'India', /india|mumbai|hyderabad/)
  if (/encrypt|aes-?256|tls/.test(t)) add('encryption', true, /encrypt|aes|tls/)
  if (/multi-factor|mfa|two-factor|2fa/.test(t)) add('mfa', true, /multi-factor|mfa|two-factor|2fa/)
  if (/sub-?processor/.test(t)) add('sub_processors_listed', true, /sub-?processor/)
  if (/(24|48) hours/.test(t) && /breach|incident/.test(t)) add('breach_notice', true, /(24|48) hours/)
  else if (/72 hours/.test(t) && /breach|incident/.test(t)) add('breach_notice', false, /72 hours/)
  if (/penetration test|pen test|pentest/.test(t)) add('pen_test', true, /penetration|pen test|pentest/)
  if (/data privacy framework|\bdpf\b/.test(t)) add('transfer_mechanism', 'Adequacy / DPF', /privacy framework|dpf/)
  else if (/standard contractual clauses|\bsccs?\b/.test(t)) add('transfer_mechanism', 'SCCs or IDTA', /standard contractual|scc/)
  if (/(never|do not|don't) (use|train)[^.]*(train|model)/.test(t)) add('ai_training_on_data', false, /train/)
  if (/audit log|access log|logged and reviewed/.test(t)) add('access_logging', true, /audit log|access log|logged/)
  if (/delet[^.]*(termination|end of|contract ends)/.test(t)) add('deletion_on_exit', true, /delet/)
  if (/audit report|soc 2 report (is )?available|right to audit/.test(t)) add('audit_rights', true, /audit report|right to audit|report (is )?available/)
  if (/data processing (agreement|addendum)|\bdpa\b/.test(t)) add('dpa_signed', true, /data processing|dpa/)
  return { suggestions: out, summary: out.length ? `Found ${plural(out.length, 'answer')} in the text you pasted. Please check each one before you accept it.` : 'No answers could be found in this text.' }
}

// ------------------------------------------------------------------ link helpers
/** The assessment behind a vendor link. Links made elsewhere (e.g. the purchase intake) point at the vendor: then find or start one. */
function linkAssessment(ctx: Ctx): Rec {
  const l = ctx.link
  if (!l || l.data.kind !== 'vendor') throw new ApiError(403, 'This link is not for a vendor questionnaire')
  const subj = ctx.store.get(l.data.subjectId)
  if (subj && subj.type === A && subj.orgId === l.orgId) return subj
  if (subj && subj.type === 'vendor' && subj.orgId === l.orgId) {
    const list = ctx.store.list<any>(A, l.orgId, { vendorId: subj.id })
    const hit = list.find((x) => x.data.linkId === l.id) || list.find((x) => OPEN.includes(x.data.status))
    if (hit) {
      if (!hit.data.linkId) return ctx.store.update<any>(hit.id, { linkId: l.id, linkUrl: `/l/${l.data.token}`, token: l.data.token })
      return hit
    }
    const tier = subj.data.tier || '2'
    return ctx.store.create<any>(A, l.orgId, {
      vendorId: subj.id,
      questionnaireKey: questionnaireKey(tier),
      tier,
      status: 'sent',
      answers: {},
      sentAt: l.createdAt,
      sentBy: 'Privacy team',
      sentByUserId: null,
      sentByEmail: null,
      dueAt: addDays(l.createdAt, 14),
      contactName: l.data.name || subj.data.contactName || '',
      contactEmail: l.data.email,
      linkId: l.id,
      linkUrl: `/l/${l.data.token}`,
      token: l.data.token,
      lastReminderAt: null,
      reminders: 0,
    })
  }
  throw new ApiError(404, 'Questionnaire not found')
}

function cleanAnswers(qs: Question[], answers: any): Record<string, any> {
  const out: Record<string, any> = {}
  for (const q of qs) {
    if (!answers || !(q.key in answers)) continue
    const v = answers[q.key]
    if (v === null || v === undefined || v === '') continue
    if (q.type === 'boolean') out[q.key] = v === true || v === 'true' || v === 'Yes'
    else out[q.key] = String(v).slice(0, 2000)
  }
  return out
}

function closeTasks(ctx: Ctx, vendorId: string, re: RegExp) {
  for (const t of ctx.store.list<any>('task', oid(ctx), (d: any) => d.module === 'vendors' && d.refId === vendorId && d.status === 'open' && re.test(d.title || ''))) {
    ctx.store.update<any>(t.id, { status: 'done' })
  }
}

// ------------------------------------------------------------------ module
export default defineServerModule({
  id: 'vendors',
  actions: {
    /** Recalculate tiers by the rules (one vendor or all). */
    retier(ctx, body) {
      const sp = spine(ctx)
      const list = body?.vendorId ? [getVendor(ctx, body.vendorId)] : ctx.store.list<any>('vendor', oid(ctx))
      const out = list.map((v) => {
        const before = v.data.tier || null
        const t = retier(ctx, v, sp)
        return { id: v.id, name: v.data.name, before, tier: t.tier, summary: t.summary }
      })
      return { vendors: out, changed: out.filter((o) => o.before !== o.tier) }
    },

    addVendor(ctx, body) {
      const name = String(body?.name || '').trim()
      if (!name) throw new ApiError(400, 'Give the vendor a name')
      const role = ['processor', 'sub_processor', 'controller', 'joint_controller'].includes(body.role) ? body.role : 'processor'
      const personalData = body.personalData !== false
      const v = ctx.store.create<any>('vendor', oid(ctx), {
        name,
        website: body.website || '',
        country: body.country || 'IN',
        services: body.services || '',
        role,
        tier: null,
        dpaStatus: !personalData ? 'not_required' : role === 'processor' || role === 'sub_processor' ? 'none' : 'not_required',
        status: 'active',
        contactName: body.contactName || '',
        contactEmail: body.contactEmail || '',
        productionAccess: !!body.productionAccess,
        personalData,
        dataCategories: Array.isArray(body.dataCategories) ? body.dataCategories : [],
        peopleBand: body.peopleBand || null,
        systemIds: [],
        source: 'manual',
      })
      retier(ctx, v)
      return ctx.store.get(v.id)
    },

    updateVendorFacts(ctx, body) {
      const v = getVendor(ctx, body.vendorId)
      const patch: any = {}
      for (const k of ['productionAccess', 'personalData', 'dpfCertified']) if (k in body) patch[k] = !!body[k]
      for (const k of ['peopleBand', 'contactName', 'contactEmail', 'services', 'website', 'country']) if (k in body) patch[k] = body[k]
      if (Array.isArray(body.dataCategories)) patch.dataCategories = body.dataCategories
      const upd = ctx.store.update<any>(v.id, patch)
      retier(ctx, upd)
      return ctx.store.get(v.id)
    },

    /** Create (or reuse) the assessment and send the vendor a private link to the questionnaire for its tier. */
    sendQuestionnaire(ctx, body) {
      const v = getVendor(ctx, body.vendorId)
      const t = retier(ctx, v)
      const key = questionnaireKey(t.tier)
      const email = String(body.contactEmail || v.data.contactEmail || '').trim()
      if (!email || !email.includes('@')) throw new ApiError(400, "Add the vendor contact's email address first")
      const name = String(body.contactName || v.data.contactName || v.data.name).trim()
      const dueDays = Math.max(3, Math.min(60, Number(body.dueDays) || 14))
      const existing = assessmentsOf(ctx, v.id).find((x) => OPEN.includes(x.data.status))
      const base = {
        vendorId: v.id,
        questionnaireKey: key,
        tier: t.tier,
        status: 'sent',
        sentAt: nowIso(),
        sentBy: ctx.actor,
        sentByUserId: ctx.user?.id || null,
        sentByEmail: ctx.user?.email || null,
        dueAt: daysFromNow(dueDays),
        contactName: name,
        contactEmail: email,
        lastReminderAt: null,
        reminders: 0,
      }
      let a = existing ? ctx.store.update<any>(existing.id, base) : ctx.store.create<any>(A, oid(ctx), { ...base, answers: {} })
      const qn = questions(ctx, key).length
      const l = ctx.createLink({ kind: 'vendor', subjectType: A, subjectId: a.id, email, name, label: `Privacy questionnaire for ${v.data.name} (${qn} questions)`, days: dueDays + 7 })
      a = ctx.store.update<any>(a.id, { linkId: l.link.id, linkUrl: l.url, token: l.token })
      if (body.saveContact !== false && (email !== v.data.contactEmail || name !== v.data.contactName)) ctx.store.update<any>(v.id, { contactEmail: email, contactName: name })
      return { assessment: a, url: l.url, questions: qn }
    },

    /** Send a fresh link for an open assessment (e.g. the old one was lost). */
    resendLink(ctx, body) {
      const a = own(ctx, A, body.assessmentId, 'Assessment')
      if (!OPEN.includes(a.data.status)) throw new ApiError(409, 'This questionnaire is already answered')
      const v = getVendor(ctx, a.data.vendorId)
      const l = ctx.createLink({
        kind: 'vendor',
        subjectType: A,
        subjectId: a.id,
        email: a.data.contactEmail,
        name: a.data.contactName,
        label: `Privacy questionnaire for ${v.data.name} (${questions(ctx, a.data.questionnaireKey).length} questions)`,
        days: 21,
      })
      return { assessment: ctx.store.update<any>(a.id, { linkId: l.link.id, linkUrl: l.url, token: l.token, lastReminderAt: nowIso(), reminders: (a.data.reminders || 0) + 1 }), url: l.url }
    },

    remind(ctx, body) {
      const a = own(ctx, A, body.assessmentId, 'Assessment')
      if (!OPEN.includes(a.data.status)) throw new ApiError(409, 'This questionnaire is already answered')
      const v = getVendor(ctx, a.data.vendorId)
      sendReminder(ctx, a, v)
      return ctx.store.get(a.id)
    },

    markReviewed(ctx, body) {
      const a = own(ctx, A, body.assessmentId, 'Assessment')
      const v = getVendor(ctx, a.data.vendorId)
      const sc = scoreAnswers(questions(ctx, a.data.questionnaireKey), a.data.answers || {})
      const at = nowIso()
      const next = nextReassessment(v.data.tier, at)
      const upd = ctx.store.update<any>(a.id, {
        status: 'reviewed',
        reviewedBy: ctx.actor,
        reviewedAt: at,
        reviewNote: String(body.note || ''),
        score: sc.score,
        flags: sc.flags,
        nextReassessmentAt: next,
        residualRisk: body.residualRisk || v.data.residualRisk || null,
      })
      ctx.store.update<any>(v.id, { lastAssessedAt: at, nextReassessmentAt: next, lastAssessmentId: a.id })
      closeTasks(ctx, v.id, /review/i)
      return upd
    },

    async proposeResidualRisk(ctx, body) {
      const v = getVendor(ctx, body.vendorId)
      const fb = residualRiskDraft(ctx, v)
      const out: any = await ctx.ai.json({
        task: 'vendors.proposeResidualRisk',
        prompt: `Propose the residual privacy risk (low, medium or high) of using this vendor after the controls in place. Answer as JSON {"level":"low|medium|high","reasons":[...],"actions":[...],"body":"markdown"}.\nVendor: ${JSON.stringify({ name: v.data.name, services: v.data.services, tier: v.data.tier, dpaStatus: v.data.dpaStatus })}\nFacts found by the rules: ${JSON.stringify(fb.reasons)}`,
        fallback: () => fb,
      })
      const ok = out && ['low', 'medium', 'high'].includes(out.level) && Array.isArray(out.reasons)
      const p = ok ? { ...fb, ...out, body: out.body || fb.body } : fb
      const proposal = { ...p, status: 'proposed', origin: 'ai', at: nowIso() }
      ctx.store.update<any>(v.id, { riskProposal: proposal })
      return proposal
    },

    residualRiskDecision(ctx, body) {
      const v = getVendor(ctx, body.vendorId)
      const p = v.data.riskProposal
      if (!p) throw new ApiError(400, 'There is no proposal to decide on')
      if (!body.accept) return ctx.store.update<any>(v.id, { riskProposal: { ...p, status: 'dismissed', decidedBy: ctx.actor, decidedAt: nowIso() } })
      const level = ['low', 'medium', 'high'].includes(body.level) ? body.level : p.level
      ctx.store.update<any>(v.id, { riskProposal: { ...p, status: 'accepted', decidedBy: ctx.actor, decidedAt: nowIso(), level }, residualRisk: level })
      const latest = assessmentsOf(ctx, v.id)[0]
      if (latest) ctx.store.update<any>(latest.id, { residualRisk: level })
      if (level !== 'low') {
        const existing = ctx.store.find('risk', oid(ctx), (d: any) => d.sourceModule === 'vendors' && d.sourceId === v.id && !['closed', 'rejected'].includes(d.status))
        const li = level === 'high' ? 4 : 3
        const im = level === 'high' ? 4 : 3
        const data = {
          sourceModule: 'vendors',
          sourceType: 'vendor',
          sourceId: v.id,
          title: `${v.data.name}: residual vendor risk is ${level}`,
          description: (p.reasons || []).join(' '),
          likelihood: li,
          impact: im,
          score: li * im,
          treatment: (p.actions || []).join(' '),
          ownerPersonId: personForUser(ctx),
          status: 'open',
          origin: 'ai',
        }
        if (existing) ctx.store.update<any>(existing.id, { likelihood: li, impact: im, score: li * im, description: data.description, treatment: data.treatment })
        else ctx.store.create<any>('risk', oid(ctx), data)
      }
      return ctx.store.get(v.id)
    },

    addDocument(ctx, body) {
      const v = getVendor(ctx, body.vendorId)
      const name = String(body.name || '').trim()
      if (!name) throw new ApiError(400, 'Give the document a name')
      return ctx.store.create<any>(D, oid(ctx), {
        vendorId: v.id,
        name,
        kind: DOC_KIND_LABEL[body.kind] ? body.kind : 'other',
        validUntil: body.validUntil ? new Date(body.validUntil).toISOString() : null,
        text: String(body.text || '').slice(0, 60000),
        source: 'team',
        uploadedBy: ctx.actor,
        uploadedAt: nowIso(),
        reviewState: 'none',
      })
    },

    async reviewDocument(ctx, body) {
      const doc = own(ctx, D, body.documentId, 'Document')
      const v = getVendor(ctx, doc.data.vendorId)
      const fb = documentReviewDraft(ctx, doc, v)
      const out: any = await ctx.ai.json({
        task: 'vendors.reviewDocument',
        prompt: `Review this ${DOC_KIND_LABEL[doc.data.kind] || 'document'} from the vendor ${v.data.name} for a privacy team. Answer as JSON with exactly this shape: ${JSON.stringify(fb).slice(0, 1500)}\n\nDocument text:\n${String(doc.data.text || `(only the file name is available: ${doc.data.name})`).slice(0, 12000)}`,
        fallback: () => fb,
      })
      const review = out && out.kind === fb.kind && typeof out.summary === 'string' ? { ...fb, ...out } : fb
      return ctx.store.update<any>(doc.id, { aiReview: { ...review, origin: 'ai', at: nowIso() }, reviewState: 'proposed' })
    },

    documentDecision(ctx, body) {
      const doc = own(ctx, D, body.documentId, 'Document')
      const v = getVendor(ctx, doc.data.vendorId)
      const decision = body.decision === 'dismissed' ? 'dismissed' : 'accepted'
      const upd = ctx.store.update<any>(doc.id, { reviewState: decision, reviewedBy: ctx.actor, reviewedAt: nowIso(), reviewNote: String(body.note || '') })
      const r = doc.data.aiReview || {}
      if (decision === 'accepted') {
        if (r.kind === 'soc2' && (r.exceptions || []).length)
          ctx.task({
            title: `Ask ${v.data.name} how the ${plural(r.exceptions.length, 'SOC 2 exception')} were fixed`,
            detail: r.exceptions.map((e: any) => `${e.control}: ${e.text}`).join('\n'),
            module: 'vendors',
            refType: 'vendor',
            refId: v.id,
            assigneeUserId: ctx.user?.id,
            dueAt: daysFromNow(10),
            priority: 'normal',
          })
        if (r.kind === 'dpa') {
          const gaps = (r.checklist || []).filter((c: any) => c.verdict !== 'present')
          if (gaps.length)
            ctx.task({
              title: `Negotiate ${plural(gaps.length, 'DPA clause')} with ${v.data.name}`,
              detail: gaps.map((g: any) => `${g.title} (${g.verdict})`).join('\n'),
              module: 'vendors',
              refType: 'vendor',
              refId: v.id,
              assigneeUserId: ctx.user?.id,
              dueAt: daysFromNow(14),
              priority: 'high',
            })
        }
      }
      return upd
    },

    removeDocument(ctx, body) {
      const doc = own(ctx, D, body.documentId, 'Document')
      ctx.store.remove(doc.id)
      return { ok: true }
    },

    addSubprocessor(ctx, body) {
      const v = getVendor(ctx, body.vendorId)
      const name = String(body.name || '').trim()
      if (!name) throw new ApiError(400, 'Give the sub-processor a name')
      return ctx.store.create<any>(S, oid(ctx), { vendorId: v.id, name, country: body.country || '', purpose: String(body.purpose || ''), firstSeen: nowIso(), removedAt: null, addedBy: ctx.actor })
    },

    removeSubprocessor(ctx, body) {
      const s = own(ctx, S, body.id, 'Sub-processor')
      return ctx.store.update<any>(s.id, { removedAt: nowIso(), removedBy: ctx.actor })
    },

    /** The person's decision: approve, remediate or offboard — always with a reason. */
    decide(ctx, body) {
      const v = getVendor(ctx, body.vendorId)
      const decision = String(body.decision || '')
      if (!['approve', 'remediate', 'offboard'].includes(decision)) throw new ApiError(400, 'Choose approve, remediate or offboard')
      const reason = String(body.reason || '').trim()
      if (reason.length < 5) throw new ApiError(400, 'Write a short reason for the decision')
      const map: Record<string, { decision: string; status: string }> = {
        approve: { decision: 'approved', status: 'active' },
        remediate: { decision: 'remediation', status: 'remediation' },
        offboard: { decision: 'offboarding', status: 'offboarding' },
      }
      const at = nowIso()
      ctx.store.create<any>(DEC, oid(ctx), { vendorId: v.id, decision: map[decision].decision, reason, decidedBy: ctx.actor, decidedAt: at })
      const submitted = assessmentsOf(ctx, v.id).find((a) => a.data.status === 'submitted')
      if (submitted) {
        const sc = scoreAnswers(questions(ctx, submitted.data.questionnaireKey), submitted.data.answers || {})
        const next = nextReassessment(v.data.tier, at)
        ctx.store.update<any>(submitted.id, { status: 'reviewed', reviewedBy: ctx.actor, reviewedAt: at, reviewNote: reason, score: sc.score, flags: sc.flags, nextReassessmentAt: next })
        ctx.store.update<any>(v.id, { lastAssessedAt: at, nextReassessmentAt: next, lastAssessmentId: submitted.id })
        closeTasks(ctx, v.id, /review/i)
      }
      if (decision === 'remediate')
        ctx.task({ title: `Fix the issues found with ${v.data.name}`, detail: reason, module: 'vendors', refType: 'vendor', refId: v.id, assigneeUserId: ctx.user?.id, dueAt: daysFromNow(30), priority: 'high' })
      if (decision === 'offboard')
        ctx.task({
          title: `Offboard ${v.data.name}: get the data deleted or returned`,
          detail: `${reason}\n\nAsk for written confirmation of deletion (DPA clause on deletion or return) and remove the vendor from the register of processing.`,
          module: 'vendors',
          refType: 'vendor',
          refId: v.id,
          assigneeUserId: ctx.user?.id,
          dueAt: daysFromNow(30),
          priority: 'high',
        })
      return ctx.store.update<any>(v.id, { ...map[decision], decisionReason: reason, decidedBy: ctx.actor, decidedAt: at })
    },
  },

  linkActions: {
    /** Called when the vendor opens the link: returns the assessment (starting one if the link points at the vendor). */
    open(ctx) {
      const a = linkAssessment(ctx)
      const v = ctx.store.get(a.data.vendorId)
      return { assessment: a, vendor: v ? { id: v.id, data: { name: v.data.name, services: v.data.services, tier: v.data.tier, country: v.data.country, website: v.data.website } } : null }
    },

    save(ctx, body) {
      const a = linkAssessment(ctx)
      if (DONE.includes(a.data.status)) throw new ApiError(409, 'These answers were already submitted')
      const qs = questions(ctx, a.data.questionnaireKey)
      const answers = { ...(a.data.answers || {}), ...cleanAnswers(qs, body?.answers) }
      return ctx.store.update<any>(a.id, { answers, status: 'in_progress', startedAt: a.data.startedAt || nowIso(), savedAt: nowIso() })
    },

    submit(ctx, body) {
      const a = linkAssessment(ctx)
      if (DONE.includes(a.data.status)) throw new ApiError(409, 'These answers were already submitted')
      const qs = questions(ctx, a.data.questionnaireKey)
      const answers = { ...(a.data.answers || {}), ...cleanAnswers(qs, body?.answers) }
      const sc = scoreAnswers(qs, answers)
      const v = ctx.store.get(a.data.vendorId)
      const vname = v?.data?.name || 'The vendor'
      const upd = ctx.store.update<any>(a.id, { answers, status: 'submitted', submittedAt: nowIso(), submittedBy: ctx.actor, score: sc.score, flags: sc.flags, startedAt: a.data.startedAt || nowIso() })
      const docs = ctx.store.list<any>(D, a.orgId, { assessmentId: a.id })
      const page = `/o/${a.orgId}/vendors/${a.data.vendorId}`
      ctx.mail(
        a.data.sentByEmail || privacyEmail(ctx),
        `${vname} answered the privacy questionnaire`,
        `${ctx.actor} from ${vname} submitted the Tier ${a.data.tier || ''} questionnaire.\n\n- Answered: ${sc.answered} of ${sc.total}\n- Flags: ${sc.flags.length ? sc.flags.map((f) => `${f.text} → **${f.answer}**`).join('; ') : 'none'}\n- Documents uploaded: ${docs.length ? docs.map((d) => d.data.name).join(', ') : 'none'}\n\n[Review the answers](${page})`,
        { kind: 'vendor_submitted', link: page },
      )
      ctx.task({
        title: `Review ${vname}'s questionnaire answers`,
        detail: `${sc.flags.length} flag(s). ${docs.length} document(s) uploaded.`,
        module: 'vendors',
        refType: 'vendor',
        refId: a.data.vendorId,
        assigneeUserId: a.data.sentByUserId || undefined,
        dueAt: daysFromNow(5),
        priority: sc.flags.length ? 'high' : 'normal',
      })
      return upd
    },

    addDocument(ctx, body) {
      const a = linkAssessment(ctx)
      if (DONE.includes(a.data.status)) throw new ApiError(409, 'These answers were already submitted')
      const name = String(body?.name || '').trim()
      if (!name) throw new ApiError(400, 'Choose a file first')
      return ctx.store.create<any>(D, a.orgId, {
        vendorId: a.data.vendorId,
        assessmentId: a.id,
        name: name.slice(0, 200),
        kind: DOC_KIND_LABEL[body.kind] ? body.kind : 'other',
        validUntil: body.validUntil ? new Date(body.validUntil).toISOString() : null,
        size: Number(body.size) || null,
        source: 'vendor',
        uploadedBy: ctx.actor,
        uploadedAt: nowIso(),
        reviewState: 'none',
      })
    },

    removeDocument(ctx, body) {
      const a = linkAssessment(ctx)
      if (DONE.includes(a.data.status)) throw new ApiError(409, 'These answers were already submitted')
      const d = ctx.store.get(body?.id)
      if (!d || d.type !== D || d.data.assessmentId !== a.id) throw new ApiError(404, 'Document not found')
      ctx.store.remove(d.id)
      return { ok: true }
    },

    async prefill(ctx, body) {
      const a = linkAssessment(ctx)
      const qs = questions(ctx, a.data.questionnaireKey)
      const text = String(body?.text || '').slice(0, 20000)
      if (text.trim().length < 20) throw new ApiError(400, 'Paste a little more text from your trust centre or security page')
      const fb = prefillDraft(qs, text)
      const out: any = await ctx.ai.json({
        task: 'vendors.prefillFromTrustCentre',
        prompt: `A vendor pasted text from its public trust centre. Suggest answers to these questions only where the text supports them. Answer as JSON {"suggestions":[{"key","answer","evidence"}],"summary"}.\nQuestions: ${JSON.stringify(qs.map((q) => ({ key: q.key, text: q.text, type: q.type, options: q.options })))}\nText:\n${text}`,
        fallback: () => fb,
      })
      const keys = new Set(qs.map((q) => q.key))
      const suggestions = Array.isArray(out?.suggestions) ? out.suggestions.filter((s: any) => s && keys.has(s.key)) : fb.suggestions
      return { suggestions, summary: out?.summary || fb.summary, origin: 'ai' }
    },
  },

  gates(ctx) {
    const vendors = activeVendors(ctx)
    const t1 = vendors.filter((v) => v.data.tier === '1')
    const done = t1.filter((v) => isAssessed(ctx, v))
    const untiered = vendors.filter((v) => !v.data.tier)
    return [
      {
        phase: 2,
        label: 'Top-tier (Tier 1) vendors assessed',
        ok: t1.length > 0 && done.length === t1.length,
        detail: t1.length
          ? `${done.length} of ${t1.length} Tier 1 vendors have a reviewed assessment.${done.length < t1.length ? ` Still open: ${t1.filter((v) => !done.includes(v)).map((v) => v.data.name).join(', ')}.` : ''}`
          : 'No Tier 1 vendors yet.',
        href: href(ctx),
      },
      {
        phase: 2,
        label: 'Every vendor has a tier',
        ok: vendors.length > 0 && untiered.length === 0,
        detail: untiered.length ? `${plural(untiered.length, 'vendor')} without a tier.` : `${plural(vendors.length, 'vendor')} tiered by the rules.`,
        href: href(ctx),
      },
    ]
  },

  workItems(ctx) {
    const now = Date.now()
    const items: any[] = []
    const vendors = activeVendors(ctx)
    const byId = new Map(vendors.map((v) => [v.id, v]))
    for (const a of ctx.store.list<any>(A, oid(ctx))) {
      const v = byId.get(a.data.vendorId)
      if (!v) continue
      if (OPEN.includes(a.data.status) && a.data.status !== 'draft' && a.data.dueAt && new Date(a.data.dueAt).getTime() < now)
        items.push({ title: `${v.data.name} has not returned the questionnaire (due ${fmt(a.data.dueAt)})`, due: a.data.dueAt, severity: 'high', href: href(ctx, v.id), module: 'vendors' })
      if (a.data.status === 'submitted') items.push({ title: `Review ${v.data.name}'s questionnaire answers`, due: a.data.submittedAt ? addDays(a.data.submittedAt, 5) : undefined, severity: 'medium', href: href(ctx, v.id), module: 'vendors' })
    }
    for (const v of vendors) {
      const last = lastReviewed(ctx, v.id)
      const open = assessmentsOf(ctx, v.id).find((a) => OPEN.includes(a.data.status) || a.data.status === 'submitted')
      if (last && !open) {
        const next = nextReassessment(v.data.tier, last.data.reviewedAt)
        const left = daysUntil(next, now)
        if (next && left !== null && left <= 30)
          items.push({ title: left < 0 ? `${v.data.name}: reassessment overdue by ${plural(-left, 'day')}` : `${v.data.name}: reassessment due in ${plural(left, 'day')}`, due: next, severity: left < 0 ? 'high' : 'medium', href: href(ctx, v.id), module: 'vendors' })
      }
      if (v.data.tier === '1' && !last && !open && !v.data.lastAssessedAt && !v.data.questionnaireSentAt) items.push({ title: `Send the Tier 1 questionnaire to ${v.data.name}`, severity: 'medium', href: href(ctx, v.id), module: 'vendors' })
      if (v.data.riskProposal?.status === 'proposed') items.push({ title: `AI residual-risk proposal for ${v.data.name} needs a decision`, severity: 'low', href: href(ctx, v.id), module: 'vendors' })
    }
    for (const d of ctx.store.list<any>(D, oid(ctx))) {
      const v = byId.get(d.data.vendorId)
      if (!v) continue
      const left = daysUntil(d.data.validUntil, now)
      if (left !== null && left <= 60) items.push({ title: left < 0 ? `${v.data.name}: ${d.data.name} has expired` : `${v.data.name}: ${d.data.name} expires in ${plural(left, 'day')}`, due: d.data.validUntil, severity: left < 0 ? 'high' : 'medium', href: href(ctx, v.id), module: 'vendors' })
      if (d.data.reviewState === 'proposed') items.push({ title: `AI review of "${d.data.name}" (${v.data.name}) waiting for a person`, severity: 'low', href: href(ctx, v.id), module: 'vendors' })
    }
    return items
  },

  metrics(ctx) {
    const vendors = activeVendors(ctx)
    const t1 = vendors.filter((v) => v.data.tier === '1')
    const done = t1.filter((v) => isAssessed(ctx, v)).length
    const open = ctx.store.list<any>(A, oid(ctx), (d: any) => d.status === 'sent' || d.status === 'in_progress').length
    return [
      { key: 'vendors_tier1_assessed', label: 'Tier 1 vendors assessed', value: t1.length ? Math.round((100 * done) / t1.length) : 0, unit: '%', good: 'up' },
      { key: 'vendors_total', label: 'Vendors on the register', value: vendors.length },
      { key: 'vendors_questionnaires_out', label: 'Vendor questionnaires out', value: open, good: 'down' },
    ]
  },

  jobs: [
    {
      id: 'questionnaire-reminders',
      everySeconds: 900,
      run(ctx) {
        const now = Date.now()
        for (const a of ctx.store.list<any>(A, oid(ctx), (d: any) => d.status === 'sent' || d.status === 'in_progress')) {
          const last = new Date(a.data.lastReminderAt || a.data.sentAt || a.createdAt).getTime()
          if (now - last < 5 * DAY_MS) continue
          const v = ctx.store.get(a.data.vendorId)
          if (v) sendReminder(ctx, a, v)
        }
      },
    },
  ],

  seed(ctx) {
    const o = oid(ctx)
    if (o === 'org_nirvaya') seedNirvaya(ctx)
    else if (o === 'org_kaveri') seedKaveri(ctx)
    else if (o === 'org_peridot') seedPeridot(ctx)
    const sp = spine(ctx)
    for (const v of ctx.store.list<any>('vendor', o)) retier(ctx, v, sp)
  },
})

function sendReminder(ctx: Ctx, a: Rec, v: Rec) {
  const orgName = ctx.org?.data?.name || 'Our team'
  const first = String(a.data.contactName || '').replace(/^(Dr|Mr|Mrs|Ms|Prof)\.?\s+/i, '').split(' ')[0] || 'there'
  const left = daysUntil(a.data.dueAt)
  ctx.mail(
    a.data.contactEmail,
    `Reminder: ${orgName} privacy questionnaire for ${v.data.name}`,
    `Hi ${first},\n\nThis is a friendly reminder about the privacy questionnaire ${orgName} sent you${a.data.sentAt ? ` on ${fmt(a.data.sentAt)}` : ''}. ${left !== null ? (left >= 0 ? `It is due in ${plural(left, 'day')}.` : `It was due ${plural(-left, 'day')} ago.`) : ''}\n\nYour answers are saved as you go, so you can pick up where you left off.\n\n[Open your private link](${a.data.linkUrl || '#'})\n\nThank you,\nThe ${orgName} privacy team`,
    { kind: 'reminder', link: a.data.linkUrl || undefined },
  )
  ctx.store.update<any>(a.id, { lastReminderAt: nowIso(), reminders: (a.data.reminders || 0) + 1 })
}

// ------------------------------------------------------------------ seed helpers
const T1_GOOD: Record<string, any> = {
  data_location: 'India',
  dpa_signed: true,
  breach_notice: true,
  deletion_on_exit: true,
  certifications: 'Both',
  encryption: true,
  mfa: true,
  sub_processors_listed: true,
  access_logging: true,
  pen_test: true,
  incidents_24m: false,
  india_logs: true,
  ai_training_on_data: false,
  transfer_mechanism: 'SCCs or IDTA',
  audit_rights: true,
}

function pick(answers: Record<string, any>, qs: Question[]) {
  const out: Record<string, any> = {}
  for (const q of qs) if (q.key in answers) out[q.key] = answers[q.key]
  return out
}

interface SeedAssessment {
  key?: 'tier1' | 'tier2' | 'tier3'
  status: 'sent' | 'in_progress' | 'submitted' | 'reviewed'
  answers?: Record<string, any>
  sent: number // days ago
  submitted?: number
  reviewed?: number
  due?: number // days from now (negative = past)
  reviewedBy?: string
  sentBy?: string
  sentByUserId?: string
  residualRisk?: string
  reviewNote?: string
  link?: boolean
  lastReminder?: number
  reminders?: number
}

function seedAssessment(ctx: Ctx, vendorId: string, s: SeedAssessment): Rec | null {
  const v = ctx.store.get(vendorId)
  if (!v) return null
  const t = computeTier(v, spine(ctx), ctx.catalog)
  const key = s.key || questionnaireKey(t.tier)
  const qs = questions(ctx, key)
  const answers = pick(s.answers || {}, qs)
  const sc = scoreAnswers(qs, answers)
  const reviewedAt = s.reviewed !== undefined ? daysAgo(s.reviewed) : null
  const submittedAt = s.submitted !== undefined ? daysAgo(s.submitted) : null
  const data: any = {
    vendorId,
    questionnaireKey: key,
    tier: key.replace('tier', ''),
    status: s.status,
    answers,
    sentAt: daysAgo(s.sent),
    sentBy: s.sentBy || ctx.actor,
    sentByUserId: s.sentByUserId || ctx.user?.id || null,
    sentByEmail: s.sentByUserId ? ctx.store.get(s.sentByUserId)?.data?.email || null : ctx.user?.email || null,
    dueAt: s.due !== undefined ? daysFromNow(s.due) : daysAgo(s.sent - 14),
    contactName: v.data.contactName,
    contactEmail: v.data.contactEmail,
    startedAt: s.status !== 'sent' ? daysAgo(Math.max(0, s.sent - 2)) : null,
    savedAt: s.status !== 'sent' ? daysAgo(Math.max(0, s.submitted ?? s.sent - 3)) : null,
    submittedAt,
    submittedBy: submittedAt ? v.data.contactName : null,
    reviewedAt,
    reviewedBy: reviewedAt ? s.reviewedBy || 'Ananya Iyer' : null,
    reviewNote: s.reviewNote || '',
    score: DONE.includes(s.status) ? sc.score : null,
    flags: DONE.includes(s.status) ? sc.flags : [],
    residualRisk: s.residualRisk || null,
    lastReminderAt: s.lastReminder !== undefined ? daysAgo(s.lastReminder) : null,
    reminders: s.reminders || 0,
    nextReassessmentAt: reviewedAt ? nextReassessment(t.tier, reviewedAt) : null,
  }
  let a = ctx.store.create<any>(A, ctx.org!.id, data, { at: daysAgo(s.sent) })
  if (s.link) {
    const l = ctx.createLink({
      kind: 'vendor',
      subjectType: A,
      subjectId: a.id,
      email: v.data.contactEmail,
      name: v.data.contactName,
      label: `Privacy questionnaire for ${v.data.name} (${qs.length} questions)`,
      days: Math.max(7, (s.due ?? 14) + 7),
    })
    a = ctx.store.update<any>(a.id, { linkId: l.link.id, linkUrl: l.url, token: l.token })
  }
  if (reviewedAt) ctx.store.update<any>(vendorId, { lastAssessedAt: reviewedAt, nextReassessmentAt: nextReassessment(t.tier, reviewedAt), lastAssessmentId: a.id, ...(s.residualRisk ? { residualRisk: s.residualRisk } : {}) })
  return a
}

function seedDoc(ctx: Ctx, vendorId: string, d: any, at: number) {
  if (!ctx.store.get(vendorId)) return null
  return ctx.store.create<any>(D, ctx.org!.id, { vendorId, source: 'vendor', reviewState: 'none', validUntil: null, text: '', ...d, uploadedAt: d.uploadedAt || daysAgo(at) }, { at: daysAgo(at) })
}

function seedReviewed(ctx: Ctx, doc: Rec | null, state: 'proposed' | 'accepted', reviewedAgo?: number) {
  if (!doc) return
  const v = ctx.store.get(doc.data.vendorId)!
  const r = documentReviewDraft(ctx, doc, v)
  ctx.store.update<any>(doc.id, {
    aiReview: { ...r, origin: 'ai', at: doc.data.uploadedAt },
    reviewState: state,
    ...(state === 'accepted' ? { reviewedBy: 'Ananya Iyer', reviewedAt: daysAgo(reviewedAgo ?? 1) } : {}),
  })
}

function seedSub(ctx: Ctx, vendorId: string, rows: Array<[string, string, string, number]>) {
  if (!ctx.store.get(vendorId)) return
  for (const [name, country, purpose, ago] of rows) ctx.store.create<any>(S, ctx.org!.id, { vendorId, name, country, purpose, firstSeen: daysAgo(ago), removedAt: null, addedBy: 'Vendor sub-processor list' }, { at: daysAgo(ago) })
}

function seedDecision(ctx: Ctx, vendorId: string, decision: 'approved' | 'remediation' | 'offboarding', reason: string, ago: number, by = 'Ananya Iyer') {
  if (!ctx.store.get(vendorId)) return
  ctx.store.create<any>(DEC, ctx.org!.id, { vendorId, decision, reason, decidedBy: by, decidedAt: daysAgo(ago) }, { at: daysAgo(ago) })
  ctx.store.update<any>(vendorId, { decision, decisionReason: reason, decidedBy: by, decidedAt: daysAgo(ago), status: decision === 'approved' ? 'active' : decision })
}

function audit(ctx: Ctx, ago: number, actor: string, action: string, recType: string, recId: string, summary: string) {
  ctx.store.create<any>('audit', ctx.org!.id, { action, recType, recId, actor, summary }, { at: daysAgo(ago) })
}

function seedNirvaya(ctx: Ctx) {
  const o = ctx.org!.id
  const up = (id: string, patch: any) => ctx.store.get(id) && ctx.store.update<any>(id, patch)
  up('ven_pixelcraft', { productionAccess: true, productionAccessNote: 'Pixelcraft engineers can reach the production backend to ship app releases.', personalData: true })
  up('ven_amplio', { dpfCertified: false })
  up('ven_crashlens', { dpfCertified: false })
  if (!ctx.store.get('ven_linguabridge'))
    ctx.store.create<any>(
      'vendor',
      o,
      {
        name: 'LinguaBridge Translations LLP',
        website: 'https://linguabridge.demo',
        country: 'IN',
        services: 'Translates the privacy notice and app screens into Marathi and Hindi',
        role: 'processor',
        tier: null,
        dpaStatus: 'not_required',
        status: 'active',
        contactName: 'Meenal Joshi',
        contactEmail: 'projects@linguabridge.demo',
        personalData: false,
        systemIds: [],
        source: 'manual',
      },
      { id: 'ven_linguabridge', at: daysAgo(250) },
    )
  const sp = spine(ctx)
  for (const v of ctx.store.list<any>('vendor', o)) retier(ctx, v, sp)

  // ---- assessments
  seedAssessment(ctx, 'ven_gcp', { status: 'reviewed', sent: 330, submitted: 312, reviewed: 300, answers: { ...T1_GOOD, privacy_contact: 'Google Cloud privacy team — cloud-privacy@google.demo' }, residualRisk: 'low', reviewNote: 'Clean ISO 27001 and SOC 2 reports. Mumbai and Frankfurt regions keep data in place.' })
  seedAssessment(ctx, 'ven_helphub', {
    status: 'reviewed',
    sent: 120,
    submitted: 104,
    reviewed: 95,
    answers: { ...T1_GOOD, data_location: 'EU / EEA', certifications: 'ISO 27001', india_logs: false, privacy_contact: 'Aoife Byrne, DPO — dpo@helphub.demo' },
    residualRisk: 'low',
    reviewNote: 'EU-hosted. Logs are kept in Ireland only; acceptable because HelpHub is not an Indian ICT provider for CERT-In purposes.',
  })
  seedAssessment(ctx, 'ven_keka', {
    key: 'tier2',
    status: 'reviewed',
    sent: 440,
    submitted: 428,
    reviewed: 420,
    answers: { data_location: 'India', dpa_signed: true, breach_notice: true, deletion_on_exit: true, privacy_contact: 'Keka privacy office — privacy@keka.demo', certifications: 'ISO 27001', encryption: true, mfa: true, sub_processors_listed: false, access_logging: true },
    residualRisk: 'low',
  })
  seedAssessment(ctx, 'ven_postwave', {
    key: 'tier3',
    status: 'reviewed',
    sent: 370,
    submitted: 360,
    reviewed: 353,
    answers: { data_location: 'India', dpa_signed: true, breach_notice: true, deletion_on_exit: true, privacy_contact: 'Postwave support — support@postwave.demo' },
    residualRisk: 'low',
    reviewNote: 'Assessed as Tier 3 last year with the short questionnaire.',
  })
  seedAssessment(ctx, 'ven_linguabridge', { key: 'tier3', status: 'reviewed', sent: 248, submitted: 244, reviewed: 240, answers: { data_location: 'India', dpa_signed: true, breach_notice: true, deletion_on_exit: true, privacy_contact: 'Meenal Joshi — projects@linguabridge.demo' }, residualRisk: 'low' })
  const crash = seedAssessment(ctx, 'ven_crashlens', {
    status: 'submitted',
    sent: 16,
    submitted: 3,
    due: -2,
    sentBy: 'Rhea Dsouza',
    sentByUserId: 'usr_rhea',
    answers: { ...T1_GOOD, data_location: 'United States', certifications: 'SOC 2 Type II', india_logs: false, privacy_contact: 'Sam Porter, Legal — legal@crashlens.demo' },
  })
  const amplio = seedAssessment(ctx, 'ven_amplio', {
    status: 'in_progress',
    sent: 9,
    due: 5,
    sentBy: 'Rhea Dsouza',
    sentByUserId: 'usr_rhea',
    link: true,
    lastReminder: 4,
    reminders: 1,
    answers: { data_location: 'United States', dpa_signed: true, breach_notice: false, deletion_on_exit: true, privacy_contact: 'Jordan Ellis, Privacy Counsel — privacy@amplio.demo', certifications: 'SOC 2 Type II', encryption: true, mfa: true },
  })
  seedAssessment(ctx, 'ven_hospital', { status: 'sent', sent: 2, due: 12, link: true })

  // ---- documents
  seedReviewed(ctx, seedDoc(ctx, 'ven_gcp', { name: 'Google Cloud ISO/IEC 27001 certificate.pdf', kind: 'iso_cert', validUntil: daysFromNow(240), facts: { scope: 'Google Cloud Platform services, including Compute Engine, Cloud SQL, BigQuery and Vertex AI, in all regions', certBody: 'EY CertifyPoint' } }, 312), 'accepted', 300)
  seedReviewed(ctx, seedDoc(ctx, 'ven_gcp', { name: 'Google Cloud SOC 2 Type II report (Apr 2025 – Mar 2026).pdf', kind: 'soc2', validUntil: daysFromNow(160), facts: { scope: 'Google Cloud Platform infrastructure and the services in scope, all regions', period: '1 April 2025 – 31 March 2026', auditor: 'Coalfire Controls LLC', exceptions: [] } }, 205), 'accepted', 200)
  const soc = seedDoc(
    ctx,
    'ven_crashlens',
    {
      name: 'CrashLens SOC 2 Type II report (Oct 2025 – Sep 2026).pdf',
      kind: 'soc2',
      assessmentId: crash?.id,
      uploadedBy: 'Sam Porter',
      validUntil: daysFromNow(345),
      facts: {
        scope: 'CrashLens crash and error reporting platform — ingestion API, processing pipeline and web console, hosted on AWS us-west-2 (Oregon)',
        period: '1 October 2025 – 30 September 2026',
        auditor: 'Prescient Assurance LLP',
        exceptions: [
          { control: 'CC6.2 — Access reviews', text: 'The quarterly access review of the production database was not done for Q2 2026 (1 of 4 quarters).', response: 'Management says the review was finished late, in July 2026, and a calendar control has been added.' },
          { control: 'CC6.3 — Removing leavers’ access', text: '2 of 25 sampled leavers kept access to the support console for more than 3 working days after they left.', response: 'Leaver access has been removed automatically through the identity provider since August 2026.' },
        ],
        userEntityControls: [
          'Turn on PII scrubbing in the SDK so crash payloads carry no names, emails or free text',
          'Limit who at Nirvaya can open crash reports, and review that list every quarter',
          'Rotate API keys and remove the keys of people who leave',
          'Set a retention period in the CrashLens console that matches your own retention schedule',
        ],
      },
    },
    3,
  )
  seedReviewed(ctx, soc, 'proposed')
  seedDoc(ctx, 'ven_crashlens', { name: 'CrashLens sub-processor list (October 2026).pdf', kind: 'subprocessor_list', assessmentId: crash?.id, uploadedBy: 'Sam Porter' }, 3)
  seedReviewed(ctx, seedDoc(ctx, 'ven_amplio', { name: 'Amplio DPA v3.2 (September 2026).pdf', kind: 'dpa', assessmentId: amplio?.id, uploadedBy: 'Jordan Ellis', text: AMPLIO_DPA_TEXT }, 6), 'proposed')
  seedReviewed(ctx, seedDoc(ctx, 'ven_helphub', { name: 'HelpHub ISO 27001 certificate.pdf', kind: 'iso_cert', validUntil: daysFromNow(40), facts: { scope: 'Customer support platform and supporting cloud infrastructure in Dublin', certBody: 'NSAI' } }, 104), 'accepted', 95)
  seedReviewed(ctx, seedDoc(ctx, 'ven_helphub', { name: 'HelpHub DPA (signed March 2026).pdf', kind: 'dpa', text: fullDpaText('HelpHub Ltd', 'Nirvaya Health Technologies Private Limited') }, 104), 'accepted', 95)
  seedReviewed(ctx, seedDoc(ctx, 'ven_keka', { name: 'Keka ISO 27001 certificate.pdf', kind: 'iso_cert', validUntil: daysFromNow(150), facts: { scope: 'HRMS and payroll SaaS platform, Hyderabad', certBody: 'BSI Group' } }, 428), 'accepted', 420)

  // ---- sub-processors
  seedSub(ctx, 'ven_crashlens', [
    ['Amazon Web Services, Inc.', 'US', 'Hosting and storage of crash data (us-west-2, Oregon)', 400],
    ['Cloudflare, Inc.', 'US', 'Network protection for the ingestion API', 400],
    ['Zendesk, Inc.', 'US', 'Customer support tickets', 300],
  ])
  seedSub(ctx, 'ven_amplio', [
    ['Amazon Web Services, Inc.', 'US', 'Hosting of event data (us-east-1, Virginia)', 500],
    ['Snowflake Inc.', 'US', 'Data warehouse behind customer dashboards', 6],
  ])
  seedSub(ctx, 'ven_gcp', [
    ['Google LLC', 'US', 'Technical support and operations (follow-the-sun)', 330],
    ['Google Asia Pacific Pte. Ltd.', 'SG', 'Technical support', 330],
  ])
  seedSub(ctx, 'ven_helphub', [
    ['Amazon Web Services EMEA SARL', 'IE', 'Hosting (eu-west-1, Dublin)', 120],
    ['Twilio Ireland Limited', 'IE', 'In-app chat messaging', 120],
  ])

  // ---- decisions and the AI residual-risk proposal
  seedDecision(ctx, 'ven_gcp', 'approved', 'Clean ISO 27001 and SOC 2 reports, DPA with SCCs signed, and data stays in the Mumbai and Frankfurt regions.', 300)
  seedDecision(ctx, 'ven_helphub', 'approved', 'EU-hosted, ISO 27001 certified and DPA signed with a 24-hour breach clause. Health details in tickets are covered.', 95)
  seedDecision(ctx, 'ven_keka', 'approved', 'Indian hosting, ISO 27001 and signed DPA. Ask for the sub-processor list at the next review.', 420)
  seedDecision(ctx, 'ven_postwave', 'approved', 'Short Tier 3 questionnaire was clean and the DPA is signed.', 353)
  seedDecision(ctx, 'ven_linguabridge', 'approved', 'Translates public text only — no personal data, so no DPA is needed.', 240)
  seedDecision(ctx, 'ven_pixelcraft', 'remediation', 'Sign a DPA and replace standing production access with just-in-time access before the next release.', 20, 'Anil Kumar')
  const cl = ctx.store.get('ven_crashlens')
  if (cl) ctx.store.update<any>(cl.id, { riskProposal: { ...residualRiskDraft(ctx, cl), status: 'proposed', origin: 'ai', at: daysAgo(2) } })

  // ---- history for the activity log
  if (amplio) audit(ctx, 9, 'Rhea Dsouza', 'create', A, amplio.id, 'Sent the Tier 1 privacy questionnaire to Amplio Analytics Inc.')
  if (crash) {
    audit(ctx, 16, 'Rhea Dsouza', 'create', A, crash.id, 'Sent the Tier 1 privacy questionnaire to CrashLens Inc.')
    audit(ctx, 3, 'Sam Porter', 'update', A, crash.id, 'CrashLens Inc. submitted the questionnaire (1 flag) and uploaded its SOC 2 report')
  }
  if (soc) audit(ctx, 3, 'Secomp AI', 'update', D, soc.id, 'AI reviewed the CrashLens SOC 2 Type II report: 2 exceptions, 4 user-entity controls')
  audit(ctx, 95, 'Ananya Iyer', 'update', 'vendor', 'ven_helphub', 'Approved HelpHub Ltd after the Tier 1 assessment')
  audit(ctx, 20, 'Anil Kumar', 'update', 'vendor', 'ven_pixelcraft', 'Put Pixelcraft Studios into remediation: no DPA and standing production access')
}

function seedKaveri(ctx: Ctx) {
  const o = ctx.org!.id
  if (!ctx.store.get('ven_kv_cleanlinen'))
    ctx.store.create<any>(
      'vendor',
      o,
      { name: 'CleanLinen Services', website: 'https://cleanlinen.demo', country: 'IN', services: 'Laundry of bed linen and scrubs', role: 'processor', tier: null, dpaStatus: 'not_required', status: 'active', contactName: 'Operations desk', contactEmail: 'ops@cleanlinen.demo', personalData: false, systemIds: [], source: 'manual' },
      { id: 'ven_kv_cleanlinen', at: daysAgo(46) },
    )
  if (!ctx.store.get('ven_kv_talentbridge'))
    ctx.store.create<any>(
      'vendor',
      o,
      {
        name: 'TalentBridge Recruiters Pvt Ltd',
        website: 'https://talentbridge.demo',
        country: 'IN',
        services: 'Recruitment of nurses and technicians (CV screening)',
        role: 'processor',
        tier: null,
        dpaStatus: 'none',
        status: 'active',
        contactName: 'Priyanka Rao',
        contactEmail: 'compliance@talentbridge.demo',
        personalData: true,
        dataCategories: ['identity', 'contact', 'education', 'employment'],
        peopleBand: '1k_10k',
        systemIds: [],
        source: 'manual',
      },
      { id: 'ven_kv_talentbridge', at: daysAgo(40) },
    )
  const sp = spine(ctx)
  for (const v of ctx.store.list<any>('vendor', o)) retier(ctx, v, sp)
  const by = 'Dr. Lakshmi Rao'
  seedAssessment(ctx, 'ven_kv_sponsor', { status: 'reviewed', sent: 170, submitted: 160, reviewed: 150, reviewedBy: by, answers: { ...T1_GOOD, data_location: 'EU / EEA', privacy_contact: 'Dr. Katrin Vogel — privacy@helixa.demo' }, residualRisk: 'low' })
  seedAssessment(ctx, 'ven_kv_payments', { status: 'reviewed', sent: 225, submitted: 214, reviewed: 210, reviewedBy: by, answers: { ...T1_GOOD, certifications: 'ISO 27001', privacy_contact: 'Compliance — compliance@paynest.demo' }, residualRisk: 'low' })
  seedAssessment(ctx, 'ven_kv_microsoft', { status: 'reviewed', sent: 135, submitted: 128, reviewed: 120, reviewedBy: by, answers: { ...T1_GOOD, data_location: 'EU / EEA', india_logs: false, privacy_contact: 'Microsoft privacy — privacy@microsoft.demo' }, residualRisk: 'low' })
  seedAssessment(ctx, 'ven_kv_cctv', { status: 'sent', sent: 19, due: -5, link: true, lastReminder: 4, reminders: 2, sentBy: by })
  seedAssessment(ctx, 'ven_kv_talentbridge', { status: 'in_progress', sent: 6, due: 8, link: true, sentBy: by, answers: { data_location: 'India', dpa_signed: true, breach_notice: true } })
  seedReviewed(ctx, seedDoc(ctx, 'ven_kv_microsoft', { name: 'Microsoft 365 ISO/IEC 27001 certificate.pdf', kind: 'iso_cert', validUntil: daysFromNow(300), facts: { scope: 'Microsoft 365 services in the EU Data Boundary', certBody: 'BSI Group' } }, 128), 'accepted', 120)
  seedDoc(ctx, 'ven_kv_payments', { name: 'PayNest PCI DSS Attestation of Compliance 2025-26.pdf', kind: 'other', validUntil: daysFromNow(25) }, 214)
  seedDecision(ctx, 'ven_kv_sponsor', 'approved', 'Sponsor is an EU controller with strong safeguards; trial data is pseudonymised before export.', 150, by)
  seedDecision(ctx, 'ven_kv_payments', 'approved', 'PCI DSS Level 1, Indian hosting, DPA signed.', 210, by)
  seedDecision(ctx, 'ven_kv_microsoft', 'approved', 'EU Data Boundary and ISO 27001; Online Services DPA signed.', 120, by)
}

function seedPeridot(ctx: Ctx) {
  const sp = spine(ctx)
  for (const v of ctx.store.list<any>('vendor', ctx.org!.id)) retier(ctx, v, sp)
  seedAssessment(ctx, 'ven_pc_aws', { status: 'reviewed', sent: 80, submitted: 70, reviewed: 60, reviewedBy: 'Neha Sharma', answers: { ...T1_GOOD, privacy_contact: 'AWS security — aws-privacy@amazon.demo' }, residualRisk: 'low' })
  seedAssessment(ctx, 'ven_pc_kyc', { status: 'sent', sent: 1, due: 13, link: true, sentBy: 'Neha Sharma' })
  seedDecision(ctx, 'ven_pc_aws', 'approved', 'Mumbai region only; DPA and SOC 2 in place.', 60, 'Neha Sharma')
}

