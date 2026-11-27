// Server module: dpia — DPIA screening (formula), the 11-step process, the DPIA document, AI systems (EU AI Act) and risk suggestions.
// Rules live in web/modules/dpia/formula.ts (shared with the web pages).
import { ApiError, daysAgo, defineServerModule, nowIso } from '../core/module'
import type { Ctx, Rec } from '../core/module'
import { basisChanges, basisOf, classifyAi, DECISION_LABEL, DEFAULT_FORMULA, DOC_SECTIONS, isStale, PROCESS_STEPS, scoreDpia, suggestCriteria } from '../../web/modules/dpia/formula'
import type { Formula } from '../../web/modules/dpia/formula'
import { assessOne, flowsOfActivity, tiaForFlow } from './flows'

const A = 'dpia.assessment'
const DOC = 'dpia.document'
const F = 'dpia.formula'
const AIS = 'dpia.ai_system'
const MONTH = 30.44 * 86400000

const oid = (ctx: Ctx) => ctx.org!.id

function audit(ctx: Ctx, action: string, recType: string, recId: string, summary: string, at?: string) {
  ctx.store.create('audit', oid(ctx), { action, recType, recId, actor: ctx.actor, summary }, { at, silent: true })
}

function getAct(ctx: Ctx, id: string): Rec {
  const r = id ? ctx.store.get(id) : null
  if (!r || r.orgId !== oid(ctx) || r.type !== 'activity') throw new ApiError(404, 'Activity not found')
  return r
}

export function activeFormula(ctx: Ctx): { id: string | null; version: number; config: Formula } {
  const list = ctx.store.list(F, oid(ctx))
  const act = list.find((f) => f.data.active) || list[0]
  return act ? { id: act.id, version: act.data.version, config: { ...DEFAULT_FORMULA, ...act.data.config } } : { id: null, version: 1, config: DEFAULT_FORMULA }
}

export function assessmentFor(ctx: Ctx, activityId: string): Rec | null {
  return ctx.store.find(A, oid(ctx), (d: any) => d.activityId === activityId)
}

export function activityRisks(ctx: Ctx, activityId: string): Rec[] {
  const flowIds = new Set(flowsOfActivity(ctx, activityId).map((f) => f.id))
  const findingIds = new Set(ctx.store.list('finding', oid(ctx), (d: any) => d.entityId === activityId).map((f) => f.id))
  return ctx.store.list('risk', oid(ctx), (d: any) => d.sourceId === activityId || (d.sourceType === 'flow' && flowIds.has(d.sourceId)) || (d.sourceType === 'finding' && findingIds.has(d.sourceId)) || (Array.isArray(d.activityIds) && d.activityIds.includes(activityId)))
}

function processCount(a: any) {
  const p = a?.process || {}
  return PROCESS_STEPS.filter((s) => p[s.key]?.state === 'done' || p[s.key]?.state === 'na').length
}

/** Whether the activity has a usable DPIA decision — read by the ROPA evaluation. */
export function dpiaState(ctx: Ctx, act: Rec) {
  const a = assessmentFor(ctx, act.id)
  const problems: string[] = []
  const warnings: string[] = []
  const formula = activeFormula(ctx)
  if (!a || !a.data.assessedAt) {
    problems.push('No DPIA decision yet — answer the DPIA needs checklist.')
    return { assessment: a, problems, warnings, stale: false, changes: [] as string[], processDone: 0, needsDpia: false }
  }
  const d: any = a.data
  const changes = basisChanges(d, act.data)
  const stale = isStale(d, act.data)
  if (stale) problems.push(`The DPIA screening is out of date — ${changes.length ? `changed since it was assessed: ${changes.join(', ').toLowerCase()}` : 'it was marked for re-assessment'}.`)
  if (d.decision === 'recommended' && d.chosen == null) problems.push('A DPIA is recommended — record whether you will do one, and why.')
  const declined = (d.decision === 'required' && d.declined) || (d.decision === 'recommended' && d.chosen === false)
  if (declined && String(d.declineReason || '').trim().length < 40) problems.push('The DPIA was declined without a proper reason (at least 40 characters).')
  const needsDpia = (d.decision === 'required' && !d.declined) || (d.decision === 'recommended' && d.chosen === true)
  const done = processCount(d)
  if (needsDpia && done < PROCESS_STEPS.length) warnings.push(`The DPIA process is unfinished: ${done} of ${PROCESS_STEPS.length} steps done.`)
  const doc = ctx.store.find(DOC, oid(ctx), (x: any) => x.activityId === act.id)
  if (needsDpia && doc?.data?.status !== 'approved') warnings.push('The DPIA document is not approved yet.')
  if (d.formulaVersion && d.formulaVersion < formula.version) warnings.push(`Scored under formula v${d.formulaVersion}; the organisation now uses v${formula.version}.`)
  if (d.nextReviewAt && new Date(d.nextReviewAt).getTime() < Date.now()) warnings.push('The DPIA review date has passed.')
  return { assessment: a, problems, warnings, stale, changes, processDone: done, needsDpia }
}

// ------------------------------------------------------------------ drafting helpers
function label(list: any[], key: string, ctx?: Ctx) {
  return list.find((x) => x.key === key || x.value === key)?.label || (ctx ? (ctx.catalog.ropaQuestions as any[]).flatMap((q) => q.options || []).find((o: any) => o.value === key)?.label : null) || String(key).replace(/_/g, ' ')
}

function names(ctx: Ctx, ids: string[] | undefined) {
  return (ids || []).map((id) => ctx.store.get(id)?.data).filter(Boolean) as any[]
}

function sectionDraft(ctx: Ctx, act: Rec, key: string): string {
  const a: any = act.data
  const C = ctx.catalog
  const systems = names(ctx, a.systemIds)
  const vendors = names(ctx, a.vendorIds)
  const flows = flowsOfActivity(ctx, act.id)
  const risks = activityRisks(ctx, act.id).filter((r) => r.data.status !== 'rejected')
  const owner = a.processOwnerPersonId ? ctx.store.get(a.processOwnerPersonId)?.data?.name : ''
  const signer = a.signingAuthorityPersonId ? ctx.store.get(a.signingAuthorityPersonId)?.data?.name : ''
  const dpo = ctx.store.find('contact', oid(ctx), { kind: 'dpo' } as any)?.data?.name || 'the DPO'
  const cats = (a.dataCategories || []).map((k: string) => label(C.dataCategories, k))
  const subj = (a.subjectCategories || []).map((k: string) => label(C.subjectCategories, k))
  const country = (c: string) => C.countries.find((x) => x.code === c)?.name || c
  switch (key) {
    case 'description':
      return [
        `**${a.ref} ${a.name}** is run by ${owner || 'the process owner'} for ${ctx.org!.data.name} as **${String(a.recordType || 'controller').replace(/_/g, ' ')}**.`,
        '',
        `- **Purpose:** ${a.purpose || '—'}`,
        `- **What happens:** ${a.description || '—'}`,
        `- **People:** ${subj.join(', ') || '—'} (${label([{ key: 'lt_1k', label: 'fewer than 1,000' }, { key: '1k_10k', label: '1,000–10,000' }, { key: '10k_100k', label: '10,000–100,000' }, { key: '100k_1m', label: '100,000–1 million' }, { key: 'gt_1m', label: 'more than 1 million' }], a.volumeBand)} people)`,
        `- **Data:** ${cats.join(', ') || '—'}${a.specialCategories ? ' — includes special category data' : ''}${a.children ? '; includes children' : ''}`,
        `- **Systems:** ${systems.map((s) => `${s.name} (${s.region || country(s.country)})`).join('; ') || '—'}`,
        `- **Vendors:** ${vendors.map((v) => `${v.name} (${String(v.role || '').replace(/_/g, ' ')}, DPA ${String(v.dpaStatus || 'none').replace(/_/g, ' ')})`).join('; ') || '—'}`,
        `- **Flows:** ${flows.map((f) => `${f.data.sourceLabel} → ${f.data.destLabel} (${country(f.data.sourceCountry)} → ${country(f.data.destCountry)})`).join('; ') || 'none mapped yet'}`,
        `- **Retention:** ${a.retentionPeriod || 'not recorded'}`,
      ].join('\n')
    case 'necessity':
      return [
        `- **Lawful basis:** GDPR ${label(C.lawfulBases, a.lawfulBasisGdpr, ctx)}; DPDP ${label(C.lawfulBases, a.lawfulBasisDpdp, ctx)}.${a.answers?.special_condition ? ` Special category condition: ${label(C.lawfulBases, a.answers.special_condition)}.` : ''}`,
        `- **Is all the data needed?** Check each item against the purpose: ${cats.join(', ')}. ${a.profiling ? 'Profiling is used — confirm it is needed for the purpose and not just useful.' : ''}`,
        `- **Retention:** ${a.retentionPeriod ? `${a.retentionPeriod}. ${a.deletionMethod || ''}` : 'No retention period yet — this must be set before approval.'}`,
        `- **Telling people:** cover this activity in the privacy notice${a.children ? ', in words a teenager understands' : ''}.`,
        `- **Rights:** access, correction and deletion through the app settings and the request portal${a.lawfulBasisGdpr === 'consent' ? '; withdrawing consent must be as easy as giving it' : ''}.`,
        `- **Processors:** ${vendors.filter((v) => v.role === 'processor').map((v) => `${v.name} (DPA ${String(v.dpaStatus).replace(/_/g, ' ')})`).join('; ') || 'none'}.`,
        `- **Transfers:** ${flows.filter((f) => f.data.sourceCountry !== f.data.destCountry).map((f) => `${country(f.data.sourceCountry)} → ${country(f.data.destCountry)}: ${assessOne(ctx, f).summary}`).join('; ') || 'no cross-border flows'}.`,
        '',
        '_A person must judge whether the processing is proportionate — the draft only lists the facts._',
      ].join('\n')
    case 'risks':
      return risks.length
        ? ['| Risk | Likelihood × impact | Status |', '| --- | --- | --- |', ...risks.map((r) => `| ${r.data.title} | ${r.data.likelihood} × ${r.data.impact} = **${r.data.score}** | ${String(r.data.status).replace(/_/g, ' ')} |`), '', 'Each risk is scored on the 5×5 grid (likelihood × impact).'].join('\n')
        : '- No risks recorded yet. Use **Suggest risks with AI** on the Risks tab, then accept the ones that apply.'
    case 'measures': {
      const tiaMeasures = flows.flatMap((f) => tiaForFlow(ctx, f.id)?.data?.measures || [])
      return [
        `- **Security:** ${a.securityMeasures || 'not recorded'}`,
        ...risks.filter((r) => r.data.treatment).map((r) => `- **For "${r.data.title}":** ${r.data.treatment}`),
        ...Array.from(new Set(tiaMeasures)).map((m) => `- **Transfer measure:** ${m}`),
      ].join('\n')
    }
    case 'residual': {
      const top = risks.filter((r) => ['open', 'accepted', 'proposed'].includes(r.data.status)).sort((x, y) => (y.data.score || 0) - (x.data.score || 0))[0]
      const level = !top ? 'low' : top.data.score >= 15 ? 'high' : top.data.score >= 8 ? 'medium' : 'low'
      return [
        `- **Highest remaining risk:** ${top ? `${top.data.title} (score ${top.data.score})` : 'none open'}.`,
        `- **Suggested residual risk:** ${level}.`,
        level === 'high' ? '- Residual risk stays high until the measures are in place. If it is still high after them, consult the regulator before starting (GDPR Art. 36).' : '- No prior consultation with the regulator is needed if the measures are in place.',
      ].join('\n')
    }
    case 'dpo':
      return `_Draft for ${dpo} to rewrite in their own words._\n\nThe DPO was asked for advice on ${nowIso().slice(0, 10)}. The DPO agrees with the screening result and the measures listed, provided the open risks above have owners and dates. Record here whether the advice was followed and, if not, why.`
    case 'signoff':
      return `Residual risk accepted by **${signer || 'the signing authority'}** on behalf of ${ctx.org!.data.name}.\n\n- Date: ____\n- Next review: ____`
  }
  return ''
}

function aiRiskIdeas(ctx: Ctx, act: Rec): any[] {
  const a: any = act.data
  const ideas: any[] = []
  const home = ctx.org!.data.country || 'IN'
  const sysList = (a.systemIds || []).map((id: string) => ctx.store.get(id)).filter(Boolean) as Rec[]
  const flowDest = flowsOfActivity(ctx, act.id).filter((f) => f.data.destType === 'vendor' && f.data.destCountry && f.data.destCountry !== f.data.sourceCountry).map((f) => f.data.destId)
  const vendorsAbroad = (a.vendorIds || [])
    .map((id: string) => ctx.store.get(id))
    .filter(Boolean)
    .filter((v: any) => {
      if (flowDest.includes(v.id)) return true
      const hosted = sysList.filter((s: any) => s.data.vendorId === v.id)
      return hosted.length ? hosted.some((s: any) => s.data.country && s.data.country !== home) : !!v.data.country && v.data.country !== home
    })
    .map((v: any) => v.data)
  const special = a.specialCategories || (a.dataCategories || []).some((c: string) => ['health', 'reproductive_health', 'genetic', 'biometric'].includes(c))
  if (a.children) ideas.push({ aiKey: 'children', title: 'Teenagers use the feature without a parent knowing', description: `${a.name} includes children's data. DPDP s.9 needs verifiable parental consent under 18; GDPR consent ages differ by country.`, likelihood: 4, impact: 4, treatment: 'Age gate at sign-up, verifiable parental consent, and child-appropriate defaults.' })
  if (special && vendorsAbroad.length) ideas.push({ aiKey: 'special_abroad', title: `Sensitive data reaches ${vendorsAbroad[0].name} abroad`, description: `Special category data could reach a vendor in ${vendorsAbroad[0].country} through SDK events or support tickets.`, likelihood: 3, impact: 5, treatment: 'Allow-list the fields sent to the vendor and strip health details before they leave.' })
  if (a.profiling) ideas.push({ aiKey: 'profiling_inference', title: 'Profiling reveals something people did not share', description: 'Behaviour patterns can reveal sensitive facts (pregnancy, illness, money worries) even when they were never entered.', likelihood: 3, impact: 4, treatment: 'Limit the features used for profiling; review model inputs with the DPO; let people opt out.' })
  if (!a.retentionPeriod) ideas.push({ aiKey: 'no_retention', title: 'Data is kept longer than needed', description: 'No retention period is recorded, so data may be kept indefinitely.', likelihood: 4, impact: 3, treatment: 'Set a retention period and an automatic deletion job.' })
  if (/model|machine|ai\b|algorithm|score/i.test(`${a.description} ${a.name}`)) ideas.push({ aiKey: 'model_error', title: 'A wrong model output misleads people', description: 'False positives cause worry; false negatives give false comfort.', likelihood: 3, impact: 4, treatment: 'Clinician-reviewed wording, a clear "not a diagnosis" message, and monitoring of error rates by group.' })
  if (['100k_1m', 'gt_1m'].includes(a.volumeBand)) ideas.push({ aiKey: 'breach_scale', title: 'A breach would affect a very large number of people', description: `About ${a.volumeBand === 'gt_1m' ? 'more than 1 million' : '100,000–1 million'} people are in scope.`, likelihood: 2, impact: 5, treatment: 'Encryption, least-privilege access, breach drills and a tested notification plan.' })
  if ((a.sources || []).some((s: string) => ['another_controller', 'third_party'].includes(s))) ideas.push({ aiKey: 'invisible', title: "People don't know we hold their data", description: 'Some data comes from another organisation, so people may not have seen our notice.', likelihood: 3, impact: 3, treatment: 'Give the notice at first contact, or ask the source organisation to pass it on.' })
  return ideas
}

function aiExplanation(ctx: Ctx, sys: any): string {
  const c = classifyAi(sys)
  return [
    `**${sys.name}** is classed as **${c.cls === 'high_risk' ? (c.certainty === 'likely' ? 'likely high-risk' : 'high-risk') : c.cls.replace(/_/g, ' ')}** under the EU AI Act.`,
    '',
    ...c.reasons.map((r) => `- ${r}`),
    '',
    c.obligations.length ? `**What this means:** ${c.obligations.join('; ')}.` : '',
    c.appliesFrom ? `**Applies from:** ${c.appliesFrom}.` : '',
    sys.humanOversight ? `**Human oversight today:** ${sys.humanOversight}` : '**Human oversight:** not recorded — describe who checks the output.',
    '',
    '_The rules decide the class; this text only explains it._',
  ]
    .filter((l) => l !== undefined)
    .join('\n')
}

// ------------------------------------------------------------------ module
export default defineServerModule({
  id: 'dpia',
  actions: {
    async askAi(ctx, body) {
      const act = getAct(ctx, body.activityId)
      const base = suggestCriteria(act.data, { aiSystem: ctx.store.list(AIS, oid(ctx), (d: any) => (d.activityIds || []).includes(act.id)).length > 0 })
      const fallback = () => {
        const out: Record<string, string> = {}
        for (const [k, r] of Object.entries(base)) out[k] = `${r} The AI agrees this applies.`
        if ((act.data.subjectCategories || []).includes('employees') && act.data.specialCategories) out.large_scale_special = 'Health data about employees of many employers — the AI treats this as large-scale special category data.'
        return out
      }
      const res: any = await ctx.ai.json({ task: 'dpia.suggestCriteria', prompt: `Which DPIA criteria apply to this processing? Criteria: ${JSON.stringify(ctx.catalog.dpiaCriteria.map((c: any) => c.key))}. Activity: ${JSON.stringify(act.data)}. Return {key: reason}.`, fallback })
      const ai = res && typeof res === 'object' && !Array.isArray(res) ? res : fallback()
      const a = assessmentFor(ctx, act.id)
      const f = activeFormula(ctx)
      const keys = Object.keys(ai).filter((k) => ctx.catalog.dpiaCriteria.some((c: any) => c.key === k))
      const aiScore = scoreDpia(keys, ctx.catalog.dpiaCriteria as any, f.config).score
      const patch = { aiSuggested: Object.fromEntries(keys.map((k) => [k, ai[k]])), aiAt: nowIso(), aiScore }
      if (a) ctx.store.update(a.id, patch, { silent: true })
      else ctx.store.create(A, oid(ctx), { activityId: act.id, ticks: Object.keys(base), suggested: base, ...patch, process: {}, assessedAt: null }, { silent: true })
      return { aiSuggested: patch.aiSuggested, aiScore }
    },
    save(ctx, body) {
      const act = getAct(ctx, body.activityId)
      const f = activeFormula(ctx)
      const ticks: string[] = Array.isArray(body.ticks) ? body.ticks : []
      const r = scoreDpia(ticks, ctx.catalog.dpiaCriteria as any, f.config)
      const reason = String(body.declineReason || '').trim()
      const declined = r.decision === 'required' ? !!body.declined : false
      const chosen = r.decision === 'recommended' ? (body.chosen === true ? true : body.chosen === false ? false : null) : r.decision === 'required' ? !declined : false
      if ((declined || (r.decision === 'recommended' && chosen === false)) && reason.length < 40) throw new ApiError(400, `Declining ${r.decision === 'required' ? 'a required' : 'a recommended'} DPIA needs a reason of at least 40 characters (you wrote ${reason.length}).`)
      const months = r.reviewMonths ?? (chosen ? f.config.reviewMonthsRequired : null)
      const data: any = {
        activityId: act.id,
        ticks,
        suggested: suggestCriteria(act.data),
        formulaVersion: f.version,
        score: r.score,
        decision: r.decision,
        riskLevel: r.riskLevel,
        chosen,
        declined,
        declineReason: reason,
        reviewMonths: months,
        nextReviewAt: months ? new Date(Date.now() + months * MONTH).toISOString() : null,
        basis: basisOf(act.data),
        stale: false,
        assessedBy: ctx.actor,
        assessedAt: nowIso(),
        note: body.note || '',
      }
      const a = assessmentFor(ctx, act.id)
      const rec = a ? ctx.store.update(a.id, data, { silent: true }) : ctx.store.create(A, oid(ctx), { process: {}, ...data }, { silent: true })
      ctx.store.update(act.id, { dpiaScore: r.score }, { silent: true })
      audit(ctx, 'update', A, rec.id, `Assessed the DPIA need for "${act.data.ref} ${act.data.name}": score ${r.score}, ${DECISION_LABEL[r.decision].toLowerCase()}${declined ? ' (declined with a reason)' : ''}`)
      return rec
    },
    setStep(ctx, body) {
      const a = assessmentFor(ctx, body.activityId)
      if (!a) throw new ApiError(400, 'Save the DPIA needs assessment first.')
      if (!PROCESS_STEPS.some((s) => s.key === body.step)) throw new ApiError(400, 'Unknown step')
      const process = { ...(a.data.process || {}), [body.step]: { state: body.state || 'done', note: body.note || '', by: ctx.actor, at: nowIso() } }
      return ctx.store.update(a.id, { process }, { actor: ctx.actor })
    },
    saveDpoAdvice(ctx, body) {
      const a = assessmentFor(ctx, body.activityId)
      if (!a) throw new ApiError(400, 'Save the DPIA needs assessment first.')
      const advice = String(body.advice || '').trim()
      if (advice.length < 10) throw new ApiError(400, "Write the DPO's advice first.")
      const process = { ...(a.data.process || {}), dpo_advice: { state: 'done', note: 'Advice recorded', by: ctx.actor, at: nowIso() } }
      return ctx.store.update(a.id, { dpoAdvice: { text: advice, followed: body.followed !== false, by: ctx.actor, at: nowIso() }, process }, { actor: ctx.actor })
    },
    async draftSection(ctx, body) {
      const act = getAct(ctx, body.activityId)
      const sec = DOC_SECTIONS.find((s) => s.key === body.section)
      if (!sec) throw new ApiError(400, 'Unknown section')
      const text = await ctx.ai.text({ task: 'dpia.draftSection', prompt: `Draft the DPIA section "${sec.title}" (${sec.help}) following the EDPB DPIA template, for: ${JSON.stringify(act.data)}`, fallback: () => sectionDraft(ctx, act, sec.key) })
      let doc = ctx.store.find(DOC, oid(ctx), (d: any) => d.activityId === act.id)
      const entry = { body: text, origin: 'ai', by: 'AI draft', updatedAt: nowIso() }
      if (!doc) doc = ctx.store.create(DOC, oid(ctx), { activityId: act.id, assessmentId: assessmentFor(ctx, act.id)?.id || null, sections: { [sec.key]: entry }, status: 'draft' }, { actor: ctx.actor })
      else doc = ctx.store.update(doc.id, { sections: { ...(doc.data.sections || {}), [sec.key]: entry }, status: doc.data.status === 'approved' ? 'draft' : doc.data.status }, { actor: ctx.actor })
      return doc
    },
    saveSection(ctx, body) {
      const act = getAct(ctx, body.activityId)
      let doc = ctx.store.find(DOC, oid(ctx), (d: any) => d.activityId === act.id)
      const entry = { body: String(body.body || ''), origin: 'human', by: ctx.actor, updatedAt: nowIso() }
      if (!doc) doc = ctx.store.create(DOC, oid(ctx), { activityId: act.id, assessmentId: assessmentFor(ctx, act.id)?.id || null, sections: { [body.section]: entry }, status: 'draft' }, { actor: ctx.actor })
      else doc = ctx.store.update(doc.id, { sections: { ...(doc.data.sections || {}), [body.section]: entry }, status: doc.data.status === 'approved' ? 'draft' : doc.data.status }, { actor: ctx.actor })
      return doc
    },
    approveDocument(ctx, body) {
      const act = getAct(ctx, body.activityId)
      const doc = ctx.store.find(DOC, oid(ctx), (d: any) => d.activityId === act.id)
      if (!doc) throw new ApiError(400, 'Draft the document first.')
      const missing = DOC_SECTIONS.filter((s) => s.key !== 'signoff' && !String(doc.data.sections?.[s.key]?.body || '').trim())
      if (missing.length) throw new ApiError(400, `These sections are still empty: ${missing.map((s) => s.title.replace(/^\d+\.\s*/, '')).join(', ')}.`)
      const upd = ctx.store.update(doc.id, { status: 'approved', approvedBy: ctx.actor, approvedAt: nowIso(), contentHash: ctx.hash(doc.data.sections) }, { silent: true })
      audit(ctx, 'approve', DOC, doc.id, `Approved the DPIA document for "${act.data.ref} ${act.data.name}"`)
      return upd
    },
    saveFormula(ctx, body) {
      const cur = activeFormula(ctx)
      const config = { ...DEFAULT_FORMULA, ...(body.config || {}) }
      if (!(config.requiredAt >= config.recommendedAt)) throw new ApiError(400, '"Required from" must be at least "recommended from".')
      for (const f of ctx.store.list(F, oid(ctx))) if (f.data.active) ctx.store.update(f.id, { active: false }, { silent: true })
      const rec = ctx.store.create(F, oid(ctx), { version: cur.version + 1, config, active: true, note: body.note || '', createdBy: ctx.actor }, { silent: true })
      audit(ctx, 'create', F, rec.id, `Saved DPIA formula version ${rec.data.version}${body.note ? `: ${body.note}` : ''}`)
      return rec
    },
    activateFormula(ctx, body) {
      const target = ctx.store.get(body.id)
      if (!target || target.orgId !== oid(ctx) || target.type !== F) throw new ApiError(404, 'Formula version not found')
      for (const f of ctx.store.list(F, oid(ctx))) if (f.data.active) ctx.store.update(f.id, { active: false }, { silent: true })
      return ctx.store.update(target.id, { active: true }, { actor: ctx.actor })
    },
    saveAiSystem(ctx, body) {
      const d: any = { ...(body || {}) }
      const id = d.id
      delete d.id
      if (!String(d.name || '').trim()) throw new ApiError(400, 'Give the AI system a name.')
      const c = classifyAi(d)
      Object.assign(d, { aiActClass: c.cls, aiActCertainty: c.certainty, aiActReasons: c.reasons, aiActObligations: c.obligations, aiActAppliesFrom: c.appliesFrom, classifiedAt: nowIso() })
      if (id) {
        const cur = ctx.store.get(id)
        if (!cur || cur.orgId !== oid(ctx)) throw new ApiError(404, 'AI system not found')
        return ctx.store.update(id, d, { actor: ctx.actor })
      }
      return ctx.store.create(AIS, oid(ctx), d, { actor: ctx.actor })
    },
    async explainAiSystem(ctx, body) {
      const s = ctx.store.get(body.id)
      if (!s || s.orgId !== oid(ctx)) throw new ApiError(404, 'AI system not found')
      const text = await ctx.ai.text({ task: 'dpia.classifyAiSystem', prompt: `Explain in plain words why this AI system has this EU AI Act class. The class is decided by rules, do not change it. ${JSON.stringify(s.data)}`, fallback: () => aiExplanation(ctx, s.data) })
      return ctx.store.update(s.id, { aiExplanation: text, aiExplainedAt: nowIso() }, { silent: true })
    },
    deleteAiSystem(ctx, body) {
      const s = ctx.store.get(body.id)
      if (!s || s.orgId !== oid(ctx)) throw new ApiError(404, 'AI system not found')
      ctx.store.remove(s.id, { actor: ctx.actor })
      return { ok: true }
    },
    async suggestRisks(ctx, body) {
      const act = getAct(ctx, body.activityId)
      const have = activityRisks(ctx, act.id)
      const fallback = () => aiRiskIdeas(ctx, act)
      const res: any = await ctx.ai.json({ task: 'dpia.suggestRisks', prompt: `Suggest risks to people for this processing activity, each with title, description, likelihood 1-5, impact 1-5 and treatment. ${JSON.stringify(act.data)}`, fallback })
      const ideas: any[] = Array.isArray(res) ? res : Array.isArray(res?.risks) ? res.risks : fallback()
      const fresh = ideas.filter((i) => i && i.title && !have.some((r) => r.data.aiKey === i.aiKey || String(r.data.title).toLowerCase() === String(i.title).toLowerCase())).slice(0, 3)
      const created = fresh.map((i) => {
        const L = Math.min(5, Math.max(1, Number(i.likelihood) || 3))
        const I = Math.min(5, Math.max(1, Number(i.impact) || 3))
        return ctx.store.create('risk', oid(ctx), { sourceModule: 'dpia', sourceType: 'activity', sourceId: act.id, title: i.title, description: i.description || '', likelihood: L, impact: I, score: L * I, treatment: i.treatment || '', ownerPersonId: act.data.processOwnerPersonId || null, status: 'proposed', origin: 'ai', aiKey: i.aiKey || null }, { actor: ctx.actor })
      })
      return { items: created, message: created.length ? `${created.length} risk${created.length > 1 ? 's' : ''} suggested — accept or reject each one.` : 'No new risks to suggest — the register already covers them.' }
    },
    reviewRisk(ctx, body) {
      const r = ctx.store.get(body.id)
      if (!r || r.orgId !== oid(ctx) || r.type !== 'risk') throw new ApiError(404, 'Risk not found')
      const accept = body.decision === 'accept'
      const L = Number(body.likelihood) || r.data.likelihood
      const I = Number(body.impact) || r.data.impact
      return ctx.store.update(r.id, { status: accept ? 'open' : 'rejected', likelihood: L, impact: I, score: L * I, reviewedBy: ctx.actor, reviewedAt: nowIso(), rejectReason: accept ? '' : body.reason || '' }, { actor: ctx.actor })
    },
  },

  gates(ctx) {
    const O = oid(ctx)
    const acts = ctx.store.list('activity', O)
    const states = acts.map((a) => ({ a, s: dpiaState(ctx, a) }))
    const decided = states.filter((x) => x.s.assessment?.data?.assessedAt && !x.s.problems.length)
    const needs = states.filter((x) => x.s.needsDpia)
    const documented = needs.filter((x) => ctx.store.find(DOC, O, (d: any) => d.activityId === x.a.id && d.status === 'approved') || x.s.processDone >= PROCESS_STEPS.length)
    return [
      { phase: 2, label: 'Every activity has a current DPIA decision', ok: acts.length > 0 && decided.length === acts.length, detail: `${decided.length} of ${acts.length} decided and up to date`, href: `/o/${O}/dpia`, module: 'dpia' },
      { phase: 2, label: 'Every required DPIA is documented', ok: documented.length === needs.length, detail: `${documented.length} of ${needs.length} documented`, href: `/o/${O}/dpia`, module: 'dpia' },
    ]
  },

  workItems(ctx) {
    const O = oid(ctx)
    const items: any[] = []
    for (const act of ctx.store.list('activity', O)) {
      const a = assessmentFor(ctx, act.id)
      const ref = `${act.data.ref} ${act.data.name}`
      if (a?.data?.assessedAt && isStale(a.data, act.data)) items.push({ title: `DPIA screening out of date: ${ref}`, severity: 'high', href: `/o/${O}/dpia/${act.id}`, module: 'dpia' })
      if (a?.data?.nextReviewAt) {
        const left = new Date(a.data.nextReviewAt).getTime() - Date.now()
        if (left < 0) items.push({ title: `DPIA review overdue: ${ref}`, due: a.data.nextReviewAt, severity: 'high', href: `/o/${O}/dpia/${act.id}`, module: 'dpia' })
        else if (left < 60 * 86400000) items.push({ title: `DPIA review due: ${ref}`, due: a.data.nextReviewAt, severity: 'medium', href: `/o/${O}/dpia/${act.id}`, module: 'dpia' })
      }
      const proposed = activityRisks(ctx, act.id).filter((r) => r.data.status === 'proposed' && r.data.origin === 'ai')
      if (proposed.length) items.push({ title: `${proposed.length} AI-suggested risk${proposed.length > 1 ? 's' : ''} to review: ${ref}`, severity: 'medium', href: `/o/${O}/dpia/${act.id}?tab=risks`, module: 'dpia' })
    }
    return items
  },

  metrics(ctx) {
    const O = oid(ctx)
    const acts = ctx.store.list('activity', O)
    const assessed = acts.filter((a) => assessmentFor(ctx, a.id)?.data?.assessedAt)
    const all = ctx.store.list(A, O).filter((a) => a.data.assessedAt)
    return [
      { key: 'dpia_coverage', label: 'Activities with a DPIA decision', value: acts.length ? Math.round((assessed.length / acts.length) * 100) : 0, unit: '%', good: 'up' },
      { key: 'dpia_required', label: 'DPIAs required', value: all.filter((a) => a.data.decision === 'required' && !a.data.declined).length },
      { key: 'dpia_overdue', label: 'DPIA reviews overdue', value: all.filter((a) => a.data.nextReviewAt && new Date(a.data.nextReviewAt).getTime() < Date.now()).length, good: 'down' },
      { key: 'ai_systems_high_risk', label: 'High-risk AI systems', value: ctx.store.list(AIS, O, (d: any) => d.aiActClass === 'high_risk').length, good: 'down' },
    ]
  },

  seed(ctx) {
    const O = oid(ctx)
    const crit = ctx.catalog.dpiaCriteria as any
    ctx.store.create(F, O, { version: 1, config: DEFAULT_FORMULA, active: true, note: 'Default formula from the Secomp prototype (EDPB criteria).', createdBy: ctx.actor }, { id: `dpf_${O.replace('org_', '')}_v1`, at: daysAgo(120), silent: true })

    const steps = (keys: string[], at: string, by: string) => Object.fromEntries(keys.map((k) => [k, { state: k === 'prior_consultation' ? 'na' : 'done', note: k === 'prior_consultation' ? 'Residual risk is not high — no prior consultation needed.' : '', by, at }]))
    const assess = (actId: string, ticks: string[], o: { days: number; by: string; process?: string[]; chosen?: boolean | null; declined?: boolean; declineReason?: string; aiSuggested?: Record<string, string>; staleBasis?: Record<string, any>; note?: string; dpoAdvice?: any }) => {
      const act = ctx.store.get(actId)
      if (!act) return null
      const r = scoreDpia(ticks, crit, DEFAULT_FORMULA)
      const at = daysAgo(o.days)
      const declined = r.decision === 'required' ? !!o.declined : false
      const chosen = r.decision === 'recommended' ? (o.chosen ?? null) : r.decision === 'required' ? !declined : false
      const months = r.reviewMonths ?? (chosen ? DEFAULT_FORMULA.reviewMonthsRequired : null)
      const basis = { ...basisOf(act.data), ...(o.staleBasis || {}) }
      const aiSuggested = o.aiSuggested || null
      const rec = ctx.store.create(
        A,
        O,
        {
          activityId: actId,
          ticks,
          suggested: suggestCriteria(act.data),
          aiSuggested,
          aiScore: aiSuggested ? scoreDpia(Object.keys(aiSuggested), crit, DEFAULT_FORMULA).score : null,
          formulaVersion: 1,
          score: r.score,
          decision: r.decision,
          riskLevel: r.riskLevel,
          chosen,
          declined,
          declineReason: o.declineReason || '',
          reviewMonths: months,
          nextReviewAt: months ? new Date(new Date(at).getTime() + months * MONTH).toISOString() : null,
          basis,
          stale: false,
          assessedBy: o.by,
          assessedAt: at,
          note: o.note || '',
          process: o.process ? steps(o.process, at, o.by) : {},
          dpoAdvice: o.dpoAdvice || null,
        },
        { id: `dpa_${actId.replace('act_', '')}`, at, silent: true },
      )
      ctx.store.update(actId, { dpiaScore: r.score }, { silent: true })
      return rec
    }
    const ALL = PROCESS_STEPS.map((s) => s.key)

    if (O === 'org_nirvaya') {
      assess('act_nv01', ['sensitive_data', 'large_scale', 'vulnerable_subjects', 'evaluation_scoring', 'large_scale_special', 'children_profiling', 'physical_harm'], { days: 335, by: 'Ananya Iyer', process: ALL, dpoAdvice: { text: 'Proceed. Keep EU data in Frankfurt with EU-held keys, add an age gate before under-18s can log data, and review the support console access every month.', followed: true, by: 'Ananya Iyer', at: daysAgo(330) } })
      assess('act_nv02', ['evaluation_scoring', 'systematic_monitoring', 'large_scale', 'vulnerable_subjects', 'tracking', 'large_scale_profiling', 'children_profiling'], { days: 6, by: 'Rhea Dsouza', process: ['describe', 'processors', 'consultation', 'dpo_advice', 'necessity', 'risk_assessment', 'measures', 'record_outcome', 'prior_consultation'], dpoAdvice: { text: 'Do not send any health event to Amplio or CrashLens. Switch the SDK to an allow-list of events before the record is approved.', followed: true, by: 'Ananya Iyer', at: daysAgo(5) } })
      assess('act_nv03', ['evaluation_scoring', 'sensitive_data', 'large_scale', 'innovative_technology', 'large_scale_special', 'innovative_tech_combo', 'physical_harm'], { days: 30, by: 'Ananya Iyer', process: ['describe', 'processors', 'consultation', 'dpo_advice', 'necessity', 'risk_assessment'] })
      assess('act_nv04', ['sensitive_data', 'vulnerable_subjects'], {
        days: 1,
        by: 'Ananya Iyer',
        process: ['describe', 'processors', 'necessity'],
        aiSuggested: { sensitive_data: 'Health data about employees.', vulnerable_subjects: 'Employees have less power than their employer.', invisible_processing: 'Eligibility lists come from employers, not from the staff themselves.', large_scale_special: 'Health data about staff of many employers — treated as large-scale special category data.' },
        note: 'AI suggested 5 (health data about employees). Corrected to 3: employers only ever see aggregates of 50 or more people, and staff sign up themselves and see our notice.',
      })
      assess('act_nv05', [], { days: 5, by: 'Rhea Dsouza' })
      assess('act_nv06', ['sensitive_data'], { days: 20, by: 'Ananya Iyer', chosen: true, process: ['describe', 'processors'], staleBasis: { subjectCategories: ['app_users', 'patients'] }, note: 'Score 2 means a DPIA is optional. We chose to do one because clinics receive reproductive-health data.' })

      // A partly drafted DPIA document for NV-01 (EDPB template sections).
      const nv01 = ctx.store.get('act_nv01')!
      ctx.store.create(DOC, O, { activityId: 'act_nv01', assessmentId: 'dpa_nv01', status: 'draft', sections: { description: { body: sectionDraft(ctx, nv01, 'description'), origin: 'ai_edited', by: 'Ananya Iyer', updatedAt: daysAgo(6) }, necessity: { body: sectionDraft(ctx, nv01, 'necessity'), origin: 'ai', by: 'AI draft', updatedAt: daysAgo(6) }, risks: { body: sectionDraft(ctx, nv01, 'risks'), origin: 'ai', by: 'AI draft', updatedAt: daysAgo(5) } } }, { id: 'dpd_nv01', at: daysAgo(6), silent: true })

      // Two AI-suggested risks still waiting for a person to accept or reject them.
      ctx.store.create('risk', O, { sourceModule: 'dpia', sourceType: 'activity', sourceId: 'act_nv03', title: 'The PCOS prompt could be seen by someone else on the phone', description: 'A "talk to a doctor about PCOS" card on the home screen reveals a suspected condition to anyone who picks up the phone.', likelihood: 3, impact: 4, score: 12, treatment: 'Neutral wording on the home screen; details only after unlocking the Insights tab.', ownerPersonId: 'per_nandini', status: 'proposed', origin: 'ai', aiKey: 'model_error' }, { id: 'risk_nv_pcos_visible', at: daysAgo(7), silent: true })
      ctx.store.create('risk', O, { sourceModule: 'dpia', sourceType: 'activity', sourceId: 'act_nv02', title: 'Install IDs and event timing could re-identify users', description: 'A stable install ID plus timestamps and coarse location can single out a user across sessions, even without a name.', likelihood: 3, impact: 3, score: 9, treatment: 'Rotate install IDs every 90 days and truncate timestamps to the hour in Amplio.', ownerPersonId: 'per_sahil', status: 'proposed', origin: 'ai', aiKey: 'profiling_inference' }, { id: 'risk_nv_reident', at: daysAgo(5), silent: true })

      const ais = (id: string, d: any, days: number) => {
        const c = classifyAi(d)
        ctx.store.create(AIS, O, { ...d, aiActClass: c.cls, aiActCertainty: c.certainty, aiActReasons: c.reasons, aiActObligations: c.obligations, aiActAppliesFrom: c.appliesFrom, classifiedAt: daysAgo(days) }, { id, at: daysAgo(days), silent: true })
      }
      ais('ais_nv_insights', { name: 'Nirvaya Insights (PCOS pattern flag)', vendor: 'In-house model on Google Vertex AI, co-designed with Pune University Hospital', purpose: 'Flags cycle patterns that may suggest PCOS and prompts the user to talk to a doctor.', useCase: 'medical', medicalDevice: 'unsure', modelType: 'Gradient-boosted classifier', trainingData: 'Pseudonymised cycle histories of consenting users, labelled by the hospital research team', usersInEu: true, interactsWithPeople: true, profilesPeople: true, humanOversight: 'Clinicians review the wording; the model never diagnoses — it only suggests seeing a doctor.', activityIds: ['act_nv03'] }, 30)
      ais('ais_nv_cycle', { name: 'Cycle and fertile-window predictions', vendor: 'In-house', purpose: 'Predicts the next period and fertile window from logged cycles. Not marketed as contraception.', useCase: 'recommendation', modelType: 'Statistical model', trainingData: "The user's own logged cycles", usersInEu: true, interactsWithPeople: false, profilesPeople: true, humanOversight: 'Users see the prediction as an estimate with a confidence range.', activityIds: ['act_nv01'], note: 'If it were marketed for contraception it would be a medical device — then high-risk.' }, 40)
      ais('ais_nv_support', { name: 'HelpHub reply suggestions', vendor: 'HelpHub Ltd (Ireland)', purpose: 'Suggests draft replies to support agents, who edit and send them.', useCase: 'generated_content', modelType: 'Vendor LLM feature', trainingData: 'Vendor model; tickets are not used for training (per DPA)', usersInEu: true, interactsWithPeople: false, profilesPeople: false, humanOversight: 'An agent always reviews and sends the reply.', activityIds: ['act_nv07'] }, 9)
    }
    if (O === 'org_kaveri') {
      assess('act_kv01', ['sensitive_data', 'vulnerable_subjects', 'large_scale'], { days: 520, by: 'Dr. Lakshmi Rao', process: ALL })
      assess('act_kv02', ['systematic_monitoring', 'large_scale', 'vulnerable_subjects', 'public_monitoring'], { days: 395, by: 'Dr. Lakshmi Rao', process: ['describe', 'processors', 'necessity', 'risk_assessment'] })
      assess('act_kv03', ['evaluation_scoring', 'sensitive_data', 'vulnerable_subjects', 'innovative_technology', 'innovative_tech_combo', 'physical_harm'], { days: 25, by: 'Dr. Lakshmi Rao', process: ['describe', 'processors', 'consultation', 'dpo_advice', 'necessity'] })
      assess('act_kv04', ['sensitive_data'], { days: 33, by: 'Dr. Lakshmi Rao', chosen: false, declineReason: 'Kaveri is the processor here. The sponsor, Helixa Pharma GmbH, is the controller and carries out the trial DPIA; we contribute our security measures to it.' })
      assess('act_kv05', [], { days: 2, by: 'Dr. Lakshmi Rao' })
      const c = classifyAi({ useCase: 'medical', medicalDevice: 'yes', usersInEu: false, interactsWithPeople: false })
      ctx.store.create(AIS, O, { name: 'SepsisWatch early-warning score', vendor: 'ClinAlert Systems (CE-marked medical device software)', purpose: 'Scores ICU patients every 15 minutes for sepsis risk and alerts the nurse in charge.', useCase: 'medical', medicalDevice: 'yes', modelType: 'Recurrent neural network on vital signs and lab results', trainingData: 'Vendor training set (adult ICU patients); local calibration on Kaveri data', usersInEu: false, interactsWithPeople: false, profilesPeople: true, humanOversight: 'A doctor always decides on treatment; nurses can escalate without an alert.', activityIds: ['act_kv03'], aiActClass: c.cls, aiActCertainty: c.certainty, aiActReasons: c.reasons, aiActObligations: c.obligations, aiActAppliesFrom: c.appliesFrom, classifiedAt: daysAgo(25) }, { id: 'ais_kv_sepsis', at: daysAgo(25), silent: true })
    }
    if (O === 'org_peridot') {
      const d = { name: 'Small-loan credit scorecard', vendor: 'In-house, with BharatScore bureau data', purpose: 'Approves or declines small loans and sets the credit limit automatically.', useCase: 'credit_scoring', modelType: 'Logistic regression scorecard', trainingData: 'Past loan outcomes and bureau reports', usersInEu: false, interactsWithPeople: false, profilesPeople: true, humanOversight: 'Declines above ₹50,000 are reviewed by an underwriter.', activityIds: ['act_pc02'] }
      const c = classifyAi(d)
      ctx.store.create(AIS, O, { ...d, aiActClass: c.cls, aiActCertainty: c.certainty, aiActReasons: c.reasons, aiActObligations: c.obligations, aiActAppliesFrom: c.appliesFrom, classifiedAt: daysAgo(10) }, { id: 'ais_pc_scorecard', at: daysAgo(10), silent: true })
    }
  },
})

