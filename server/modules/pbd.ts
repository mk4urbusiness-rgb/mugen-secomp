// Server module: pbd — privacy by design in everyday tools (MODULES.md §16, automation plan 7.4).
// Feature screenings (form, Jira/GitHub webhook), purchase-request intake with a vendor-tier preview and a PO gate,
// change tickets that reopen DPIA reviews, and code findings from CI.
import { makeCtx } from '../core/ctx'
import { ApiError, daysAgo, daysFromNow, defineServerModule, nowIso } from '../core/module'
import type { Ctx, Rec } from '../core/module'
import { actorScope, store } from '../core/store'
import { randomToken, sha256 } from '../core/util'
import {
  EMPTY_ANSWERS,
  FINDING_KIND_LABEL,
  maxOutcome,
  OUTCOME_LABEL,
  OUTCOME_ORDER,
  outcomeRank,
  purchaseChecklist,
  ruleOutcome,
  SOURCE_LABEL,
  vendorTier,
} from '../../web/modules/pbd/rules'
import type { Answers, Outcome, Volume } from '../../web/modules/pbd/rules'

const T_SCREEN = 'pbd.screening'
const T_PURCHASE = 'pbd.procurement'
const T_HOOK = 'pbd.webhook'
const T_FINDING = 'pbd.finding'

// ------------------------------------------------------------------ small helpers
const oid = (ctx: Ctx) => ctx.org!.id

function nextNumber(ctx: Ctx, type: string, re: RegExp): number {
  let max = 0
  for (const r of ctx.store.list<any>(type, oid(ctx))) {
    const m = re.exec(String(r.data.ref || ''))
    if (m) max = Math.max(max, Number(m[1]))
  }
  return max + 1
}

function nextScreeningRef(ctx: Ctx) {
  return `PBD-${String(nextNumber(ctx, T_SCREEN, /^PBD-(\d+)$/)).padStart(3, '0')}`
}

function nextPurchaseRef(ctx: Ctx) {
  const y = new Date().getFullYear()
  return `PR-${y}-${String(nextNumber(ctx, T_PURCHASE, /^PR-\d{4}-(\d+)$/)).padStart(3, '0')}`
}

function nextActivityRef(ctx: Ctx): string {
  const acts = ctx.store.list<any>('activity', oid(ctx))
  const counts = new Map<string, number>()
  let max = 0
  for (const a of acts) {
    const m = /^([A-Z]+)-(\d+)$/.exec(String(a.data.ref || ''))
    if (!m) continue
    counts.set(m[1], (counts.get(m[1]) || 0) + 1)
    max = Math.max(max, Number(m[2]))
  }
  const prefix =
    [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ||
    String(ctx.org!.data.name || 'PA')
      .split(/\s+/)
      .map((w) => w[0])
      .join('')
      .slice(0, 2)
      .toUpperCase()
  return `${prefix}-${String(max + 1).padStart(2, '0')}`
}

/** The person record of the org's privacy analyst / manager (for task assignment). */
function teamPerson(ctx: Ctx, role: 'privacy_analyst' | 'privacy_manager'): { personId: string | null; userId: string | null; name: string; email: string } {
  const roles = role === 'privacy_analyst' ? ['privacy_analyst', 'privacy_manager'] : ['privacy_manager', 'privacy_analyst']
  for (const r of roles) {
    const mem = ctx.store.find<any>('membership', oid(ctx), { role: r })
    if (!mem) continue
    const user = ctx.store.get<any>(mem.data.userId)
    const person = ctx.store.find<any>('person', oid(ctx), (d: any) => d.userId === mem.data.userId || (user && d.email === user.data.email))
    return { personId: person?.id || null, userId: mem.data.userId, name: person?.data?.name || user?.data?.name || 'Privacy team', email: person?.data?.email || user?.data?.email || '' }
  }
  return { personId: null, userId: null, name: 'Privacy team', email: '' }
}

function makeTask(ctx: Ctx, t: { title: string; detail?: string; module: string; refType?: string; refId?: string; assigneePersonId?: string | null; assigneeUserId?: string | null; dueAt?: string; priority?: string }, at?: string): Rec {
  return ctx.store.create('task', oid(ctx), { detail: '', priority: 'normal', ...t, status: 'open' }, at ? { at } : undefined)
}

function catLabel(ctx: Ctx, key: string) {
  return ctx.catalog.dataCategories.find((c) => c.key === key)?.label || key
}
function isSpecial(ctx: Ctx, key: string) {
  return !!ctx.catalog.dataCategories.find((c) => c.key === key)?.special
}
function countryName(ctx: Ctx, code: string) {
  return ctx.catalog.countries.find((c) => c.code === String(code).toUpperCase())?.name || code
}

function personByEmail(ctx: Ctx, email?: string | null) {
  const e = String(email || '').trim().toLowerCase()
  if (!e) return null
  return ctx.store.find<any>('person', oid(ctx), (d: any) => String(d.email || '').toLowerCase() === e)
}

function vendorByName(ctx: Ctx, name: string) {
  const n = name.trim().toLowerCase()
  if (!n) return null
  return ctx.store.find<any>('vendor', oid(ctx), (d: any) => String(d.name || '').toLowerCase() === n)
}

const SENSITIVE_RE = /photo|image|selfie|symptom|health|medical|pregnan|period|cycle|fertility|ovulat|pcos|child|minor|teen|under 18|location|gps|biometric|face|voice|aadhaar|salary|bank|patient|diagnos|vitals/i
const AI_RE = /\bml\b|model|predict|score|\bai\b|recommend|classif|automat|machine learning|llm|gpt/i
const VENDOR_RE = /\bsdk\b|vendor|tool|\bapi\b|integrat|third[- ]party|whatsapp|plugin|library|saas|service provider|pushpilot|chatreach/i
const DATA_RE = /email|phone|name|address|dob|birth|field|upload|collect|track|event|profile|share|export|pdf|report/i
const LOW_RISK_VENDOR_RE = /crash|performance|monitoring|font|icon|ui kit|feature flag/i

function inferAnswers(text: string): Answers {
  return {
    newData: DATA_RE.test(text) || SENSITIVE_RE.test(text),
    newPurpose: /new purpose|marketing|re-?engage|campaign|train(ing)? (a |the )?model|employer|coach/i.test(text),
    newVendor: VENDOR_RE.test(text),
    aiDecisions: AI_RE.test(text),
    childrenSensitive: SENSITIVE_RE.test(text),
  }
}

function normaliseAnswers(raw: any): Partial<Answers> | null {
  if (!raw || typeof raw !== 'object') return null
  const pick = (...keys: string[]) => {
    for (const k of keys) if (raw[k] !== undefined) return raw[k] === true || raw[k] === 'yes' || raw[k] === 'true' || raw[k] === 1
    return undefined
  }
  const a: Partial<Answers> = {
    newData: pick('newData', 'newPersonalData', 'new_personal_data', 'personalData'),
    newPurpose: pick('newPurpose', 'new_purpose', 'purpose'),
    newVendor: pick('newVendor', 'newVendorOrSdk', 'new_vendor', 'vendor', 'sdk'),
    aiDecisions: pick('aiDecisions', 'ai', 'automatedDecisions', 'automated_decisions'),
    childrenSensitive: pick('childrenSensitive', 'childrenOrSensitive', 'sensitive', 'children', 'sensitiveData'),
  }
  if (Object.values(a).every((v) => v === undefined)) return null
  return { ...EMPTY_ANSWERS, ...Object.fromEntries(Object.entries(a).filter(([, v]) => v !== undefined)) }
}

// ------------------------------------------------------------------ screenings
export interface ScreeningInput {
  kind?: 'feature' | 'procurement' | 'change'
  source?: string
  externalRef?: string | null
  externalUrl?: string | null
  title: string
  description?: string
  requestedByPersonId?: string | null
  requestedByName?: string | null
  departmentId?: string | null
  answers: Partial<Answers>
  inferred?: boolean
  details?: {
    dataCategories?: string[]
    purpose?: string
    vendorName?: string
    vendorCountry?: string
    vendorServices?: string
    vendorWebsite?: string
    vendorContactName?: string
    vendorContactEmail?: string
    volume?: Volume
    aiDetail?: string
    systemIds?: string[]
    children?: boolean
  }
}

function createScreening(ctx: Ctx, input: ScreeningInput, opts: { at?: string; quiet?: boolean; vendorId?: string; skipActivity?: boolean; procurementId?: string; webhookId?: string } = {}): Rec<any> {
  const O = oid(ctx)
  const title = String(input.title || '').trim()
  if (!title) throw new ApiError(400, 'Give the feature a short title')
  const answers: Answers = { ...EMPTY_ANSWERS, ...(input.answers || {}) }
  const details = { dataCategories: [], systemIds: [], ...(input.details || {}) } as Required<ScreeningInput>['details'] & { dataCategories: string[]; systemIds: string[] }
  const systemIds = (details.systemIds || []).filter((id) => ctx.store.get(id)?.orgId === O)
  const relatedActs = systemIds.length ? ctx.store.list<any>('activity', O, (d: any) => (d.systemIds || []).some((s: string) => systemIds.includes(s))) : []
  const rule = ruleOutcome(answers, { systemsTouched: relatedActs.length ? systemIds.length : 0 })
  const ref = nextScreeningRef(ctx)
  const at = opts.at
  const requester = input.requestedByPersonId ? ctx.store.get<any>(input.requestedByPersonId) : null
  const analyst = teamPerson(ctx, 'privacy_analyst')
  const manager = teamPerson(ctx, 'privacy_manager')
  const source = input.source || 'form'
  const srcNote = input.externalRef ? `${SOURCE_LABEL[source] || source} ${input.externalRef}` : SOURCE_LABEL[source] || source

  const s = ctx.store.create<any>(
    T_SCREEN,
    O,
    {
      ref,
      kind: input.kind || (relatedActs.length && !answers.newData ? 'change' : 'feature'),
      source,
      externalRef: input.externalRef || null,
      externalUrl: input.externalUrl || null,
      title,
      description: input.description || '',
      requestedByPersonId: requester?.id || null,
      requestedByName: requester?.data?.name || input.requestedByName || null,
      departmentId: input.departmentId || requester?.data?.departmentId || null,
      answers,
      inferred: !!input.inferred,
      details: { ...details, systemIds },
      ruleOutcome: rule.outcome,
      outcome: rule.outcome,
      reasons: rule.reasons,
      followUps: rule.followUps,
      createdActivityId: null,
      createdVendorId: null,
      relatedActivityIds: relatedActs.map((a) => a.id),
      taskIds: [],
      dpiaRequested: false,
      procurementId: opts.procurementId || null,
      webhookId: opts.webhookId || null,
      status: rule.outcome === 'no_impact' ? 'closed' : 'open',
      reviewerName: rule.outcome === 'no_impact' ? 'Rules (no privacy impact)' : null,
      decidedAt: rule.outcome === 'no_impact' ? at || nowIso() : null,
      decisionNote: rule.outcome === 'no_impact' ? 'Closed automatically — all five answers were "no".' : null,
      triage: null,
    },
    at ? { at } : undefined,
  )
  const patch: any = {}
  const taskIds: string[] = []

  // Draft change in the register.
  if (rule.followUps.includes('draft_activity') && !opts.skipActivity) {
    const ent = ctx.store.list<any>('entity', O).sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0]
    const cats = details.dataCategories || []
    const act = ctx.store.create<any>(
      'activity',
      O,
      {
        ref: nextActivityRef(ctx),
        name: title,
        departmentId: input.departmentId || requester?.data?.departmentId || null,
        entityId: ent?.id || null,
        recordType: 'controller',
        roleConfirmed: false,
        purpose: details.purpose || input.description || title,
        description: `Draft created from privacy screening ${ref} (${srcNote}). ${input.description || ''}`.trim(),
        lawfulBasisGdpr: '',
        lawfulBasisDpdp: '',
        subjectCategories: [],
        dataCategories: cats,
        specialCategories: cats.some((k) => isSpecial(ctx, k)),
        children: !!details.children,
        volumeBand: '',
        sources: [],
        automatedDecisions: !!answers.aiDecisions,
        profiling: false,
        retentionPeriod: '',
        retentionDays: null,
        retentionTrigger: '',
        deletionMethod: '',
        securityMeasures: '',
        status: 'draft',
        processOwnerPersonId: requester?.id || null,
        signingAuthorityPersonId: null,
        systemIds,
        vendorIds: [],
        answers: {},
        inferredFields: [],
        version: 1,
        signedAt: null,
        signedBy: null,
        signedHash: null,
        source: 'pbd',
        screeningId: s.id,
        dpiaScreeningRequested: rule.followUps.includes('dpia_screening'),
      },
      at ? { at } : undefined,
    )
    patch.createdActivityId = act.id
  }

  // Vendor into onboarding.
  if (rule.followUps.includes('vendor_onboarding')) {
    if (opts.vendorId) patch.createdVendorId = opts.vendorId
    else {
      const vName = (details.vendorName || '').trim() || `New vendor for "${title}"`
      const existing = vendorByName(ctx, vName)
      if (existing) patch.createdVendorId = existing.id
      else {
        const tier = vendorTier({ dataCategories: details.dataCategories || [], children: details.children, volume: details.volume || '1k_100k', countries: details.vendorCountry ? [details.vendorCountry] : [], homeCountry: ctx.org!.data.country }, ctx.catalog)
        const v = ctx.store.create<any>(
          'vendor',
          O,
          {
            name: vName,
            website: details.vendorWebsite || '',
            country: details.vendorCountry || '',
            services: details.vendorServices || `Used by "${title}"`,
            role: 'processor',
            tier: tier.tier,
            tierReasons: tier.reasons,
            dpaStatus: 'none',
            status: 'onboarding',
            contactName: details.vendorContactName || '',
            contactEmail: details.vendorContactEmail || '',
            systemIds: [],
            source: 'pbd',
            screeningId: s.id,
          },
          at ? { at } : undefined,
        )
        patch.createdVendorId = v.id
      }
    }
  }

  // DPIA screening request (a work item for the DPIA team).
  if (rule.followUps.includes('dpia_screening')) {
    const actId = patch.createdActivityId || relatedActs[0]?.id
    const t = makeTask(
      ctx,
      {
        title: `DPIA screening requested: ${title}`,
        detail: `From privacy screening ${ref} (${srcNote}). ${rule.reasons.filter((r) => /AI|sensitive|Children/i.test(r)).join(' ')}`.trim(),
        module: 'dpia',
        refType: actId ? 'activity' : T_SCREEN,
        refId: actId || s.id,
        assigneePersonId: manager.personId,
        assigneeUserId: manager.userId,
        dueAt: daysFromNow(10),
        priority: 'high',
      },
      at,
    )
    taskIds.push(t.id)
    patch.dpiaRequested = true
  }

  // Change touching systems → reopen the DPIA review of the activities that use them.
  if (rule.followUps.includes('reopen_dpia')) {
    const sysNames = systemIds.map((id) => ctx.store.get<any>(id)?.data?.name).filter(Boolean).join(', ')
    for (const a of relatedActs.slice(0, 5)) {
      const t = makeTask(
        ctx,
        {
          title: `Reopen the DPIA review for ${a.data.ref} ${a.data.name}`,
          detail: `${srcNote} changes ${sysNames}, which this activity uses. Check whether the DPIA still holds.`,
          module: 'dpia',
          refType: 'activity',
          refId: a.id,
          assigneePersonId: analyst.personId,
          assigneeUserId: analyst.userId,
          dueAt: daysFromNow(7),
          priority: 'normal',
        },
        at,
      )
      taskIds.push(t.id)
    }
  }

  // Review task for the privacy team.
  if (rule.outcome !== 'no_impact') {
    const t = makeTask(
      ctx,
      {
        title: `Review privacy screening ${ref}: ${title}`,
        detail: `Outcome by the rules: ${OUTCOME_LABEL[rule.outcome]}. ${rule.reasons.join(' ')}`,
        module: 'pbd',
        refType: T_SCREEN,
        refId: s.id,
        assigneePersonId: analyst.personId,
        assigneeUserId: analyst.userId,
        dueAt: daysFromNow(rule.outcome === 'dpia_screening' ? 3 : 5),
        priority: rule.outcome === 'dpia_screening' ? 'high' : 'normal',
      },
      at,
    )
    taskIds.unshift(t.id)
  }

  patch.taskIds = taskIds
  patch.vendorId = opts.vendorId || patch.createdVendorId || null
  const saved = ctx.store.update<any>(s.id, patch, { silent: true })

  if (!opts.quiet) {
    const to = requester?.data?.email
    if (to)
      ctx.mail(
        to,
        `Privacy screening ${ref}: ${OUTCOME_LABEL[rule.outcome]}`,
        `Hi ${String(requester!.data.name).replace(/^Dr\.?\s+/, '').split(' ')[0]},\n\nThanks for screening **${title}**.\n\n**Result: ${OUTCOME_LABEL[rule.outcome]}.**\n\n${rule.reasons.map((r) => `- ${r}`).join('\n')}\n\n${rule.outcome === 'no_impact' ? 'Nothing else is needed — carry on.' : `${analyst.name} from the privacy team will review it and get back to you.`}\n\nThe ${ctx.org!.data.name} privacy team`,
        { kind: 'pbd:screening' },
      )
  }
  return saved
}

// ------------------------------------------------------------------ AI triage
function mockTriage(ctx: Ctx, s: Rec<any>) {
  const d = s.data
  const text = `${d.title} ${d.description || ''} ${d.details?.purpose || ''} ${d.details?.aiDetail || ''}`
  const cats: string[] = d.details?.dataCategories || []
  const special = cats.filter((k) => isSpecial(ctx, k))
  const systems = (d.details?.systemIds || []).map((id: string) => ctx.store.get<any>(id)?.data?.name).filter(Boolean)
  const vendor = d.createdVendorId ? ctx.store.get<any>(d.createdVendorId) : null
  const sensitiveHit = SENSITIVE_RE.test(text) || special.length > 0
  const aiHit = AI_RE.test(text)
  const vendorHit = VENDOR_RE.test(text) || !!vendor
  const lowRisk = LOW_RISK_VENDOR_RE.test(text)

  let suggested: Outcome = 'no_impact'
  let why = 'Nothing in the ticket points to personal data.'
  if (aiHit || (sensitiveHit && (d.answers.newData || d.answers.childrenSensitive))) {
    suggested = 'dpia_screening'
    why = aiHit ? 'the feature relies on a model or automated decision about users' : `it handles ${special.length ? special.map((k) => catLabel(ctx, k).toLowerCase()).join(' and ') : 'sensitive data'}`
  } else if (vendorHit && lowRisk) {
    suggested = 'review'
    why = 'the new service looks like low-risk tooling (crash or performance data only)'
  } else if (vendorHit) {
    suggested = 'vendor_assessment'
    why = `${vendor ? vendor.data.name : 'a new outside service'} would receive personal data`
  } else if (Object.values(d.answers || {}).some(Boolean) || DATA_RE.test(text)) {
    suggested = 'review'
    why = 'personal data is touched, but nothing sensitive or automated'
  }

  const questions: string[] = []
  if (cats.length || DATA_RE.test(text)) questions.push(`Which exact fields are collected, and can the feature work with fewer of them?`)
  if (special.length || sensitiveHit) questions.push(`How long is the ${special.length ? special.map((k) => catLabel(ctx, k).toLowerCase()).join(' / ') : 'sensitive'} data kept, and who can open it?`)
  if (/child|minor|teen|under 18/i.test(text) || d.details?.children || sensitiveHit) questions.push('Can users under 18 reach this feature? Under DPDP Rule 10 that needs verifiable parental consent.')
  if (vendorHit) questions.push(`Where does ${vendor ? vendor.data.name : 'the vendor'} store the data, and will it use it for its own purposes?`)
  if (aiHit) questions.push('Is there a human check before the result changes what a user sees or gets?')
  if (systems.length) questions.push(`Does the change alter what ${systems.join(', ')} send to other systems?`)
  if (!questions.length) questions.push('Confirm that no new fields, events or vendors are added.')

  const parts = [
    `**What it is:** ${d.title}${d.externalRef ? ` (${SOURCE_LABEL[d.source] || d.source} ${d.externalRef})` : ''}${d.requestedByName ? `, raised by ${d.requestedByName}` : ''}.`,
    cats.length ? `**Personal data:** ${cats.map((k) => catLabel(ctx, k) + (isSpecial(ctx, k) ? ' (sensitive)' : '')).join(', ')}.` : null,
    systems.length ? `**Systems touched:** ${systems.join(', ')}.` : null,
    vendor ? `**New vendor:** ${vendor.data.name}${vendor.data.country ? ` (${countryName(ctx, vendor.data.country)})` : ''}, Tier ${vendor.data.tier || '?'}.` : null,
    `**My read:** ${OUTCOME_LABEL[suggested]} — because ${why}.`,
  ].filter(Boolean)
  return {
    summary: parts.join('\n\n'),
    suggestedOutcome: suggested,
    questions: questions.slice(0, 4),
    confidence: suggested === d.ruleOutcome ? 0.84 : 0.66,
  }
}

async function runTriage(ctx: Ctx, s: Rec<any>, at?: string) {
  const r = await ctx.ai.json<any>({
    task: 'pbd.triageScreening',
    system: 'You triage privacy-by-design screenings for a privacy team. Be brief and specific.',
    prompt: `Triage this feature screening. Reply as JSON {summary (markdown, 3-5 short lines), suggestedOutcome (one of ${OUTCOME_ORDER.join(', ')}), questions (array of up to 4 questions for the team), confidence (0-1)}.\n\n${JSON.stringify({ title: s.data.title, description: s.data.description, answers: s.data.answers, details: s.data.details, ruleOutcome: s.data.ruleOutcome })}`,
    fallback: () => mockTriage(ctx, s),
  })
  const rule: Outcome = s.data.ruleOutcome
  const suggested: Outcome = OUTCOME_ORDER.includes(r?.suggestedOutcome) ? r.suggestedOutcome : rule
  const final = maxOutcome(rule, suggested)
  return ctx.store.update<any>(s.id, {
    triage: {
      summary: String(r?.summary || ''),
      suggestedOutcome: suggested,
      finalOutcome: final,
      raised: outcomeRank(final) > outcomeRank(rule),
      lowered: outcomeRank(suggested) < outcomeRank(rule),
      questions: Array.isArray(r?.questions) ? r.questions.slice(0, 5).map(String) : [],
      confidence: typeof r?.confidence === 'number' ? r.confidence : 0.7,
      status: 'proposed',
      origin: 'ai',
      at: at || nowIso(),
    },
  })
}

// ------------------------------------------------------------------ webhooks (Jira / GitHub / generic)
function adaptPayload(ctx: Ctx, payload: any): ScreeningInput & { kindOfSource: string } {
  const p = payload || {}
  // Jira (issue_created / issue_updated)
  if (p.issue && (p.issue.fields || p.issue.key)) {
    const f = p.issue.fields || {}
    const text = `${f.summary || ''} ${typeof f.description === 'string' ? f.description : ''} ${(f.labels || []).join(' ')}`
    const explicit = normaliseAnswers(f.customfield_privacy || f.privacy || p.answers)
    const reporter = personByEmail(ctx, f.reporter?.emailAddress)
    const base = typeof p.issue.self === 'string' ? p.issue.self.replace(/\/rest\/api\/.*$/, '') : `https://${ctx.org!.data.slug}.atlassian.net`
    return {
      kindOfSource: 'jira',
      source: 'jira',
      kind: /change/i.test(f.issuetype?.name || '') ? 'change' : 'feature',
      externalRef: p.issue.key || null,
      externalUrl: p.issue.key ? `${base}/browse/${p.issue.key}` : null,
      title: f.summary || `Jira issue ${p.issue.key || ''}`.trim(),
      description: typeof f.description === 'string' ? f.description : '',
      requestedByPersonId: reporter?.id || null,
      requestedByName: f.reporter?.displayName || null,
      answers: explicit || inferAnswers(text),
      inferred: !explicit,
      details: { dataCategories: Array.isArray(f.customfield_data_categories) ? f.customfield_data_categories : [], systemIds: Array.isArray(f.customfield_systems) ? f.customfield_systems : [], vendorName: f.customfield_vendor?.name || f.customfield_vendor || undefined, vendorCountry: f.customfield_vendor?.country || undefined },
    }
  }
  // GitHub pull request
  if (p.pull_request) {
    const pr = p.pull_request
    const body = String(pr.body || '')
    const box = (re: RegExp) => new RegExp(`- \\[x\\][^\\n]*${re.source}`, 'i').test(body)
    const hasBoxes = /- \[( |x)\]/i.test(body)
    const answers: Answers = hasBoxes
      ? { newData: box(/personal data/), newPurpose: box(/purpose/), newVendor: box(/(vendor|sdk)/), aiDecisions: box(/(ai|automated)/), childrenSensitive: box(/(children|sensitive)/) }
      : inferAnswers(`${pr.title} ${body}`)
    const author = personByEmail(ctx, pr.user?.email)
    return {
      kindOfSource: 'github',
      source: 'github',
      kind: 'feature',
      externalRef: `${p.repository?.full_name || 'repo'}#${pr.number ?? '?'}`,
      externalUrl: pr.html_url || null,
      title: pr.title || 'Pull request',
      description: body.replace(/- \[( |x)\][^\n]*\n?/gi, '').trim(),
      requestedByPersonId: author?.id || null,
      requestedByName: pr.user?.login || null,
      answers,
      inferred: !hasBoxes,
      details: { dataCategories: [], systemIds: [] },
    }
  }
  // Generic JSON shape
  const explicit = normaliseAnswers(p.answers)
  const text = `${p.title || ''} ${p.description || ''}`
  const who = personByEmail(ctx, p.requestedBy || p.email)
  return {
    kindOfSource: 'webhook',
    source: 'webhook',
    kind: p.kind === 'change' ? 'change' : 'feature',
    externalRef: p.externalRef || p.id || null,
    externalUrl: p.url || null,
    title: p.title || 'Untitled change',
    description: p.description || '',
    requestedByPersonId: who?.id || null,
    requestedByName: p.requestedByName || p.requestedBy || null,
    answers: explicit || inferAnswers(text),
    inferred: !explicit,
    details: { dataCategories: Array.isArray(p.dataCategories) ? p.dataCategories : [], systemIds: Array.isArray(p.systemIds) ? p.systemIds : [], vendorName: p.vendorName, vendorCountry: p.vendorCountry },
  }
}

function ingest(ctx: Ctx, hook: Rec<any> | null, payload: any, opts: { at?: string; quiet?: boolean } = {}) {
  const input = adaptPayload(ctx, payload)
  // The same ticket sent twice updates nothing — return the screening we already have.
  if (input.externalRef) {
    const dup = ctx.store.find<any>(T_SCREEN, oid(ctx), { externalRef: input.externalRef } as any)
    if (dup) return { screening: dup, duplicate: true }
  }
  const s = createScreening(ctx, input, { ...opts, webhookId: hook?.id })
  if (hook) ctx.store.update(hook.id, { lastUsedAt: opts.at || nowIso(), deliveries: (hook.data.deliveries || 0) + 1 }, { silent: true })
  return { screening: s, duplicate: false }
}

function addFindings(ctx: Ctx, screening: Rec<any>, findings: any[], meta: { repo?: string; pullRequest?: string }, at?: string) {
  const out: Rec[] = []
  for (const f of findings || []) {
    const kind = FINDING_KIND_LABEL[f.kind] ? f.kind : 'new_pii_field'
    out.push(
      ctx.store.create(
        T_FINDING,
        oid(ctx),
        { screeningId: screening.id, kind, detail: String(f.detail || f.message || FINDING_KIND_LABEL[kind]), filePath: f.file || f.filePath || '', line: Number(f.line) || null, repo: meta.repo || '', pullRequest: meta.pullRequest || screening.data.externalRef || '', status: 'open', foundAt: at || nowIso() },
        at ? { at } : undefined,
      ),
    )
  }
  return out
}

// ------------------------------------------------------------------ demo samples (the "Simulate" buttons)
function jiraSamples(ctx: Ctx): any[] {
  const O = oid(ctx)
  if (O === 'org_kaveri')
    return [
      { key: 'KLH-231', summary: 'WhatsApp appointment reminders for out-patients', description: 'Send appointment reminders over WhatsApp using the hospital phone number on file.', reporter: 'kavya.raman@kaveri.demo', privacy: { newPersonalData: false, newPurpose: true, newVendor: true, aiDecisions: false, childrenOrSensitive: true }, vendor: { name: 'ChatReach Messaging Pte Ltd', country: 'SG' }, cats: ['contact', 'health'] },
      { key: 'KLH-236', summary: 'Show ward occupancy on the lobby screen', description: 'Bed counts per ward only, no patient names.', reporter: 'ramesh.gowda@kaveri.demo', privacy: { newPersonalData: false, newPurpose: false, newVendor: false, aiDecisions: false, childrenOrSensitive: false }, cats: [] },
    ]
  if (O === 'org_peridot')
    return [
      { key: 'PC-88', summary: "Add a co-applicant's PAN and income to the loan form", description: 'Joint loans need the co-applicant PAN, monthly income and a bank statement upload.', reporter: 'kiran.shetty@peridot.demo', privacy: { newPersonalData: true, newPurpose: false, newVendor: false, aiDecisions: false, childrenOrSensitive: true }, cats: ['government_id', 'financial', 'identity'] },
      { key: 'PC-91', summary: 'Dark mode for the borrower app', description: 'Theme switch only. No new fields or SDKs.', reporter: 'varun.iyer@peridot.demo', privacy: { newPersonalData: false, newPurpose: false, newVendor: false, aiDecisions: false, childrenOrSensitive: false }, cats: [] },
      { key: 'PC-95', summary: 'Use the CreditPulse alternate-data score in underwriting', description: 'Call the CreditPulse API with phone metadata to score thin-file applicants.', reporter: 'ayesha.khan@peridot.demo', privacy: { newPersonalData: true, newPurpose: true, newVendor: true, aiDecisions: true, childrenOrSensitive: true }, vendor: { name: 'CreditPulse Analytics Pvt Ltd', country: 'IN' }, cats: ['financial', 'credit', 'device'] },
    ]
  if (O === 'org_nirvaya')
    return [
      { key: 'NV-1452', summary: 'Share a cycle summary PDF with the employer wellness coach', description: 'Users on an employer plan can send a monthly cycle summary PDF to the wellness coach their employer provides.', reporter: 'karan.bhatia@nirvaya.demo', privacy: { newPersonalData: true, newPurpose: true, newVendor: false, aiDecisions: false, childrenOrSensitive: true }, cats: ['reproductive_health', 'health', 'identity'] },
      { key: 'NV-1460', summary: 'Add Hindi and Marathi to the onboarding screens', description: 'Translate the six onboarding screens. No new fields.', reporter: 'divya.menon@nirvaya.demo', privacy: { newPersonalData: false, newPurpose: false, newVendor: false, aiDecisions: false, childrenOrSensitive: false }, cats: [] },
      { key: 'NV-1471', summary: 'Integrate the PushPilot SDK for re-engagement push notifications', description: 'Send push notifications to users who have not opened the app for 14 days. PushPilot hosts the device tokens in the US.', reporter: 'tanvi.kulkarni@nirvaya.demo', privacy: { newPersonalData: true, newPurpose: true, newVendor: true, aiDecisions: false, childrenOrSensitive: false }, vendor: { name: 'PushPilot Inc.', country: 'US' }, cats: ['device', 'behavioural'] },
      { key: 'NV-1478', summary: 'Predict the next period start with the v3 ML model', description: 'Replace the rules-based prediction with the new model trained on anonymised cycle histories.', reporter: 'nandini.rao@nirvaya.demo', privacy: { newPersonalData: false, newPurpose: false, newVendor: false, aiDecisions: true, childrenOrSensitive: true }, cats: ['reproductive_health'] },
    ]
  // Any other client (e.g. one created during the demo): generic tickets.
  const prefix = String(ctx.org!.data.slug || 'APP').slice(0, 3).toUpperCase()
  const someone = ctx.store.list<any>('person', O, (d: any) => !!d.isEmployee)[0]?.data?.email || ''
  return [
    { key: `${prefix}-101`, summary: 'Add a newsletter sign-up to the website footer', description: 'Collect an email address and send a monthly newsletter.', reporter: someone, privacy: { newPersonalData: true, newPurpose: true, newVendor: false, aiDecisions: false, childrenOrSensitive: false }, cats: ['contact'] },
    { key: `${prefix}-102`, summary: 'Refresh the colours of the dashboard', description: 'Visual change only.', reporter: someone, privacy: { newPersonalData: false, newPurpose: false, newVendor: false, aiDecisions: false, childrenOrSensitive: false }, cats: [] },
  ]
}

function jiraPayload(ctx: Ctx, i?: number) {
  const list = jiraSamples(ctx)
  const used = new Set(ctx.store.list<any>(T_SCREEN, oid(ctx), { source: 'jira' } as any).map((s) => s.data.externalRef))
  const pick = i !== undefined ? list[i % list.length] : list.find((x) => !used.has(x.key)) || { ...list[0], key: `${list[0].key.split('-')[0]}-${1500 + used.size}` }
  const reporter = personByEmail(ctx, pick.reporter)
  return {
    webhookEvent: 'jira:issue_created',
    issue: {
      key: pick.key,
      self: `https://${ctx.org!.data.slug}.atlassian.net/rest/api/3/issue/${pick.key}`,
      fields: {
        summary: pick.summary,
        description: pick.description,
        issuetype: { name: 'Story' },
        project: { key: pick.key.split('-')[0], name: `${ctx.org!.data.name} app` },
        reporter: { displayName: reporter?.data?.name || 'Product team', emailAddress: pick.reporter },
        labels: ['privacy-screen'],
        customfield_privacy: pick.privacy,
        customfield_data_categories: pick.cats,
        customfield_vendor: (pick as any).vendor || null,
      },
    },
  }
}

function githubPayload(ctx: Ctx) {
  const O = oid(ctx)
  const n = 318 + ctx.store.list<any>(T_SCREEN, O, { source: 'github' } as any).length
  const pr: Record<string, { repo: string; title: string; user: string; body: string }> = {
    org_nirvaya: { repo: 'cycle-app', title: 'Add "share with my partner" to the cycle calendar', user: 'harsh-patil', body: 'Lets a user invite a partner to see predicted fertile days.' },
    org_kaveri: { repo: 'patient-portal', title: 'Add date of birth to the appointment form', user: 'arun-iyengar', body: 'Needed to match patients with their hospital record.' },
    org_peridot: { repo: 'borrower-app', title: "Store the borrower's employer and salary slip", user: 'varun-iyer', body: 'Underwriting wants employer name and the latest salary slip on file.' },
  }
  const x = pr[O] || { repo: 'web-app', title: 'Add a phone number field to the sign-up form', user: 'dev', body: 'For login by one-time code.' }
  const repo = `${ctx.org!.data.slug}/${x.repo}`
  return {
    action: 'opened',
    repository: { full_name: repo },
    pull_request: {
      number: n,
      title: x.title,
      html_url: `https://github.com/${repo}/pull/${n}`,
      user: { login: x.user },
      body: `${x.body}\n\n### Privacy screen\n- [x] Adds or uses new personal data\n- [${O === 'org_kaveri' ? ' ' : 'x'}] Uses personal data for a new purpose\n- [ ] Adds a new vendor or SDK\n- [ ] Uses AI or automated decisions\n- [x] Involves children's or sensitive data\n`,
    },
  }
}

function changePayload(ctx: Ctx) {
  const O = oid(ctx)
  const n = 212 + ctx.store.list<any>(T_SCREEN, O, { kind: 'change' } as any).length
  const c: Record<string, { title: string; description: string; sys: string[]; by: string }> = {
    org_nirvaya: { title: 'Move crash reporting to the CrashLens EU region', description: 'Switch the CrashLens SDK endpoint to the Frankfurt region and turn on IP masking.', sys: ['sys_crash'], by: 'vivek.joshi@nirvaya.demo' },
    org_kaveri: { title: 'Upgrade the hospital information system to v12', description: 'Vendor upgrade of the HIS, new audit-log format.', sys: ['sys_kv_his'], by: 'anjali.krishnan@kaveri.demo' },
    org_peridot: { title: 'Upgrade the loan management database to PostgreSQL 16', description: 'Major version upgrade with a new backup policy.', sys: ['sys_pc_lms'], by: 'rahul.jain@peridot.demo' },
  }
  const firstSys = ctx.store.list<any>('system', O)[0]
  const x = c[O] || { title: `Upgrade ${firstSys?.data?.name || 'the main application'}`, description: 'Planned upgrade during the maintenance window.', sys: firstSys ? [firstSys.id] : [], by: '' }
  return {
    kind: 'change',
    externalRef: `CHG-${n}`,
    title: x.title,
    description: x.description,
    answers: { newData: false, newPurpose: false, newVendor: false, aiDecisions: false, childrenSensitive: false },
    systemIds: x.sys,
    requestedBy: x.by,
  }
}

function sampleFindings(screening: Rec<any>) {
  const t = String(screening.data.title || '').toLowerCase()
  const field = /photo/.test(t) ? 'symptom_photo_url' : /partner/.test(t) ? 'partner_email' : /birth/.test(t) ? 'date_of_birth' : /salary|employer/.test(t) ? 'salary_slip_url' : 'user_phone'
  return [
    { kind: 'new_pii_field', detail: `New field \`${field}\` added to the user model`, file: 'app/src/main/java/model/User.kt', line: 42 },
    { kind: 'new_sdk', detail: 'New dependency `com.pushpilot:sdk:4.2.0` sends device tokens to api.pushpilot.io (US)', file: 'app/build.gradle', line: 57 },
    { kind: 'pii_in_logs', detail: 'Email address written to logs: `log.info("upload for ${user.email}")`', file: 'services/upload/upload_service.py', line: 88 },
  ]
}

// ------------------------------------------------------------------ raw webhook routes
function hookResponse(data: any, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8' } })
}

function hookContext(params: Record<string, string>): any {
  const org = store.find<any>('org', null, { slug: params.orgSlug } as any)
  if (!org) return { error: hookResponse({ error: 'Organisation not found' }, 404) }
  const token = String(params.token || '')
  const hook = store.find<any>(T_HOOK, org.id, (d: any) => d.tokenHash === sha256(token) && !d.revoked)
  if (!hook) return { error: hookResponse({ error: 'Invalid webhook token' }, 401) }
  const actor = `${hook.data.name} (webhook)`
  const ctx = makeCtx({ role: 'link', org, actor })
  return { org, hook, ctx, actor }
}

async function readJson(req: Request) {
  try {
    return await req.json()
  } catch {
    return null
  }
}

// ------------------------------------------------------------------ module
export default defineServerModule({
  id: 'pbd',

  actions: {
    /** POST { title, description, requestedByPersonId, departmentId, answers, details } → the new screening. */
    async createScreening(ctx, body) {
      return createScreening(ctx, { ...body, source: 'form' })
    },

    async triage(ctx, body) {
      const s = ctx.store.get<any>(body.id)
      if (!s || s.orgId !== oid(ctx) || s.type !== T_SCREEN) throw new ApiError(404, 'Screening not found')
      return runTriage(ctx, s)
    },

    /** Accept the AI triage: if it raised the outcome, the higher outcome (and its follow-up) applies. */
    async acceptTriage(ctx, body) {
      const s = ctx.store.get<any>(body.id)
      if (!s?.data?.triage) throw new ApiError(404, 'No AI triage to accept')
      const final: Outcome = maxOutcome(s.data.outcome, s.data.triage.finalOutcome)
      const patch: any = { triage: { ...s.data.triage, status: 'accepted', acceptedBy: ctx.actor }, outcome: final }
      if (final === 'dpia_screening' && !s.data.dpiaRequested) {
        const manager = teamPerson(ctx, 'privacy_manager')
        const t = ctx.task({ title: `DPIA screening requested: ${s.data.title}`, detail: `Raised by the AI triage of ${s.data.ref} and accepted by ${ctx.actor}.`, module: 'dpia', refType: s.data.createdActivityId ? 'activity' : T_SCREEN, refId: s.data.createdActivityId || s.id, assigneePersonId: manager.personId || undefined, assigneeUserId: manager.userId || undefined, dueAt: daysFromNow(10), priority: 'high' })
        patch.dpiaRequested = true
        patch.taskIds = [...(s.data.taskIds || []), t.id]
      }
      if (s.data.status === 'closed' && final !== 'no_impact') patch.status = 'open'
      return ctx.store.update(s.id, patch)
    },

    async dismissTriage(ctx, body) {
      const s = ctx.store.get<any>(body.id)
      if (!s?.data?.triage) throw new ApiError(404, 'No AI triage to dismiss')
      return ctx.store.update(s.id, { triage: { ...s.data.triage, status: 'dismissed' } })
    },

    /** Privacy team decision: approved | needs_update. Closes the review task. */
    async decide(ctx, body) {
      const s = ctx.store.get<any>(body.id)
      if (!s || s.type !== T_SCREEN) throw new ApiError(404, 'Screening not found')
      const decision = body.decision === 'needs_update' ? 'needs_update' : 'approved'
      for (const tid of s.data.taskIds || []) {
        const t = ctx.store.get<any>(tid)
        if (t && t.data.module === 'pbd' && t.data.status !== 'done') ctx.store.update(tid, { status: 'done', completedAt: nowIso(), completedBy: ctx.actor })
      }
      const req = s.data.requestedByPersonId ? ctx.store.get<any>(s.data.requestedByPersonId) : null
      if (req?.data?.email)
        ctx.mail(
          req.data.email,
          `Privacy review of ${s.data.ref}: ${decision === 'approved' ? 'approved' : 'changes needed'}`,
          `Hi ${String(req.data.name).replace(/^Dr\.?\s+/, '').split(' ')[0]},\n\n${ctx.actor} reviewed **${s.data.title}**: **${decision === 'approved' ? 'approved' : 'changes needed'}**.${body.note ? `\n\n> ${body.note}` : ''}\n\nThe ${ctx.org!.data.name} privacy team`,
          { kind: 'pbd:decision' },
        )
      return ctx.store.update(s.id, { status: decision, reviewerName: ctx.actor, decidedAt: nowIso(), decisionNote: body.note || '' })
    },

    // ---------------- procurement
    /** POST purchase request → vendor (found or created in onboarding), tier, screening, follow-up tasks. */
    async createPurchase(ctx, body) {
      const O = oid(ctx)
      const title = String(body.title || '').trim()
      if (!title) throw new ApiError(400, 'Say what you want to buy')
      let vendor = body.vendorId ? ctx.store.get<any>(body.vendorId) : null
      if (vendor && vendor.orgId !== O) vendor = null
      if (!vendor && body.vendorName) vendor = vendorByName(ctx, String(body.vendorName))
      const isNew = !vendor
      const cats: string[] = body.dataCategories || []
      const countries: string[] = (body.countries || []).filter(Boolean)
      const tier = vendorTier({ dataCategories: cats, children: !!body.children, volume: body.volume, productionAccess: !!body.productionAccess, countries, homeCountry: ctx.org!.data.country }, ctx.catalog)
      if (!vendor) {
        if (!String(body.vendorName || '').trim()) throw new ApiError(400, 'Name the vendor')
        vendor = ctx.store.create<any>('vendor', O, {
          name: String(body.vendorName).trim(),
          website: body.vendorWebsite || '',
          country: body.vendorCountry || countries[0] || '',
          services: body.vendorServices || title,
          role: cats.length ? 'processor' : 'controller',
          tier: tier.tier,
          tierReasons: tier.reasons,
          dpaStatus: cats.length ? 'none' : 'not_required',
          status: 'onboarding',
          contactName: body.vendorContactName || '',
          contactEmail: body.vendorContactEmail || '',
          systemIds: [],
          source: 'pbd',
        })
      } else if (!vendor.data.tier) {
        vendor = ctx.store.update<any>(vendor.id, { tier: tier.tier, tierReasons: tier.reasons })
      }
      const p = ctx.store.create<any>(T_PURCHASE, O, {
        ref: nextPurchaseRef(ctx),
        title,
        vendorId: vendor.id,
        vendorName: vendor.data.name,
        vendorIsNew: isNew,
        requestedByPersonId: body.requestedByPersonId || null,
        departmentId: body.departmentId || ctx.store.get<any>(body.requestedByPersonId || '')?.data?.departmentId || null,
        purpose: body.purpose || '',
        dataCategories: cats,
        children: !!body.children,
        volume: body.volume || (cats.length ? '1k_100k' : 'none'),
        productionAccess: !!body.productionAccess,
        countries,
        amount: Number(body.amount) || null,
        tier: tier.tier,
        tierReasons: tier.reasons,
        status: 'open',
        questionnaireSentAt: null,
        activityId: null,
      })
      const special = cats.some((k) => isSpecial(ctx, k)) || !!body.children
      const s = createScreening(
        ctx,
        {
          kind: 'procurement',
          source: 'procurement',
          externalRef: p.data.ref,
          title: `Purchase: ${title}`,
          description: body.purpose || '',
          requestedByPersonId: body.requestedByPersonId || null,
          departmentId: p.data.departmentId,
          answers: { newData: cats.length > 0, newPurpose: false, newVendor: isNew, aiDecisions: false, childrenSensitive: special },
          details: { dataCategories: cats, vendorName: vendor.data.name, vendorCountry: vendor.data.country, volume: body.volume, purpose: body.purpose, children: !!body.children },
        },
        { vendorId: vendor.id, skipActivity: true, procurementId: p.id, quiet: true },
      )
      const analyst = teamPerson(ctx, 'privacy_analyst')
      const check = purchaseChecklist(p, vendor, ctx.store.list('vendors.assessment', O))
      if (!check.ready) {
        if (!check.items.find((i) => i.key === 'assessment')!.ok)
          ctx.task({ title: `Assess ${vendor.data.name} (Tier ${tier.tier}) before purchase ${p.data.ref}`, detail: `Purchase request "${title}" is blocked until the vendor is assessed.`, module: 'vendors', refType: 'vendor', refId: vendor.id, assigneePersonId: analyst.personId || undefined, assigneeUserId: analyst.userId || undefined, dueAt: daysFromNow(10), priority: tier.tier === '1' ? 'high' : 'normal' })
        if (!check.items.find((i) => i.key === 'dpa')!.ok)
          ctx.task({ title: `Sign a DPA with ${vendor.data.name}`, detail: `Needed before the purchase order for ${p.data.ref} can be approved.`, module: 'contracts', refType: 'vendor', refId: vendor.id, assigneePersonId: analyst.personId || undefined, assigneeUserId: analyst.userId || undefined, dueAt: daysFromNow(14), priority: 'normal' })
      }
      const requester = body.requestedByPersonId ? ctx.store.get<any>(body.requestedByPersonId) : null
      if (requester?.data?.email)
        ctx.mail(requester.data.email, `Purchase request ${p.data.ref}: ${check.label}`, `Hi ${String(requester.data.name).replace(/^Dr\.?\s+/, '').split(' ')[0]},\n\nWe received your purchase request for **${title}** (${vendor.data.name}).\n\n**Vendor tier: ${tier.tier}.** ${tier.reasons.join(' ')}\n\n**Status: ${check.label}.** The purchase order can be approved once the vendor is assessed and a data processing agreement is signed.\n\nThe ${ctx.org!.data.name} privacy team`, { kind: 'pbd:purchase' })
      return ctx.store.update(p.id, { screeningId: s.id, screeningRef: s.data.ref }, { silent: true })
    },

    async sendQuestionnaire(ctx, body) {
      const p = ctx.store.get<any>(body.id)
      if (!p || p.type !== T_PURCHASE) throw new ApiError(404, 'Purchase request not found')
      const v = ctx.store.get<any>(p.data.vendorId)
      if (!v) throw new ApiError(404, 'Vendor not found')
      const email = body.email || v.data.contactEmail
      if (!email) throw new ApiError(400, "Add the vendor contact's email first")
      if (body.email && body.email !== v.data.contactEmail) ctx.store.update(v.id, { contactEmail: body.email, contactName: body.name || v.data.contactName })
      const link = ctx.createLink({ kind: 'vendor', subjectType: 'vendor', subjectId: v.id, email, name: body.name || v.data.contactName || v.data.name, label: `Privacy questionnaire for ${v.data.name} (Tier ${p.data.tier || v.data.tier || '2'})`, days: 21 })
      const at = nowIso()
      ctx.store.update(v.id, { questionnaireSentAt: at }, { silent: true })
      ctx.store.update(p.id, { questionnaireSentAt: at, questionnaireLink: link.url })
      return { url: link.url }
    },

    /** Demo shortcut for "the vendors team reviewed the answers" (normally done on the vendor page). */
    async recordAssessment(ctx, body) {
      const p = ctx.store.get<any>(body.id)
      if (!p) throw new ApiError(404, 'Purchase request not found')
      return ctx.store.update(p.data.vendorId, { assessmentStatus: 'reviewed', lastAssessedAt: nowIso(), assessedBy: ctx.actor })
    },

    async requestDpa(ctx, body) {
      const p = ctx.store.get<any>(body.id)
      if (!p) throw new ApiError(404, 'Purchase request not found')
      const v = ctx.store.get<any>(p.data.vendorId)!
      if (v.data.contactEmail)
        ctx.mail(v.data.contactEmail, `${ctx.org!.data.name}: data processing agreement`, `Hello ${v.data.contactName || v.data.name},\n\nBefore we can place our order (${p.data.ref}), we need a signed data processing agreement. Our standard DPA follows GDPR Art. 28(3) and DPDP s.8. Please review and return it.\n\nThe ${ctx.org!.data.name} privacy team`, { kind: 'pbd:dpa' })
      return ctx.store.update(v.id, { dpaStatus: 'requested', dpaRequestedAt: nowIso() })
    },

    async recordDpa(ctx, body) {
      const p = ctx.store.get<any>(body.id)
      if (!p) throw new ApiError(404, 'Purchase request not found')
      return ctx.store.update(p.data.vendorId, { dpaStatus: 'signed', dpaSignedAt: nowIso() })
    },

    /** Register step: add the vendor to an existing activity, or open a draft activity for the purchase. */
    async linkActivity(ctx, body) {
      const p = ctx.store.get<any>(body.id)
      if (!p) throw new ApiError(404, 'Purchase request not found')
      let actId = body.activityId
      if (actId) {
        const a = ctx.store.get<any>(actId)
        if (!a || a.orgId !== oid(ctx)) throw new ApiError(404, 'Activity not found')
        const ids = new Set<string>(a.data.vendorIds || [])
        ids.add(p.data.vendorId)
        ctx.store.update(a.id, { vendorIds: [...ids] })
      } else {
        const ent = ctx.store.list<any>('entity', oid(ctx)).sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0]
        const a = ctx.store.create<any>('activity', oid(ctx), {
          ref: nextActivityRef(ctx),
          name: p.data.purpose ? p.data.purpose.slice(0, 80) : p.data.title,
          departmentId: p.data.departmentId,
          entityId: ent?.id || null,
          recordType: 'controller',
          roleConfirmed: false,
          purpose: p.data.purpose || p.data.title,
          description: `Draft created from purchase request ${p.data.ref} (${p.data.vendorName}).`,
          lawfulBasisGdpr: '',
          lawfulBasisDpdp: '',
          subjectCategories: [],
          dataCategories: p.data.dataCategories || [],
          specialCategories: (p.data.dataCategories || []).some((k: string) => isSpecial(ctx, k)),
          children: !!p.data.children,
          volumeBand: '',
          sources: [],
          automatedDecisions: false,
          profiling: false,
          retentionPeriod: '',
          retentionDays: null,
          retentionTrigger: '',
          deletionMethod: '',
          securityMeasures: '',
          status: 'draft',
          processOwnerPersonId: p.data.requestedByPersonId,
          signingAuthorityPersonId: null,
          systemIds: [],
          vendorIds: [p.data.vendorId],
          answers: {},
          inferredFields: [],
          version: 1,
          source: 'pbd',
        })
        actId = a.id
      }
      return ctx.store.update(p.id, { activityId: actId })
    },

    async approvePo(ctx, body) {
      const p = ctx.store.get<any>(body.id)
      if (!p) throw new ApiError(404, 'Purchase request not found')
      const v = ctx.store.get<any>(p.data.vendorId)
      const check = purchaseChecklist(p, v, ctx.store.list('vendors.assessment', oid(ctx)))
      if (!check.ready) throw new ApiError(400, `${check.label}. Finish the checklist first.`)
      if (v && v.data.status === 'onboarding') ctx.store.update(v.id, { status: 'active' })
      const req = p.data.requestedByPersonId ? ctx.store.get<any>(p.data.requestedByPersonId) : null
      if (req?.data?.email) ctx.mail(req.data.email, `Purchase order approved: ${p.data.title}`, `Hi ${String(req.data.name).split(' ')[0]},\n\nPrivacy checks for **${p.data.title}** (${p.data.vendorName}) are complete, and the purchase order is approved.\n\nThe ${ctx.org!.data.name} privacy team`, { kind: 'pbd:purchase' })
      return ctx.store.update(p.id, { status: 'po_approved', poApprovedAt: nowIso(), poApprovedBy: ctx.actor })
    },

    // ---------------- integrations
    async createWebhook(ctx, body) {
      const token = randomToken(32)
      return ctx.store.create(T_HOOK, oid(ctx), { name: body.name || 'Jira Cloud', kind: body.kind || 'jira', token, tokenHash: sha256(token), tokenPreview: token.slice(-4), createdBy: ctx.actor, deliveries: 0, lastUsedAt: null, revoked: false })
    },
    async rotateWebhook(ctx, body) {
      const h = ctx.store.get<any>(body.id)
      if (!h || h.type !== T_HOOK) throw new ApiError(404, 'Webhook not found')
      const token = randomToken(32)
      return ctx.store.update(h.id, { token, tokenHash: sha256(token), tokenPreview: token.slice(-4), rotatedAt: nowIso() })
    },
    async deleteWebhook(ctx, body) {
      ctx.store.remove(body.id)
      return { ok: true }
    },

    /** "Simulate a Jira ticket / GitHub PR / change ticket": runs a realistic sample payload through the real adapter. */
    async simulate(ctx, body) {
      const kind = body.kind === 'github' ? 'github' : body.kind === 'change' ? 'change' : 'jira'
      const hooks = ctx.store.list<any>(T_HOOK, oid(ctx))
      const hook = hooks.find((h) => h.data.kind === (kind === 'change' ? 'generic' : kind)) || hooks.find((h) => h.data.kind === 'jira') || null
      const payload = kind === 'github' ? githubPayload(ctx) : kind === 'change' ? changePayload(ctx) : jiraPayload(ctx)
      const r = ingest(ctx, hook, payload)
      if (kind === 'github') addFindings(ctx, r.screening, sampleFindings(r.screening).slice(0, 2), { repo: (payload as any).repository?.full_name })
      return { ...r, payload }
    },

    /** Simulated CI scan on a screening's pull request: new PII field, new SDK, PII in logs. */
    async simulateScan(ctx, body) {
      let s = body.screeningId ? ctx.store.get<any>(body.screeningId) : null
      if (!s) {
        const r = ingest(ctx, ctx.store.list<any>(T_HOOK, oid(ctx)).find((h) => h.data.kind === 'github') || null, githubPayload(ctx))
        s = r.screening
      }
      const findings = addFindings(ctx, s!, sampleFindings(s!), { repo: String(s!.data.externalRef || '').split('#')[0] })
      return { screening: s, findings }
    },

    async triageFinding(ctx, body) {
      const f = ctx.store.get<any>(body.id)
      if (!f || f.type !== T_FINDING) throw new ApiError(404, 'Finding not found')
      const status = ['open', 'fixed', 'false_positive', 'accepted'].includes(body.status) ? body.status : 'fixed'
      return ctx.store.update(f.id, { status, triagedBy: ctx.actor, triagedAt: nowIso() })
    },

    /** Sample payloads shown on the integrations page. */
    samples(ctx) {
      return { jira: jiraPayload(ctx, 0), github: githubPayload(ctx), change: changePayload(ctx) }
    },
  },

  rawRoutes: {
    // POST a Jira / GitHub / generic JSON payload → a screening.  curl -X POST -H 'content-type: application/json' -d @ticket.json …
    '/api/hooks/:orgSlug/pbd/:token': async (req, params) => {
      const h = hookContext(params)
      if (h.error) return h.error
      if (req.method !== 'POST') return hookResponse({ ok: true, hook: h.hook!.data.name, hint: 'POST a Jira issue, a GitHub pull request or {title, description, answers} as JSON.' })
      const payload = await readJson(req)
      if (!payload) return hookResponse({ error: 'Send a JSON body' }, 400)
      const r = actorScope.run({ actor: h.actor! }, () => ingest(h.ctx!, h.hook!, payload))
      const s = r.screening
      return hookResponse({ ok: true, duplicate: r.duplicate, screening: { id: s.id, ref: s.data.ref, title: s.data.title, outcome: s.data.outcome, status: s.data.status, url: `/o/${h.org!.id}/pbd/${s.id}` } }, r.duplicate ? 200 : 201)
    },
    // POST { externalRef, repository, findings: [{ kind, detail, file, line }] } from CI.
    '/api/hooks/:orgSlug/pbd/:token/findings': async (req, params) => {
      const h = hookContext(params)
      if (h.error) return h.error
      const body = (await readJson(req)) || {}
      const ref = body.externalRef || body.screeningRef
      const s = ref ? store.find<any>(T_SCREEN, h.org!.id, (d: any) => d.externalRef === ref || d.ref === ref) : null
      if (!s) return hookResponse({ error: `No screening found for ${ref || '(missing externalRef)'}` }, 404)
      const out = actorScope.run({ actor: h.actor! }, () => addFindings(h.ctx!, s, body.findings || [], { repo: body.repository }))
      return hookResponse({ ok: true, screening: s.data.ref, findings: out.length }, 201)
    },
  },

  gates: (ctx) => {
    const O = oid(ctx)
    const since = Date.now() - 90 * 86400000
    const recent = ctx.store.list<any>(T_SCREEN, O).filter((s) => new Date(s.createdAt).getTime() >= since).length
    const hooks = ctx.store.list<any>(T_HOOK, O).filter((h) => !h.data.revoked).length
    return [
      {
        phase: 4,
        label: 'Privacy screening is part of everyday work',
        ok: recent > 0 || hooks > 0,
        detail: `${recent} screening${recent === 1 ? '' : 's'} in the last 90 days · ${hooks ? `${hooks} tool${hooks === 1 ? '' : 's'} connected` : 'no tools connected'}`,
        href: `/o/${O}/pbd`,
      },
    ]
  },

  workItems: (ctx) => {
    const O = oid(ctx)
    const items: any[] = []
    for (const s of ctx.store.list<any>(T_SCREEN, O, { status: 'open' } as any)) {
      items.push({ title: `Privacy screening ${s.data.ref} waiting for review: ${s.data.title}`, severity: s.data.outcome === 'dpia_screening' ? 'high' : s.data.outcome === 'vendor_assessment' ? 'medium' : 'low', href: `/o/${O}/pbd/${s.id}`, module: 'pbd', due: daysFromNow(3, new Date(s.createdAt)) })
    }
    const assessments = ctx.store.list('vendors.assessment', O)
    for (const p of ctx.store.list<any>(T_PURCHASE, O)) {
      if (p.data.status === 'po_approved') continue
      const v = ctx.store.get<any>(p.data.vendorId)
      const c = purchaseChecklist(p, v, assessments)
      items.push({ title: c.ready ? `Purchase ${p.data.ref} ready for PO approval: ${p.data.title}` : `Purchase ${p.data.ref} blocked: ${p.data.title} — ${c.blockedBy === 'dpa' ? 'needs a DPA' : 'needs a vendor assessment'}`, severity: c.ready ? 'low' : 'high', href: `/o/${O}/pbd/procurement/${p.id}`, module: 'pbd' })
    }
    const openFindings = ctx.store.list<any>(T_FINDING, O, { status: 'open' } as any).length
    if (openFindings) items.push({ title: `${openFindings} code finding${openFindings === 1 ? '' : 's'} from CI to triage`, severity: 'low', href: `/o/${O}/pbd/integrations`, module: 'pbd' })
    return items
  },

  metrics: (ctx) => {
    const O = oid(ctx)
    const since = Date.now() - 90 * 86400000
    const all = ctx.store.list<any>(T_SCREEN, O)
    const recent = all.filter((s) => new Date(s.createdAt).getTime() >= since)
    const reviewed = all.filter((s) => s.data.status !== 'open').length
    return [
      { key: 'screenings_90d', label: 'Privacy screenings (90 days)', value: recent.length, good: 'up' },
      { key: 'screenings_reviewed', label: 'Screenings with a privacy decision', value: all.length ? Math.round((reviewed / all.length) * 100) : 0, unit: '%', good: 'up' },
    ]
  },

  seed(ctx) {
    const O = oid(ctx)
    if (O === 'org_nirvaya') seedNirvaya(ctx)
    else if (O === 'org_kaveri') seedKaveri(ctx)
  },
})

// ------------------------------------------------------------------ seeds
function seedHook(ctx: Ctx, name: string, kind: string, createdDays: number, lastUsedDays: number, deliveries: number) {
  const token = sha256(`${oid(ctx)}:${name}`).slice(0, 32)
  return ctx.store.create(T_HOOK, oid(ctx), { name, kind, token, tokenHash: sha256(token), tokenPreview: token.slice(-4), createdBy: ctx.actor, deliveries, lastUsedAt: daysAgo(lastUsedDays), revoked: false }, { at: daysAgo(createdDays) })
}

function seedAudit(ctx: Ctx, at: string, actor: string, action: string, recType: string, recId: string, summary: string) {
  ctx.store.create('audit', oid(ctx), { action, recType, recId, actor, summary }, { at, silent: true })
}

function seedNirvaya(ctx: Ctx) {
  const jira = seedHook(ctx, 'Jira Cloud — NV project', 'jira', 52, 2, 14)
  const gh = seedHook(ctx, 'GitHub — nirvaya/cycle-app (CI)', 'github', 38, 1, 9)

  // PBD-001 — no impact, closed by the rules.
  const s1 = createScreening(
    ctx,
    { source: 'jira', externalRef: 'NV-1377', externalUrl: 'https://nirvaya.atlassian.net/browse/NV-1377', title: 'Dark mode for the Cycle app', description: 'Adds a dark theme switch in Settings. No new fields, events or SDKs.', requestedByPersonId: 'per_divya', answers: { ...EMPTY_ANSWERS } },
    { at: daysAgo(34), quiet: true, webhookId: jira.id },
  )
  seedAudit(ctx, daysAgo(34), 'Jira Cloud — NV project (webhook)', 'create', T_SCREEN, s1.id, 'Created privacy screening "PBD-001 Dark mode for the Cycle app" from Jira NV-1377')

  // Keka add-on purchase (existing Tier 2 vendor with a signed DPA) — ready for PO approval.
  const keka = ctx.store.get<any>('ven_keka')
  if (keka) {
    if (!purchaseChecklist({ data: {} }, keka, ctx.store.list('vendors.assessment', ctx.org!.id)).items.find((i) => i.key === 'assessment')!.ok)
      ctx.store.update(keka.id, { assessmentStatus: 'reviewed', lastAssessedAt: daysAgo(120), assessedBy: 'Rhea Dsouza' }, { silent: true })
    const kTier = vendorTier({ dataCategories: ['identity', 'employment'], volume: 'lt_1k', countries: ['IN'], homeCountry: 'IN' }, ctx.catalog)
    const p2 = ctx.store.create<any>(
      T_PURCHASE,
      ctx.org!.id,
      { ref: `PR-${new Date().getFullYear()}-011`, title: 'Keka performance-review module', vendorId: keka.id, vendorName: keka.data.name, vendorIsNew: false, requestedByPersonId: 'per_sunita', departmentId: 'dep_people_ops', purpose: 'Run twice-yearly performance reviews in Keka instead of spreadsheets.', dataCategories: ['identity', 'employment'], children: false, volume: 'lt_1k', productionAccess: false, countries: ['IN'], amount: 240000, tier: kTier.tier, tierReasons: kTier.reasons, status: 'open', questionnaireSentAt: null, activityId: null },
      { at: daysAgo(12) },
    )
    const s4 = createScreening(
      ctx,
      { kind: 'procurement', source: 'procurement', externalRef: p2.data.ref, title: 'Purchase: Keka performance-review module', description: p2.data.purpose, requestedByPersonId: 'per_sunita', departmentId: 'dep_people_ops', answers: { newData: true, newPurpose: false, newVendor: false, aiDecisions: false, childrenSensitive: false }, details: { dataCategories: p2.data.dataCategories, vendorName: keka.data.name, vendorCountry: 'IN', volume: 'lt_1k', purpose: p2.data.purpose } },
      { at: daysAgo(12), quiet: true, vendorId: keka.id, skipActivity: true, procurementId: p2.id },
    )
    ctx.store.update(p2.id, { screeningId: s4.id, screeningRef: s4.data.ref }, { silent: true })
    for (const tid of s4.data.taskIds || []) ctx.store.update(tid, { status: 'done', completedAt: daysAgo(10), completedBy: 'Rhea Dsouza' }, { silent: true })
    ctx.store.update(s4.id, { status: 'approved', reviewerName: 'Rhea Dsouza', decidedAt: daysAgo(10), decisionNote: 'Existing Tier 2 vendor with a signed DPA. Same data as today; reviews stay in India.' }, { silent: true })
  }

  // PBD-002 — symptom photos: draft activity + DPIA screening request + code findings.
  const s2 = createScreening(
    ctx,
    {
      source: 'jira',
      externalRef: 'NV-1423',
      externalUrl: 'https://nirvaya.atlassian.net/browse/NV-1423',
      title: 'Symptom photo upload for clinic consultations',
      description: 'Users can attach photos of a symptom (for example a skin rash) when they share a cycle report with a partner clinic. The clinic opens the photo in the clinic portal.',
      requestedByPersonId: 'per_meera',
      answers: { newData: true, newPurpose: true, newVendor: false, aiDecisions: false, childrenSensitive: true },
      details: { dataCategories: ['images', 'health', 'reproductive_health'], purpose: 'Let partner clinics see symptom photos that users choose to share during a consultation.', systemIds: ['sys_clinic_portal'], children: false },
    },
    { at: daysAgo(6), quiet: true, webhookId: jira.id },
  )
  seedAudit(ctx, daysAgo(6), 'Jira Cloud — NV project (webhook)', 'create', T_SCREEN, s2.id, 'Created privacy screening "PBD-002 Symptom photo upload for clinic consultations" from Jira NV-1423')
  const fresh = ctx.store.get<any>(s2.id)!
  ctx.store.update(s2.id, { triage: { ...mockTriage(ctx, fresh), finalOutcome: 'dpia_screening', raised: false, lowered: false, status: 'proposed', origin: 'ai', at: daysAgo(6) } }, { silent: true })
  const f2 = [
    { kind: 'new_pii_field', detail: 'New field `symptom_photo_url` added to `ClinicShareRequest`', file: 'app/src/main/java/health/nirvaya/clinic/ClinicShareRequest.kt', line: 31 },
    { kind: 'new_sdk', detail: 'New dependency `com.pixelvision:image-labeler:2.1` — runs on-device only (no network calls found)', file: 'app/build.gradle', line: 57 },
    { kind: 'pii_in_logs', detail: 'Email address written to logs: `log.info("upload for ${user.email}")`', file: 'services/upload/upload_service.py', line: 88 },
  ]
  const found = addFindings(ctx, ctx.store.get<any>(s2.id)!, f2, { repo: 'nirvaya/cycle-app', pullRequest: 'nirvaya/cycle-app#312' }, daysAgo(4))
  ctx.store.update(found[1].id, { status: 'false_positive', triagedBy: 'Rhea Dsouza', triagedAt: daysAgo(3) }, { silent: true })
  ctx.store.update(gh.id, { lastUsedAt: daysAgo(1) }, { silent: true })

  // Purchase requests: ChatReach (blocked, new vendor, Tier 1) and Keka add-on (ready).
  const chat = ctx.store.create<any>(
    'vendor',
    ctx.org!.id,
    { name: 'ChatReach Messaging Pte Ltd', website: 'https://chatreach.demo', country: 'SG', services: 'WhatsApp Business campaigns and chat', role: 'processor', tier: '1', tierReasons: [], dpaStatus: 'none', status: 'onboarding', contactName: 'Mei Lin Tan', contactEmail: 'privacy@chatreach.demo', systemIds: [], source: 'pbd', questionnaireSentAt: daysAgo(3) },
    { at: daysAgo(4) },
  )
  const chatTier = vendorTier({ dataCategories: ['identity', 'contact', 'behavioural'], volume: 'gt_100k', countries: ['SG', 'US'], homeCountry: 'IN' }, ctx.catalog)
  ctx.store.update(chat.id, { tierReasons: chatTier.reasons }, { silent: true })
  const p1 = ctx.store.create<any>(
    T_PURCHASE,
    ctx.org!.id,
    { ref: `PR-${new Date().getFullYear()}-014`, title: 'WhatsApp campaign tool (ChatReach)', vendorId: chat.id, vendorName: chat.data.name, vendorIsNew: true, requestedByPersonId: 'per_tanvi', departmentId: 'dep_growth', purpose: 'Send cycle-tip campaigns and reminders to opted-in users on WhatsApp.', dataCategories: ['identity', 'contact', 'behavioural'], children: false, volume: 'gt_100k', productionAccess: false, countries: ['SG', 'US'], amount: 1450000, tier: chatTier.tier, tierReasons: chatTier.reasons, status: 'open', questionnaireSentAt: daysAgo(3), activityId: null },
    { at: daysAgo(4) },
  )
  const s3 = createScreening(
    ctx,
    { kind: 'procurement', source: 'procurement', externalRef: p1.data.ref, title: 'Purchase: WhatsApp campaign tool (ChatReach)', description: p1.data.purpose, requestedByPersonId: 'per_tanvi', departmentId: 'dep_growth', answers: { newData: true, newPurpose: false, newVendor: true, aiDecisions: false, childrenSensitive: false }, details: { dataCategories: p1.data.dataCategories, vendorName: chat.data.name, vendorCountry: 'SG', volume: 'gt_100k', purpose: p1.data.purpose } },
    { at: daysAgo(4), quiet: true, vendorId: chat.id, skipActivity: true, procurementId: p1.id },
  )
  ctx.store.update(p1.id, { screeningId: s3.id, screeningRef: s3.data.ref }, { silent: true })
  ctx.store.update(chat.id, { screeningId: s3.id }, { silent: true })
  const analyst = teamPerson(ctx, 'privacy_analyst')
  makeTask(ctx, { title: `Assess ChatReach Messaging Pte Ltd (Tier 1) before purchase ${p1.data.ref}`, detail: 'Purchase request "WhatsApp campaign tool (ChatReach)" is blocked until the vendor is assessed.', module: 'vendors', refType: 'vendor', refId: chat.id, assigneePersonId: analyst.personId, assigneeUserId: analyst.userId, dueAt: daysFromNow(6), priority: 'high' }, daysAgo(4))
  makeTask(ctx, { title: 'Sign a DPA with ChatReach Messaging Pte Ltd', detail: `Needed before the purchase order for ${p1.data.ref} can be approved.`, module: 'contracts', refType: 'vendor', refId: chat.id, assigneePersonId: analyst.personId, assigneeUserId: analyst.userId, dueAt: daysFromNow(10), priority: 'normal' }, daysAgo(4))
  ctx.store.create('link', ctx.org!.id, { token: sha256('nv-chatreach-questionnaire').slice(0, 24), kind: 'vendor', subjectType: 'vendor', subjectId: chat.id, personId: null, email: 'privacy@chatreach.demo', name: 'Mei Lin Tan', label: 'Privacy questionnaire for ChatReach Messaging Pte Ltd (Tier 1)', expiresAt: daysFromNow(18), revoked: false, verifiedAt: null }, { at: daysAgo(3), silent: true })
  seedAudit(ctx, daysAgo(3), ctx.actor, 'create', 'link', chat.id, 'Sent a private link to Mei Lin Tan: "Privacy questionnaire for ChatReach Messaging Pte Ltd (Tier 1)"')

}

function seedKaveri(ctx: Ctx) {
  const jira = seedHook(ctx, 'Jira — Kaveri digital health', 'jira', 30, 5, 4)
  createScreening(
    ctx,
    { source: 'jira', externalRef: 'KLH-208', externalUrl: 'https://kaveri.atlassian.net/browse/KLH-208', title: 'Sepsis score v2: add bedside vitals feed', description: 'Feed bedside monitor vitals every 5 minutes into the sepsis early-warning model.', requestedByPersonId: 'per_kv_sneha', answers: { newData: true, newPurpose: false, newVendor: false, aiDecisions: true, childrenSensitive: true }, details: { dataCategories: ['health'], systemIds: ['sys_kv_sepsis'] } },
    { at: daysAgo(5), quiet: true, webhookId: jira.id },
  )
}
