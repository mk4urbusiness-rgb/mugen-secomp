// Server module: ropa — the register of processing activities: questionnaire, workflow, evaluation (blockers),
// findings, versions, signatures, links for HODs / process owners / signers, AI proposals and reviews.
// Shared rules: web/modules/ropa/logic.ts. Reads flows (TIAs, outcomes) and dpia (decision, risks) helpers.
import { ApiError, daysAgo, daysFromNow, defineServerModule, nowIso } from '../core/module'
import type { Ctx, Rec } from '../core/module'
import { answersPatch, changedSince, contentOf, csvCell, progressOf, signatureState, STATUS_LABEL } from '../../web/modules/ropa/logic'
import type { Question } from '../../web/modules/ropa/logic'
import { countryName, OUTCOME_LABEL } from '../../web/modules/flows/engine'
import { assessOne, flowsOfActivity, tiaForFlow } from './flows'
import { activityRisks, dpiaState } from './dpia'

const VER = 'ropa.version'
const PROP = 'ropa.proposal'
const REVIEW = 'ropa.review'
const PRIVACY_LEADS = ['privacy_manager', 'firm_admin', 'consultant']

const oid = (ctx: Ctx) => ctx.org!.id
const qs = (ctx: Ctx) => ctx.catalog.ropaQuestions as Question[]
const refName = (a: any) => `${a.ref} ${a.name}`
const first = (name: string) => String(name || '').replace(/^(Dr|Mr|Mrs|Ms|Prof)\.?\s+/i, '').split(' ')[0]

function getAct(ctx: Ctx, id: string): Rec {
  const r = id ? ctx.store.get(id) : null
  if (!r || r.orgId !== oid(ctx) || r.type !== 'activity') throw new ApiError(404, 'Activity not found')
  return r
}
function person(ctx: Ctx, id: string | null | undefined): Rec | null {
  if (!id) return null
  const p = ctx.store.get(id)
  return p && p.type === 'person' ? p : null
}
function audit(ctx: Ctx, action: string, recId: string, summary: string, at?: string, recType = 'activity') {
  ctx.store.create('audit', oid(ctx), { action, recType, recId, actor: ctx.actor, summary }, { at, silent: true })
}
function addVersion(ctx: Ctx, act: Rec, kind: string, note: string, opts: { at?: string; by?: string } = {}) {
  return ctx.store.create(VER, oid(ctx), { activityId: act.id, version: act.data.version || 1, kind, note, by: opts.by || ctx.actor, status: act.data.status, snapshot: contentOf(act.data) }, { at: opts.at, silent: true })
}
function setStatus(ctx: Ctx, act: Rec, status: string, patch: any, summary: string) {
  const upd = ctx.store.update(act.id, { ...patch, status }, { silent: true })
  audit(ctx, status === 'signed' ? 'sign' : 'update', act.id, summary)
  return upd
}
function deptTree(ctx: Ctx, depId: string): string[] {
  const kids = ctx.store.list('department', oid(ctx), (d: any) => d.parentId === depId).map((d) => d.id)
  return [depId, ...kids]
}
function ownerLink(ctx: Ctx, actId: string): Rec | null {
  return ctx.store.find('link', oid(ctx), (d: any) => d.kind === 'process_owner' && d.subjectId === actId && !d.revoked)
}
function nextRef(ctx: Ctx): string {
  const acts = ctx.store.list('activity', oid(ctx))
  const pre = acts.map((a) => /^([A-Z]+)-\d+$/.exec(a.data.ref || '')?.[1]).find(Boolean) || (ctx.org!.data.slug || 'AC').slice(0, 2).toUpperCase()
  const max = acts.reduce((m, a) => Math.max(m, Number(/-(\d+)$/.exec(a.data.ref || '')?.[1] || 0)), 0)
  return `${pre}-${String(max + 1).padStart(2, '0')}`
}

// ------------------------------------------------------------------ evaluation (what stops approval)
export interface EvalItem {
  key: string
  text: string
  href?: string
  fix?: string
}

export function evaluateActivity(ctx: Ctx, act: Rec) {
  const a: any = act.data
  const base = `/o/${oid(ctx)}`
  const blockers: EvalItem[] = []
  const warnings: EvalItem[] = []
  const questions = qs(ctx)
  const prog = progressOf(a, questions)
  if (!a.roleConfirmed || a.recordType === 'unknown')
    blockers.push({ key: 'role', text: a.recordType === 'unknown' ? 'Nobody has confirmed whether we are controller or processor here. Until then the stricter controller rules apply.' : `The role (${String(a.recordType || 'controller').replace(/_/g, ' ')}) has not been confirmed by the privacy team.`, href: `${base}/ropa/${act.id}?tab=questionnaire`, fix: 'confirm_role' })
  const missing = [...prog.requiredMissing, ...prog.requiredUnknown]
  if (missing.length) {
    const labels = missing.map((k) => questions.find((q) => q.key === k)?.text.replace(/\?$/, '') || k)
    blockers.push({ key: 'answers', text: `${missing.length} required answer${missing.length > 1 ? 's are' : ' is'} missing: ${labels.join('; ')}.`, href: `${base}/ropa/${act.id}?tab=questionnaire` })
  }
  const ds = dpiaState(ctx, act)
  for (const p of ds.problems) blockers.push({ key: 'dpia', text: p, href: `${base}/dpia/${act.id}` })
  for (const w of ds.warnings) warnings.push({ key: 'dpia', text: w, href: `${base}/dpia/${act.id}` })
  const C = ctx.catalog.countries
  const flows = flowsOfActivity(ctx, act.id).map((f) => {
    const as = assessOne(ctx, f)
    const tia = tiaForFlow(ctx, f.id)
    return { id: f.id, title: `${f.data.sourceLabel} → ${f.data.destLabel}`, countries: `${countryName(C, f.data.sourceCountry)} → ${countryName(C, f.data.destCountry)}`, outcome: as.outcome, summary: as.summary, reason: as.regimes.find((r) => r.outcome === as.outcome)?.reasons[0] || '', tiaId: tia?.id || null, tiaStatus: tia?.data?.status || null }
  })
  for (const f of flows) {
    if (f.outcome === 'tia_required') blockers.push({ key: 'tia', text: `The transfer ${f.countries} (${f.title}) needs a transfer impact assessment with a written conclusion${f.tiaStatus === 'draft' ? ' — the draft has no conclusion yet' : ''}.`, href: f.tiaId ? `${base}/flows/tia/${f.tiaId}` : `${base}/flows/register` })
    if (f.outcome === 'restricted' || f.outcome === 'prohibited') blockers.push({ key: 'flow', text: `The transfer ${f.countries} (${f.title}) is ${OUTCOME_LABEL[f.outcome].toLowerCase()}: ${f.reason}`, href: `${base}/flows` })
  }
  if (!flows.length) warnings.push({ key: 'flows', text: 'No data flows are mapped yet. Use "Map this activity with AI" on the Data flows tab.', href: `${base}/ropa/${act.id}?tab=flows` })
  const risks = activityRisks(ctx, act.id)
  const proposed = risks.filter((r) => r.data.status === 'proposed')
  if (proposed.length) blockers.push({ key: 'risks', text: `${proposed.length} AI-suggested risk${proposed.length > 1 ? 's have' : ' has'} not been reviewed — accept or reject ${proposed.length > 1 ? 'each one' : 'it'}.`, href: `${base}/dpia/${act.id}?tab=risks` })
  for (const r of risks.filter((r) => r.data.status === 'open' && (r.data.score || 0) >= 15)) warnings.push({ key: 'risk', text: `High risk still open: "${r.data.title}" (score ${r.data.score}). Make sure its treatment is planned.`, href: `${base}/dpia/${act.id}?tab=risks` })
  const findings = ctx.store.list('finding', oid(ctx), (d: any) => d.entityId === act.id && d.status !== 'closed')
  for (const f of findings) blockers.push({ key: 'finding', text: `Audit finding ${f.data.status === 'responded' ? 'answered but not closed' : 'still open'}: ${f.data.title || String(f.data.text).slice(0, 90)} (raised by ${f.data.raisedBy}).`, href: `${base}/ropa/${act.id}?tab=findings` })
  if (a.retentionPeriod && !a.deletionMethod) warnings.push({ key: 'deletion', text: 'A retention period is set, but not how the data is deleted.', href: `${base}/ropa/${act.id}?tab=questionnaire` })
  const sig = signatureState(a)
  if (sig === 'signed_then_edited') warnings.push({ key: 'signature', text: `Changed after it was signed (${changedSince(a.signedSnapshot, a).join(', ')}). Send it for signing again.`, href: `${base}/ropa/${act.id}?tab=signature` })
  return {
    blockers,
    warnings,
    progress: prog,
    flows,
    dpia: ds.assessment ? { score: ds.assessment.data.score, decision: ds.assessment.data.decision, stale: ds.stale, processDone: ds.processDone, nextReviewAt: ds.assessment.data.nextReviewAt } : null,
    risks: { total: risks.length, proposed: proposed.length },
    signature: sig,
    canApprove: blockers.length === 0 && a.status === 'evaluation',
  }
}

// ------------------------------------------------------------------ AI fallbacks
function proposeFallback(ctx: Ctx): any[] {
  const O = oid(ctx)
  const acts = ctx.store.list('activity', O)
  const used = new Set(acts.flatMap((a) => a.data.systemIds || []))
  const out: any[] = []
  const deptOfPerson = (pid: string) => person(ctx, pid)?.data?.departmentId || null
  const CLUSTERS: Array<{ key: string; test: (s: any, text: string) => boolean; name: string; purpose: string; subjects: string[]; tier: string; confidence: number }> = [
    { key: 'hiring', test: (_s, t) => /hir|recruit|applicant|candidate|\bcvs?\b/i.test(t), name: 'Recruitment and hiring', purpose: 'Advertise roles, receive applications, interview and hire.', subjects: ['job_applicants'], tier: 'certain', confidence: 0.92 },
    { key: 'hr', test: (s) => (s.dataCategories || []).includes('employment'), name: 'Payroll, HR and leave management', purpose: 'Pay staff, manage leave and keep employment records.', subjects: ['employees'], tier: 'certain', confidence: 0.92 },
    { key: 'collab', test: (_s, t) => /slack|teams|workspace|microsoft 365|m365|gmail|outlook/i.test(t), name: 'Staff email, chat and documents', purpose: 'Let staff communicate and share documents; customer and partner messages pass through these tools.', subjects: ['employees', 'customers', 'vendor_contacts'], tier: 'likely', confidence: 0.74 },
    { key: 'finance', test: (s) => (s.dataCategories || []).includes('financial'), name: 'Accounting and payments to suppliers', purpose: 'Keep the books, pay vendor bills and reimburse staff expenses.', subjects: ['vendor_contacts', 'employees'], tier: 'likely', confidence: 0.72 },
    { key: 'booking', test: (_s, t) => /calendly|booking|schedul|appointment/i.test(t), name: 'Meeting booking with partners', purpose: 'Let partners and customers book calls with the team.', subjects: ['vendor_contacts', 'customers'], tier: 'likely', confidence: 0.66 },
  ]
  const groups = new Map<string, { c: any; systems: Rec[] }>()
  for (const s of ctx.store.list('system', O)) {
    if (used.has(s.id)) continue
    const sd: any = s.data
    const text = `${sd.name} ${sd.description || ''}`
    // A file share holding copies of data an existing activity already covers.
    const parent = acts.find((a) => (a.data.systemIds || []).some((id: string) => {
      const n = String(ctx.store.get(id)?.data?.name || '').split(' ')[0]
      return n.length > 3 && sd.kind === 'file_share' && text.toLowerCase().includes(n.toLowerCase())
    }))
    if (parent) {
      out.push({ key: `copy:${s.id}`, name: `Copies of ${parent.data.name.toLowerCase()} data on ${sd.name}`, purpose: sd.description || '', departmentId: parent.data.departmentId, processOwnerPersonId: parent.data.processOwnerPersonId || sd.ownerPersonId || null, systemIds: [s.id], vendorIds: [], dataCategories: sd.dataCategories || [], subjectCategories: parent.data.subjectCategories || [], tier: 'ask', confidence: 0.5, evidence: [`${sd.name} was found by discovery and holds ${(sd.dataCategories || []).map((c: string) => c.replace(/_/g, ' ')).join(', ')}.`, `Its contents come from a system that ${parent.data.ref} ${parent.data.name} already covers.`, `Worth asking: add it to ${parent.data.ref} instead of a new record, and set a retention period for the copies.`] })
      continue
    }
    const c = CLUSTERS.find((x) => x.test(sd, text))
    const key = c ? c.key : `sys:${s.id}`
    const g = groups.get(key) || { c: c || { key, name: `Records in ${sd.name}`, purpose: sd.description || '', subjects: [], tier: sd.source === 'discovery' ? 'ask' : 'likely', confidence: 0.55 }, systems: [] }
    g.systems.push(s)
    groups.set(key, g)
  }
  const names = new Set(acts.map((a) => String(a.data.name).toLowerCase()))
  for (const { c, systems } of groups.values()) {
    const first: any = systems[0].data
    const owner = person(ctx, first.ownerPersonId)
    const cats = Array.from(new Set(systems.flatMap((s) => s.data.dataCategories || [])))
    const name = names.has(c.name.toLowerCase()) ? `${c.name} (${first.name})` : c.name
    names.add(name.toLowerCase())
    out.push({
      key: c.key,
      name,
      purpose: c.purpose,
      departmentId: deptOfPerson(first.ownerPersonId),
      processOwnerPersonId: first.ownerPersonId || null,
      systemIds: systems.map((s) => s.id),
      vendorIds: Array.from(new Set(systems.map((s) => s.data.vendorId).filter(Boolean))),
      dataCategories: cats,
      subjectCategories: c.subjects,
      tier: c.tier,
      confidence: c.confidence,
      evidence: [
        ...systems.map((s) => `${s.data.name} is in the inventory (${String(s.data.kind || 'system').replace(/_/g, ' ')}${s.data.source && s.data.source !== 'manual' ? `, found by ${String(s.data.source).replace(/_/g, ' ')}` : ''}).`),
        `Together they hold ${cats.map((x) => x.replace(/_/g, ' ')).join(', ') || 'personal data'}${owner ? `; owner: ${owner.data.name}` : ''}.`,
        `No activity in the register lists ${systems.length > 1 ? 'these systems' : 'this system'} yet.`,
      ],
    })
  }
  const employees = ctx.store.count('person', O, { isEmployee: true } as any)
  const hasHiring = acts.some((a) => /recruit|hiring|applicant/i.test(`${a.data.name} ${a.data.purpose}`)) || out.some((p) => /recruit|hiring/i.test(p.name))
  if (employees > 5 && !hasHiring) {
    const hrDept = ctx.store.find('department', O, (d: any) => /people|hr/i.test(d.name) && !!d.parentId)
    out.push({ key: 'hiring', name: 'Recruitment and job applicants', purpose: 'Advertise roles, receive applications, interview and hire.', departmentId: hrDept?.id || null, processOwnerPersonId: hrDept?.data?.headPersonId || null, systemIds: [], vendorIds: [], dataCategories: ['identity', 'contact', 'employment', 'education'], subjectCategories: ['job_applicants'], tier: 'ask', confidence: 0.45, evidence: [`${employees} employees are on file, so people are being hired.`, 'No system for recruitment is in the inventory — CVs may arrive by email or a job board.', 'Worth asking the People team how hiring works.'] })
  }
  if (!acts.some((a) => /security|access log|logging/i.test(`${a.data.name} ${a.data.purpose}`))) {
    const sec = ctx.store.find('department', O, (d: any) => /security|platform|it\b/i.test(d.name))
    out.push({ key: 'logs', name: 'Security logging and access monitoring', purpose: 'Keep system and access logs to detect and investigate security incidents (CERT-In requires 180 days in India).', departmentId: sec?.id || null, processOwnerPersonId: sec?.data?.headPersonId || null, systemIds: [], vendorIds: [], dataCategories: ['system_logs', 'device', 'identity'], subjectCategories: ['employees', 'app_users'], tier: 'likely', confidence: 0.68, evidence: ['Every system in the inventory produces logs with user IDs and IP addresses.', 'CERT-In Directions require ICT logs to be kept in India for 180 days.', 'No activity in the register covers logging.'] })
  }
  return out
}

const KEYWORDS: Array<[RegExp, string]> = [
  [/\bname/i, 'identity'],
  [/e-?mail|phone|address|contact/i, 'contact'],
  [/health|symptom|medical|diagnos|medication/i, 'health'],
  [/period|cycle|fertil|pregnan|ovulat/i, 'reproductive_health'],
  [/location|gps/i, 'location'],
  [/device|ip address|install id|app version/i, 'device'],
  [/card number|card payment|\bcard\b/i, 'payment_card'],
  [/bank|salary|payment|invoice/i, 'financial'],
  [/aadhaar|\bpan\b|passport|national id/i, 'government_id'],
  [/chat|ticket|message|complain/i, 'communications'],
  [/photo|image|camera|cctv|video/i, 'images'],
  [/click|usage|event|screen view|behaviou?r/i, 'behavioural'],
  [/\blogs?\b/i, 'system_logs'],
  [/employ|staff|payroll/i, 'employment'],
]
const SUBJECTS: Array<[RegExp, string]> = [
  [/\busers?\b/i, 'app_users'],
  [/customer/i, 'customers'],
  [/patient/i, 'patients'],
  [/employee|staff/i, 'employees'],
  [/child|teen|minor|under[- ]?18/i, 'children'],
  [/clinic|doctor|clinician/i, 'clinicians'],
  [/visitor/i, 'website_visitors'],
]

function draftAnswersFallback(ctx: Ctx, act: Rec, text: string) {
  const t = String(text || '')
  const values: Record<string, any> = {}
  const notes: Record<string, string> = {}
  const sentences = t.split(/(?<=[.!?])\s+/).filter(Boolean)
  if (sentences.length) values.purpose = sentences[0].trim()
  values.description = t.trim()
  const cats = Array.from(new Set(KEYWORDS.filter(([r]) => r.test(t)).map(([, k]) => k)))
  if (cats.length) values.data_categories = cats
  const subj = Array.from(new Set(SUBJECTS.filter(([r]) => r.test(t)).map(([, k]) => k)))
  if (subj.length) values.subject_categories = subj
  values.special_categories = cats.some((c) => ['health', 'reproductive_health'].includes(c))
  values.children = subj.includes('children')
  const src: string[] = []
  if (/they (tell|send|write|enter|type)|fill|submit|ask us|email us|contact us/i.test(t)) src.push('directly_from_subject')
  if (/sdk|automatic|device/i.test(t)) src.push('devices')
  if (src.length) values.sources = src
  const countries = ctx.catalog.countries.filter((c) => new RegExp(`\\b${c.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(t) || (c.code === 'US' && /\bUS\b|USA|United States/.test(t)))
  const home = ctx.org!.data.country || 'IN'
  const abroad = countries.filter((c) => c.code !== home)
  if (abroad.length) {
    values.cross_border = true
    values.destination_countries = abroad.map((c) => c.code)
    notes.destination_countries = `Found in your text: ${abroad.map((c) => c.name).join(', ')}.`
  }
  const vendorHit = ctx.store.list('vendor', oid(ctx)).filter((v) => t.toLowerCase().includes(String(v.data.name).split(' ')[0].toLowerCase()))
  if (vendorHit.length) {
    values.recipient_categories = ['processors']
    values.processors_note = vendorHit.map((v) => `${v.data.name} (${v.data.country})`).join(', ')
  }
  const ret = /(\d+\s*(days?|weeks?|months?|years?))/i.exec(t)
  if (ret) values.retention_period = `Kept for ${ret[1]}`
  const blank: string[] = []
  for (const q of qs(ctx)) {
    if (q.key in values) continue
    if (q.required || ['lawful_basis_gdpr', 'lawful_basis_dpdp', 'retention_trigger', 'deletion_method', 'volume_band'].includes(q.key)) {
      blank.push(q.key)
      notes[q.key] = 'Not in the description — left blank for the owner to answer.'
    }
  }
  return { values, notes, blank }
}

function reviewFallback(ctx: Ctx): string {
  const O = oid(ctx)
  const acts = ctx.store.list('activity', O).sort((a, b) => String(a.data.ref).localeCompare(String(b.data.ref)))
  const lines: string[] = [`## Register review — ${ctx.org!.data.name}`, '', `${acts.length} activities checked on ${nowIso().slice(0, 10)}.`, '']
  const issues: string[] = []
  for (const a of acts) {
    const ev = evaluateActivity(ctx, a)
    const d: any = a.data
    if (!d.retentionPeriod) issues.push(`**${refName(d)}** has no retention period — ask ${person(ctx, d.processOwnerPersonId)?.data?.name || 'the owner'}.`)
    if (!d.roleConfirmed) issues.push(`**${refName(d)}**: the controller/processor role is not confirmed.`)
    if (ev.signature === 'signed_then_edited') issues.push(`**${refName(d)}** changed after it was signed — send it for signing again.`)
    if (ev.blockers.some((b) => b.key === 'finding')) issues.push(`**${refName(d)}**: an audit finding is open — the record may not match reality.`)
    if (!ev.flows.length) issues.push(`**${refName(d)}** has no data flows mapped.`)
  }
  const used = new Set(acts.flatMap((a) => a.data.systemIds || []))
  const orphans = ctx.store.list('system', O).filter((s) => !used.has(s.id))
  if (orphans.length) issues.push(`${orphans.length} system${orphans.length > 1 ? 's are' : ' is'} not covered by any activity: ${orphans.map((s) => s.data.name).join(', ')}. Try **Propose activities**.`)
  const unsigned = acts.filter((a) => a.data.status !== 'signed').length
  lines.push('### What to fix first', ...issues.slice(0, 9).map((i) => `- ${i}`), '', '### The register as a whole', `- ${acts.length - unsigned} of ${acts.length} records are signed.`, `- Exports of unsigned records are marked **DRAFT**.`, '', '_AI review — check each point before acting on it._')
  return lines.join('\n')
}

// ------------------------------------------------------------------ shared write paths (org users and link holders)
function saveAnswersImpl(ctx: Ctx, act: Rec, body: any, opts: { privacyTeam: boolean }) {
  const questions = qs(ctx)
  const values = body?.values || {}
  const unknown: string[] = Array.isArray(body?.unknown) ? body.unknown : act.data.unknownKeys || []
  const patch: any = answersPatch(act.data, questions, values, unknown)
  if ('record_type' in values && values.record_type !== act.data.recordType) {
    patch.roleConfirmed = opts.privacyTeam && values.record_type !== 'unknown'
    patch.roleHistory = [...(act.data.roleHistory || []), { at: nowIso(), from: act.data.recordType || null, to: values.record_type, by: ctx.actor, note: opts.privacyTeam ? 'Set by the privacy team' : 'Answered by the process owner' }]
  }
  if (unknown.includes('record_type')) {
    patch.recordType = 'unknown'
    patch.roleConfirmed = false
  }
  const upd = ctx.store.update(act.id, patch, { silent: true })
  const n = Object.keys(values).length
  audit(ctx, 'update', act.id, `Saved ${n} answer${n === 1 ? '' : 's'} on "${refName(act.data)}"${upd.data.status === 'signed' ? ' after it was signed' : ''}`)
  return upd
}

function signImpl(ctx: Ctx, act: Rec, statement: string) {
  if (act.data.status !== 'approved') throw new ApiError(409, act.data.status === 'signed' ? 'This record is already signed.' : 'Only an approved record can be signed.')
  const s = String(statement || '').trim()
  if (s.length < 20) throw new ApiError(400, 'Write a short statement of at least 20 characters, for example "I confirm this record is complete and accurate."')
  const content = contentOf(act.data)
  const hash = ctx.hash(content)
  const upd = setStatus(ctx, act, 'signed', { signedAt: nowIso(), signedBy: ctx.actor, signedHash: hash, signedSnapshot: content, signStatement: s }, `Signed "${refName(act.data)}" (version ${act.data.version || 1})`)
  addVersion(ctx, upd, 'signed', `Signed by ${ctx.actor}: “${s}” · fingerprint ${hash.slice(0, 12)}…`)
  for (const t of ctx.store.list('task', oid(ctx), (d: any) => d.refId === act.id && d.status === 'open' && /sign/i.test(d.title))) ctx.store.update(t.id, { status: 'done', completedAt: nowIso(), completedBy: ctx.actor }, { silent: true })
  const pm = ctx.store.find('contact', oid(ctx), { kind: 'dpo' } as any)
  if (pm?.data?.email) ctx.mail(pm.data.email, `${ctx.org!.data.name}: ${refName(act.data)} is signed`, `${ctx.actor} signed **${refName(act.data)}**.\n\nStatement: “${s}”\n\nFingerprint: \`${hash}\`\n\n[Open the record](/o/${oid(ctx)}/ropa/${act.id})`, { kind: 'notice', link: `/o/${oid(ctx)}/ropa/${act.id}` })
  return upd
}

function respondImpl(ctx: Ctx, act: Rec, body: any) {
  const f = ctx.store.get(body.id)
  if (!f || f.type !== 'finding' || f.data.entityId !== act.id) throw new ApiError(404, 'Finding not found')
  const response = String(body.response || '').trim()
  if (response.length < 10) throw new ApiError(400, 'Write a reply of at least 10 characters.')
  const upd = ctx.store.update(f.id, { status: 'responded', response, respondedBy: ctx.actor, respondedAt: nowIso() }, { silent: true })
  audit(ctx, 'update', f.id, `Replied to the audit finding on "${refName(act.data)}"`, undefined, 'finding')
  return upd
}

function linkActivity(ctx: Ctx, body?: any): Rec {
  const l: any = ctx.link!.data
  if (l.subjectType === 'activity') return getAct(ctx, l.subjectId)
  if (l.subjectType === 'department' && body?.activityId) {
    const act = getAct(ctx, body.activityId)
    if (!deptTree(ctx, l.subjectId).includes(act.data.departmentId)) throw new ApiError(403, 'This record is not in your department.')
    return act
  }
  throw new ApiError(400, 'This link does not open a record.')
}

function summaryOf(ctx: Ctx, act: Rec) {
  const a: any = act.data
  const C = ctx.catalog
  const ev = evaluateActivity(ctx, act)
  return {
    activity: act,
    department: ctx.store.get(a.departmentId)?.data?.name || '',
    owner: person(ctx, a.processOwnerPersonId)?.data?.name || '',
    signer: person(ctx, a.signingAuthorityPersonId)?.data?.name || '',
    systems: (a.systemIds || []).map((id: string) => ctx.store.get(id)).filter(Boolean).map((s: any) => ({ id: s.id, name: s.data.name, where: s.data.region || countryName(C.countries, s.data.country) })),
    vendors: (a.vendorIds || []).map((id: string) => ctx.store.get(id)).filter(Boolean).map((v: any) => ({ id: v.id, name: v.data.name, role: v.data.role, country: countryName(C.countries, v.data.country) })),
    flows: ev.flows,
    dpia: ev.dpia,
    progress: ev.progress,
    signature: ev.signature,
    fingerprintPreview: ctx.hash(contentOf(a)),
  }
}

// ------------------------------------------------------------------ module
export default defineServerModule({
  id: 'ropa',
  actions: {
    register(ctx) {
      const items = ctx.store.list('activity', oid(ctx)).map((a) => {
        const ev = evaluateActivity(ctx, a)
        return { id: a.id, blockers: ev.blockers.length, warnings: ev.warnings.length, progress: { answered: ev.progress.answered, total: ev.progress.total }, signature: ev.signature, dpia: ev.dpia, flows: ev.flows.length }
      })
      return { items }
    },
    evaluate(ctx, body) {
      return evaluateActivity(ctx, getAct(ctx, body.activityId))
    },
    summary(ctx, body) {
      return summaryOf(ctx, getAct(ctx, body.activityId))
    },
    createActivity(ctx, body) {
      const name = String(body.name || '').trim()
      if (!name) throw new ApiError(400, 'Give the activity a name.')
      const dep = body.departmentId ? ctx.store.get(body.departmentId) : null
      const rec = ctx.store.create(
        'activity',
        oid(ctx),
        { ref: nextRef(ctx), name, departmentId: body.departmentId || null, entityId: ctx.store.list('entity', oid(ctx))[0]?.id || null, recordType: 'controller', roleConfirmed: false, purpose: body.purpose || '', description: body.description || '', subjectCategories: [], dataCategories: [], sources: [], systemIds: body.systemIds || [], vendorIds: [], answers: {}, unknownKeys: [], inferredFields: [], status: 'draft', version: 1, processOwnerPersonId: body.processOwnerPersonId || null, signingAuthorityPersonId: dep?.data?.headPersonId || null, origin: 'human', signedAt: null, signedBy: null, signedHash: null },
        { actor: ctx.actor },
      )
      addVersion(ctx, rec, 'created', 'Added by hand')
      return rec
    },
    saveAnswers(ctx, body) {
      return saveAnswersImpl(ctx, getAct(ctx, body.activityId), body, { privacyTeam: true })
    },
    saveLinks(ctx, body) {
      const act = getAct(ctx, body.activityId)
      const patch: any = {}
      if (Array.isArray(body.systemIds)) patch.systemIds = body.systemIds
      if (Array.isArray(body.vendorIds)) patch.vendorIds = body.vendorIds
      return ctx.store.update(act.id, patch, { actor: ctx.actor })
    },
    updateFields(ctx, body) {
      const act = getAct(ctx, body.activityId)
      const allowed = ['departmentId', 'entityId', 'processOwnerPersonId', 'signingAuthorityPersonId', 'name']
      const patch: any = {}
      for (const k of allowed) if (k in (body.patch || {})) patch[k] = body.patch[k]
      return ctx.store.update(act.id, patch, { actor: ctx.actor })
    },
    confirmRole(ctx, body) {
      const act = getAct(ctx, body.activityId)
      const role = body.recordType || act.data.recordType
      if (!role || role === 'unknown') throw new ApiError(400, 'Choose controller, processor or joint controller.')
      const upd = ctx.store.update(act.id, { recordType: role, roleConfirmed: true, unknownKeys: (act.data.unknownKeys || []).filter((k: string) => k !== 'record_type'), roleHistory: [...(act.data.roleHistory || []), { at: nowIso(), from: act.data.recordType || null, to: role, by: ctx.actor, note: body.note || 'Confirmed by the privacy team' }] }, { silent: true })
      audit(ctx, 'update', act.id, `Confirmed the role of "${refName(act.data)}" as ${String(role).replace(/_/g, ' ')}`)
      return upd
    },
    assignOwner(ctx, body) {
      const act = getAct(ctx, body.activityId)
      const p = person(ctx, body.personId || act.data.processOwnerPersonId)
      if (!p) throw new ApiError(400, 'Choose the process owner.')
      if (!p.data.email) throw new ApiError(400, `${p.data.name} has no email address.`)
      const dueAt = body.dueAt ? new Date(body.dueAt).toISOString() : daysFromNow(10)
      const { url } = ctx.createLink({ kind: 'process_owner', subjectType: 'activity', subjectId: act.id, personId: p.id, email: p.data.email, name: p.data.name, label: `Fill in the record "${refName(act.data)}"`, days: 30 })
      const status = act.data.status === 'draft' ? 'assigned' : act.data.status
      const upd = setStatus(ctx, act, status, { processOwnerPersonId: p.id, ownerDueAt: dueAt, ownerLinkUrl: url, assignedAt: nowIso() }, `Assigned "${refName(act.data)}" to ${p.data.name} (private link sent, due ${dueAt.slice(0, 10)})`)
      addVersion(ctx, upd, 'assigned', `Assigned to ${p.data.name}, due ${dueAt.slice(0, 10)}`)
      ctx.task({ title: `Fill in the record ${refName(act.data)}`, detail: 'Use your private link to answer the questions.', module: 'ropa', refType: 'activity', refId: act.id, assigneePersonId: p.id, dueAt, priority: 'normal' })
      return { url, activity: upd }
    },
    startFlowMapping(ctx, body) {
      const act = getAct(ctx, body.activityId)
      if (act.data.status !== 'submitted') throw new ApiError(409, 'Flow mapping starts once the owner has submitted the record.')
      return setStatus(ctx, act, 'flow_mapping', { flowMappingAt: nowIso(), flowMappingBy: ctx.actor }, `Started flow mapping for "${refName(act.data)}"`)
    },
    mappingDone(ctx, body) {
      const act = getAct(ctx, body.activityId)
      if (act.data.status !== 'flow_mapping') throw new ApiError(409, 'The record is not in flow mapping.')
      const upd = setStatus(ctx, act, 'evaluation', { evaluationAt: nowIso() }, `Finished flow mapping for "${refName(act.data)}" — now in evaluation`)
      addVersion(ctx, upd, 'evaluation', `Mapping done: ${flowsOfActivity(ctx, act.id).length} flows`)
      return { activity: upd, evaluation: evaluateActivity(ctx, upd) }
    },
    sendBack(ctx, body) {
      const act = getAct(ctx, body.activityId)
      const note = String(body.note || '').trim()
      if (note.length < 10) throw new ApiError(400, 'Write a note for the owner (at least 10 characters) — they will see it on their page.')
      if (!['submitted', 'flow_mapping', 'evaluation', 'approved'].includes(act.data.status)) throw new ApiError(409, 'Only a submitted record can be sent back.')
      const sendBack = { note, by: ctx.actor, at: nowIso() }
      const upd = setStatus(ctx, act, 'needs_update', { sendBack, sendBacks: [...(act.data.sendBacks || []), sendBack] }, `Sent "${refName(act.data)}" back to the owner: ${note}`)
      addVersion(ctx, upd, 'sent_back', note)
      const p = person(ctx, act.data.processOwnerPersonId)
      if (p?.data?.email) {
        const l = ownerLink(ctx, act.id)
        const url = l ? `/l/${l.data.token}` : ctx.createLink({ kind: 'process_owner', subjectType: 'activity', subjectId: act.id, personId: p.id, email: p.data.email, name: p.data.name, label: `Update the record "${refName(act.data)}"`, days: 30 }).url
        if (l) ctx.mail(p.data.email, `${ctx.org!.data.name}: please update ${refName(act.data)}`, `Hi ${first(p.data.name)},\n\n${ctx.actor} sent the record **${refName(act.data)}** back with this note:\n\n> ${note}\n\n[Open your private link](${url})`, { kind: 'link:process_owner', link: url })
      }
      return upd
    },
    approve(ctx, body) {
      const act = getAct(ctx, body.activityId)
      if (!PRIVACY_LEADS.includes(ctx.role)) throw new ApiError(403, 'Only the privacy manager can approve a record.')
      if (act.data.status !== 'evaluation') throw new ApiError(409, 'A record is approved at the end of evaluation.')
      const ev = evaluateActivity(ctx, act)
      if (ev.blockers.length) throw new ApiError(409, `Approval is blocked by ${ev.blockers.length} item${ev.blockers.length > 1 ? 's' : ''}: ${ev.blockers.map((b) => b.text).join(' · ')}`)
      const upd = setStatus(ctx, act, 'approved', { approvedAt: nowIso(), approvedBy: ctx.actor, approvalComment: body.comment || '', sendBack: null }, `Approved "${refName(act.data)}"${body.comment ? `: ${body.comment}` : ''}`)
      addVersion(ctx, upd, 'approved', body.comment || 'Approved')
      return upd
    },
    sendToSigner(ctx, body) {
      const act = getAct(ctx, body.activityId)
      if (act.data.status !== 'approved') throw new ApiError(409, 'Approve the record before sending it for signature.')
      const p = person(ctx, body.personId || act.data.signingAuthorityPersonId)
      if (!p?.data?.email) throw new ApiError(400, 'Choose a signing authority with an email address.')
      const { url } = ctx.createLink({ kind: 'signer', subjectType: 'activity', subjectId: act.id, personId: p.id, email: p.data.email, name: p.data.name, label: `Sign the record "${refName(act.data)}"`, days: 14 })
      const upd = ctx.store.update(act.id, { signingAuthorityPersonId: p.id, signerLinkUrl: url, signerLinkSentAt: nowIso() }, { silent: true })
      audit(ctx, 'update', act.id, `Sent "${refName(act.data)}" to ${p.data.name} for signature`)
      return { url, activity: upd }
    },
    sign(ctx, body) {
      const act = getAct(ctx, body.activityId)
      const signer = person(ctx, act.data.signingAuthorityPersonId)
      if (!signer || !ctx.user || signer.data.userId !== ctx.user.id) throw new ApiError(403, `Only the signing authority${signer ? ` (${signer.data.name})` : ''} can sign. Send them the signing link instead.`)
      return signImpl(ctx, act, body.statement)
    },
    resign(ctx, body) {
      const act = getAct(ctx, body.activityId)
      if (signatureState(act.data) !== 'signed_then_edited') throw new ApiError(409, 'Only a record that changed after signing needs signing again.')
      const changes = changedSince(act.data.signedSnapshot, act.data)
      const p = person(ctx, act.data.signingAuthorityPersonId)
      if (!p?.data?.email) throw new ApiError(400, 'The record has no signing authority with an email address.')
      const prev = { signedAt: act.data.signedAt, signedBy: act.data.signedBy, signedHash: act.data.signedHash }
      const upd = setStatus(ctx, act, 'approved', { previousSignature: prev, signedAt: null, signedBy: null, signedHash: null, signedSnapshot: null, version: (act.data.version || 1) + 1, approvedAt: nowIso(), approvedBy: ctx.actor, approvalComment: `Changed after signing: ${changes.join(', ')}` }, `Sent "${refName(act.data)}" for signing again (changed after signing: ${changes.join(', ')})`)
      addVersion(ctx, upd, 'approved', `Re-approved after changes to ${changes.join(', ')}`)
      const { url } = ctx.createLink({ kind: 'signer', subjectType: 'activity', subjectId: act.id, personId: p.id, email: p.data.email, name: p.data.name, label: `Sign the updated record "${refName(act.data)}"`, days: 14 })
      ctx.store.update(act.id, { signerLinkUrl: url, signerLinkSentAt: nowIso() }, { silent: true })
      return { url }
    },
    reopen(ctx, body) {
      const act = getAct(ctx, body.activityId)
      if (!['approved', 'signed'].includes(act.data.status)) throw new ApiError(409, 'Only an approved or signed record can be reopened.')
      const reason = String(body.reason || '').trim()
      if (reason.length < 10) throw new ApiError(400, 'Say why the record is reopened (at least 10 characters).')
      const prev = act.data.status === 'signed' ? { signedAt: act.data.signedAt, signedBy: act.data.signedBy, signedHash: act.data.signedHash } : null
      const sendBack = { note: reason, by: ctx.actor, at: nowIso() }
      const upd = setStatus(ctx, act, 'needs_update', { previousSignature: prev, signedAt: null, signedBy: null, signedHash: null, signedSnapshot: null, sendBack, sendBacks: [...(act.data.sendBacks || []), sendBack], version: (act.data.version || 1) + 1 }, `Reopened "${refName(act.data)}": ${reason}`)
      addVersion(ctx, upd, 'reopened', reason)
      return upd
    },
    raiseFinding(ctx, body) {
      const act = getAct(ctx, body.activityId)
      const text = String(body.text || '').trim()
      if (text.length < 10) throw new ApiError(400, 'Describe what you found (at least 10 characters).')
      const f = ctx.store.create('finding', oid(ctx), { title: body.title || text.slice(0, 70), entityType: 'activity', entityId: act.id, severity: body.severity || 'medium', text, status: 'open', raisedBy: ctx.actor, raisedByUserId: ctx.user?.id || null, response: '', dueAt: daysFromNow(10) }, { silent: true })
      audit(ctx, 'create', f.id, `Raised a ${body.severity || 'medium'} finding on "${refName(act.data)}": ${f.data.title}`, undefined, 'finding')
      const p = person(ctx, act.data.processOwnerPersonId)
      const l = ownerLink(ctx, act.id)
      if (p?.data?.email && l) ctx.mail(p.data.email, `${ctx.org!.data.name}: an audit finding on ${refName(act.data)}`, `Hi ${first(p.data.name)},\n\n${ctx.actor} raised a finding on **${refName(act.data)}**:\n\n> ${text}\n\nPlease reply through your private link.\n\n[Open your private link](/l/${l.data.token})`, { kind: 'link:process_owner', link: `/l/${l.data.token}` })
      return f
    },
    respondFinding(ctx, body) {
      const f = ctx.store.get(body.id)
      if (!f || f.orgId !== oid(ctx)) throw new ApiError(404, 'Finding not found')
      return respondImpl(ctx, getAct(ctx, f.data.entityId), body)
    },
    closeFinding(ctx, body) {
      const f = ctx.store.get(body.id)
      if (!f || f.orgId !== oid(ctx) || f.type !== 'finding') throw new ApiError(404, 'Finding not found')
      if (!['auditor', ...PRIVACY_LEADS].includes(ctx.role)) throw new ApiError(403, 'Only the auditor or the privacy manager can close a finding.')
      const upd = ctx.store.update(f.id, { status: 'closed', closedBy: ctx.actor, closedAt: nowIso(), closeNote: body.note || '' }, { silent: true })
      audit(ctx, 'update', f.id, `Closed the finding "${f.data.title || 'audit finding'}"${body.note ? `: ${body.note}` : ''}`, undefined, 'finding')
      return upd
    },
    async proposeActivities(ctx) {
      const fallback = () => proposeFallback(ctx)
      const res: any = await ctx.ai.json({ task: 'ropa.proposeActivities', prompt: `Propose processing activities this organisation probably needs but has not recorded. Systems: ${JSON.stringify(ctx.store.list('system', oid(ctx)).map((s) => s.data))}. Existing: ${JSON.stringify(ctx.store.list('activity', oid(ctx)).map((a) => a.data.name))}. Return a JSON array of {key, name, purpose, tier ('certain'|'likely'|'ask'), evidence: string[], systemIds, dataCategories}.`, fallback })
      const list: any[] = Array.isArray(res) ? res : Array.isArray(res?.items) ? res.items : fallback()
      for (const p of ctx.store.list(PROP, oid(ctx), (d: any) => d.status === 'proposed')) ctx.store.remove(p.id, { silent: true })
      const created = list.filter((p) => p && p.name).map((p) => ctx.store.create(PROP, oid(ctx), { ...p, tier: ['certain', 'likely', 'ask'].includes(p.tier) ? p.tier : 'likely', status: 'proposed', origin: 'ai' }, { silent: true }))
      audit(ctx, 'create', oid(ctx), `AI proposed ${created.length} processing activities for review`, undefined, PROP)
      return { items: created }
    },
    createProposed(ctx, body) {
      const ids: string[] = Array.isArray(body.ids) ? body.ids : []
      if (!ids.length) throw new ApiError(400, 'Tick at least one proposal.')
      const out: Rec[] = []
      for (const id of ids) {
        const p = ctx.store.get(id)
        if (!p || p.orgId !== oid(ctx) || p.type !== PROP || p.data.status !== 'proposed') continue
        const d: any = p.data
        const dep = d.departmentId ? ctx.store.get(d.departmentId) : null
        const rec = ctx.store.create(
          'activity',
          oid(ctx),
          { ref: nextRef(ctx), name: d.name, departmentId: d.departmentId || null, entityId: ctx.store.list('entity', oid(ctx))[0]?.id || null, recordType: 'controller', roleConfirmed: false, purpose: d.purpose || '', description: (d.evidence || []).join(' '), subjectCategories: d.subjectCategories || [], dataCategories: d.dataCategories || [], sources: [], systemIds: d.systemIds || [], vendorIds: d.vendorIds || [], answers: {}, unknownKeys: [], inferredFields: ['purpose', 'dataCategories', 'subjectCategories'], status: 'draft', version: 1, processOwnerPersonId: d.processOwnerPersonId || null, signingAuthorityPersonId: dep?.data?.headPersonId || null, origin: 'ai', signedAt: null, signedBy: null, signedHash: null },
          { actor: ctx.actor },
        )
        addVersion(ctx, rec, 'created', `Created from an AI proposal (${d.tier === 'ask' ? 'worth asking about' : d.tier})`)
        ctx.store.update(p.id, { status: 'created', activityId: rec.id }, { silent: true })
        out.push(rec)
      }
      return { items: out }
    },
    dismissProposal(ctx, body) {
      const p = ctx.store.get(body.id)
      if (!p || p.orgId !== oid(ctx) || p.type !== PROP) throw new ApiError(404, 'Proposal not found')
      return ctx.store.update(p.id, { status: 'dismissed' }, { silent: true })
    },
    async draftAnswers(ctx, body) {
      const act = getAct(ctx, body.activityId)
      const text = String(body.description || '').trim()
      if (text.length < 20) throw new ApiError(400, 'Paste a description of at least a couple of sentences.')
      const fallback = () => draftAnswersFallback(ctx, act, text)
      const res: any = await ctx.ai.json({ task: 'ropa.draftAnswers', prompt: `From this description, draft answers to the ROPA questions. Leave anything not stated blank and say so in notes. Questions: ${JSON.stringify(qs(ctx).map((q) => ({ key: q.key, text: q.text, type: q.type, options: q.options?.map((o) => o.value) })))}. Description: ${text}. Return {values: {key: value}, notes: {key: string}, blank: string[]}.`, fallback })
      const out = res && res.values ? res : fallback()
      const keys = new Set(qs(ctx).map((q) => q.key))
      out.values = Object.fromEntries(Object.entries(out.values || {}).filter(([k]) => keys.has(k)))
      return out
    },
    exportCsv(ctx, body) {
      const C = ctx.catalog
      const acts = (body?.activityId ? [getAct(ctx, body.activityId)] : ctx.store.list('activity', oid(ctx))).sort((a, b) => String(a.data.ref).localeCompare(String(b.data.ref)))
      const lab = (list: any[], k: string) => list.find((x) => x.key === k)?.label || qs(ctx).flatMap((q) => q.options || []).find((o) => o.value === k)?.label || k
      const head = ['Ref', 'Activity', 'Status', 'Department', 'Role', 'Purpose', 'Lawful basis (GDPR)', 'Lawful basis (DPDP)', 'People', 'Data', 'Sensitive data', 'Children', 'Sources', 'Countries abroad', 'Retention', 'Deletion', 'Security measures', 'Systems', 'Vendors', 'Process owner', 'Signed by', 'Signed at', 'Fingerprint']
      const lines = [head.map(csvCell).join(',')]
      let unsigned = 0
      for (const a of acts) {
        const d: any = a.data
        const sig = signatureState(d)
        if (sig !== 'signed') unsigned++
        lines.push(
          [
            d.ref,
            d.name,
            sig === 'signed' ? 'SIGNED' : sig === 'signed_then_edited' ? 'DRAFT — changed after signing' : `DRAFT — ${STATUS_LABEL[d.status] || d.status}`,
            ctx.store.get(d.departmentId)?.data?.name || '',
            String(d.recordType || '').replace(/_/g, ' ') + (d.roleConfirmed ? '' : ' (not confirmed)'),
            d.purpose,
            lab(C.lawfulBases, d.lawfulBasisGdpr),
            lab(C.lawfulBases, d.lawfulBasisDpdp),
            (d.subjectCategories || []).map((k: string) => lab(C.subjectCategories, k)),
            (d.dataCategories || []).map((k: string) => lab(C.dataCategories, k)),
            d.specialCategories ? 'Yes' : 'No',
            d.children ? 'Yes' : 'No',
            (d.sources || []).map((s: string) => s.replace(/_/g, ' ')),
            (d.answers?.destination_countries || []).map((c: string) => countryName(C.countries, c)),
            d.retentionPeriod,
            d.deletionMethod,
            d.securityMeasures,
            (d.systemIds || []).map((id: string) => ctx.store.get(id)?.data?.name).filter(Boolean),
            (d.vendorIds || []).map((id: string) => ctx.store.get(id)?.data?.name).filter(Boolean),
            person(ctx, d.processOwnerPersonId)?.data?.name || '',
            d.signedBy || '',
            d.signedAt ? String(d.signedAt).slice(0, 10) : '',
            d.signedHash ? String(d.signedHash).slice(0, 16) : '',
          ]
            .map(csvCell)
            .join(','),
        )
      }
      const stem = body?.activityId ? `${ctx.org!.data.slug}-${String(acts[0].data.ref).toLowerCase()}` : `${ctx.org!.data.slug}-ropa`
      return { filename: `${stem}${unsigned ? '-DRAFT' : ''}-${nowIso().slice(0, 10)}.csv`, csv: lines.join('\n'), unsigned, total: acts.length }
    },
    async reviewRegister(ctx) {
      const text = await ctx.ai.text({ task: 'ropa.reviewRegister', prompt: `Review this register of processing activities for gaps and inconsistencies. ${JSON.stringify(ctx.store.list('activity', oid(ctx)).map((a) => a.data))}`, fallback: () => reviewFallback(ctx) })
      for (const r of ctx.store.list(REVIEW, oid(ctx), (d: any) => d.status === 'proposed')) ctx.store.update(r.id, { status: 'dismissed' }, { silent: true })
      return ctx.store.create(REVIEW, oid(ctx), { body: text, status: 'proposed', origin: 'ai', by: ctx.actor }, { silent: true })
    },
    dismissReview(ctx, body) {
      const r = ctx.store.get(body.id)
      if (!r || r.orgId !== oid(ctx) || r.type !== REVIEW) throw new ApiError(404, 'Review not found')
      return ctx.store.update(r.id, { status: body.accepted ? 'accepted' : 'dismissed' }, { silent: true })
    },
  },

  linkActions: {
    hodView(ctx) {
      const l: any = ctx.link!.data
      if (l.subjectType !== 'department') throw new ApiError(400, 'This is not a department link.')
      const dep = ctx.store.get(l.subjectId)
      const ids = deptTree(ctx, l.subjectId)
      const acts = ctx.store.list('activity', oid(ctx), (d: any) => ids.includes(d.departmentId)).sort((a, b) => String(a.data.ref).localeCompare(String(b.data.ref)))
      const questions = qs(ctx)
      return {
        department: dep ? { id: dep.id, name: dep.data.name } : null,
        activities: acts.map((a) => {
          const owner = person(ctx, a.data.processOwnerPersonId)
          const ol = ownerLink(ctx, a.id)
          const p = progressOf(a.data, questions)
          return { id: a.id, ref: a.data.ref, name: a.data.name, status: a.data.status, purpose: a.data.purpose, owner: owner ? { id: owner.id, name: owner.data.name, email: owner.data.email } : null, dueAt: a.data.ownerDueAt || null, linkUrl: ol ? `/l/${ol.data.token}` : null, progress: { answered: p.answered, total: p.total }, canSign: a.data.status === 'approved' && a.data.signingAuthorityPersonId === l.personId, signature: signatureState(a.data) }
        }),
        people: ctx.store
          .list('person', oid(ctx), (d: any) => ids.includes(d.departmentId))
          .map((p) => ({ id: p.id, name: p.data.name, email: p.data.email, title: p.data.title }))
          .sort((a, b) => a.name.localeCompare(b.name)),
      }
    },
    allocate(ctx, body) {
      const act = linkActivity(ctx, body)
      const email = String(body.email || '').trim().toLowerCase()
      const name = String(body.name || '').trim()
      if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new ApiError(400, 'Enter the process owner’s name and a valid email address.')
      if (!body.dueAt) throw new ApiError(400, 'Choose a due date.')
      let p = ctx.store.find('person', oid(ctx), (d: any) => String(d.email || '').toLowerCase() === email)
      if (!p) p = ctx.store.create('person', oid(ctx), { name, email, departmentId: act.data.departmentId, title: 'Process owner', isEmployee: true }, { actor: ctx.actor })
      const dueAt = new Date(body.dueAt).toISOString()
      const { url } = ctx.createLink({ kind: 'process_owner', subjectType: 'activity', subjectId: act.id, personId: p.id, email, name, label: `Fill in the record "${refName(act.data)}"`, days: 30 })
      const status = act.data.status === 'draft' ? 'assigned' : act.data.status
      const upd = setStatus(ctx, act, status, { processOwnerPersonId: p.id, ownerDueAt: dueAt, ownerLinkUrl: url, assignedAt: nowIso() }, `${ctx.actor} allocated "${refName(act.data)}" to ${name}, due ${dueAt.slice(0, 10)}`)
      addVersion(ctx, upd, 'assigned', `Allocated by ${ctx.actor} to ${name}, due ${dueAt.slice(0, 10)}`)
      return { url, activity: upd }
    },
    ownerOpened(ctx) {
      const act = linkActivity(ctx)
      if (act.data.status === 'assigned') return setStatus(ctx, act, 'in_progress', { openedAt: nowIso() }, `${ctx.actor} opened the private link for "${refName(act.data)}"`)
      return act
    },
    saveAnswers(ctx, body) {
      const act = linkActivity(ctx)
      if (['submitted', 'flow_mapping', 'evaluation', 'approved', 'signed'].includes(act.data.status)) throw new ApiError(409, 'This record has been submitted. The privacy team will send it back if anything needs changing.')
      return saveAnswersImpl(ctx, act, body, { privacyTeam: false })
    },
    submit(ctx) {
      const act = linkActivity(ctx)
      if (!['draft', 'assigned', 'in_progress', 'needs_update'].includes(act.data.status)) throw new ApiError(409, 'This record is already submitted.')
      const p = progressOf(act.data, qs(ctx))
      if (!p.complete) throw new ApiError(400, `Answer the required questions first (${p.requiredMissing.length} left).`)
      const wasBack = act.data.status === 'needs_update'
      const upd = setStatus(ctx, act, 'submitted', { submittedAt: nowIso(), submittedBy: ctx.actor, sendBack: act.data.sendBack ? { ...act.data.sendBack, resolvedAt: nowIso() } : null, version: wasBack ? (act.data.version || 1) + 1 : act.data.version || 1 }, `${ctx.actor} submitted "${refName(act.data)}" through the private link`)
      addVersion(ctx, upd, 'submitted', `${wasBack ? 'Resubmitted' : 'Submitted'} by ${ctx.actor} — ${p.answered} of ${p.total} answered`)
      for (const t of ctx.store.list('task', oid(ctx), (d: any) => d.refId === act.id && d.status === 'open' && d.assigneePersonId === ctx.link!.data.personId)) ctx.store.update(t.id, { status: 'done', completedAt: nowIso(), completedBy: ctx.actor }, { silent: true })
      ctx.task({ title: `Review the record ${refName(act.data)}`, detail: `${ctx.actor} submitted it. Check the answers, then start flow mapping.`, module: 'ropa', refType: 'activity', refId: act.id, priority: 'high', dueAt: daysFromNow(3) })
      return upd
    },
    respondFinding(ctx, body) {
      return respondImpl(ctx, linkActivity(ctx, body), body)
    },
    summary(ctx, body) {
      return summaryOf(ctx, linkActivity(ctx, body))
    },
    sign(ctx, body) {
      const act = linkActivity(ctx, body)
      const l: any = ctx.link!.data
      if (l.kind !== 'signer' && act.data.signingAuthorityPersonId !== l.personId) throw new ApiError(403, 'You are not the signing authority for this record.')
      return signImpl(ctx, act, body.statement)
    },
  },

  gates(ctx) {
    const acts = ctx.store.list('activity', oid(ctx))
    const signed = acts.filter((a) => a.data.status === 'signed')
    const edited = signed.filter((a) => signatureState(a.data) === 'signed_then_edited')
    const href = `/o/${oid(ctx)}/ropa`
    return [
      { phase: 2, label: 'Every processing activity is signed', ok: acts.length > 0 && signed.length === acts.length, detail: `${signed.length} of ${acts.length} signed`, href, module: 'ropa' },
      { phase: 2, label: 'No signed record was changed after signing', ok: edited.length === 0, detail: edited.length ? `${edited.map((a) => a.data.ref).join(', ')} changed after signing` : 'All signatures match', href, module: 'ropa' },
      { phase: 2, label: 'Every activity has a process owner', ok: acts.every((a) => !!a.data.processOwnerPersonId), detail: `${acts.filter((a) => a.data.processOwnerPersonId).length} of ${acts.length} have one`, href, module: 'ropa' },
    ]
  },

  workItems(ctx) {
    const O = oid(ctx)
    const items: any[] = []
    for (const a of ctx.store.list('activity', O)) {
      const d: any = a.data
      const href = `/o/${O}/ropa/${a.id}`
      const ref = refName(d)
      if (d.status === 'submitted') items.push({ title: `Review the submitted record ${ref}`, severity: 'medium', href, module: 'ropa' })
      if (d.status === 'evaluation') {
        const ev = evaluateActivity(ctx, a)
        items.push({ title: ev.blockers.length ? `${ref}: ${ev.blockers.length} item${ev.blockers.length > 1 ? 's' : ''} block approval` : `Ready to approve: ${ref}`, severity: ev.blockers.length ? 'medium' : 'low', href: `${href}?tab=evaluation`, module: 'ropa' })
      }
      if (d.status === 'approved') items.push({ title: `Waiting for signature: ${ref} (${person(ctx, d.signingAuthorityPersonId)?.data?.name || 'signing authority'})`, severity: 'medium', href: `${href}?tab=signature`, module: 'ropa' })
      if (d.status === 'needs_update') items.push({ title: `Sent back, waiting for the owner: ${ref}`, severity: 'low', href, module: 'ropa' })
      if (['assigned', 'in_progress'].includes(d.status) && d.ownerDueAt && new Date(d.ownerDueAt).getTime() < Date.now()) items.push({ title: `Overdue questionnaire: ${ref} (${person(ctx, d.processOwnerPersonId)?.data?.name || 'owner'})`, due: d.ownerDueAt, severity: 'high', href, module: 'ropa' })
      if (signatureState(d) === 'signed_then_edited') items.push({ title: `${ref} changed after it was signed — get it signed again`, severity: 'high', href: `${href}?tab=signature`, module: 'ropa' })
    }
    return items
  },

  metrics(ctx) {
    const acts = ctx.store.list('activity', oid(ctx))
    const signed = acts.filter((a) => signatureState(a.data) === 'signed').length
    return [
      { key: 'activities', label: 'Processing activities', value: acts.length },
      { key: 'activities_signed_pct', label: 'Activities signed', value: acts.length ? Math.round((signed / acts.length) * 100) : 0, unit: '%', good: 'up' },
      { key: 'activities_awaiting_approval', label: 'Records in evaluation', value: acts.filter((a) => a.data.status === 'evaluation').length },
    ]
  },

  seed(ctx) {
    const O = oid(ctx)
    const S = ctx.store
    const v = (actId: string, kind: string, note: string, days: number, by: string, version = 1) => {
      const a = S.get(actId)
      if (!a) return
      S.create(VER, O, { activityId: actId, version, kind, note, by, status: a.data.status, snapshot: contentOf(a.data) }, { at: daysAgo(days), silent: true })
    }
    const sealSignature = (actId: string) => {
      const a = S.get(actId)
      if (!a || a.data.status !== 'signed') return
      const content = contentOf(a.data)
      S.update(actId, { signedSnapshot: content, signedHash: ctx.hash(content), signStatement: a.data.signStatement || 'I confirm this record is complete and accurate.' }, { silent: true })
    }
    if (O === 'org_nirvaya') {
      v('act_nv01', 'created', 'Added from the onboarding proposals', 66, 'Rhea Dsouza')
      v('act_nv01', 'submitted', 'Submitted by Meera Kulkarni — 31 of 33 answered', 62, 'Meera Kulkarni')
      v('act_nv01', 'sent_back', 'Retention says "as long as needed". Please give a period and how deletion works.', 58, 'Ananya Iyer')
      v('act_nv01', 'submitted', 'Resubmitted by Meera Kulkarni — 33 of 33 answered', 55, 'Meera Kulkarni', 2)
      v('act_nv01', 'approved', 'Approved after the Frankfurt → Pune TIA was concluded', 14, 'Ananya Iyer', 2)
      v('act_nv01', 'signed', 'Signed by Vikram Sethi: “I confirm this record reflects how cycle tracking works today.”', 12, 'Vikram Sethi', 2)
      S.update('act_nv01', { signStatement: 'I confirm this record reflects how cycle tracking works today.', approvedAt: daysAgo(14), approvedBy: 'Ananya Iyer', sendBacks: [{ note: 'Retention says "as long as needed". Please give a period and how deletion works.', by: 'Ananya Iyer', at: daysAgo(58), resolvedAt: daysAgo(55) }] }, { silent: true })
      sealSignature('act_nv01')
      // Two days ago Meera added a new internal recipient — after Vikram signed. The fingerprint no longer matches.
      const nv01 = S.get('act_nv01')!
      S.update('act_nv01', { answers: { ...nv01.data.answers, internal_recipients: 'Cycle App team; Platform & Security (pseudonymised support console only); Data Science (pseudonymised cycle statistics for Insights)' } }, { at: daysAgo(2), silent: true })
      S.create('audit', O, { action: 'update', recType: 'activity', recId: 'act_nv01', actor: 'Meera Kulkarni', summary: 'Changed "Internal recipients" on "NV-01 Cycle tracking" after it was signed (added Data Science)' }, { at: daysAgo(2), silent: true })

      v('act_nv02', 'created', 'Added from the onboarding proposals', 66, 'Rhea Dsouza')
      v('act_nv02', 'assigned', 'Allocated by Arjun Deshpande to Sahil Mehra', 20, 'Arjun Deshpande')
      v('act_nv02', 'submitted', 'Submitted by Sahil Mehra — 30 of 33 answered', 10, 'Sahil Mehra')
      v('act_nv02', 'flow_mapping', 'Rhea started flow mapping; AI proposed 3 flows', 6, 'Rhea Dsouza')
      S.update('act_nv02', { submittedAt: daysAgo(10), submittedBy: 'Sahil Mehra', flowMappingAt: daysAgo(6), flowMappingBy: 'Rhea Dsouza', ownerDueAt: daysAgo(12) }, { silent: true })
      const log = (id: string, days: number, hours: number, actor: string, action: string, summary: string) => S.create('audit', O, { action, recType: 'activity', recId: id, actor, summary }, { at: daysAgo(days + hours / 24), silent: true })
      log('act_nv02', 20, 2, 'Arjun Deshpande', 'update', 'Allocated "NV-02 In-app analytics" to Sahil Mehra through the HOD link (due in 8 days)')
      log('act_nv02', 18, 5, 'Sahil Mehra', 'update', 'Opened the private link for "NV-02 In-app analytics"')
      log('act_nv02', 10, 3, 'Sahil Mehra', 'update', 'Submitted "NV-02 In-app analytics" through the private link — 30 of 33 answered')
      log('act_nv02', 6, 4, 'Rhea Dsouza', 'update', 'Started flow mapping for "NV-02 In-app analytics"; AI proposed 3 flows, countries added by Rhea')
      log('act_nv05', 9, 2, 'Tanvi Kulkarni', 'update', 'Submitted "NV-05 India newsletter" through the private link')
      log('act_nv05', 5, 6, 'Rhea Dsouza', 'update', 'Finished flow mapping for "NV-05 India newsletter" — now in evaluation')
      log('act_nv06', 14, 1, 'Aditi Nair', 'update', 'Allocated "NV-06 Clinic report sharing" to Dr. Farah Siddiqui (private link sent)')
      log('act_nv06', 2, 3, 'Dr. Farah Siddiqui', 'update', 'Added "Doctors and healthcare professionals" to the people concerned on "NV-06 Clinic report sharing"')

      v('act_nv03', 'submitted', 'Submitted by Dr. Nandini Rao with the role marked "not sure"', 40, 'Dr. Nandini Rao')
      v('act_nv03', 'role', 'Role resolved: joint controller with Pune University Hospital', 20, 'Ananya Iyer')
      v('act_nv03', 'evaluation', 'Mapping done: 1 flow', 8, 'Rhea Dsouza')
      S.update('act_nv03', { submittedAt: daysAgo(40), evaluationAt: daysAgo(8) }, { silent: true })

      v('act_nv04', 'submitted', 'Submitted by Karan Bhatia — 33 of 33 answered', 1, 'Karan Bhatia')
      v('act_nv05', 'submitted', 'Submitted by Tanvi Kulkarni', 9, 'Tanvi Kulkarni')
      v('act_nv05', 'evaluation', 'Mapping done: 1 domestic flow', 5, 'Rhea Dsouza')
      v('act_nv05', 'approved', 'No DPIA needed; no blockers', 2, 'Ananya Iyer')
      S.update('act_nv05', { approvalComment: 'Clean record: domestic processing, consent records kept, no DPIA needed.' }, { silent: true })
      v('act_nv06', 'assigned', 'Allocated by Aditi Nair to Dr. Farah Siddiqui', 14, 'Aditi Nair')
      S.update('act_nv06', { ownerDueAt: daysFromNow(3), assignedAt: daysAgo(14), unknownKeys: ['frequency'] }, { silent: true })
      v('act_nv07', 'created', 'Added after discovery found the HelpHub support desk', 9, 'Rhea Dsouza')

      // A closed finding on NV-01 for the history, next to Imran's open one on NV-02 (base seed).
      S.create('finding', O, { title: 'Retention period was "as long as needed"', entityType: 'activity', entityId: 'act_nv01', severity: 'medium', text: 'The retention answer gave no period, so deletion could not be tested.', status: 'closed', raisedBy: 'Imran Qureshi', raisedByUserId: 'usr_imran', response: 'Now "while the account is active, then 30 days"; backups roll off after 35 days.', respondedBy: 'Meera Kulkarni', respondedAt: daysAgo(55), closedBy: 'Imran Qureshi', closedAt: daysAgo(50), closeNote: 'Deletion job tested on a staging account.' }, { id: 'fnd_nv01_retention', at: daysAgo(59), silent: true })

      // Private links (they appear in the demo mailbox): Sahil (NV-02 owner), Farah (NV-06 owner), Arjun (HOD, Growth & Analytics).
      const sahil = S.get('per_sahil')!
      const l1 = ctx.createLink({ kind: 'process_owner', subjectType: 'activity', subjectId: 'act_nv02', personId: sahil.id, email: sahil.data.email, name: sahil.data.name, label: 'Fill in the record "NV-02 In-app analytics"', days: 30 })
      S.update('act_nv02', { ownerLinkUrl: l1.url }, { silent: true })
      const farah = S.get('per_farah')!
      const l2 = ctx.createLink({ kind: 'process_owner', subjectType: 'activity', subjectId: 'act_nv06', personId: farah.id, email: farah.data.email, name: farah.data.name, label: 'Fill in the record "NV-06 Clinic report sharing"', days: 30 })
      S.update('act_nv06', { ownerLinkUrl: l2.url }, { silent: true })
      // A new, unassigned draft in Growth & Analytics, so Arjun's HOD link has something to allocate.
      const ref = nextRef(ctx)
      const referral = S.create('activity', O, { ref, name: 'Invite-a-friend referrals', departmentId: 'dep_growth', entityId: 'ent_nv_india', recordType: 'controller', roleConfirmed: false, purpose: 'Let users invite friends with a referral link and reward both when the friend signs up.', description: 'Planned for the next growth sprint. Users share a link themselves; the app does not read the phone’s contact list. The friend’s email or phone number is only stored if they sign up.', lawfulBasisGdpr: '', lawfulBasisDpdp: '', subjectCategories: ['app_users', 'prospects'], dataCategories: ['identity', 'contact', 'behavioural'], specialCategories: false, children: false, volumeBand: '10k_100k', sources: ['directly_from_subject', 'third_party'], automatedDecisions: false, profiling: false, retentionPeriod: '', retentionDays: null, retentionTrigger: '', deletionMethod: '', securityMeasures: '', status: 'draft', processOwnerPersonId: null, signingAuthorityPersonId: 'per_arjun', systemIds: [], vendorIds: [], answers: {}, unknownKeys: [], inferredFields: ['dataCategories'], version: 1, signedAt: null, signedBy: null, signedHash: null, origin: 'human' }, { id: 'act_nv_referrals', at: daysAgo(3), silent: true })
      S.create(VER, O, { activityId: referral.id, version: 1, kind: 'created', note: 'Added from the growth roadmap — waiting for Arjun to choose a process owner', by: 'Rhea Dsouza', status: 'draft', snapshot: contentOf(referral.data) }, { at: daysAgo(3), silent: true })
      S.create('audit', O, { action: 'create', recType: 'activity', recId: referral.id, actor: 'Rhea Dsouza', summary: `Added "${ref} Invite-a-friend referrals" for Growth & Analytics` }, { at: daysAgo(3), silent: true })
      const arjun = S.get('per_arjun')!
      ctx.createLink({ kind: 'hod', subjectType: 'department', subjectId: 'dep_growth', personId: arjun.id, email: arjun.data.email, name: arjun.data.name, label: 'Your department’s records: Growth & Analytics', days: 30 })
    }
    if (O === 'org_kaveri') {
      v('act_kv01', 'signed', 'Signed by Dr. Suresh Hegde (version 3)', 20, 'Dr. Suresh Hegde', 3)
      S.update('act_kv01', { signStatement: 'Reviewed with the medical records team; this is how registration works today.' }, { silent: true })
      sealSignature('act_kv01')
      v('act_kv02', 'evaluation', 'Mapping done; DPIA required (score 5)', 12, 'Dr. Lakshmi Rao')
      v('act_kv03', 'flow_mapping', 'Flow mapping started', 6, 'Dr. Lakshmi Rao')
      v('act_kv04', 'approved', 'Approved — Kaveri acts as processor for Helixa Pharma', 9, 'Dr. Lakshmi Rao')
      v('act_kv05', 'submitted', 'Submitted by Naveen Prasad', 2, 'Naveen Prasad')
    }
    if (O === 'org_peridot') {
      v('act_pc01', 'assigned', 'Assigned to the underwriting lead', 20, 'Neha Sharma')
      S.update('act_pc03', { ownerDueAt: daysAgo(2) }, { silent: true })
    }
  },
})
