// Server module: governance — RACI, steering committee, appointments, risk method + org-wide risk register, roadmap.
// Record types:
//   governance.raci         one per privacy task row { key, title, cells {deptId|'leadership': 'R'|'A'|'C'|'I'|''}, state, origin }
//   governance.committee    one per org { name, charterMd, charterStatus, cadence, members [{personId, role}], chairPersonId }
//   governance.meeting      { title, scheduledFor, status, agenda [], minutesMd, decisions [], actions [], summaryMd }
//   governance.appointment  one per kind { kind, required, why, basis[], status, personId, name, email, phone, startDate, contactId, conflictCheck }
//   governance.risk_method  one per org { likelihoodLabels, impactLabels, bands, appetite, escalation, statementMd, status }
//   governance.roadmap      { title, sourceType, sourceId, href, ownerPersonId, effort, dueAt, deadlineKey, priority, status, quarter, origin }
//   governance.summary      AI summaries { kind: 'roadmap', body, status }
// The org-wide risk register works on the shared `risk` records.
import { ApiError, defineServerModule, nowIso } from '../core/module'
import type { Ctx, Rec, WorkItem } from '../core/module'
import { afterRecompute, effectiveStatus, frameworksInScope, IN_SCOPE, readAnswers, resultsOf } from './onboarding'

export const T_RACI = 'governance.raci'
export const T_COMM = 'governance.committee'
export const T_MEET = 'governance.meeting'
export const T_APPT = 'governance.appointment'
export const T_METHOD = 'governance.risk_method'
export const T_ROAD = 'governance.roadmap'
export const T_SUM = 'governance.summary'

const DAY = 86400000
const iso = (ms: number) => new Date(ms).toISOString()
const ago = (d: number, h = 0) => iso(Date.now() - d * DAY - h * 3600000)
const ahead = (d: number, h = 0) => iso(Date.now() + d * DAY + h * 3600000)
const fmtDay = (d: string | number | Date) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
const firstName = (n: string) => String(n || '').replace(/^(Dr|Mr|Mrs|Ms|Prof)\.?\s+/i, '').split(' ')[0]

export function quarterOf(d: string | null | undefined): string {
  if (!d) return 'later'
  const x = new Date(d)
  if (isNaN(x.getTime())) return 'later'
  return `${x.getUTCFullYear()}-Q${Math.floor(x.getUTCMonth() / 3) + 1}`
}

function audit(ctx: Ctx, action: string, recType: string, recId: string, summary: string, at?: string) {
  ctx.store.create('audit', ctx.org!.id, { action, recType, recId, actor: ctx.actor, summary }, { silent: true, at })
}

function mine<T = any>(ctx: Ctx, id: string, type: string): Rec<T> {
  const r = ctx.store.get<T>(String(id || ''))
  if (!r || r.orgId !== ctx.org!.id || r.type !== type) throw new ApiError(404, 'Record not found')
  return r
}

// ================================================================== RACI
export const RACI_TASKS: Array<{ key: string; title: string; area: string; map: Record<string, string> }> = [
  { key: 'ropa', title: 'Keep the register of processing (ROPA) up to date', area: 'Records', map: { legal: 'A', product: 'R', data: 'R', partners: 'R', people: 'R', cx: 'R', ops: 'R', marketing: 'R', eng: 'C', leadership: 'I' } },
  { key: 'dpia', title: 'Run DPIAs for high-risk processing', area: 'Risk', map: { legal: 'A', product: 'R', data: 'R', eng: 'C', partners: 'C', ops: 'C', cx: 'I', people: 'I', leadership: 'I' } },
  { key: 'dsr', title: 'Answer data subject requests on time', area: 'Rights', map: { legal: 'A', cx: 'R', eng: 'C', data: 'C', product: 'I', people: 'I', leadership: 'I' } },
  { key: 'breach', title: 'Detect and report personal data breaches (CERT-In 6 h, GDPR 72 h)', area: 'Incidents', map: { legal: 'A', eng: 'R', cx: 'C', product: 'C', data: 'C', leadership: 'I', people: 'I', partners: 'I' } },
  { key: 'consent', title: 'Manage consent, cookies and preferences', area: 'Consent', map: { legal: 'A', product: 'R', marketing: 'R', eng: 'C', data: 'C', cx: 'I' } },
  { key: 'vendors', title: 'Assess vendors and sign processor agreements (DPAs)', area: 'Vendors', map: { legal: 'A', partners: 'R', eng: 'C', ops: 'C', data: 'I', leadership: 'I' } },
  { key: 'transfers', title: 'Approve cross-border transfers (SCCs and TIAs)', area: 'Transfers', map: { legal: 'A', eng: 'C', data: 'C', partners: 'C', leadership: 'I' } },
  { key: 'notices', title: 'Write and publish privacy notices', area: 'Transparency', map: { legal: 'A', product: 'R', marketing: 'C', cx: 'I', people: 'C' } },
  { key: 'retention', title: 'Set and enforce retention and deletion', area: 'Retention', map: { legal: 'A', eng: 'R', data: 'R', people: 'C', cx: 'C', ops: 'C' } },
  { key: 'training', title: 'Run privacy training and awareness', area: 'People', map: { legal: 'A', people: 'R', product: 'I', eng: 'I', data: 'I', partners: 'I', cx: 'I', ops: 'I', leadership: 'I' } },
  { key: 'pbd', title: 'Build privacy into new features and tools (privacy by design)', area: 'Design', map: { product: 'A', eng: 'R', data: 'R', legal: 'C', marketing: 'C', cx: 'I' } },
  { key: 'regulator', title: 'Handle grievances and contact with regulators', area: 'Regulators', map: { leadership: 'A', legal: 'R', cx: 'C', eng: 'C' } },
]

function deptFunction(name: string): string {
  const n = String(name || '').toLowerCase()
  if (/legal|privacy|compliance|dpo/.test(n)) return 'legal'
  if (/engineer|technolog|\bit\b|information tech|platform|security|infosec/.test(n)) return 'eng'
  if (/data|insight|analytic|science|\bml\b/.test(n)) return 'data'
  if (/people|\bhr\b|human/.test(n)) return 'people'
  if (/customer|support|experience|patient services|service desk/.test(n)) return 'cx'
  if (/partner|procure|vendor|business dev/.test(n)) return 'partners'
  if (/marketing|growth/.test(n)) return 'marketing'
  if (/product|\bapp\b|design/.test(n)) return 'product'
  return 'ops'
}

export function raciColumns(ctx: Ctx) {
  const tops = ctx.store
    .list<any>('department', ctx.org!.id)
    .filter((d) => !d.data.parentId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  return [...tops.map((d) => ({ key: d.id, name: d.data.name, fn: deptFunction(d.data.name) })), { key: 'leadership', name: 'Leadership', fn: 'leadership' }]
}

function draftCells(ctx: Ctx, map: Record<string, string>) {
  const cols = raciColumns(ctx)
  const cells: Record<string, string> = {}
  let haveA = false
  for (const c of cols) {
    let v = map[c.fn] || ''
    if (v === 'A') {
      if (haveA) v = 'R' // exactly one Accountable per task
      haveA = true
    }
    cells[c.key] = v
  }
  if (!haveA) {
    const legal = cols.find((c) => c.fn === 'legal') || cols[cols.length - 1]
    cells[legal.key] = 'A'
  }
  return cells
}

function countA(cells: Record<string, string>) {
  return Object.values(cells || {}).filter((v) => v === 'A').length
}

// ================================================================== committee
function charterTemplate(ctx: Ctx, members: Array<{ personId: string; role: string }>, appetite: number) {
  const o = ctx.org!.data
  const fw = new Map(ctx.catalog.frameworks.map((f) => [f.id, f]))
  const laws = frameworksInScope(ctx)
    .filter((id) => !['iso27001', 'iso27701', 'iso42001', 'soc2'].includes(id))
    .map((id) => fw.get(id)?.shortName || id)
  const lawText = laws.length ? laws.join(', ') : 'the privacy laws that apply'
  const name = (id: string) => ctx.store.get<any>(id)?.data
  const chair = members.find((m) => m.role === 'Chair')
  const sec = members.find((m) => m.role === 'Secretary')
  return `# Privacy Steering Committee — charter

**Organisation:** ${o.legalName || o.name}
**Chair:** ${chair ? name(chair.personId)?.name : 'to be chosen'} · **Secretary:** ${sec ? name(sec.personId)?.name : 'the DPO'}

## Purpose
Oversee ${o.name}'s privacy programme under ${lawText}: set direction, decide on risks above the appetite, approve key documents and track the roadmap.

## Members
${members.map((m) => `- **${name(m.personId)?.name || 'Member'}** — ${name(m.personId)?.title || ''} (${m.role})`).join('\n') || '- To be agreed'}

## Meetings
- Every month, and within 48 hours of a serious incident.
- Quorum: the chair or the DPO, plus half of the members.
- The agenda is built automatically from live work: overdue items, risks above the appetite, records waiting for approval and open incidents.
- Minutes are shared within three working days; actions become tasks with an owner and a due date.

## What the committee decides
1. Accept, treat or reject any risk with a residual score of **${appetite} or more**.
2. Approve the RACI chart, the risk method, the roadmap and the privacy policy.
3. Decide on new high-risk processing after a DPIA.
4. Agree what to tell regulators and affected people after a significant breach.

## Reporting
The DPO reports to the board every quarter: readiness by phase, the top risks, rights requests, incidents and the roadmap.
`
}

const CONFLICT_CHECKS = [
  { key: 'no_purpose_decisions', text: 'Does not decide why or how personal data is used (not the CEO, CTO, head of marketing, HR or IT)' },
  { key: 'reports_top', text: 'Reports directly to the highest level of management' },
  { key: 'independent', text: 'Takes no instructions on how to carry out DPO tasks' },
  { key: 'protected', text: 'Cannot be dismissed or penalised for doing the DPO job' },
  { key: 'resources', text: 'Has enough time, budget and staff for the role' },
  { key: 'involved', text: 'Is involved early in every data-protection question' },
]

// ================================================================== appointments (rules)
const APPT_KINDS = ['dpo', 'eu_representative', 'uk_representative', 'india_dpo', 'grievance_officer', 'dpdp_contact'] as const
const APPT_TITLE: Record<string, string> = {
  dpo: 'Data Protection Officer (GDPR)',
  eu_representative: 'EU representative',
  uk_representative: 'UK representative',
  india_dpo: 'DPO based in India (Significant Data Fiduciary)',
  grievance_officer: 'Grievance officer',
  dpdp_contact: 'Published privacy contact (DPDP)',
}
const CONTACT_KIND: Record<string, string> = { dpo: 'dpo', eu_representative: 'eu_representative', uk_representative: 'uk_representative', grievance_officer: 'grievance_officer', dpdp_contact: 'privacy_contact' }

export function requirementsFor(ctx: Ctx) {
  const v = readAnswers(ctx).values
  const res = resultsOf(ctx).map((r) => r.data)
  const inScope = (fid: string) => res.some((r) => r.frameworkId === fid && IN_SCOPE.includes(effectiveStatus(r)))
  const gdpr = inScope('gdpr')
  const dpdp = inScope('dpdp')
  const spdi = inScope('spdi')
  const out: Record<string, { required: 'yes' | 'no' | 'recommended'; why: string; basis: string[] }> = {}
  const largeScale = ['100k_1m', '1m_10m', 'gt_10m'].includes(v.volume)
  if (gdpr && (v.public_body === true || v.sensitive_core === true || (v.eu_monitoring === true && largeScale))) {
    const why = v.public_body === true ? 'You are a public body, so GDPR always requires a DPO.' : v.sensitive_core === true ? 'Handling health or other special-category data on a large scale is a core part of your business, so GDPR requires a Data Protection Officer.' : 'You monitor people in the EU regularly and on a large scale, so GDPR requires a Data Protection Officer.'
    out.dpo = { required: 'yes', why: `${why} The DPO must be independent, report to top management and be easy for people and regulators to reach.`, basis: [v.public_body === true ? 'GDPR Art. 37(1)(a)' : v.sensitive_core === true ? 'GDPR Art. 37(1)(c)' : 'GDPR Art. 37(1)(b)', 'Art. 38–39'] }
  } else if (gdpr) out.dpo = { required: 'recommended', why: 'GDPR applies but none of the Art. 37 triggers do. A named DPO is still good practice and expected by customers.', basis: ['GDPR Art. 37(4)'] }
  else out.dpo = { required: dpdp ? 'recommended' : 'no', why: dpdp ? 'GDPR does not apply. Under DPDP a DPO is only required for Significant Data Fiduciaries, but a named privacy lead helps.' : 'GDPR does not apply.', basis: ['GDPR Art. 37'] }

  const rep = res.some((r) => r.frameworkId === 'gdpr' && r.flags?.representativeRequired && IN_SCOPE.includes(effectiveStatus(r)))
  out.eu_representative = rep
    ? { required: 'yes', why: 'GDPR applies to you through Art. 3(2) — you offer services to, or monitor, people in the EU — and you have no office in the EU. You must name a representative in an EU country where your users are, in writing.', basis: ['GDPR Art. 27', 'Art. 3(2)'] }
    : { required: 'no', why: gdpr ? 'You have an establishment in the EU, so no separate representative is needed.' : 'GDPR does not apply to you.', basis: ['GDPR Art. 27'] }
  const ukRep = res.some((r) => r.frameworkId === 'uk_gdpr' && r.flags?.ukRepresentativeRequired && IN_SCOPE.includes(effectiveStatus(r)))
  out.uk_representative = ukRep
    ? { required: 'yes', why: 'UK GDPR applies because you offer services to, or monitor, people in the UK, and you have no UK office. Name a UK representative in writing.', basis: ['UK GDPR Art. 27'] }
    : { required: 'no', why: inScope('uk_gdpr') ? 'You have an office in the UK.' : 'UK GDPR does not apply to you.', basis: ['UK GDPR Art. 27'] }
  const sdfNotified = res.some((r) => r.frameworkId === 'dpdp' && r.flags?.sdfNotified)
  const sdfSignal = res.some((r) => r.frameworkId === 'dpdp' && r.flags?.sdfSignal)
  out.india_dpo = sdfNotified
    ? { required: 'yes', why: 'You have been notified as a Significant Data Fiduciary. The DPO must be based in India, report to the board and be the contact for grievances.', basis: ['DPDP Act s.10(2)(a)'] }
    : sdfSignal
      ? { required: 'recommended', why: 'You show the signals of a possible Significant Data Fiduciary (sensitive data or children’s data at scale). If the Government notifies you, an India-based DPO becomes mandatory — choose who it would be now.', basis: ['DPDP Act s.10'] }
      : { required: 'no', why: 'Only Significant Data Fiduciaries need a DPO in India.', basis: ['DPDP Act s.10'] }
  out.grievance_officer = dpdp || spdi
    ? { required: 'yes', why: `People must be able to complain and get an answer. ${spdi ? 'The SPDI Rules require a named grievance officer who replies within a month; ' : ''}DPDP requires a way to raise grievances that you answer within the published time.`, basis: [...(spdi ? ['SPDI Rules 2011, Rule 5(9)'] : []), ...(dpdp ? ['DPDP Act s.8(10)', 'DPDP Act s.13'] : [])] }
    : { required: 'no', why: 'Indian privacy law does not apply to you.', basis: ['DPDP Act s.8(10)'] }
  out.dpdp_contact = dpdp
    ? { required: 'yes', why: 'Every Data Fiduciary must publish the business contact of a person who can answer questions about how it uses personal data — on the website or app, and in every reply to a rights request.', basis: ['DPDP Act s.8(9)', 'DPDP Rules 2025, Rule 9'] }
    : { required: 'no', why: 'DPDP does not apply to you.', basis: ['DPDP Act s.8(9)'] }
  return out
}

/** Keep one appointment record per kind, with the requirement kept fresh (called after every applicability recompute). */
export function syncAppointments(ctx: Ctx) {
  const O = ctx.org!.id
  const reqs = requirementsFor(ctx)
  const existing = ctx.store.list<any>(T_APPT, O)
  for (const kind of APPT_KINDS) {
    const r = reqs[kind]
    const cur = existing.find((a) => a.data.kind === kind)
    if (cur) {
      if (cur.data.required !== r.required || cur.data.why !== r.why || JSON.stringify(cur.data.basis) !== JSON.stringify(r.basis)) ctx.store.update(cur.id, { required: r.required, why: r.why, basis: r.basis, title: APPT_TITLE[kind] }, { silent: true })
    } else ctx.store.create(T_APPT, O, { kind, title: APPT_TITLE[kind], required: r.required, why: r.why, basis: r.basis, status: 'not_appointed', personId: null, name: '', email: '', phone: '', company: '', startDate: null, contactId: null, conflictCheck: {}, notes: '', candidate: '' }, { silent: true })
  }
}
afterRecompute.push(syncAppointments)

function appointments(ctx: Ctx) {
  const reqs = requirementsFor(ctx)
  const recs = ctx.store.list<any>(T_APPT, ctx.org!.id)
  return APPT_KINDS.map((kind) => ({ kind, req: reqs[kind], rec: recs.find((a) => a.data.kind === kind) || null }))
}

// ================================================================== risk method
const DEFAULT_METHOD = {
  version: 1,
  likelihoodLabels: ['Rare', 'Unlikely', 'Possible', 'Likely', 'Almost certain'],
  impactLabels: ['Minimal', 'Minor', 'Moderate', 'Major', 'Severe'],
  bands: [
    { min: 1, max: 4, label: 'Low', tone: 'success' },
    { min: 5, max: 9, label: 'Medium', tone: 'warning' },
    { min: 10, max: 14, label: 'High', tone: 'orange' },
    { min: 15, max: 25, label: 'Critical', tone: 'danger' },
  ],
  appetite: 15,
  reviewCadence: 'quarterly',
}

export function methodOf(ctx: Ctx) {
  const rec = ctx.store.find<any>(T_METHOD, ctx.org!.id, () => true)
  return { rec, data: { ...DEFAULT_METHOD, ...(rec?.data || {}) } }
}

function escalationText(appetite: number) {
  return `Any risk with a residual score of ${appetite} or more needs the steering committee to accept it, with a reason and a review date.`
}

function appetiteStatement(ctx: Ctx, appetite: number) {
  const o = ctx.org!.data
  const health = /health|hospital|clinic|patient/i.test(`${o.sector} ${o.description}`)
  return `## Privacy risk appetite — ${o.name}

${o.name} has a **low appetite** for privacy risk${health ? ' because the data we hold — health, cycle and pregnancy information — can cause real harm if misused' : ''}.

- **Low (1–4)** and **Medium (5–9)** risks: the risk owner can accept them and record why.
- **High (10–14)** risks: need a treatment plan with an owner and a date, reviewed by the DPO.
- **Critical (${appetite}–25)** risks: above our appetite. Only the steering committee can accept them, for a limited time, with a written reason.

We do **not** accept any risk that would break the law${health ? ' or expose health data to third parties for advertising or analytics' : ''}.
Risks are reviewed every quarter, and at once after an incident or a big change.`
}

function openRisks(ctx: Ctx) {
  return ctx.store.list<any>('risk', ctx.org!.id).filter((r) => ['open', 'proposed'].includes(r.data.status))
}
function scoreOf(r: any) {
  return Number(r.data.score || (Number(r.data.likelihood) || 0) * (Number(r.data.impact) || 0) || 0)
}

// ================================================================== agenda builder
async function otherWorkItems(ctx: Ctx): Promise<WorkItem[]> {
  const out: WorkItem[] = []
  for (const m of ctx.modules || []) {
    if (m.id === 'governance' || typeof m.workItems !== 'function') continue
    try {
      const items = await m.workItems(ctx)
      if (Array.isArray(items)) for (const w of items) out.push({ ...w, module: w.module || m.id })
    } catch {}
  }
  return out
}

async function buildAgenda(ctx: Ctx, forDate: string) {
  const O = ctx.org!.id
  const now = Date.now()
  const items: any[] = []
  let n = 0
  const add = (it: any) => items.push({ id: `ag${++n}`, done: false, ...it })
  // actions from the last meeting
  const last = ctx.store.list<any>(T_MEET, O, { status: 'held' }).sort((a, b) => String(b.data.scheduledFor).localeCompare(String(a.data.scheduledFor)))[0]
  if (last) {
    const openActs = (last.data.actions || []).filter((a: any) => {
      const t = a.taskId ? ctx.store.get<any>(a.taskId) : null
      return !t || t.data.status !== 'done'
    })
    add({ kind: 'standing', title: `Actions from the ${fmtDay(last.data.scheduledFor)} meeting`, detail: openActs.length ? `${openActs.length} still open: ${openActs.map((a: any) => a.text).slice(0, 3).join('; ')}` : 'All done.', href: `/o/${O}/governance/committee/${last.id}`, severity: openActs.length ? 'medium' : 'low', source: 'committee' })
  }
  // risks above appetite
  const { data: method } = methodOf(ctx)
  for (const r of openRisks(ctx).filter((r) => scoreOf(r) >= method.appetite).sort((a, b) => scoreOf(b) - scoreOf(a)))
    add({ kind: 'risk', title: `Decide on risk: ${r.data.title}`, detail: `Score ${scoreOf(r)} (likelihood ${r.data.likelihood} × impact ${r.data.impact}) — above the appetite of ${method.appetite}. Accept, treat or reject.`, href: `/o/${O}/governance/risks`, severity: 'high', source: 'risk', refId: r.id })
  // overdue or high work items from every other module
  const wis = (await otherWorkItems(ctx))
    .filter((w) => (w.due && new Date(w.due).getTime() < now) || w.severity === 'high')
    .sort((a, b) => (a.due && new Date(a.due).getTime() < now ? 0 : 1) - (b.due && new Date(b.due).getTime() < now ? 0 : 1) || String(a.due || '9').localeCompare(String(b.due || '9')))
    .slice(0, 6)
  for (const w of wis) {
    const overdue = w.due && new Date(w.due).getTime() < now
    add({ kind: 'work_item', title: w.title, detail: overdue ? `Overdue since ${fmtDay(w.due!)}` : 'High priority', href: w.href, severity: w.severity, source: w.module })
  }
  // open tasks that are overdue (core)
  const overdueTasks = ctx.store.list<any>('task', O, { status: 'open' }).filter((t) => t.data.dueAt && new Date(t.data.dueAt).getTime() < now)
  if (overdueTasks.length) add({ kind: 'work_item', title: `${overdueTasks.length} overdue task${overdueTasks.length === 1 ? '' : 's'}`, detail: overdueTasks.map((t) => t.data.title).slice(0, 3).join('; '), href: `/o/${O}/settings/tasks`, severity: 'medium', source: 'tasks' })
  // records awaiting approval
  const acts = ctx.store.list<any>('activity', O)
  const waiting = acts.filter((a) => ['submitted', 'evaluation'].includes(a.data.status))
  if (waiting.length) add({ kind: 'approval', title: `${waiting.length} register record${waiting.length === 1 ? '' : 's'} waiting for review`, detail: waiting.map((a) => `${a.data.ref} ${a.data.name}`).join('; '), href: `/o/${O}/ropa`, severity: 'medium', source: 'ropa' })
  const toSign = acts.filter((a) => a.data.status === 'approved')
  if (toSign.length) add({ kind: 'approval', title: `${toSign.length} approved record${toSign.length === 1 ? '' : 's'} waiting for a signature`, detail: toSign.map((a) => `${a.data.ref} ${a.data.name}`).join('; '), href: `/o/${O}/ropa`, severity: 'low', source: 'ropa' })
  const docs = ctx.store.list<any>('document', O, { status: 'in_review' })
  if (docs.length) add({ kind: 'approval', title: `${docs.length} document${docs.length === 1 ? '' : 's'} waiting for approval`, detail: docs.map((d) => d.data.title).slice(0, 4).join('; '), href: `/o/${O}/policies`, severity: 'medium', source: 'policies' })
  const raciProposed = ctx.store.count(T_RACI, O, (d: any) => d.state !== 'approved')
  if (raciProposed) add({ kind: 'approval', title: `Approve ${raciProposed} RACI row${raciProposed === 1 ? '' : 's'}`, detail: 'Drafted or edited since the last approval.', href: `/o/${O}/governance/raci`, severity: 'low', source: 'governance' })
  const roadProposed = ctx.store.count(T_ROAD, O, { status: 'proposed' })
  if (roadProposed) add({ kind: 'approval', title: `Agree ${roadProposed} suggested roadmap item${roadProposed === 1 ? '' : 's'}`, href: `/o/${O}/governance/roadmap`, severity: 'low', source: 'governance' })
  // open incidents (any module type that looks like an incident)
  for (const type of ['incidents.incident', 'incident']) {
    const open = ctx.store.list<any>(type, O).filter((i) => !['closed', 'resolved', 'rejected'].includes(i.data.status))
    if (open.length) add({ kind: 'incident', title: `${open.length} open incident${open.length === 1 ? '' : 's'}`, detail: open.map((i) => i.data.title || i.data.name || i.id).slice(0, 3).join('; '), href: `/o/${O}/incidents`, severity: 'high', source: 'incidents' })
  }
  add({ kind: 'standing', title: 'Any other business', detail: '', href: '', severity: 'low', source: 'committee' })
  return items
}

function agendaSummary(ctx: Ctx, m: any) {
  const ag: any[] = m.data.agenda || []
  const risks = ag.filter((a) => a.kind === 'risk')
  const work = ag.filter((a) => a.kind === 'work_item')
  const appr = ag.filter((a) => a.kind === 'approval')
  const inc = ag.filter((a) => a.kind === 'incident')
  const lines: string[] = [`## Briefing for the ${fmtDay(m.data.scheduledFor)} meeting`, '']
  if (risks.length) lines.push(`**${risks.length} risk${risks.length === 1 ? '' : 's'} above the appetite need a decision.** ${risks.map((r) => r.title.replace(/^Decide on risk: /, '')).join('; ')}.`, '')
  if (inc.length) lines.push(`**Incidents:** ${inc.map((i) => i.title).join('; ')}.`, '')
  if (work.length) lines.push(`**Overdue or urgent work (${work.length}):**`, ...work.map((w) => `- ${w.title} — ${w.detail}`), '')
  if (appr.length) lines.push(`**Waiting for approval:**`, ...appr.map((a) => `- ${a.title}`), '')
  lines.push('### Suggested decisions')
  if (risks.length) lines.push(...risks.map((r) => `- ${r.title.replace(/^Decide on risk: /, '')}: treat rather than accept — agree an owner and a date.`))
  if (appr.length) lines.push('- Approve the items waiting for approval, or name who will review them by the next meeting.')
  if (!risks.length && !appr.length) lines.push('- No decisions are pending — use the time to review the roadmap.')
  return lines.join('\n')
}

// ================================================================== roadmap suggestions
async function roadmapCandidates(ctx: Ctx) {
  const O = ctx.org!.id
  const existing = ctx.store.list<any>(T_ROAD, O)
  const known = new Set(existing.flatMap((r) => [String(r.data.title).toLowerCase(), r.data.sourceId, r.data.href].filter(Boolean)))
  const out: any[] = []
  const add = (it: any) => {
    const k = [String(it.title).toLowerCase(), it.sourceId, it.href].filter(Boolean)
    if (k.some((x) => known.has(x))) return
    k.forEach((x) => known.add(x))
    out.push(it)
  }
  const { data: method } = methodOf(ctx)
  for (const a of appointments(ctx)) if (a.req.required === 'yes' && a.rec?.data.status !== 'appointed') add({ title: `Appoint the ${APPT_TITLE[a.kind]}`, sourceType: 'appointment', sourceId: a.rec?.id, href: `/o/${O}/governance/appointments`, effort: 'S', priority: 'high', dueAt: ahead(45) })
  for (const r of openRisks(ctx).filter((r) => scoreOf(r) >= 10)) add({ title: r.data.treatment ? String(r.data.treatment).split(/[.;]/)[0] : `Treat risk: ${r.data.title}`, sourceType: 'risk', sourceId: r.id, href: `/o/${O}/governance/risks`, ownerPersonId: r.data.ownerPersonId || null, effort: scoreOf(r) >= method.appetite ? 'L' : 'M', priority: scoreOf(r) >= method.appetite ? 'high' : 'normal', dueAt: ahead(scoreOf(r) >= method.appetite ? 60 : 120) })
  for (const w of (await otherWorkItems(ctx)).filter((w) => w.severity !== 'low').slice(0, 8)) add({ title: w.title, sourceType: 'work_item', sourceId: null, href: w.href, effort: 'S', priority: w.severity === 'high' ? 'high' : 'normal', dueAt: w.due || ahead(30), module: w.module })
  const scope = frameworksInScope(ctx)
  const DEADLINE_FW: Record<string, string> = { dpdp_full: 'dpdp', dpdp_consent_managers: 'dpdp', dpb_functional: 'dpdp', spdi_sunset: 'spdi', eu_ai_high_risk: 'eu_ai_act', gdpr_procedural: 'gdpr' }
  const DEADLINE_TASK: Record<string, string> = {
    dpdp_full: 'Be ready for the DPDP duties: notices, consent, breach intimation, erasure and children',
    dpdp_consent_managers: 'Decide whether to integrate with a DPDP Consent Manager',
    dpb_functional: 'Prepare the Data Protection Board contact and breach-intimation process',
    spdi_sunset: 'Retire the SPDI-specific privacy policy wording',
    eu_ai_high_risk: 'Prepare the EU AI Act high-risk file for AI features',
    gdpr_procedural: 'Update the regulator-engagement procedure for the GDPR Procedural Regulation',
  }
  for (const d of (ctx.catalog.deadlines as any[]).filter((d) => d.status === 'upcoming' && new Date(d.date).getTime() > Date.now())) {
    const fw = DEADLINE_FW[d.key]
    if (!fw || !scope.includes(fw)) continue
    add({ title: DEADLINE_TASK[d.key] || d.title, sourceType: 'deadline', sourceId: d.key, deadlineKey: d.key, effort: d.key === 'dpdp_full' ? 'L' : 'M', priority: d.key === 'dpdp_full' ? 'high' : 'normal', dueAt: iso(new Date(d.date).getTime() - 30 * DAY) })
  }
  return out
}

function roadmapSummary(ctx: Ctx) {
  const items = ctx.store.list<any>(T_ROAD, ctx.org!.id).filter((r) => !['dismissed', 'proposed'].includes(r.data.status))
  const byQ = new Map<string, any[]>()
  for (const r of items) byQ.set(r.data.quarter, [...(byQ.get(r.data.quarter) || []), r])
  const qs = [...byQ.keys()].sort()
  const effort = (r: any) => ({ S: 1, M: 3, L: 8 } as any)[r.data.effort] || 2
  const name = (id: string) => ctx.store.get<any>(id)?.data?.name || 'unassigned'
  const open = items.filter((r) => r.data.status !== 'done')
  const late = open.filter((r) => r.data.dueAt && new Date(r.data.dueAt).getTime() < Date.now())
  const heavy = [...byQ.entries()].map(([q, l]) => [q, l.filter((r) => r.data.status !== 'done').reduce((n, r) => n + effort(r), 0)] as [string, number]).sort((a, b) => b[1] - a[1])[0]
  const lines = [`## Roadmap summary`, '', `${open.length} open items across ${qs.length} quarters${late.length ? `, ${late.length} overdue` : ''}.`, '']
  for (const q of qs) {
    const l = byQ.get(q)!.filter((r) => r.data.status !== 'done')
    if (!l.length) continue
    lines.push(`**${q.replace('-', ' ')}** — ${l.length} item${l.length === 1 ? '' : 's'} (about ${l.reduce((n, r) => n + effort(r), 0)} person-weeks)`, ...l.slice(0, 4).map((r) => `- ${r.data.title} — ${name(r.data.ownerPersonId)}${r.data.priority === 'high' ? ' · **high**' : ''}`), '')
  }
  lines.push('### Suggested sequencing')
  lines.push('1. Close the overdue and high-priority items first — they carry the biggest risks.')
  if (heavy) lines.push(`2. ${heavy[0].replace('-', ' ')} is the busiest quarter (about ${heavy[1]} person-weeks): move low-priority items later or add help.`)
  const dp = (ctx.catalog.deadlines as any[]).find((d) => d.key === 'dpdp_full')
  if (dp) lines.push(`3. Everything needed for the DPDP duties must be done before **${fmtDay(dp.date)}** — leave a month for testing.`)
  return lines.join('\n')
}

// ================================================================== seeds
const NV_MEMBERS = [
  { personId: 'per_vikram', role: 'Chair' },
  { personId: 'per_ananya', role: 'Secretary' },
  { personId: 'per_siddharth', role: 'Member' },
  { personId: 'per_rohan', role: 'Member' },
  { personId: 'per_aditi', role: 'Member' },
  { personId: 'per_sunita', role: 'Member' },
  { personId: 'per_imran', role: 'Observer' },
]

function seedRaci(ctx: Ctx, approvedKeys: string[], approver: string, at: string, approvedAt: string) {
  RACI_TASKS.forEach((t, i) => {
    const approved = approvedKeys.includes(t.key)
    ctx.store.create(T_RACI, ctx.org!.id, { key: t.key, title: t.title, area: t.area, order: i, cells: draftCells(ctx, t.map), state: approved ? 'approved' : 'proposed', origin: 'ai', approvedBy: approved ? approver : null, approvedAt: approved ? approvedAt : null }, { silent: true, at: iso(new Date(at).getTime() + i * 1000) })
  })
}

function upsertAppt(ctx: Ctx, kind: string, patch: any, at: string) {
  const O = ctx.org!.id
  const cur = ctx.store.find<any>(T_APPT, O, { kind })
  const r = requirementsFor(ctx)[kind]
  const base = { kind, title: APPT_TITLE[kind], required: r.required, why: r.why, basis: r.basis, status: 'not_appointed', personId: null, name: '', email: '', phone: '', company: '', startDate: null, contactId: null, conflictCheck: {}, notes: '', candidate: '' }
  if (cur) return ctx.store.update(cur.id, { ...patch }, { silent: true })
  return ctx.store.create(T_APPT, O, { ...base, ...patch }, { silent: true, at })
}

function road(ctx: Ctx, d: any, at: string) {
  return ctx.store.create(T_ROAD, ctx.org!.id, { sourceType: 'manual', sourceId: null, href: null, effort: 'M', priority: 'normal', status: 'planned', origin: 'human', deadlineKey: null, ...d, quarter: quarterOf(d.dueAt) }, { silent: true, at })
}

function seedTask(ctx: Ctx, d: any, at: string) {
  return ctx.store.create('task', ctx.org!.id, { detail: '', priority: 'normal', status: 'open', module: 'governance', ...d }, { silent: true, at })
}

async function seed(ctx: Ctx) {
  const O = ctx.org!.id
  syncAppointments(ctx)
  if (O === 'org_nirvaya') {
    // risk method (approved at the first committee meeting)
    ctx.store.create(T_METHOD, O, { ...DEFAULT_METHOD, escalation: escalationText(15), statementMd: appetiteStatement(ctx, 15), status: 'approved', approvedBy: 'Vikram Sethi', approvedAt: ago(56, 2), origin: 'ai' }, { silent: true, at: ago(60) })
    // RACI: drafted by AI, 7 rows approved by Vikram, 5 waiting
    seedRaci(ctx, ['ropa', 'dpia', 'dsr', 'breach', 'consent', 'vendors', 'transfers'], 'Vikram Sethi', ago(35), ago(28, 3))
    const notices = ctx.store.find<any>(T_RACI, O, { key: 'notices' })
    if (notices) ctx.store.update(notices.id, { cells: { ...notices.data.cells, dep_growth: 'C', dep_cx: 'C' }, origin: 'human', editedBy: 'Ananya Iyer' }, { silent: true })
    // committee + charter
    const comm = ctx.store.create(T_COMM, O, { name: 'Privacy Steering Committee', cadence: 'monthly', members: NV_MEMBERS, chairPersonId: 'per_vikram', charterMd: charterTemplate(ctx, NV_MEMBERS, 15), charterStatus: 'approved', approvedBy: 'Vikram Sethi', approvedAt: ago(56, 2), origin: 'ai' }, { silent: true, at: ago(60) })
    // two past meetings
    const t1 = seedTask(ctx, { title: 'Get three quotes for an EU representative', detail: 'Action from the August steering committee.', refType: T_MEET, assigneeUserId: 'usr_ananya', assigneePersonId: 'per_ananya', dueAt: ago(35), priority: 'normal', status: 'done', completedAt: ago(33), completedBy: 'Ananya Iyer' }, ago(56))
    const t2 = seedTask(ctx, { title: 'Draft the RACI chart for the privacy programme', detail: 'Action from the August steering committee.', refType: T_MEET, assigneeUserId: 'usr_ananya', assigneePersonId: 'per_ananya', dueAt: ago(30), priority: 'normal', status: 'done', completedAt: ago(35), completedBy: 'Ananya Iyer' }, ago(56))
    const m1 = ctx.store.create(T_MEET, O, {
      committeeId: comm.id,
      title: 'Steering committee — kick-off',
      scheduledFor: ago(56, 2),
      status: 'held',
      heldAt: ago(56, 1),
      attendees: ['per_vikram', 'per_ananya', 'per_siddharth', 'per_rohan', 'per_aditi', 'per_sunita'],
      agenda: [
        { id: 'ag1', kind: 'standing', title: 'Why we are starting a privacy programme', detail: '780,000 users, health data, EU and India', severity: 'low', source: 'committee', done: true },
        { id: 'ag2', kind: 'approval', title: 'Which laws apply (applicability results)', detail: 'GDPR likely via Art. 3(2), DPDP, SPDI, CERT-In', href: `/o/${O}/applicability`, severity: 'medium', source: 'onboarding', done: true },
        { id: 'ag3', kind: 'approval', title: 'Approve the committee charter', severity: 'medium', source: 'governance', href: `/o/${O}/governance/committee`, done: true },
        { id: 'ag4', kind: 'approval', title: 'Approve the risk method and the appetite (15)', severity: 'medium', source: 'governance', href: `/o/${O}/governance/risks`, done: true },
      ],
      minutesMd: '- **Present:** Vikram Sethi (chair), Ananya Iyer (secretary), Siddharth Menon, Rohan Gupta, Aditi Nair, Sunita Pawar.\n- Anil Kumar (Secomp Advisory) presented the applicability results. GDPR applies through Art. 3(2) because the app targets and tracks users in Germany, France and Spain.\n- The committee agreed a **low** risk appetite: anything scoring 15 or more comes back to the committee.\n- Vikram asked for a RACI chart before the next meeting.',
      decisions: [
        { id: 'dc1', text: 'Approved the committee charter.', decidedBy: 'Committee', at: ago(56, 1) },
        { id: 'dc2', text: 'Approved the risk method: 5 × 5 matrix, appetite set at 15.', decidedBy: 'Committee', at: ago(56, 1) },
        { id: 'dc3', text: 'Appoint an EU representative before the end of the year.', decidedBy: 'Committee', at: ago(56, 1) },
      ],
      actions: [
        { id: 'ac1', text: t1.data.title, ownerPersonId: 'per_ananya', dueAt: t1.data.dueAt, taskId: t1.id },
        { id: 'ac2', text: t2.data.title, ownerPersonId: 'per_ananya', dueAt: t2.data.dueAt, taskId: t2.id },
      ],
    }, { silent: true, at: ago(63) })
    for (const t of [t1, t2]) ctx.store.update(t.id, { refId: m1.id }, { silent: true })
    const t3 = seedTask(ctx, { title: 'Sign the DPA with Pixelcraft Studios and remove standing production access', detail: 'Action from the September steering committee.', refType: T_MEET, assigneePersonId: 'per_siddharth', dueAt: ahead(2), priority: 'high' }, ago(28))
    const t4 = seedTask(ctx, { title: 'Choose the EU representative and sign the mandate', detail: 'EuroRep Privacy GmbH sent a proposal. Action from the September steering committee.', refType: T_MEET, assigneeUserId: 'usr_ananya', assigneePersonId: 'per_ananya', dueAt: ahead(9), priority: 'high' }, ago(28))
    const m2 = ctx.store.create(T_MEET, O, {
      committeeId: comm.id,
      title: 'Steering committee — September',
      scheduledFor: ago(28, 3),
      status: 'held',
      heldAt: ago(28, 2),
      attendees: ['per_vikram', 'per_ananya', 'per_siddharth', 'per_rohan', 'per_imran'],
      agenda: [
        { id: 'ag1', kind: 'standing', title: 'Actions from the kick-off meeting', detail: 'Both done.', severity: 'low', source: 'committee', done: true },
        { id: 'ag2', kind: 'risk', title: 'Decide on risk: Under-18 users onboard without verifiable parental consent', detail: 'Score 20 (5 × 4) — above the appetite of 15.', href: `/o/${O}/governance/risks`, severity: 'high', source: 'risk', refId: 'risk_nv_under18', done: true },
        { id: 'ag3', kind: 'approval', title: 'Approve the first RACI chart (12 rows)', href: `/o/${O}/governance/raci`, severity: 'medium', source: 'governance', done: true },
        { id: 'ag4', kind: 'work_item', title: 'App agency has production access without a signed DPA', detail: 'AI-proposed risk from the vendor review', href: `/o/${O}/vendors`, severity: 'medium', source: 'vendors', done: true },
        { id: 'ag5', kind: 'approval', title: 'NV-01 Cycle tracking signed — NV-05 waiting for a signature', href: `/o/${O}/ropa`, severity: 'low', source: 'ropa', done: true },
      ],
      minutesMd: "- **Present:** Vikram Sethi (chair), Ananya Iyer (secretary), Siddharth Menon, Rohan Gupta; Imran Qureshi observing.\n- **Under-18 users (score 20):** the committee did not accept the risk. Meera Kulkarni's team will build an age gate and a verifiable parental-consent flow (DPDP s.9) by February 2027.\n- **RACI:** rows 1–7 approved as drafted. Rows 8–12 to be reworked: Growth should be consulted on notices, and People Ops must own training.\n- **Pixelcraft Studios:** sign the DPA within 30 days and remove standing production access.\n- **EU representative:** EuroRep Privacy GmbH sent the best proposal; Ananya to confirm and sign the mandate.",
      decisions: [
        { id: 'dc1', text: 'Under-18 risk: treat, not accept — age gate and parental consent by Feb 2027 (owner: Meera Kulkarni).', decidedBy: 'Committee', at: ago(28, 2) },
        { id: 'dc2', text: 'Approved RACI rows 1–7; rows 8–12 to be redrafted.', decidedBy: 'Committee', at: ago(28, 2) },
        { id: 'dc3', text: 'Pixelcraft Studios must sign a DPA within 30 days.', decidedBy: 'Committee', at: ago(28, 2) },
      ],
      actions: [
        { id: 'ac1', text: 'Plan the age gate and parental-consent flow', ownerPersonId: 'per_meera', dueAt: ahead(14), taskId: 'task_nv_agegate' },
        { id: 'ac2', text: t3.data.title, ownerPersonId: 'per_siddharth', dueAt: t3.data.dueAt, taskId: t3.id },
        { id: 'ac3', text: t4.data.title, ownerPersonId: 'per_ananya', dueAt: t4.data.dueAt, taskId: t4.id },
      ],
    }, { silent: true, at: ago(35) })
    for (const t of [t3, t4]) ctx.store.update(t.id, { refId: m2.id }, { silent: true })
    // appointments
    upsertAppt(ctx, 'dpo', { status: 'appointed', personId: 'per_ananya', name: 'Ananya Iyer', email: 'dpo@nirvaya.demo', phone: '+91 20 4000 1100', startDate: '2025-01-06', reportingLine: 'Reports to the CEO and presents to the board every quarter', contactId: 'con_nv_dpo', conflictCheck: { no_purpose_decisions: true, reports_top: true, independent: true, protected: true, resources: false, involved: true }, conflictNotes: 'Resources: asked for a second privacy analyst in the FY27 budget.' }, ago(60))
    upsertAppt(ctx, 'grievance_officer', { status: 'appointed', personId: 'per_ananya', name: 'Ananya Iyer', email: 'grievance@nirvaya.demo', phone: '+91 20 4000 1101', startDate: '2025-01-06', contactId: 'con_nv_grievance' }, ago(60))
    upsertAppt(ctx, 'dpdp_contact', { status: 'appointed', personId: null, name: 'Nirvaya privacy team', email: 'privacy@nirvaya.demo', phone: '+91 20 4000 1100', startDate: '2025-01-06', contactId: 'con_nv_privacy' }, ago(60))
    upsertAppt(ctx, 'eu_representative', { status: 'not_appointed', candidate: 'EuroRep Privacy GmbH (Jonas Weber, Berlin) sent a proposal on 2 October. It is listed as the contact while the written mandate is being agreed — the mandate is not signed yet.', notes: 'Committee decision (August): appoint before the end of the year.' }, ago(60))
    upsertAppt(ctx, 'india_dpo', { status: 'not_appointed', notes: 'If Nirvaya is notified as a Significant Data Fiduciary, Ananya Iyer (based in Pune) would take this role.' }, ago(60))
    // roadmap
    const R = [
      { title: 'Appoint the EU representative (sign the EuroRep mandate)', sourceType: 'appointment', ownerPersonId: 'per_ananya', dueAt: ahead(40), effort: 'S', priority: 'high', status: 'in_progress', href: `/o/${O}/governance/appointments` },
      { title: 'Strip health events from the in-app analytics SDK', sourceType: 'risk', sourceId: 'risk_nv_health_analytics', ownerPersonId: 'per_sahil', dueAt: ahead(25), effort: 'M', priority: 'high', status: 'in_progress', href: `/o/${O}/governance/risks` },
      { title: 'Finish the EU → US transfer assessment for Amplio Analytics', sourceType: 'work_item', sourceId: 'flow_nv02_eu_us', ownerPersonId: 'per_rhea', dueAt: ahead(7), effort: 'S', priority: 'normal', status: 'in_progress', href: `/o/${O}/flows` },
      { title: 'Keep crash logs in India for 180 days (CERT-In)', sourceType: 'risk', sourceId: 'risk_nv_crash_logs', ownerPersonId: 'per_vivek', dueAt: ahead(55), effort: 'M', priority: 'normal', status: 'planned', href: `/o/${O}/governance/risks` },
      { title: 'Breach playbook and tabletop: CERT-In 6 hours, GDPR 72 hours, DPB intimation', sourceType: 'gap', ownerPersonId: 'per_vivek', dueAt: ahead(100), effort: 'M', priority: 'normal', status: 'planned', href: `/o/${O}/incidents` },
      { title: 'Age gate and verifiable parental consent for users under 18', sourceType: 'risk', sourceId: 'risk_nv_under18', ownerPersonId: 'per_meera', dueAt: ahead(125), effort: 'L', priority: 'high', status: 'planned', href: `/o/${O}/governance/risks`, deadlineKey: 'dpdp_full' },
      { title: 'DPDP notices in English, Hindi and Marathi', sourceType: 'deadline', sourceId: 'dpdp_full', ownerPersonId: 'per_rhea', dueAt: ahead(160), effort: 'M', priority: 'normal', status: 'planned', href: `/o/${O}/notices`, deadlineKey: 'dpdp_full' },
      { title: 'Retire the SPDI-specific privacy policy wording', sourceType: 'deadline', sourceId: 'spdi_sunset', ownerPersonId: 'per_rhea', dueAt: '2027-05-13T00:00:00.000Z', effort: 'S', priority: 'low', status: 'planned', deadlineKey: 'spdi_sunset' },
      { title: 'SOC 2 Type I readiness for employer customers', sourceType: 'gap', ownerPersonId: 'per_siddharth', dueAt: ahead(230), effort: 'L', priority: 'normal', status: 'planned' },
      { title: 'Sign the Cycle tracking record (NV-01)', sourceType: 'work_item', ownerPersonId: 'per_vikram', dueAt: ago(12), effort: 'S', priority: 'normal', status: 'done', href: `/o/${O}/ropa/act_nv01` },
    ]
    R.forEach((d, i) => road(ctx, d, ago(27, i)))
    audit(ctx, 'approve', T_COMM, comm.id, 'Approved the steering committee charter and the risk method (appetite 15)', ago(56, 1))
    audit(ctx, 'approve', T_RACI, O, 'Approved 7 of 12 RACI rows', ago(28, 2))
    audit(ctx, 'create', T_ROAD, O, 'Built the roadmap: 10 items from the gap assessment, risks and legal deadlines', ago(27))
  } else if (O === 'org_kaveri') {
    ctx.store.create(T_METHOD, O, { ...DEFAULT_METHOD, appetite: 12, bands: DEFAULT_METHOD.bands, escalation: escalationText(12), statementMd: appetiteStatement(ctx, 12), status: 'draft', origin: 'ai' }, { silent: true, at: ago(12) })
    seedRaci(ctx, [], '', ago(5), ago(5))
    const members = [
      { personId: 'per_kv_suresh', role: 'Chair' },
      { personId: 'per_kv_lakshmi', role: 'Secretary' },
      { personId: 'per_kv_anjali', role: 'Member' },
      { personId: 'per_kv_ramesh', role: 'Member' },
      { personId: 'per_kv_thomas', role: 'Member' },
    ]
    ctx.store.create(T_COMM, O, { name: 'Data Protection Council', cadence: 'monthly', members, chairPersonId: 'per_kv_suresh', charterMd: charterTemplate(ctx, members, 12), charterStatus: 'draft', origin: 'ai' }, { silent: true, at: ago(9) })
    upsertAppt(ctx, 'dpo', { status: 'appointed', personId: 'per_kv_lakshmi', name: 'Dr. Lakshmi Rao', email: 'dpo@kaveri.demo', phone: '+91 80 4100 2200', startDate: '2024-04-01', reportingLine: 'Reports to the Managing Director', contactId: 'con_kv_dpo', conflictCheck: { no_purpose_decisions: true, reports_top: true, independent: true, protected: true, resources: true, involved: true } }, ago(40))
    upsertAppt(ctx, 'grievance_officer', { status: 'appointed', personId: 'per_kv_kavya', name: 'Kavya Raman', email: 'grievance@kaveri.demo', phone: '+91 80 4100 2201', startDate: '2024-04-01', contactId: 'con_kv_grievance' }, ago(40))
    upsertAppt(ctx, 'dpdp_contact', { status: 'appointed', name: 'Privacy Office', email: 'privacy@kaveri.demo', phone: '+91 80 4100 2200', contactId: 'con_kv_privacy', startDate: '2024-04-01' }, ago(40))
    road(ctx, { title: 'Finish the CCTV DPIA before Block C cameras go live', sourceType: 'risk', sourceId: 'risk_kv_cctv_wards', ownerPersonId: 'per_kv_lakshmi', dueAt: ahead(20), effort: 'M', priority: 'high', status: 'in_progress', href: `/o/${O}/dpia` }, ago(8))
    road(ctx, { title: 'Bias review of the SepsisWatch model', sourceType: 'risk', sourceId: 'risk_kv_sepsis_bias', ownerPersonId: 'per_kv_deepa', dueAt: ahead(75), effort: 'L', priority: 'normal', status: 'planned' }, ago(8))
    road(ctx, { title: 'Be ready for the DPDP duties: notices, consent, breach intimation, erasure and children', sourceType: 'deadline', sourceId: 'dpdp_full', deadlineKey: 'dpdp_full', ownerPersonId: 'per_kv_lakshmi', dueAt: ahead(175), effort: 'L', priority: 'high', status: 'planned' }, ago(8))
  } else if (O === 'org_peridot') {
    upsertAppt(ctx, 'grievance_officer', { status: 'appointed', personId: 'per_pc_neha', name: 'Neha Sharma', email: 'grievance@peridot.demo', phone: '+91 80 4900 3300', startDate: '2025-06-01', contactId: 'con_pc_grievance' }, ago(30))
    upsertAppt(ctx, 'dpdp_contact', { status: 'appointed', name: 'Peridot compliance', email: 'privacy@peridot.demo', phone: '', contactId: 'con_pc_privacy', startDate: '2025-06-01' }, ago(30))
    road(ctx, { title: 'Remove the contacts permission from the borrower app', sourceType: 'risk', sourceId: 'risk_pc_contacts', ownerPersonId: 'per_pc_rahul', dueAt: ahead(14), effort: 'S', priority: 'high', status: 'in_progress' }, ago(10))
    road(ctx, { title: 'Be ready for the DPDP duties: notices, consent, breach intimation, erasure and children', sourceType: 'deadline', sourceId: 'dpdp_full', deadlineKey: 'dpdp_full', ownerPersonId: 'per_pc_neha', dueAt: ahead(175), effort: 'L', priority: 'high', status: 'planned' }, ago(10))
  }
}

// ================================================================== module
export default defineServerModule({
  id: 'governance',

  actions: {
    // ---------------- RACI
    async draftRaci(ctx, body) {
      const O = ctx.org!.id
      const cols = raciColumns(ctx)
      const draft = await ctx.ai.json<any[]>({
        task: 'governance.draftRaci',
        prompt: `Draft a RACI matrix for the privacy programme of ${ctx.org!.data.name} (${ctx.org!.data.description}). Columns (departments): ${JSON.stringify(cols.map((c) => ({ key: c.key, name: c.name })))}. Rows: ${JSON.stringify(RACI_TASKS.map((t) => ({ key: t.key, title: t.title })))}. Return a JSON array [{key, cells: {columnKey: 'R'|'A'|'C'|'I'|''}}] with exactly one 'A' per row.`,
        fallback: () => RACI_TASKS.map((t) => ({ key: t.key, cells: draftCells(ctx, t.map) })),
      })
      const rows = ctx.store.list<any>(T_RACI, O)
      let n = 0
      RACI_TASKS.forEach((t, i) => {
        const d = (Array.isArray(draft) ? draft : []).find((x: any) => x?.key === t.key)
        const cells = d?.cells && countA(d.cells) === 1 ? d.cells : draftCells(ctx, t.map)
        const cur = rows.find((r) => r.data.key === t.key)
        if (cur && cur.data.state === 'approved' && !body?.replace) return
        if (cur) ctx.store.update(cur.id, { cells, state: 'proposed', origin: 'ai', approvedBy: null, approvedAt: null }, { silent: true })
        else ctx.store.create(T_RACI, O, { key: t.key, title: t.title, area: t.area, order: i, cells, state: 'proposed', origin: 'ai' }, { silent: true })
        n++
      })
      audit(ctx, 'create', T_RACI, O, `AI drafted ${n} RACI row${n === 1 ? '' : 's'} from the department tree`)
      return { drafted: n }
    },

    setRaciCell(ctx, body) {
      const r = mine<any>(ctx, body?.id, T_RACI)
      const val = ['R', 'A', 'C', 'I', ''].includes(body?.value) ? body.value : ''
      const cells = { ...(r.data.cells || {}), [String(body?.col)]: val }
      return ctx.store.update(r.id, { cells, state: r.data.state === 'approved' ? 'draft' : r.data.state, origin: 'human', editedBy: ctx.actor }, { silent: true })
    },

    approveRaci(ctx, body) {
      const O = ctx.org!.id
      const rows = body?.id ? [mine<any>(ctx, body.id, T_RACI)] : ctx.store.list<any>(T_RACI, O, (d: any) => d.state !== 'approved')
      const skipped: string[] = []
      let n = 0
      for (const r of rows) {
        if (countA(r.data.cells) !== 1) {
          skipped.push(r.data.title)
          continue
        }
        ctx.store.update(r.id, { state: 'approved', approvedBy: ctx.actor, approvedAt: nowIso() }, { silent: true })
        n++
      }
      if (body?.id && skipped.length) throw new ApiError(400, 'Each task needs exactly one Accountable (A) before it can be approved')
      if (n) audit(ctx, 'approve', T_RACI, O, `Approved ${n} RACI row${n === 1 ? '' : 's'}`)
      return { approved: n, skipped }
    },

    addRaciRow(ctx, body) {
      const title = String(body?.title || '').trim()
      if (title.length < 4) throw new ApiError(400, 'Describe the privacy task')
      const n = ctx.store.count(T_RACI, ctx.org!.id)
      return ctx.store.create(T_RACI, ctx.org!.id, { key: `custom_${n + 1}`, title, area: 'Custom', order: 100 + n, cells: {}, state: 'draft', origin: 'human' }, { actor: ctx.actor })
    },

    removeRaciRow(ctx, body) {
      const r = mine<any>(ctx, body?.id, T_RACI)
      ctx.store.remove(r.id, { actor: ctx.actor })
      return { ok: true }
    },

    // ---------------- committee
    async draftCharter(ctx) {
      const O = ctx.org!.id
      let comm = ctx.store.find<any>(T_COMM, O, () => true)
      const { data: method } = methodOf(ctx)
      const members = comm?.data.members?.length ? comm.data.members : defaultMembers(ctx)
      const text = await ctx.ai.text({ task: 'governance.draftCharter', prompt: `Draft a privacy steering committee charter for ${ctx.org!.data.name}. Members: ${JSON.stringify(members.map((m: any) => ({ name: ctx.store.get<any>(m.personId)?.data?.name, role: m.role })))}. Risk appetite: ${method.appetite}. Laws: ${frameworksInScope(ctx).join(', ')}. Use Markdown.`, fallback: () => charterTemplate(ctx, members, method.appetite) })
      if (!comm) comm = ctx.store.create(T_COMM, O, { name: 'Privacy Steering Committee', cadence: 'monthly', members, chairPersonId: members.find((m: any) => m.role === 'Chair')?.personId || null, charterMd: text, charterStatus: 'proposed', origin: 'ai' }, { silent: true })
      else comm = ctx.store.update(comm.id, { charterMd: text, charterStatus: 'proposed', origin: 'ai', approvedBy: null, approvedAt: null }, { silent: true })
      audit(ctx, 'create', T_COMM, comm.id, 'AI drafted the steering committee charter')
      return comm
    },

    saveCommittee(ctx, body) {
      const O = ctx.org!.id
      const comm = ctx.store.find<any>(T_COMM, O, () => true)
      const patch: any = {}
      if (body?.name !== undefined) patch.name = String(body.name)
      if (body?.cadence) patch.cadence = body.cadence
      if (Array.isArray(body?.members)) {
        patch.members = body.members.filter((m: any) => m?.personId)
        patch.chairPersonId = patch.members.find((m: any) => m.role === 'Chair')?.personId || null
      }
      if (body?.charterMd !== undefined) {
        patch.charterMd = String(body.charterMd)
        patch.charterStatus = 'draft'
        patch.approvedBy = null
        patch.approvedAt = null
      }
      const out = comm ? ctx.store.update(comm.id, patch, { silent: true }) : ctx.store.create(T_COMM, O, { name: 'Privacy Steering Committee', cadence: 'monthly', members: [], charterMd: '', charterStatus: 'draft', ...patch }, { silent: true })
      audit(ctx, 'update', T_COMM, out.id, body?.charterMd !== undefined ? 'Edited the committee charter' : 'Updated the steering committee')
      return out
    },

    approveCharter(ctx) {
      const comm = ctx.store.find<any>(T_COMM, ctx.org!.id, () => true)
      if (!comm?.data.charterMd) throw new ApiError(400, 'Draft the charter first')
      const out = ctx.store.update(comm.id, { charterStatus: 'approved', approvedBy: ctx.actor, approvedAt: nowIso() }, { silent: true })
      audit(ctx, 'approve', T_COMM, comm.id, 'Approved the steering committee charter')
      return out
    },

    async newMeeting(ctx, body) {
      const O = ctx.org!.id
      let comm = ctx.store.find<any>(T_COMM, O, () => true)
      if (!comm) comm = ctx.store.create(T_COMM, O, { name: 'Privacy Steering Committee', cadence: 'monthly', members: defaultMembers(ctx), charterMd: '', charterStatus: 'draft' }, { silent: true })
      const when = body?.scheduledFor ? new Date(body.scheduledFor).toISOString() : ahead(7)
      const agenda = await buildAgenda(ctx, when)
      const title = String(body?.title || '').trim() || `${comm.data.name} — ${new Date(when).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}`
      const m = ctx.store.create(T_MEET, O, { committeeId: comm.id, title, scheduledFor: when, status: 'scheduled', attendees: (comm.data.members || []).map((x: any) => x.personId), agenda, agendaBuiltAt: nowIso(), minutesMd: '', decisions: [], actions: [] }, { silent: true })
      for (const mem of comm.data.members || []) {
        const p = ctx.store.get<any>(mem.personId)
        if (p?.data?.email) ctx.mail(p.data.email, `${ctx.org!.data.name}: ${title} on ${fmtDay(when)}`, `Hi ${firstName(p.data.name)},\n\nThe next ${comm.data.name} meeting is on **${fmtDay(when)}**. The agenda has ${agenda.length} items, built from live work:\n\n${agenda.map((a: any) => `- ${a.title}`).join('\n')}\n\n[Open the meeting](/o/${O}/governance/committee/${m.id})`, { kind: 'notice', link: `/o/${O}/governance/committee/${m.id}` })
      }
      audit(ctx, 'create', T_MEET, m.id, `Scheduled “${title}” for ${fmtDay(when)} — agenda built automatically (${agenda.length} items)`)
      return m
    },

    async refreshAgenda(ctx, body) {
      const m = mine<any>(ctx, body?.id, T_MEET)
      if (m.data.status === 'held') throw new ApiError(400, 'This meeting has already been held')
      const agenda = await buildAgenda(ctx, m.data.scheduledFor)
      return ctx.store.update(m.id, { agenda, agendaBuiltAt: nowIso() }, { silent: true })
    },

    toggleAgendaItem(ctx, body) {
      const m = mine<any>(ctx, body?.id, T_MEET)
      const agenda = (m.data.agenda || []).map((a: any) => (a.id === body?.itemId ? { ...a, done: !a.done } : a))
      return ctx.store.update(m.id, { agenda }, { silent: true })
    },

    async draftAgendaSummary(ctx, body) {
      const m = mine<any>(ctx, body?.id, T_MEET)
      const text = await ctx.ai.text({ task: 'governance.draftAgendaSummary', prompt: `Write a short briefing for the privacy steering committee of ${ctx.org!.data.name} from this agenda, with suggested decisions: ${JSON.stringify(m.data.agenda)}`, fallback: () => agendaSummary(ctx, m) })
      return ctx.store.update(m.id, { summaryMd: text, summaryStatus: 'proposed' }, { silent: true })
    },

    decideSummary(ctx, body) {
      const m = mine<any>(ctx, body?.id, T_MEET)
      return ctx.store.update(m.id, { summaryStatus: body?.accept ? 'accepted' : 'dismissed' }, { silent: true })
    },

    saveMinutes(ctx, body) {
      const m = mine<any>(ctx, body?.id, T_MEET)
      const out = ctx.store.update(m.id, { minutesMd: String(body?.minutesMd || '') }, { silent: true })
      audit(ctx, 'update', T_MEET, m.id, `Saved the minutes of “${m.data.title}”`)
      return out
    },

    addDecision(ctx, body) {
      const m = mine<any>(ctx, body?.id, T_MEET)
      const text = String(body?.text || '').trim()
      if (text.length < 5) throw new ApiError(400, 'Write the decision')
      const decisions = [...(m.data.decisions || []), { id: `dc${Date.now()}`, text, decidedBy: 'Committee', recordedBy: ctx.actor, at: nowIso() }]
      const out = ctx.store.update(m.id, { decisions }, { silent: true })
      audit(ctx, 'create', T_MEET, m.id, `Recorded a committee decision: “${text.slice(0, 90)}”`)
      return out
    },

    addMeetingAction(ctx, body) {
      const m = mine<any>(ctx, body?.id, T_MEET)
      const text = String(body?.text || '').trim()
      if (text.length < 5) throw new ApiError(400, 'Describe the action')
      const p = body?.ownerPersonId ? ctx.store.get<any>(body.ownerPersonId) : null
      const dueAt = body?.dueAt ? new Date(body.dueAt).toISOString() : ahead(14)
      const t = ctx.task({ title: text, detail: `Action from “${m.data.title}”.`, module: 'governance', refType: T_MEET, refId: m.id, assigneePersonId: p?.id, assigneeUserId: p?.data?.userId || undefined, dueAt, priority: body?.priority || 'normal' })
      if (p?.data?.email) ctx.mail(p.data.email, `${ctx.org!.data.name}: a committee action for you`, `Hi ${firstName(p.data.name)},\n\nThe ${ctx.org!.data.name} privacy steering committee gave you an action:\n\n> **${text}**\n\nDue by **${fmtDay(dueAt)}**.\n\nThank you,\n${ctx.actor}`, { kind: 'notice' })
      const actions = [...(m.data.actions || []), { id: `ac${Date.now()}`, text, ownerPersonId: p?.id || null, dueAt, taskId: t.id }]
      return ctx.store.update(m.id, { actions }, { silent: true })
    },

    closeMeeting(ctx, body) {
      const m = mine<any>(ctx, body?.id, T_MEET)
      const out = ctx.store.update(m.id, { status: 'held', heldAt: nowIso() }, { silent: true })
      const comm = ctx.store.get<any>(m.data.committeeId)
      for (const mem of comm?.data.members || []) {
        const p = ctx.store.get<any>(mem.personId)
        if (p?.data?.email) ctx.mail(p.data.email, `${ctx.org!.data.name}: minutes of ${m.data.title}`, `Hi ${firstName(p.data.name)},\n\nThe minutes of **${m.data.title}** (${fmtDay(m.data.scheduledFor)}) are ready.\n\n**Decisions**\n${(m.data.decisions || []).map((d: any) => `- ${d.text}`).join('\n') || '- None'}\n\n**Actions**\n${(m.data.actions || []).map((a: any) => `- ${a.text}`).join('\n') || '- None'}\n\n[Open the meeting](/o/${ctx.org!.id}/governance/committee/${m.id})`, { kind: 'notice', link: `/o/${ctx.org!.id}/governance/committee/${m.id}` })
      }
      audit(ctx, 'update', T_MEET, m.id, `Marked “${m.data.title}” as held and sent the minutes`)
      return out
    },

    // ---------------- appointments
    saveAppointment(ctx, body) {
      const O = ctx.org!.id
      const kind = String(body?.kind || '')
      if (!(APPT_KINDS as readonly string[]).includes(kind)) throw new ApiError(400, 'Unknown appointment')
      syncAppointments(ctx)
      const cur = ctx.store.find<any>(T_APPT, O, { kind })!
      const p = body?.personId ? ctx.store.get<any>(body.personId) : null
      const name = String(body?.name || p?.data?.name || '').trim()
      if (!name) throw new ApiError(400, 'Enter a name or choose a person')
      const email = String(body?.email || p?.data?.email || '').trim()
      const phone = String(body?.phone || p?.data?.phone || '').trim()
      let contactId = cur.data.contactId
      const ck = CONTACT_KIND[kind]
      if (ck) {
        const contact = (contactId && ctx.store.get<any>(contactId)) || ctx.store.find<any>('contact', O, { kind: ck })
        const cdata = { kind: ck, name: body?.company ? `${body.company} (${name})` : name, email, phone }
        contactId = contact ? ctx.store.update(contact.id, cdata, { actor: ctx.actor }).id : ctx.store.create('contact', O, cdata, { actor: ctx.actor }).id
      }
      const out = ctx.store.update(cur.id, { status: 'appointed', personId: p?.id || null, name, email, phone, company: body?.company || '', startDate: body?.startDate || nowIso().slice(0, 10), reportingLine: body?.reportingLine || cur.data.reportingLine || '', notes: body?.notes ?? cur.data.notes, contactId, candidate: '', appointedBy: ctx.actor, appointedAt: nowIso() }, { silent: true })
      for (const t of ctx.store.list<any>('task', O, { status: 'open' })) if (kind === 'eu_representative' && /eu representative/i.test(t.data.title)) ctx.store.update(t.id, { status: 'done', completedAt: nowIso(), completedBy: ctx.actor }, { silent: true })
      audit(ctx, 'update', T_APPT, cur.id, `Appointed ${name} as ${APPT_TITLE[kind]} — the contact now appears in notices`)
      return out
    },

    removeAppointment(ctx, body) {
      const cur = ctx.store.find<any>(T_APPT, ctx.org!.id, { kind: String(body?.kind || '') })
      if (!cur) throw new ApiError(404, 'Not found')
      audit(ctx, 'update', T_APPT, cur.id, `Ended the appointment of ${cur.data.name} as ${APPT_TITLE[cur.data.kind]}`)
      return ctx.store.update(cur.id, { status: 'not_appointed', personId: null, name: '', email: '', phone: '', company: '', startDate: null }, { silent: true })
    },

    saveConflictCheck(ctx, body) {
      const cur = ctx.store.find<any>(T_APPT, ctx.org!.id, { kind: String(body?.kind || 'dpo') })
      if (!cur) throw new ApiError(404, 'Not found')
      return ctx.store.update(cur.id, { conflictCheck: body?.checks || {}, conflictNotes: body?.notes ?? cur.data.conflictNotes ?? '', conflictCheckedBy: ctx.actor, conflictCheckedAt: nowIso() }, { silent: true })
    },

    // ---------------- risk method + register
    saveRiskMethod(ctx, body) {
      const O = ctx.org!.id
      const { rec, data } = methodOf(ctx)
      const appetite = Math.max(1, Math.min(25, Number(body?.appetite ?? data.appetite) || data.appetite))
      const patch: any = { appetite, escalation: escalationText(appetite), status: 'draft', approvedBy: null, approvedAt: null }
      if (Array.isArray(body?.likelihoodLabels) && body.likelihoodLabels.length === 5) patch.likelihoodLabels = body.likelihoodLabels
      if (Array.isArray(body?.impactLabels) && body.impactLabels.length === 5) patch.impactLabels = body.impactLabels
      if (body?.statementMd !== undefined) patch.statementMd = String(body.statementMd)
      const out = rec ? ctx.store.update(rec.id, { ...patch, version: (rec.data.version || 1) + 1 }, { silent: true }) : ctx.store.create(T_METHOD, O, { ...DEFAULT_METHOD, ...patch }, { silent: true })
      audit(ctx, 'update', T_METHOD, out.id, `Updated the risk method (appetite ${appetite})`)
      return out
    },

    async draftAppetite(ctx) {
      const { rec, data } = methodOf(ctx)
      const text = await ctx.ai.text({ task: 'governance.draftAppetite', prompt: `Write a short privacy risk-appetite statement for ${ctx.org!.data.name} (${ctx.org!.data.description}). The 5×5 matrix has bands Low 1–4, Medium 5–9, High 10–14, Critical 15–25; committee acceptance from ${data.appetite}.`, fallback: () => appetiteStatement(ctx, data.appetite) })
      return rec ? ctx.store.update(rec.id, { statementMd: text, statementOrigin: 'ai' }, { silent: true }) : ctx.store.create(T_METHOD, ctx.org!.id, { ...DEFAULT_METHOD, escalation: escalationText(data.appetite), statementMd: text, statementOrigin: 'ai', status: 'draft' }, { silent: true })
    },

    approveRiskMethod(ctx) {
      const { rec, data } = methodOf(ctx)
      const out = rec ? ctx.store.update(rec.id, { status: 'approved', approvedBy: ctx.actor, approvedAt: nowIso() }, { silent: true }) : ctx.store.create(T_METHOD, ctx.org!.id, { ...DEFAULT_METHOD, escalation: escalationText(data.appetite), statementMd: appetiteStatement(ctx, data.appetite), status: 'approved', approvedBy: ctx.actor, approvedAt: nowIso() }, { silent: true })
      audit(ctx, 'approve', T_METHOD, out.id, `Approved the risk method (appetite ${data.appetite})`)
      return out
    },

    addRisk(ctx, body) {
      const title = String(body?.title || '').trim()
      if (title.length < 5) throw new ApiError(400, 'Give the risk a title')
      const likelihood = Math.max(1, Math.min(5, Number(body?.likelihood) || 3))
      const impact = Math.max(1, Math.min(5, Number(body?.impact) || 3))
      return ctx.store.create('risk', ctx.org!.id, { sourceModule: 'governance', sourceType: 'org', sourceId: ctx.org!.id, title, description: String(body?.description || ''), likelihood, impact, score: likelihood * impact, treatment: String(body?.treatment || ''), ownerPersonId: body?.ownerPersonId || null, status: 'open', origin: 'human' }, { actor: ctx.actor })
    },

    updateRisk(ctx, body) {
      const r = mine<any>(ctx, body?.id, 'risk')
      const likelihood = Math.max(1, Math.min(5, Number(body?.likelihood ?? r.data.likelihood) || 1))
      const impact = Math.max(1, Math.min(5, Number(body?.impact ?? r.data.impact) || 1))
      const patch: any = { likelihood, impact, score: likelihood * impact }
      for (const k of ['title', 'description', 'treatment', 'ownerPersonId']) if (body?.[k] !== undefined) patch[k] = body[k]
      return ctx.store.update(r.id, patch, { actor: ctx.actor })
    },

    decideRisk(ctx, body) {
      const r = mine<any>(ctx, body?.id, 'risk')
      const decision = String(body?.decision || '')
      const map: Record<string, string> = { accept: 'accepted', mitigate: 'mitigated', close: 'closed', reopen: 'open', reject: 'rejected', confirm: 'open' }
      const status = map[decision]
      if (!status) throw new ApiError(400, 'Unknown decision')
      const { data: method } = methodOf(ctx)
      const above = scoreOf(r) >= method.appetite
      const note = String(body?.note || '').trim()
      if (decision === 'accept' && above && note.length < 10) throw new ApiError(400, `This risk scores ${scoreOf(r)}, above the appetite of ${method.appetite}: record the committee decision in the note`)
      const patch: any = { status, decisionNote: note, decidedBy: ctx.actor, decidedAt: nowIso() }
      if (decision === 'accept') Object.assign(patch, { acceptedBy: ctx.actor, acceptedAt: nowIso(), acceptanceNote: note, committeeAcceptance: above, reviewAt: ahead(90) })
      const out = ctx.store.update(r.id, patch, { actor: ctx.actor })
      audit(ctx, decision, 'risk', r.id, `${decision === 'accept' ? 'Accepted' : decision === 'mitigate' ? 'Marked as mitigated' : decision === 'close' ? 'Closed' : decision === 'reject' ? 'Rejected' : 'Reopened'} the risk “${r.data.title}”${note ? ` — ${note.slice(0, 80)}` : ''}`)
      return out
    },

    // ---------------- roadmap
    addRoadmapItem(ctx, body) {
      const title = String(body?.title || '').trim()
      if (title.length < 4) throw new ApiError(400, 'Give the item a title')
      const dueAt = body?.dueAt ? new Date(body.dueAt).toISOString() : ahead(60)
      return ctx.store.create(T_ROAD, ctx.org!.id, { title, sourceType: body?.sourceType || 'manual', sourceId: body?.sourceId || null, href: body?.href || null, ownerPersonId: body?.ownerPersonId || null, effort: body?.effort || 'M', priority: body?.priority || 'normal', status: body?.status || 'planned', dueAt, quarter: quarterOf(dueAt), deadlineKey: body?.deadlineKey || null, origin: 'human' }, { actor: ctx.actor })
    },

    updateRoadmapItem(ctx, body) {
      const r = mine<any>(ctx, body?.id, T_ROAD)
      const patch: any = {}
      for (const k of ['title', 'ownerPersonId', 'effort', 'priority', 'status', 'deadlineKey', 'notes']) if (body?.[k] !== undefined) patch[k] = body[k]
      if (body?.dueAt) {
        patch.dueAt = new Date(body.dueAt).toISOString()
        patch.quarter = quarterOf(patch.dueAt)
      }
      return ctx.store.update(r.id, patch, { actor: ctx.actor })
    },

    removeRoadmapItem(ctx, body) {
      const r = mine<any>(ctx, body?.id, T_ROAD)
      ctx.store.remove(r.id, { actor: ctx.actor })
      return { ok: true }
    },

    async suggestRoadmap(ctx) {
      const O = ctx.org!.id
      const cands = await roadmapCandidates(ctx)
      const made = cands.map((c) => ctx.store.create(T_ROAD, O, { sourceType: c.sourceType, sourceId: c.sourceId || null, href: c.href || null, ownerPersonId: c.ownerPersonId || null, effort: c.effort, priority: c.priority, status: 'proposed', dueAt: c.dueAt, quarter: quarterOf(c.dueAt), deadlineKey: c.deadlineKey || null, title: c.title, origin: 'ai', module: c.module || null }, { silent: true }))
      audit(ctx, 'create', T_ROAD, O, made.length ? `AI suggested ${made.length} roadmap items from live work, risks and legal deadlines` : 'Roadmap suggestions found nothing new')
      return { count: made.length }
    },

    decideRoadmap(ctx, body) {
      const ids: string[] = body?.all ? ctx.store.list<any>(T_ROAD, ctx.org!.id, { status: 'proposed' }).map((r) => r.id) : [String(body?.id || '')]
      for (const id of ids) {
        const r = mine<any>(ctx, id, T_ROAD)
        if (body?.accept) ctx.store.update(r.id, { status: 'planned', acceptedBy: ctx.actor }, { silent: true })
        else ctx.store.remove(r.id, { silent: true })
      }
      if (body?.accept && ids.length) audit(ctx, 'update', T_ROAD, ctx.org!.id, `Added ${ids.length} suggested item${ids.length === 1 ? '' : 's'} to the roadmap`)
      return { done: ids.length }
    },

    async estimateRoadmap(ctx) {
      const O = ctx.org!.id
      const text = await ctx.ai.text({ task: 'governance.estimateRoadmap', prompt: `Summarise this privacy roadmap for the leadership of ${ctx.org!.data.name}, with effort estimates and a suggested sequence: ${JSON.stringify(ctx.store.list<any>(T_ROAD, O).map((r) => r.data))}`, fallback: () => roadmapSummary(ctx) })
      for (const s of ctx.store.list(T_SUM, O, { kind: 'roadmap', status: 'proposed' })) ctx.store.remove(s.id, { silent: true })
      return ctx.store.create(T_SUM, O, { kind: 'roadmap', body: text, status: 'proposed', origin: 'ai' }, { silent: true })
    },

    decideSummaryNote(ctx, body) {
      const s = mine<any>(ctx, body?.id, T_SUM)
      return ctx.store.update(s.id, { status: body?.accept ? 'accepted' : 'dismissed', decidedBy: ctx.actor }, { silent: true })
    },
  },

  gates(ctx) {
    const O = ctx.org!.id
    const appts = appointments(ctx)
    const required = appts.filter((a) => a.req.required === 'yes')
    const missing = required.filter((a) => a.rec?.data.status !== 'appointed')
    const comm = ctx.store.find<any>(T_COMM, O, () => true)
    const rows = ctx.store.list<any>(T_RACI, O)
    const approved = rows.filter((r) => r.data.state === 'approved').length
    const { rec: method } = methodOf(ctx)
    return [
      { phase: 1 as const, label: 'Required appointments recorded', ok: missing.length === 0, detail: missing.length ? `Missing: ${missing.map((a) => APPT_TITLE[a.kind]).join(', ')}` : `${required.length} required, all recorded`, href: `/o/${O}/governance/appointments` },
      { phase: 1 as const, label: 'Committee charter approved', ok: comm?.data.charterStatus === 'approved', detail: comm ? `Charter ${comm.data.charterStatus}` : 'No committee yet', href: `/o/${O}/governance/committee?tab=charter` },
      { phase: 1 as const, label: 'RACI chart approved', ok: rows.length > 0 && approved === rows.length, detail: rows.length ? `${approved} of ${rows.length} rows approved` : 'Not drafted yet', href: `/o/${O}/governance/raci` },
      { phase: 1 as const, label: 'Risk method approved', ok: method?.data.status === 'approved', detail: method ? `Appetite ${method.data.appetite}, ${method.data.status}` : 'Not set yet', href: `/o/${O}/governance/risks` },
    ]
  },

  workItems(ctx) {
    const O = ctx.org!.id
    const items: WorkItem[] = []
    const now = Date.now()
    for (const a of appointments(ctx)) if (a.req.required === 'yes' && a.rec?.data.status !== 'appointed') items.push({ title: `Appoint the ${APPT_TITLE[a.kind]} (${a.req.basis[0]})`, severity: 'high', href: `/o/${O}/governance/appointments`, module: 'governance', due: a.kind === 'eu_representative' ? ahead(9) : undefined })
    const { data: method, rec: methodRec } = methodOf(ctx)
    for (const r of openRisks(ctx).filter((r) => scoreOf(r) >= method.appetite)) items.push({ title: `Committee decision needed: ${r.data.title} (score ${scoreOf(r)})`, severity: 'high', href: `/o/${O}/governance/risks`, module: 'governance' })
    const rows = ctx.store.list<any>(T_RACI, O)
    const pending = rows.filter((r) => r.data.state !== 'approved').length
    if (pending) items.push({ title: `Approve ${pending} RACI row${pending === 1 ? '' : 's'}`, severity: 'medium', href: `/o/${O}/governance/raci`, module: 'governance' })
    const comm = ctx.store.find<any>(T_COMM, O, () => true)
    if (comm && comm.data.charterStatus !== 'approved') items.push({ title: 'Approve the steering committee charter', severity: 'medium', href: `/o/${O}/governance/committee?tab=charter`, module: 'governance' })
    if (methodRec && methodRec.data.status !== 'approved') items.push({ title: 'Approve the risk method and appetite', severity: 'medium', href: `/o/${O}/governance/risks`, module: 'governance' })
    if (comm) {
      const meetings = ctx.store.list<any>(T_MEET, O)
      const next = meetings.filter((m) => m.data.status === 'scheduled').sort((a, b) => String(a.data.scheduledFor).localeCompare(String(b.data.scheduledFor)))[0]
      const last = meetings.filter((m) => m.data.status === 'held').sort((a, b) => String(b.data.scheduledFor).localeCompare(String(a.data.scheduledFor)))[0]
      const cadenceDays = comm.data.cadence === 'quarterly' ? 91 : 30
      if (next) items.push({ title: `${comm.data.name} meets on ${fmtDay(next.data.scheduledFor)} — agenda ready`, severity: 'low', href: `/o/${O}/governance/committee/${next.id}`, module: 'governance', due: next.data.scheduledFor })
      else if (!last || new Date(last.data.scheduledFor).getTime() + (cadenceDays - 7) * DAY < now) items.push({ title: `Schedule the next ${comm.data.name} meeting`, severity: 'medium', href: `/o/${O}/governance/committee`, module: 'governance', due: last ? iso(new Date(last.data.scheduledFor).getTime() + cadenceDays * DAY) : undefined })
    }
    for (const r of ctx.store.list<any>(T_ROAD, O).filter((r) => !['done', 'proposed'].includes(r.data.status) && r.data.dueAt && new Date(r.data.dueAt).getTime() < now)) items.push({ title: `Roadmap item overdue: ${r.data.title}`, severity: 'medium', href: `/o/${O}/governance/roadmap`, module: 'governance', due: r.data.dueAt })
    return items
  },

  metrics(ctx) {
    const O = ctx.org!.id
    const { data: method } = methodOf(ctx)
    const required = appointments(ctx).filter((a) => a.req.required === 'yes')
    const done = required.filter((a) => a.rec?.data.status === 'appointed').length
    const road = ctx.store.list<any>(T_ROAD, O).filter((r) => r.data.status !== 'proposed')
    return [
      { key: 'risks_above_appetite', label: 'Open risks above appetite', value: openRisks(ctx).filter((r) => scoreOf(r) >= method.appetite).length, good: 'down' as const },
      { key: 'appointments_complete', label: 'Required appointments made', value: required.length ? Math.round((done / required.length) * 100) : 100, unit: '%', good: 'up' as const },
      { key: 'roadmap_done', label: 'Roadmap done', value: road.length ? Math.round((road.filter((r) => r.data.status === 'done').length / road.length) * 100) : 0, unit: '%', good: 'up' as const },
    ]
  },

  seed,

  onOrgCreated(ctx) {
    syncAppointments(ctx)
  },
})

function defaultMembers(ctx: Ctx) {
  const people = ctx.store.list<any>('person', ctx.org!.id).filter((p) => p.data.isEmployee)
  const pick = (re: RegExp) => people.find((p) => re.test(p.data.title || ''))
  const out: Array<{ personId: string; role: string }> = []
  const ceo = pick(/chief executive|ceo|managing director|medical director/i)
  const dpo = pick(/data protection|privacy officer|compliance/i)
  const cto = pick(/chief technology|cto|head of it/i)
  if (ceo) out.push({ personId: ceo.id, role: 'Chair' })
  if (dpo) out.push({ personId: dpo.id, role: 'Secretary' })
  if (cto) out.push({ personId: cto.id, role: 'Member' })
  return out
}
