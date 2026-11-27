// Server module: rights — privacy requests (DSRs) with legal clocks, routing to system owners,
// demo connectors, AI-drafted responses, secure download page, public request portal and UK complaints.
import { catalog } from '../catalog/index'
import { ApiError, defineServerModule } from '../core/module'
import type { Ctx, Rec } from '../core/module'

const REQ = 'rights.request'
const TASK = 'rights.task'
const CMP = 'rights.complaint'
const DAY = 86400000
const HOUR = 3600000
const DEMO_CODE = '246810'

type Regime = 'dpdp' | 'gdpr' | 'uk_gdpr'

const EEA = new Set(catalog.countries.filter((c) => c.eea).map((c) => c.code))

const TYPE_LABEL: Record<string, string> = {
  access: 'Access',
  rectification: 'Correction',
  correction: 'Correction',
  erasure: 'Erasure',
  restriction: 'Restriction',
  portability: 'Portability',
  objection: 'Objection',
  automated_decision: 'Automated decision review',
  withdraw_consent: 'Consent withdrawal',
  grievance: 'Grievance',
  nomination: 'Nomination',
  complaint: 'Complaint',
}
const LAW_LABEL: Record<string, string> = { dpdp: 'DPDP (India)', gdpr: 'GDPR (EU)', uk_gdpr: 'UK GDPR' }

/** Systems that answer requests by themselves in the demo (a "connector" finds, exports, corrects or deletes). */
const CONNECTORS = new Set(['sys_cycle_backend', 'sys_eu_cluster', 'sys_support', 'sys_kv_his', 'sys_pc_lms', 'sys_pc_crm'])

const OPEN = new Set(['unverified', 'verified', 'in_progress', 'on_hold', 'awaiting_requester', 'review', 'approved'])
const CLOSED = new Set(['completed', 'refused', 'closed_unverified'])

// ------------------------------------------------------------------ small helpers
const iso = (t: number | Date) => new Date(t).toISOString()
const tLabel = (t: string) => TYPE_LABEL[t] || t
const firstName = (n: string) => String(n || 'there').replace(/^(Dr|Mr|Mrs|Ms|Prof)\.?\s+/i, '').split(' ')[0]

function mask(v: string) {
  const s = String(v || '')
  if (s.includes('@')) {
    const [u, d] = s.split('@')
    return `${u.charAt(0)}•••@${d}`
  }
  const digits = s.replace(/\D/g, '')
  return digits.length > 4 ? `•••••${digits.slice(-4)}` : s
}

function fmtDay(v: string | number | Date) {
  return new Date(v).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

function hashNum(s: string, min: number, max: number) {
  let h = 0
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return min + (h % (max - min + 1))
}

function regimeFor(country: string, org: Rec | null): Regime {
  const c = String(country || '').toUpperCase()
  if (c === 'IN') return 'dpdp'
  if (c === 'GB' || c === 'UK') return 'uk_gdpr'
  if (EEA.has(c)) return 'gdpr'
  return org?.data?.region === 'eu' ? 'gdpr' : 'dpdp'
}

function addMonths(at: string, months: number): Date {
  const d = new Date(at)
  const day = d.getUTCDate()
  d.setUTCDate(1)
  d.setUTCMonth(d.getUTCMonth() + months)
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()
  d.setUTCDate(Math.min(day, last))
  return d
}

function publishedDays(org: Rec | null) {
  return Math.min(90, Math.max(1, Number(org?.data?.dsrPublishedDays) || 30))
}

/** GDPR/UK: one calendar month from receipt (+ extension months; UK adds stopped-clock days). DPDP: the published period (≤ 90 days). */
function computeDue(org: Rec | null, d: any): string {
  if (d.regime === 'dpdp') return iso(new Date(d.receivedAt).getTime() + publishedDays(org) * DAY)
  const due = addMonths(d.receivedAt, 1 + (d.extension?.months || 0))
  return iso(due.getTime() + (d.regime === 'uk_gdpr' ? d.pausedDays || 0 : 0) * DAY)
}

function ev(by: string, text: string, tone?: string, at?: string) {
  return { at: at || iso(Date.now()), text, by, tone: tone || null }
}
function withEv(rec: Rec, by: string, text: string, tone?: string) {
  return [...(rec.data.history || []), ev(by, text, tone)]
}

function prefix(ctx: Ctx) {
  const map: Record<string, string> = { org_nirvaya: 'NV', org_kaveri: 'KV', org_peridot: 'PC' }
  return map[ctx.org!.id] || String(ctx.org!.data.slug || ctx.org!.data.name || 'XX').replace(/[^a-z]/gi, '').slice(0, 2).toUpperCase()
}

function nextRef(ctx: Ctx, type: string, kind: string, start: number) {
  const nums = ctx.store
    .list(type, ctx.org!.id)
    .map((r) => parseInt(String(r.data.ref || '').split('-').pop() || '', 10))
    .filter((n) => Number.isFinite(n))
  const n = (nums.length ? Math.max(...nums) : start) + 1
  return `${prefix(ctx)}-${kind}-${String(n).padStart(4, '0')}`
}

function getReq(ctx: Ctx, id: string): Rec {
  const r = ctx.store.get(id)
  if (!r || r.type !== REQ || r.orgId !== ctx.org!.id) throw new ApiError(404, 'Request not found')
  return r
}

function findByRef(ctx: Ctx, ref: string): Rec {
  const want = String(ref || '').trim().toUpperCase()
  const r = want ? ctx.store.find(REQ, ctx.org!.id, (d: any) => String(d.ref || '').toUpperCase() === want) : null
  if (!r) throw new ApiError(404, 'We could not find a request with that reference number. Check the number in your confirmation email.')
  return r
}

function checkCode(code: any) {
  if (!/^\d{6}$/.test(String(code || '').trim())) throw new ApiError(400, 'Enter the 6-digit code we sent you.')
}

function contactOf(ctx: Ctx, kind: string) {
  return ctx.store.find('contact', ctx.org!.id, { kind } as any)?.data || null
}

function tasksOf(ctx: Ctx, requestId: string) {
  return ctx.store.list(TASK, ctx.org!.id, { requestId } as any)
}

function personName(ctx: Ctx, id: string | null | undefined) {
  return (id && ctx.store.get(id)?.data?.name) || ''
}

// ------------------------------------------------------------------ demo connectors
function connectorResult(sys: Rec, req: Rec, at: string) {
  const d = req.data
  const key = String(d.requesterEmail || d.requesterPhone || d.requesterName)
  const n = (a: number, b: number, salt = '') => hashNum(key + sys.id + salt, a, b)
  const created = fmtDay(Date.now() - n(120, 900) * DAY)
  let items: Array<{ label: string; value: string }> = []
  if (/cycle_backend|eu_cluster/.test(sys.id)) {
    items = [
      { label: 'Account', value: `${d.requesterEmail || d.requesterPhone}, created ${created}` },
      { label: 'Cycle log entries', value: String(n(120, 640)) },
      { label: 'Symptom and mood notes', value: String(n(10, 90, 's')) },
      { label: 'Predictions shown', value: String(n(6, 28, 'p')) },
      { label: 'Devices', value: n(0, 1, 'd') ? 'Pixel 7 (Android 15)' : 'iPhone 14 (iOS 19)' },
    ]
  } else if (/support/.test(sys.id)) {
    const subjects = ['Login code not arriving', 'Question about pregnancy mode', 'How do I export my data?', 'Reminders stopped after the update']
    items = [
      { label: 'Support tickets', value: `${n(1, 4)} (latest: "${subjects[n(0, 3, 'x')]}")` },
      { label: 'Chat transcripts', value: String(n(0, 3, 'c')) },
    ]
  } else if (/kv_his/.test(sys.id)) {
    items = [
      { label: 'Patient record (UHID)', value: `KLH-${n(100000, 999999)}` },
      { label: 'Visits', value: `${n(2, 14)} out-patient visits, ${n(0, 2, 'a')} admissions` },
      { label: 'Documents', value: `${n(3, 25, 'l')} lab reports, ${n(1, 6, 'r')} prescriptions and discharge summaries` },
    ]
  } else {
    items = [{ label: 'Records linked to this person', value: String(n(1, 40)) }]
  }
  const t = d.requestType
  let summary = `Found ${items.length} kinds of data — exported automatically by the connector.`
  if (t === 'erasure') summary = 'Deleted automatically by the connector. Backups roll off within 35 days.'
  else if (t === 'rectification' || t === 'correction') summary = 'Correction applied automatically by the connector.'
  else if (t === 'withdraw_consent' || t === 'objection' || t === 'restriction') summary = 'Processing flag switched off automatically by the connector.'
  return { found: true, summary, items, by: `${sys.data.name} connector`, at }
}

/** EU users live in the EU cluster and Indian users in India: drop the twin system that cannot hold this person's data. */
function regionFilter(systems: Rec[], regime: string) {
  const euOnly = (s: Rec) => /\bEU\b|Frankfurt/i.test(`${s.data.name} ${s.data.region || ''}`)
  if (regime === 'dpdp') return systems.filter((s) => !euOnly(s))
  const eu = systems.filter(euOnly)
  const same = (a: Rec, b: Rec) => JSON.stringify([...(a.data.dataCategories || [])].sort()) === JSON.stringify([...(b.data.dataCategories || [])].sort())
  return systems.filter((s) => !(s.data.kind === 'application' && s.data.country === 'IN' && eu.some((e) => e.data.vendorId && e.data.vendorId === s.data.vendorId && same(e, s))))
}

/** Routing from the register: activities whose subject categories include the requester's → their systems → one task per system. */
function routeRequest(ctx: Ctx, req: Rec, opts: { at?: string; quiet?: boolean } = {}) {
  const orgId = ctx.org!.id
  const d = req.data
  const cats = d.subjectCategory === 'children' ? ['children', 'app_users'] : [d.subjectCategory || 'app_users']
  const acts = ctx.store.list('activity', orgId).filter((a) => (a.data.subjectCategories || []).some((c: string) => cats.includes(c)))
  const bySys = new Map<string, string[]>()
  for (const a of acts) for (const sid of a.data.systemIds || []) bySys.set(sid, [...(bySys.get(sid) || []), a.data.ref || a.data.name])
  let systems = [...bySys.keys()].map((id) => ctx.store.get(id)).filter((s): s is Rec => !!s && s.orgId === orgId)
  systems = regionFilter(systems, d.regime)
  const existing = new Set(tasksOf(ctx, req.id).map((t) => t.data.systemId))
  const at = opts.at || iso(Date.now())
  const atMs = new Date(at).getTime()
  const dueMs = Math.max(atMs + DAY, Math.min(atMs + 14 * DAY, new Date(d.dueAt).getTime() - 3 * DAY))
  let auto = 0
  let manual = 0
  for (const s of systems) {
    if (existing.has(s.id)) continue
    const connector = CONNECTORS.has(s.id) || !!s.data.connector
    const owner = s.data.ownerPersonId ? ctx.store.get(s.data.ownerPersonId) : null
    const base = {
      requestId: req.id,
      ref: d.ref,
      requestType: d.requestType,
      regime: d.regime,
      requesterName: d.requesterName,
      requesterEmail: d.requesterEmail || '',
      requesterPhone: d.requesterPhone || '',
      details: d.details || '',
      systemId: s.id,
      systemName: s.data.name,
      activityRefs: bySys.get(s.id) || [],
      ownerPersonId: owner?.id || null,
      connector,
      dueAt: iso(dueMs),
    }
    if (connector) {
      ctx.store.create(TASK, orgId, { ...base, status: 'done', result: connectorResult(s, req, at), answeredAt: at, answeredBy: `${s.data.name} connector` }, { at })
      auto++
      continue
    }
    const coreTask = ctx.store.create(
      'task',
      orgId,
      {
        title: `Search ${s.data.name} for ${d.requesterName} (${d.ref})`,
        detail: `${tLabel(d.requestType)} request under ${LAW_LABEL[d.regime] || d.regime}. Look for data about ${d.requesterName} (${d.requesterEmail || d.requesterPhone}) and record what you find on the request page.`,
        module: 'rights',
        refType: REQ,
        refId: req.id,
        assigneePersonId: owner?.id || null,
        dueAt: iso(dueMs),
        priority: 'high',
        status: 'open',
      },
      { at, silent: !!opts.quiet },
    )
    ctx.store.create(TASK, orgId, { ...base, status: 'open', result: null, coreTaskId: coreTask.id }, { at })
    if (owner?.data?.email && !opts.quiet)
      ctx.mail(
        owner.data.email,
        `${ctx.org!.data.name}: please search ${s.data.name} for a privacy request (${d.ref})`,
        `Hi ${firstName(owner.data.name)},\n\nWe received a **${tLabel(d.requestType).toLowerCase()} request** from **${d.requesterName}**. The register says ${s.data.name} may hold their data (${(bySys.get(s.id) || []).join(', ')}).\n\nPlease search for ${d.requesterEmail || d.requesterPhone} and tell us what you find by **${fmtDay(dueMs)}**. The legal deadline for the whole request is ${fmtDay(d.dueAt)}.\n\nThank you,\nThe ${ctx.org!.data.name} privacy team`,
        { kind: 'rights.task' },
      )
    manual++
  }
  return { auto, manual, activities: acts.length, systems: systems.length }
}

// ------------------------------------------------------------------ AI fallbacks (believable drafts from the record data)
function responseDraft(ctx: Ctx, req: Rec, tasks: Rec[]) {
  const org = ctx.org!.data
  const d = req.data
  const dpo = contactOf(ctx, 'dpo')
  const grievance = contactOf(ctx, 'grievance_officer')
  const found = tasks.filter((t) => t.data.result?.found)
  const none = tasks.filter((t) => t.data.result && !t.data.result.found)
  const L: string[] = []
  L.push(`Dear ${firstName(d.requesterName)},`, '')
  const intro: Record<string, string> = {
    access: `Thank you for your request of ${fmtDay(d.receivedAt)} to see the personal data ${org.name} holds about you. We searched every system our register lists for ${d.subjectCategory === 'app_users' ? 'app users' : 'people like you'} and the results are below. Your full copy is in the secure download that comes with this letter.`,
    portability: `Thank you for your request of ${fmtDay(d.receivedAt)} for a copy of your data in a reusable format. The secure download contains your data as a JSON file.`,
    erasure: `Thank you for your request of ${fmtDay(d.receivedAt)} to delete your personal data. We have deleted your data from the systems listed below.`,
    rectification: `Thank you for telling us on ${fmtDay(d.receivedAt)} that some of your data was wrong. We have corrected it everywhere it is held.`,
    correction: `Thank you for telling us on ${fmtDay(d.receivedAt)} that some of your data was wrong. We have corrected it everywhere it is held.`,
    withdraw_consent: `We have recorded the withdrawal of your consent, received on ${fmtDay(d.receivedAt)}. We have stopped the processing that relied on it. This does not affect what we did before you withdrew consent.`,
    grievance: `Thank you for raising your grievance on ${fmtDay(d.receivedAt)}. We looked into it and this letter explains what we found and what we have done.`,
    nomination: `We have recorded your nomination, received on ${fmtDay(d.receivedAt)}. The person you nominated can exercise your rights if you die or become unable to do so.`,
    objection: `We received your objection on ${fmtDay(d.receivedAt)}. We have stopped the processing you objected to.`,
    restriction: `We received your request on ${fmtDay(d.receivedAt)} to limit how we use your data. We have restricted that processing.`,
    automated_decision: `We received your request on ${fmtDay(d.receivedAt)} for a person to review an automated decision. A member of our team has reviewed it.`,
  }
  L.push(intro[d.requestType] || intro.access, '')
  if (d.details) L.push(`> You wrote: "${String(d.details).slice(0, 220)}"`, '')
  L.push('## What we searched', '')
  for (const t of found) L.push(`- **${t.data.systemName}** — ${t.data.result.summary}${t.data.result.items?.length ? ` (${t.data.result.items.map((i: any) => `${i.label}: ${i.value}`).join('; ')})` : ''}`)
  for (const t of none) L.push(`- **${t.data.systemName}** — no data about you found.`)
  if (!tasks.length) L.push('- Our register did not list any system for this kind of request; we checked our main customer database manually.')
  L.push('')
  const ex = (d.exemptions || []).filter((e: any) => e.text)
  if (ex.length) {
    L.push('## What we kept, and why', '')
    for (const e of ex) L.push(`- ${e.text}`)
    L.push('')
  }
  L.push('## If you are not happy with this answer', '')
  if (d.regime === 'dpdp')
    L.push(
      `You can raise a grievance with our Grievance Officer, ${grievance?.name || dpo?.name || 'our privacy team'} (${grievance?.email || dpo?.email || 'privacy contact'}). If we do not resolve it, you can complain to the Data Protection Board of India.`,
    )
  else if (d.regime === 'uk_gdpr') L.push('You can complain to us first, and you also have the right to complain to the Information Commission (formerly the ICO).')
  else L.push('You have the right to complain to a data protection supervisory authority, for example the one in the EU country where you live.')
  L.push('', 'Kind regards,', '', `${dpo?.name || ctx.actor}`, `Data Protection Officer, ${org.name}`, `${dpo?.email || ''}${dpo?.phone ? ` · ${dpo.phone}` : ''}`)
  return L.join('\n')
}

function exemptionFlags(ctx: Ctx, req: Rec, tasks: Rec[]): string[] {
  const d = req.data
  const out: string[] = []
  const acts = ctx.store.list('activity', ctx.org!.id).filter((a) => (a.data.subjectCategories || []).includes(d.subjectCategory || 'app_users'))
  const sysNames = tasks.map((t) => String(t.data.systemName || ''))
  if (d.requestType === 'erasure') {
    if (ctx.org!.data.country === 'IN') out.push('Security and access logs that mention this person must be kept for 180 days in India (CERT-In Directions 2022). Delete them when that period ends, not now.')
    for (const a of acts) {
      if (a.data.retentionTrigger === 'statutory' || a.data.lawfulBasisGdpr === 'legal_obligation')
        out.push(`${a.data.ref} ${a.data.name}: kept for ${a.data.retentionPeriod || 'the legal period'} because the law requires it — erase it after that.`)
    }
    if (sysNames.some((n) => /support|helpdesk|help desk/i.test(n))) out.push('Keep support tickets that relate to an open complaint or legal claim until it is closed; delete the rest.')
  }
  if (d.requestType === 'access' || d.requestType === 'portability') {
    if (sysNames.some((n) => /support/i.test(n))) out.push("Support ticket threads can include other people's names or messages (a partner, a clinic). Remove those before sending — that is a person's call, not the app's.")
    if (sysNames.some((n) => /insights|ml/i.test(n))) out.push('Model scores in the Insights pipeline are personal data and must be included; the model itself is not.')
  }
  if (d.relationship && d.relationship !== 'self') out.push('The request was made on someone else\'s behalf. Check the guardian statement or nomination before sending any data.')
  if (!out.length) out.push('No exemptions found. You can answer in full.')
  return out
}

function classifyText(text: string, org: Rec | null) {
  const t = String(text || '').toLowerCase()
  let requestType = 'access'
  let why = 'asks to see their data'
  if (/delete|erase|remove (all )?my|forget me|löschen|supprimer|close my account/.test(t)) (requestType = 'erasure'), (why = 'asks for deletion')
  else if (/withdraw|stop using|opt.?out|no longer consent|revoke/.test(t)) (requestType = 'withdraw_consent'), (why = 'withdraws consent')
  else if (/wrong|incorrect|correct|update my|fix my/.test(t)) (requestType = 'correction'), (why = 'reports wrong data')
  else if (/complain|grievance|unhappy|not happy|disappointed/.test(t)) (requestType = 'grievance'), (why = 'raises a complaint')
  else if (/nominat|nominee/.test(t)) (requestType = 'nomination'), (why = 'names a nominee')
  else if (/object/.test(t)) (requestType = 'objection'), (why = 'objects to processing')
  let country = ''
  if (/germany|deutschland|berlin|munich|münchen|hamburg|köln|frankfurt/.test(t)) country = 'DE'
  else if (/france|paris|lyon|marseille/.test(t)) country = 'FR'
  else if (/spain|españa|madrid|barcelona|valencia/.test(t)) country = 'ES'
  else if (/united kingdom|\buk\b|london|manchester|birmingham|edinburgh/.test(t)) country = 'GB'
  else if (/india|pune|mumbai|bengaluru|bangalore|delhi|chennai|hyderabad|kolkata/.test(t)) country = 'IN'
  const regime = regimeFor(country || (org?.data?.country ?? 'IN'), org)
  if (requestType === 'correction' && regime !== 'dpdp') requestType = 'rectification'
  if (requestType === 'grievance' && regime === 'uk_gdpr') requestType = 'complaint'
  if (requestType === 'grievance' && regime === 'gdpr') requestType = 'objection'
  const email = (String(text).match(/[\w.+-]+@[\w-]+\.[\w.]+/) || [''])[0]
  const nameMatch = String(text).match(/(?:[Mm]y name is|[Rr]egards,?|[Tt]hanks,?|[Tt]hank you,?|[Bb]est,?|[Ss]incerely,?|[Cc]heers,?)\s*\n?\s*([A-Z][a-zà-ÿ]+(?:[ \t][A-Z][a-zà-ÿ]+)+)/)
  return {
    requestType,
    country: country || String(org?.data?.country || 'IN'),
    regime,
    requesterName: nameMatch ? nameMatch[1] : '',
    requesterEmail: email,
    confidence: country ? 0.84 : 0.62,
    reason: `The message ${why}${country ? ` and mentions a place in ${catalog.countries.find((c) => c.code === country)?.name || country}` : ''}, so it is ${/^[aeiou]/i.test(tLabel(requestType)) ? 'an' : 'a'} ${tLabel(requestType).toLowerCase()} request under ${LAW_LABEL[regime]}.`,
  }
}

// ------------------------------------------------------------------ public view of a request
const PUBLIC_STATUS: Record<string, string> = {
  unverified: 'Waiting for your code',
  verified: 'Received and verified',
  in_progress: 'We are searching our systems',
  on_hold: 'We are still collecting your data',
  awaiting_requester: 'Waiting for information from you',
  review: 'Preparing our answer',
  approved: 'Answer approved — sending soon',
  completed: 'Answered',
  refused: 'Closed — see our letter',
  closed_unverified: 'Closed — the code was never entered',
}

function publicView(ctx: Ctx, r: Rec) {
  const d = r.data
  const tasks = tasksOf(ctx, r.id)
  const answered = tasks.filter((t) => t.data.status === 'done').length
  const steps = [
    { label: 'Request received', at: d.receivedAt, done: true },
    { label: 'Identity checked with a one-time code', at: d.verifiedAt, done: !!d.verifiedAt },
    { label: tasks.length ? `Systems searched (${answered} of ${tasks.length})` : 'Systems searched', at: tasks.length && answered === tasks.length ? tasks.map((t) => t.data.answeredAt).filter(Boolean).sort().pop() : null, done: !!tasks.length && answered === tasks.length },
    { label: 'Answer prepared and approved', at: d.approvedAt, done: !!d.approvedAt },
    { label: d.status === 'refused' ? 'Closed with a letter' : 'Answer sent to you', at: d.sentAt || (d.status === 'refused' ? d.closedAt : null), done: !!d.sentAt || d.status === 'refused' },
  ]
  return {
    ref: d.ref,
    type: d.requestType,
    typeLabel: tLabel(d.requestType),
    regime: d.regime,
    lawLabel: LAW_LABEL[d.regime] || d.regime,
    status: d.status,
    statusLabel: PUBLIC_STATUS[d.status] || d.status,
    receivedAt: d.receivedAt,
    dueAt: d.dueAt,
    paused: !!d.clockPausedAt,
    extension: d.extension ? { months: d.extension.months, reason: d.extension.reason } : null,
    closedAt: d.closedAt || null,
    steps,
    firstName: firstName(d.requesterName),
    refusalReason: d.status === 'refused' ? d.refusalReason : null,
  }
}

// ------------------------------------------------------------------ creating requests
function createRequest(ctx: Ctx, b: any, opts: { channel: string; at?: string; by?: string; id?: string }) {
  const name = String(b.requesterName || b.name || '').trim()
  const email = String(b.requesterEmail || b.email || '').trim()
  const phone = String(b.requesterPhone || b.phone || '').trim()
  if (!name) throw new ApiError(400, 'Please give the name of the person the request is about.')
  if (!email && !phone) throw new ApiError(400, 'Please give the email address or mobile number used with us.')
  const country = String(b.country || ctx.org!.data.country || 'IN').toUpperCase()
  const regime: Regime = b.regime || regimeFor(country, ctx.org)
  const requestType = String(b.requestType || 'access')
  const receivedAt = opts.at || (b.receivedAt ? iso(new Date(b.receivedAt)) : iso(Date.now()))
  const data: any = {
    ref: b.ref || nextRef(ctx, REQ, 'DSR', 100),
    channel: opts.channel,
    requestType,
    regime,
    country,
    requesterName: name,
    requesterEmail: email,
    requesterPhone: phone,
    subjectCategory: b.subjectCategory || 'app_users',
    relationship: b.relationship || 'self',
    guardianStatement: b.guardianStatement || '',
    details: String(b.details || '').trim(),
    status: 'unverified',
    receivedAt,
    verifiedAt: null,
    verificationMethod: null,
    clockPausedAt: null,
    pausedDays: 0,
    extension: null,
    exemptions: [],
    exemptionSuggestions: null,
    responseMd: '',
    responseOrigin: null,
    approvedBy: null,
    approvedAt: null,
    sentAt: null,
    closedAt: null,
    download: null,
    assigneeUserId: b.assigneeUserId || null,
    history: [ev(opts.by || ctx.actor, opts.channel === 'portal' ? 'Request received through the privacy portal' : `Request logged by the privacy team (received by ${opts.channel})`, 'info', receivedAt)],
  }
  data.dueAt = computeDue(ctx.org, data)
  return ctx.store.create(REQ, ctx.org!.id, data, { ...(opts.at ? { at: opts.at } : {}), ...(opts.id ? { id: opts.id } : {}) })
}

function verifyAndRoute(ctx: Ctx, r: Rec, method: string, opts: { at?: string; quiet?: boolean; by?: string } = {}) {
  const at = opts.at || iso(Date.now())
  const by = opts.by || ctx.actor
  let rec = ctx.store.update(r.id, { status: 'verified', verifiedAt: at, verificationMethod: method, history: [...(r.data.history || []), ev(by, `Identity checked: ${method}`, 'success', at)] } as any, { silent: !!opts.quiet })
  const res = routeRequest(ctx, rec, { at, quiet: opts.quiet })
  rec = ctx.store.get(rec.id)!
  const text = res.systems
    ? `Clock started and routed from the register: ${res.activities} activities → ${res.systems} systems (${res.auto} answered automatically by connectors, ${res.manual} sent to system owners)`
    : 'Clock started. The register lists no systems for this kind of person — search manually.'
  rec = ctx.store.update(rec.id, { status: 'in_progress', history: [...(rec.data.history || []), ev('Secomp', text, 'info', at)] } as any, { silent: !!opts.quiet })
  return { rec, ...res }
}

function allAnswered(ctx: Ctx, id: string) {
  const t = tasksOf(ctx, id)
  return t.length > 0 && t.every((x) => x.data.status === 'done')
}

// ------------------------------------------------------------------ module
export default defineServerModule({
  id: 'rights',

  actions: {
    /** Log a request that arrived by email, phone or in the app. */
    async create(ctx, b) {
      const r = createRequest(ctx, b, { channel: b.channel || 'email' })
      return r
    },

    /** AI: read a pasted email and suggest type, law and requester. */
    async classify(ctx, b) {
      const text = String(b.text || '')
      if (!text.trim()) throw new ApiError(400, 'Paste the message first.')
      return ctx.ai.json({ task: 'rights.classifyRequest', prompt: `Classify this privacy request. Return JSON {requestType, country, regime, requesterName, requesterEmail, confidence, reason}.\n\n${text}`, fallback: () => classifyText(text, ctx.org) })
    },

    async verify(ctx, b) {
      const r = getReq(ctx, b.id)
      if (r.data.status !== 'unverified') throw new ApiError(400, 'This request is already verified.')
      const out = verifyAndRoute(ctx, r, String(b.method || 'Checked against the details we already hold'))
      return out.rec
    },

    async route(ctx, b) {
      const r = getReq(ctx, b.id)
      const res = routeRequest(ctx, r)
      const text = res.auto + res.manual ? `Routed again: ${res.auto + res.manual} new system task(s)` : 'Routing checked: no new systems found in the register'
      return ctx.store.update(r.id, { status: r.data.status === 'verified' ? 'in_progress' : r.data.status, history: withEv(r, ctx.actor, text, 'info') } as any)
    },

    /** A system owner (or the privacy team for them) records what the system holds. */
    async answerTask(ctx, b) {
      const t = ctx.store.get(b.taskId)
      if (!t || t.type !== TASK || t.orgId !== ctx.org!.id) throw new ApiError(404, 'Task not found')
      const found = !!b.found
      const summary = String(b.summary || '').trim() || (found ? 'Data found and exported.' : 'No data about this person found.')
      const at = iso(Date.now())
      ctx.store.update(t.id, { status: 'done', result: { found, summary, items: b.items || [], by: ctx.actor, at }, answeredAt: at, answeredBy: ctx.actor } as any)
      if (t.data.coreTaskId && ctx.store.get(t.data.coreTaskId)) ctx.store.update(t.data.coreTaskId, { status: 'done', completedAt: at, completedBy: ctx.actor } as any)
      const r = getReq(ctx, t.data.requestId)
      let hist = withEv(r, ctx.actor, `${t.data.systemName}: ${found ? 'data found' : 'nothing found'} — ${summary}`, found ? 'success' : 'neutral')
      let status = r.data.status
      if (allAnswered(ctx, r.id)) {
        hist = [...hist, ev('Secomp', 'All systems have answered — the response can be drafted', 'success')]
        if (status === 'on_hold') status = 'in_progress'
      }
      return ctx.store.update(r.id, { history: hist, status } as any)
    },

    /** Send the system owner a private link to answer (no account needed). */
    async askOwner(ctx, b) {
      const t = ctx.store.get(b.taskId)
      if (!t || t.type !== TASK || t.orgId !== ctx.org!.id) throw new ApiError(404, 'Task not found')
      const owner = t.data.ownerPersonId ? ctx.store.get(t.data.ownerPersonId) : null
      if (!owner?.data?.email) throw new ApiError(400, 'This system has no owner with an email address. Set the owner in the systems list first.')
      const link = ctx.createLink({ kind: 'rights_search', subjectType: TASK, subjectId: t.id, personId: owner.id, email: owner.data.email, name: owner.data.name, label: `Search ${t.data.systemName} for a privacy request (${t.data.ref})`, days: 14 })
      ctx.store.update(t.id, { linkSentAt: iso(Date.now()), linkUrl: link.url } as any)
      const r = getReq(ctx, t.data.requestId)
      ctx.store.update(r.id, { history: withEv(r, ctx.actor, `Private link sent to ${owner.data.name} to search ${t.data.systemName}`, 'info') } as any)
      return { url: link.url, sentTo: owner.data.email }
    },

    async draftResponse(ctx, b) {
      const r = getReq(ctx, b.id)
      const tasks = tasksOf(ctx, r.id)
      const text = await ctx.ai.text({
        task: 'rights.draftResponse',
        prompt: `Draft a plain-language reply to this ${tLabel(r.data.requestType)} request under ${LAW_LABEL[r.data.regime]}. Include what each system holds, any exemptions, the complaint route and the DPO contact.\n\nRequest: ${JSON.stringify(r.data)}\n\nSystem results: ${JSON.stringify(tasks.map((t) => ({ system: t.data.systemName, result: t.data.result })))}`,
        fallback: () => responseDraft(ctx, r, tasks),
      })
      return ctx.store.update(r.id, { responseMd: text, responseOrigin: 'ai', status: CLOSED.has(r.data.status) ? r.data.status : 'review', approvedBy: null, approvedAt: null, history: withEv(r, ctx.actor, 'Response drafted with AI — waiting for review', 'ai') } as any)
    },

    async saveResponse(ctx, b) {
      const r = getReq(ctx, b.id)
      return ctx.store.update(r.id, { responseMd: String(b.responseMd || ''), responseOrigin: 'human', approvedBy: null, approvedAt: null, status: CLOSED.has(r.data.status) ? r.data.status : 'review', history: withEv(r, ctx.actor, 'Response edited', 'neutral') } as any)
    },

    async flagExemptions(ctx, b) {
      const r = getReq(ctx, b.id)
      const tasks = tasksOf(ctx, r.id)
      const res = await ctx.ai.json<{ flags: string[] }>({ task: 'rights.flagExemptions', prompt: `List possible exemptions or things to redact for this request: ${JSON.stringify(r.data)}`, fallback: () => ({ flags: exemptionFlags(ctx, r, tasks) }) })
      const flags = (res?.flags || []).map((text) => ({ text, origin: 'ai', status: 'proposed' }))
      return ctx.store.update(r.id, { exemptionSuggestions: flags } as any)
    },

    async addExemption(ctx, b) {
      const r = getReq(ctx, b.id)
      const text = String(b.text || '').trim()
      if (!text) throw new ApiError(400, 'Write the note first.')
      const patch: any = { exemptions: [...(r.data.exemptions || []), { text, at: iso(Date.now()), by: ctx.actor, origin: b.origin || 'human' }], history: withEv(r, ctx.actor, `Exemption note added: ${text.slice(0, 90)}${text.length > 90 ? '…' : ''}`, 'warning') }
      if (b.suggestionIndex !== undefined && Array.isArray(r.data.exemptionSuggestions)) patch.exemptionSuggestions = r.data.exemptionSuggestions.map((s: any, i: number) => (i === b.suggestionIndex ? { ...s, status: 'accepted' } : s))
      return ctx.store.update(r.id, patch)
    },

    async dismissSuggestion(ctx, b) {
      const r = getReq(ctx, b.id)
      return ctx.store.update(r.id, { exemptionSuggestions: (r.data.exemptionSuggestions || []).map((s: any, i: number) => (i === b.suggestionIndex ? { ...s, status: 'dismissed' } : s)) } as any)
    },

    async approve(ctx, b) {
      const r = getReq(ctx, b.id)
      if (!r.data.responseMd) throw new ApiError(400, 'Draft the response first.')
      return ctx.store.update(r.id, { status: 'approved', approvedBy: ctx.actor, approvedAt: iso(Date.now()), history: withEv(r, ctx.actor, 'Response approved', 'success') } as any)
    },

    /** One-time secure download link (7 days, code required) → public download page. */
    async sendDownload(ctx, b) {
      const r = getReq(ctx, b.id)
      if (!r.data.approvedAt) throw new ApiError(400, 'Approve the response before sending it.')
      const token = Array.from({ length: 24 }, () => 'abcdefghijkmnpqrstuvwxyz23456789'[Math.floor(Math.random() * 32)]).join('')
      const now = Date.now()
      const url = `/p/${ctx.org!.data.slug}/download?ref=${encodeURIComponent(r.data.ref)}&t=${token}`
      const to = r.data.requesterEmail || r.data.requesterPhone
      ctx.mail(
        to,
        `${ctx.org!.data.name}: the answer to your request ${r.data.ref}`,
        `Hi ${firstName(r.data.requesterName)},\n\nOur answer to your ${tLabel(r.data.requestType).toLowerCase()} request is ready.\n\n[Open your secure download](${url})\n\nFor your security we will ask for a one-time code. The link works once and expires on ${fmtDay(now + 7 * DAY)}.\n\nThe ${ctx.org!.data.name} privacy team`,
        { kind: 'rights.download', link: url },
      )
      const resent = !!r.data.download
      return ctx.store.update(r.id, {
        status: 'completed',
        sentAt: iso(now),
        closedAt: r.data.closedAt || iso(now),
        outcome: 'answered',
        download: { token, url, sentAt: iso(now), expiresAt: iso(now + 7 * DAY), downloadedAt: null },
        history: withEv(r, ctx.actor, resent ? `New secure download link sent to ${mask(to)} (the old one no longer works)` : `Secure download link sent to ${mask(to)} — works once, expires in 7 days`, 'success'),
      } as any)
    },

    async refuse(ctx, b) {
      const r = getReq(ctx, b.id)
      const reason = String(b.reason || '').trim()
      if (!reason) throw new ApiError(400, 'Give the reason — the person will see it.')
      const to = r.data.requesterEmail || r.data.requesterPhone
      ctx.mail(to, `${ctx.org!.data.name}: your request ${r.data.ref}`, `Hi ${firstName(r.data.requesterName)},\n\nWe cannot act on your request ${r.data.ref}, for this reason:\n\n> ${reason}\n\nYou can complain to us or to the data protection authority if you disagree.\n\nThe ${ctx.org!.data.name} privacy team`, { kind: 'rights.refusal' })
      return ctx.store.update(r.id, { status: 'refused', refusalReason: reason, outcome: 'refused', closedAt: iso(Date.now()), history: withEv(r, ctx.actor, `Request refused: ${reason}`, 'danger') } as any)
    },

    /** UK stop-the-clock: paused while waiting for ID or clarification. */
    async pauseClock(ctx, b) {
      const r = getReq(ctx, b.id)
      if (r.data.regime !== 'uk_gdpr') throw new ApiError(400, 'Only UK GDPR lets you stop the clock while you wait for the person.')
      if (r.data.clockPausedAt) throw new ApiError(400, 'The clock is already stopped.')
      const reason = String(b.reason || 'Waiting for ID or clarification')
      ctx.mail(r.data.requesterEmail || r.data.requesterPhone, `${ctx.org!.data.name}: we need something from you (${r.data.ref})`, `Hi ${firstName(r.data.requesterName)},\n\nBefore we can continue with your request we need: **${reason}**.\n\nThe time we have to answer is paused until we hear from you.\n\nThe ${ctx.org!.data.name} privacy team`, { kind: 'rights.clarify' })
      return ctx.store.update(r.id, { clockPausedAt: iso(Date.now()), pauseReason: reason, statusBeforePause: r.data.status, status: 'awaiting_requester', history: withEv(r, ctx.actor, `Clock stopped: ${reason}`, 'warning') } as any)
    },

    async resumeClock(ctx, b) {
      const r = getReq(ctx, b.id)
      if (!r.data.clockPausedAt) throw new ApiError(400, 'The clock is not stopped.')
      const days = Math.max(1, Math.ceil((Date.now() - new Date(r.data.clockPausedAt).getTime()) / DAY))
      const next = { ...r.data, pausedDays: (r.data.pausedDays || 0) + days }
      const dueAt = computeDue(ctx.org, next)
      return ctx.store.update(r.id, { clockPausedAt: null, pausedDays: next.pausedDays, dueAt, status: r.data.statusBeforePause || 'in_progress', history: withEv(r, ctx.actor, `Clock restarted after ${days} day(s) — new deadline ${fmtDay(dueAt)}`, 'info') } as any)
    },

    /** GDPR/UK: extend by up to two more months, telling the person within the first month. */
    async extend(ctx, b) {
      const r = getReq(ctx, b.id)
      if (r.data.regime === 'dpdp') throw new ApiError(400, 'DPDP has no extension — answer within the published period.')
      const months = Math.max(1, Math.min(2, Number(b.months) || 2))
      const reason = String(b.reason || '').trim()
      if (!reason) throw new ApiError(400, 'Give the reason for the extension — the person will see it.')
      const firstMonthEnd = addMonths(r.data.receivedAt, 1).getTime() + (r.data.pausedDays || 0) * DAY
      if (Date.now() > firstMonthEnd) throw new ApiError(400, 'Too late to extend: you must tell the person within the first month.')
      const next = { ...r.data, extension: { months, reason, at: iso(Date.now()), by: ctx.actor } }
      const dueAt = computeDue(ctx.org, next)
      ctx.mail(r.data.requesterEmail || r.data.requesterPhone, `${ctx.org!.data.name}: we need more time for your request ${r.data.ref}`, `Hi ${firstName(r.data.requesterName)},\n\nYour request needs more time: ${reason}\n\nWe will answer by **${fmtDay(dueAt)}**.\n\nThe ${ctx.org!.data.name} privacy team`, { kind: 'rights.extension' })
      return ctx.store.update(r.id, { extension: next.extension, dueAt, history: withEv(r, ctx.actor, `Deadline extended by ${months} month(s) to ${fmtDay(dueAt)}: ${reason}`, 'warning') } as any)
    },

    async closeUnverified(ctx, b) {
      const r = getReq(ctx, b.id)
      return ctx.store.update(r.id, { status: 'closed_unverified', outcome: 'unverified', closedAt: iso(Date.now()), history: withEv(r, ctx.actor, 'Closed as unverified — the person never confirmed who they are', 'neutral') } as any)
    },

    async addNote(ctx, b) {
      const r = getReq(ctx, b.id)
      const text = String(b.text || '').trim()
      if (!text) throw new ApiError(400, 'Write the note first.')
      return ctx.store.update(r.id, { history: withEv(r, ctx.actor, text, 'neutral') } as any)
    },

    // ---------------- UK complaints (DUAA: acknowledge within 30 days)
    async logComplaint(ctx, b) {
      const name = String(b.name || '').trim()
      if (!name) throw new ApiError(400, 'Give the name of the person complaining.')
      const receivedAt = b.receivedAt ? iso(new Date(b.receivedAt)) : iso(Date.now())
      return ctx.store.create(CMP, ctx.org!.id, {
        ref: nextRef(ctx, CMP, 'UKC', 0),
        regime: 'uk_gdpr',
        name,
        email: String(b.email || ''),
        summary: String(b.summary || ''),
        channel: b.channel || 'email',
        receivedAt,
        dueAckAt: iso(new Date(receivedAt).getTime() + 30 * DAY),
        acknowledgedAt: null,
        status: 'received',
        outcome: '',
        history: [ev(ctx.actor, 'Complaint logged', 'info', receivedAt)],
      })
    },

    async acknowledgeComplaint(ctx, b) {
      const c = ctx.store.get(b.id)
      if (!c || c.type !== CMP || c.orgId !== ctx.org!.id) throw new ApiError(404, 'Complaint not found')
      if (c.data.email)
        ctx.mail(c.data.email, `${ctx.org!.data.name}: we have received your complaint (${c.data.ref})`, `Hi ${firstName(c.data.name)},\n\nThank you for your complaint. We have received it and are looking into it. We will write to you with the outcome without undue delay.\n\nIf you are not satisfied, you can also complain to the Information Commission.\n\nThe ${ctx.org!.data.name} privacy team`, { kind: 'rights.complaint_ack' })
      return ctx.store.update(c.id, { status: 'acknowledged', acknowledgedAt: iso(Date.now()), history: withEv(c, ctx.actor, 'Acknowledgement sent', 'success') } as any)
    },

    async resolveComplaint(ctx, b) {
      const c = ctx.store.get(b.id)
      if (!c || c.type !== CMP || c.orgId !== ctx.org!.id) throw new ApiError(404, 'Complaint not found')
      const outcome = String(b.outcome || '').trim()
      if (!outcome) throw new ApiError(400, 'Describe the outcome.')
      return ctx.store.update(c.id, { status: 'resolved', outcome, resolvedAt: iso(Date.now()), acknowledgedAt: c.data.acknowledgedAt || iso(Date.now()), history: withEv(c, ctx.actor, `Resolved: ${outcome}`, 'success') } as any)
    },
  },

  linkActions: {
    /** The system owner answers through their private link. */
    async answer(ctx, b) {
      const t = ctx.store.get(ctx.link!.data.subjectId)
      if (!t || t.type !== TASK) throw new ApiError(404, 'Task not found')
      if (t.data.status === 'done') throw new ApiError(400, 'Thank you — this search has already been answered.')
      const found = !!b.found
      const summary = String(b.summary || '').trim() || (found ? 'Data found and exported.' : 'No data about this person found.')
      const at = iso(Date.now())
      ctx.store.update(t.id, { status: 'done', result: { found, summary, items: b.items || [], by: ctx.actor, at }, answeredAt: at, answeredBy: ctx.actor } as any)
      if (t.data.coreTaskId && ctx.store.get(t.data.coreTaskId)) ctx.store.update(t.data.coreTaskId, { status: 'done', completedAt: at, completedBy: ctx.actor } as any)
      const r = ctx.store.get(t.data.requestId)
      if (r) {
        let hist = withEv(r, ctx.actor, `${t.data.systemName}: ${found ? 'data found' : 'nothing found'} — ${summary} (answered by private link)`, found ? 'success' : 'neutral')
        let status = r.data.status
        const all = ctx.store.list(TASK, r.orgId, { requestId: r.id } as any)
        if (all.every((x) => x.data.status === 'done')) {
          hist = [...hist, ev('Secomp', 'All systems have answered — the response can be drafted', 'success')]
          if (status === 'on_hold') status = 'in_progress'
        }
        ctx.store.update(r.id, { history: hist, status } as any)
      }
      return { ok: true }
    },
  },

  publicActions: {
    /** Portal step 1: create the request and send a one-time code to the contact the person uses with us. */
    async start(ctx, b) {
      if (b.website) throw new ApiError(400, 'Something went wrong.') // honeypot
      const requestType = String(b.requestType || '')
      if (!requestType) throw new ApiError(400, 'Choose what you would like to do.')
      if (requestType === 'complaint') {
        const name = String(b.name || '').trim()
        if (!name) throw new ApiError(400, 'Please tell us your name.')
        const receivedAt = iso(Date.now())
        const c = ctx.store.create(CMP, ctx.org!.id, {
          ref: nextRef(ctx, CMP, 'UKC', 0),
          regime: 'uk_gdpr',
          name,
          email: String(b.email || ''),
          summary: String(b.details || ''),
          channel: 'portal',
          receivedAt,
          dueAckAt: iso(Date.now() + 30 * DAY),
          acknowledgedAt: null,
          status: 'received',
          outcome: '',
          history: [ev(name, 'Complaint received through the privacy portal', 'info', receivedAt)],
        })
        return { complaint: true, ref: c.data.ref, ackBy: c.data.dueAckAt }
      }
      const pick = { requestType, country: b.country, requesterName: b.name, requesterEmail: b.email, requesterPhone: b.phone, subjectCategory: b.subjectCategory, relationship: b.relationship, guardianStatement: b.guardianStatement, details: b.details }
      const r = createRequest(ctx, pick, { channel: 'portal', by: String(b.name || 'Requester') })
      const to = r.data.requesterEmail || r.data.requesterPhone
      ctx.mail(to, `${ctx.org!.data.name}: your one-time code`, `Your one-time code for request **${r.data.ref}** is **${DEMO_CODE}**.\n\nEnter it on the request page to confirm it is really you. If you did not make this request, ignore this message.`, { kind: 'rights.code' })
      ctx.store.update(r.id, { codeSentAt: iso(Date.now()) } as any, { silent: true })
      return { ref: r.data.ref, sentTo: mask(to), channel: r.data.requesterEmail ? 'email' : 'mobile', demoCode: DEMO_CODE }
    },

    /** Portal step 2: the code proves it's them → clock starts and the register routes the request. */
    async verify(ctx, b) {
      checkCode(b.code)
      const r = findByRef(ctx, b.ref)
      if (r.data.status === 'unverified') {
        const method = r.data.requesterEmail ? 'One-time code sent to the email address used with the app' : 'One-time code sent to the registered mobile number'
        verifyAndRoute(ctx, r, method, { by: r.data.requesterName })
        const statusUrl = `/p/${ctx.org!.data.slug}/request-status?ref=${encodeURIComponent(r.data.ref)}`
        ctx.mail(
          r.data.requesterEmail || r.data.requesterPhone,
          `${ctx.org!.data.name}: we have your request ${r.data.ref}`,
          `Hi ${firstName(r.data.requesterName)},\n\nThank you — your ${tLabel(r.data.requestType).toLowerCase()} request is confirmed. Your reference number is **${r.data.ref}**.\n\nWe will answer by **${fmtDay(r.data.dueAt)}**.\n\n[Check the status of your request](${statusUrl})`,
          { kind: 'rights.confirm', link: statusUrl },
        )
      }
      const fresh = ctx.store.get(r.id)!
      return { ...publicView(ctx, fresh), statusUrl: `/p/${ctx.org!.data.slug}/request-status?ref=${encodeURIComponent(fresh.data.ref)}` }
    },

    async resendCode(ctx, b) {
      const r = findByRef(ctx, b.ref)
      const to = r.data.requesterEmail || r.data.requesterPhone
      ctx.mail(to, `${ctx.org!.data.name}: your one-time code`, `Your one-time code for request **${r.data.ref}** is **${DEMO_CODE}**.`, { kind: 'rights.code' })
      return { sentTo: mask(to), demoCode: DEMO_CODE }
    },

    /** Status page: send a code to the contact on file (step 1) … */
    async statusCode(ctx, b) {
      const r = findByRef(ctx, b.ref)
      const to = r.data.requesterEmail || r.data.requesterPhone
      ctx.mail(to, `${ctx.org!.data.name}: your one-time code`, `Your one-time code to check request **${r.data.ref}** is **${DEMO_CODE}**.`, { kind: 'rights.code' })
      return { sentTo: mask(to), demoCode: DEMO_CODE }
    },

    /** … then show the status (step 2). */
    async status(ctx, b) {
      checkCode(b.code)
      return publicView(ctx, findByRef(ctx, b.ref))
    },

    /** Download page, before the code: is the link valid? */
    async downloadInfo(ctx, b) {
      const r = findByRef(ctx, b.ref)
      const dl = r.data.download
      if (!dl || dl.token !== String(b.t || '')) throw new ApiError(404, 'This download link is not valid. Ask us for a new one.')
      const to = r.data.requesterEmail || r.data.requesterPhone
      return { ref: r.data.ref, firstName: firstName(r.data.requesterName), typeLabel: tLabel(r.data.requestType), expiresAt: dl.expiresAt, expired: new Date(dl.expiresAt).getTime() < Date.now(), usedAt: dl.downloadedAt, sentTo: mask(to), demoCode: DEMO_CODE }
    },

    /** One-time: the first successful open marks the link as used. */
    async download(ctx, b) {
      checkCode(b.code)
      const r = findByRef(ctx, b.ref)
      const dl = r.data.download
      if (!dl || dl.token !== String(b.t || '')) throw new ApiError(404, 'This download link is not valid. Ask us for a new one.')
      if (new Date(dl.expiresAt).getTime() < Date.now()) throw new ApiError(410, 'This download link has expired. Ask us for a new one.')
      if (dl.downloadedAt) throw new ApiError(410, `This link was already used on ${fmtDay(dl.downloadedAt)}. For your security it works only once — ask us for a new one.`)
      const at = iso(Date.now())
      ctx.store.update(r.id, { download: { ...dl, downloadedAt: at }, history: withEv(r, r.data.requesterName, 'Requester opened the secure download', 'success') } as any)
      const tasks = tasksOf(ctx, r.id)
      const dpo = contactOf(ctx, 'dpo')
      return {
        ref: r.data.ref,
        typeLabel: tLabel(r.data.requestType),
        lawLabel: LAW_LABEL[r.data.regime],
        requesterName: r.data.requesterName,
        responseMd: r.data.responseMd,
        approvedBy: r.data.approvedBy,
        sentAt: r.data.sentAt,
        package: tasks.filter((t) => t.data.result?.found).map((t) => ({ system: t.data.systemName, summary: t.data.result.summary, items: t.data.result.items || [] })),
        contact: dpo ? { name: dpo.name, email: dpo.email, phone: dpo.phone } : null,
      }
    },
  },

  jobs: [
    {
      id: 'rights.clocks',
      everySeconds: 300,
      run(ctx) {
        const now = Date.now()
        for (const r of ctx.store.list(REQ, ctx.org!.id)) {
          const d = r.data
          if (d.status === 'unverified' && now - new Date(d.receivedAt).getTime() > 7 * DAY) {
            ctx.store.update(r.id, { status: 'closed_unverified', outcome: 'unverified', closedAt: iso(now), history: withEv(r, 'Secomp scheduler', 'Closed as unverified — the code was not entered within 7 days', 'neutral') } as any)
            continue
          }
          if (d.status === 'in_progress') {
            const late = tasksOf(ctx, r.id).filter((t) => t.data.status === 'open' && t.data.dueAt && new Date(t.data.dueAt).getTime() < now)
            if (late.length)
              ctx.store.update(r.id, { status: 'on_hold', history: withEv(r, 'Secomp scheduler', `On hold: ${late.map((t) => t.data.systemName).join(', ')} has not answered. The request is held, never closed silently.`, 'warning') } as any)
          }
        }
      },
    },
  ],

  gates: (ctx) => {
    const orgId = ctx.org!.id
    const reqs = ctx.store.list(REQ, orgId)
    const now = Date.now()
    const overdue = reqs.filter((r) => OPEN.has(r.data.status) && r.data.status !== 'unverified' && !r.data.clockPausedAt && new Date(r.data.dueAt).getTime() < now)
    const late90 = reqs.filter((r) => r.data.closedAt && now - new Date(r.data.closedAt).getTime() < 90 * DAY && new Date(r.data.closedAt).getTime() > new Date(r.data.dueAt).getTime())
    const portal = reqs.filter((r) => r.data.channel === 'portal').length
    const cmps = ctx.store.list(CMP, orgId)
    const lateAck = cmps.filter((c) => !c.data.acknowledgedAt && new Date(c.data.dueAckAt).getTime() < now)
    const gates: any[] = [
      { phase: 4, label: 'Request portal is live', ok: portal > 0, detail: portal ? `${portal} requests received through the portal` : 'No requests through the portal yet', href: `/o/${orgId}/rights` },
      { phase: 4, label: 'No overdue privacy requests (last 90 days)', ok: !overdue.length && !late90.length, detail: overdue.length ? `${overdue.length} open request(s) past the legal deadline` : late90.length ? `${late90.length} answered late` : 'Every request answered on time', href: `/o/${orgId}/rights` },
    ]
    if (cmps.length) gates.push({ phase: 4, label: 'UK complaints acknowledged within 30 days', ok: !lateAck.length, detail: lateAck.length ? `${lateAck.length} not acknowledged in time` : 'All acknowledged in time', href: `/o/${orgId}/rights/complaints` })
    return gates
  },

  workItems: (ctx) => {
    const orgId = ctx.org!.id
    const now = Date.now()
    const out: any[] = []
    for (const r of ctx.store.list(REQ, orgId)) {
      const d = r.data
      if (!OPEN.has(d.status) || d.status === 'unverified') continue
      const left = new Date(d.dueAt).getTime() - now
      const href = `/o/${orgId}/rights/${r.id}`
      if (left < 0) out.push({ title: `${d.ref}: ${tLabel(d.requestType).toLowerCase()} request from ${d.requesterName} is overdue`, due: d.dueAt, severity: 'high', href, module: 'rights' })
      else if (left < 7 * DAY) out.push({ title: `${d.ref}: ${tLabel(d.requestType).toLowerCase()} request from ${d.requesterName} due soon`, due: d.dueAt, severity: left < 3 * DAY ? 'high' : 'medium', href, module: 'rights' })
      else if (d.status === 'review') out.push({ title: `${d.ref}: response ready for review`, due: d.dueAt, severity: 'low', href, module: 'rights' })
    }
    for (const t of ctx.store.list(TASK, orgId, { status: 'open' } as any)) {
      if (t.data.dueAt && new Date(t.data.dueAt).getTime() < now)
        out.push({ title: `${t.data.systemName} has not answered ${t.data.ref}`, due: t.data.dueAt, severity: 'medium', href: `/o/${orgId}/rights/${t.data.requestId}`, module: 'rights' })
    }
    for (const c of ctx.store.list(CMP, orgId)) {
      if (c.data.acknowledgedAt) continue
      const left = new Date(c.data.dueAckAt).getTime() - now
      out.push({ title: `Acknowledge UK complaint ${c.data.ref} from ${c.data.name}`, due: c.data.dueAckAt, severity: left < 7 * DAY ? 'high' : 'medium', href: `/o/${orgId}/rights/complaints`, module: 'rights' })
    }
    return out
  },

  metrics: (ctx) => {
    const orgId = ctx.org!.id
    const now = Date.now()
    const reqs = ctx.store.list(REQ, orgId)
    const open = reqs.filter((r) => OPEN.has(r.data.status) && r.data.status !== 'unverified')
    const done = reqs.filter((r) => (r.data.status === 'completed' || r.data.status === 'refused') && r.data.closedAt && now - new Date(r.data.closedAt).getTime() < 90 * DAY)
    const onTime = done.filter((r) => new Date(r.data.closedAt).getTime() <= new Date(r.data.dueAt).getTime()).length
    const days = done.map((r) => (new Date(r.data.closedAt).getTime() - new Date(r.data.receivedAt).getTime()) / DAY).sort((a, b) => a - b)
    const median = days.length ? (days.length % 2 ? days[(days.length - 1) / 2] : (days[days.length / 2 - 1] + days[days.length / 2]) / 2) : 0
    const overdue = open.filter((r) => !r.data.clockPausedAt && new Date(r.data.dueAt).getTime() < now).length
    return [
      { key: 'rights.open', label: 'Open privacy requests', value: open.length, good: 'down' },
      { key: 'rights.overdue', label: 'Overdue privacy requests', value: overdue, good: 'down' },
      // With nothing answered in 90 days there is no rate to report (showing 100% would mislead).
      ...(done.length
        ? [
            { key: 'rights.on_time', label: 'Requests answered on time (90 days)', value: Math.round((onTime / done.length) * 100), unit: '%', good: 'up' as const },
            { key: 'rights.median_days', label: 'Median days to answer', value: Math.round(median * 10) / 10, unit: 'days', good: 'down' as const },
          ]
        : []),
    ]
  },

  seed(ctx) {
    const orgId = ctx.org!.id
    if (orgId !== 'org_nirvaya' && orgId !== 'org_kaveri') return
    const now = Date.now()
    const ago = (d: number, h = 0) => iso(now - d * DAY - h * HOUR)
    const ahead = (d: number, h = 0) => iso(now + d * DAY + h * HOUR)

    type Ans = { found: boolean; summary: string; by: string; at: string; items?: Array<{ label: string; value: string }> }
    type Spec = {
      id: string
      ref: string
      channel: string
      requestType: string
      country: string
      name: string
      email?: string
      phone?: string
      category: string
      details: string
      received: string
      verified?: { at: string; method: string; by?: string }
      answers?: Record<string, Ans>
      openDue?: Record<string, string>
      status?: string
      extra?: any
      events?: Array<[string, string, string, string?]> // at, by, text, tone
    }

    const make = (s: Spec) => {
      let r = createRequest(ctx, { ref: s.ref, requestType: s.requestType, country: s.country, requesterName: s.name, requesterEmail: s.email || '', requesterPhone: s.phone || '', subjectCategory: s.category, details: s.details, assigneeUserId: orgId === 'org_nirvaya' ? 'usr_rhea' : null }, { channel: s.channel, at: s.received, by: s.channel === 'portal' ? s.name : ctx.actor, id: s.id })
      if (s.verified) {
        verifyAndRoute(ctx, r, s.verified.method, { at: s.verified.at, quiet: true, by: s.verified.by || (s.channel === 'portal' ? s.name : ctx.actor) })
        for (const t of tasksOf(ctx, r.id)) {
          const a = s.answers?.[t.data.systemId]
          if (a) {
            ctx.store.update(t.id, { status: 'done', result: { found: a.found, summary: a.summary, items: a.items || [], by: a.by, at: a.at }, answeredAt: a.at, answeredBy: a.by } as any, { silent: true })
            if (t.data.coreTaskId) ctx.store.update(t.data.coreTaskId, { status: 'done', completedAt: a.at, completedBy: a.by } as any, { silent: true })
          } else if (t.data.status === 'open' && s.openDue?.[t.data.systemId]) {
            ctx.store.update(t.id, { dueAt: s.openDue[t.data.systemId] } as any, { silent: true })
            if (t.data.coreTaskId) ctx.store.update(t.data.coreTaskId, { dueAt: s.openDue[t.data.systemId] } as any, { silent: true })
          }
        }
      }
      r = ctx.store.get(r.id)!
      const hist = [...(r.data.history || [])]
      for (const t of tasksOf(ctx, r.id).filter((x) => x.data.status === 'done' && !x.data.connector)) hist.push(ev(t.data.answeredBy, `${t.data.systemName}: ${t.data.result.found ? 'data found' : 'nothing found'} — ${t.data.result.summary}`, t.data.result.found ? 'success' : 'neutral', t.data.answeredAt))
      for (const [at, by, text, tone] of s.events || []) hist.push(ev(by, text, tone || 'neutral', at))
      hist.sort((a, b) => String(a.at).localeCompare(String(b.at)))
      const patch: any = { history: hist, ...(s.extra || {}) }
      if (s.status) patch.status = s.status
      ctx.store.update(r.id, patch, { silent: true })
      // close the owners' core tasks of closed requests
      if (s.status && CLOSED.has(s.status)) for (const t of tasksOf(ctx, r.id)) if (t.data.coreTaskId) ctx.store.update(t.data.coreTaskId, { status: 'done' } as any, { silent: true })
      return ctx.store.get(r.id)!
    }

    const finish = (id: string) => {
      const r = ctx.store.get(id)!
      const tasks = tasksOf(ctx, id)
      return responseDraft(ctx, r, tasks)
    }

    if (orgId === 'org_nirvaya') {
      const A = (by: string, at: string, found: boolean, summary: string, items?: Array<{ label: string; value: string }>): Ans => ({ by, at, found, summary, items })
      // 1. Access from India through the portal (in progress, owners still answering)
      make({
        id: 'dsr_nv_0146', ref: 'NV-DSR-0146', channel: 'portal', requestType: 'access', country: 'IN', name: 'Priya Sharma', email: 'priya.sharma@mail.demo', phone: '+91 98220 41736', category: 'app_users',
        details: 'Please show me all the data you hold about me — my cycle logs, anything shared with partners, and who you share it with.',
        received: ago(3, 2), verified: { at: ago(3, 1.9), method: 'One-time code sent to her registered mobile number' },
        answers: {
          sys_bigquery: A('Kunal Shah', ago(2, 5), true, 'Pseudonymised cycle statistics linked through her hashed user ID — exported to CSV.', [{ label: 'Daily cycle statistics', value: '214 rows' }]),
          sys_employer_dashboard: A('Karan Bhatia', ago(2, 3), false, 'No individual data — dashboards only show groups of 50 or more, and she is not on an employer plan.'),
          sys_insights_ml: A('Dr. Nandini Rao', ago(1, 6), false, 'She has not joined the Insights research cohort, so no model scores exist.'),
          sys_newsletter: A('Tanvi Kulkarni', ago(1, 4), true, 'Subscribed to the India newsletter since March 2025 — exported.', [{ label: 'Newsletter subscription', value: 'Active since 12 Mar 2025, 19 emails sent' }]),
        },
        status: 'in_progress',
      })
      // 2. Erasure from Germany (GDPR) — all systems answered, AI draft waiting for review
      const lena = make({
        id: 'dsr_nv_0144', ref: 'NV-DSR-0144', channel: 'portal', requestType: 'erasure', country: 'DE', name: 'Lena Fischer', email: 'lena.fischer@mail.demo', category: 'app_users',
        details: 'Bitte löschen Sie mein Konto und alle meine Daten. / Please delete my account and all my data.',
        received: ago(9, 3), verified: { at: ago(9, 2.8), method: 'One-time code sent to the email address used with the app' },
        answers: {
          sys_analytics: A('Sahil Mehra', ago(7, 4), true, 'Deleted her Amplio user profile and events with the Amplio deletion API (ticket AMP-55231).'),
          sys_crash: A('Harsh Patil', ago(6, 6), true, 'Asked CrashLens to purge her install ID; remaining crash logs expire within 90 days.'),
          sys_bigquery: A('Kunal Shah', ago(6, 2), true, 'Deleted one pseudonymised row set from the warehouse.'),
          sys_insights_ml: A('Dr. Nandini Rao', ago(7, 1), false, 'Not in the Insights cohort — nothing to delete.'),
          sys_employer_dashboard: A('Karan Bhatia', ago(7, 2), false, 'No individual data in employer dashboards.'),
          sys_newsletter: A('Tanvi Kulkarni', ago(8, 1), false, 'Not subscribed — the newsletter is for India only.'),
          sys_clinic_portal: A('Dr. Farah Siddiqui', ago(5, 5), true, 'Deleted one expired cycle-report link she had shared with a clinic in Pune.'),
        },
        extra: { exemptions: [{ text: 'Security and access logs that mention this account are kept for 180 days in India (CERT-In Directions 2022) and then deleted.', at: ago(2, 3), by: 'Rhea Dsouza', origin: 'ai' }] },
        events: [[ago(2, 3), 'Rhea Dsouza', 'Exemption note added: security logs kept 180 days (CERT-In)', 'warning']],
      })
      ctx.store.update(lena.id, { responseMd: finish(lena.id), responseOrigin: 'ai', status: 'review', history: [...lena.data.history, ev('Rhea Dsouza', 'Response drafted with AI — waiting for review', 'ai', ago(1, 20))] } as any, { silent: true })
      // 3. Correction — due in 2 days, one owner still to confirm
      make({
        id: 'dsr_nv_0141', ref: 'NV-DSR-0141', channel: 'in_app', requestType: 'correction', country: 'IN', name: 'Sneha Bhosale', email: 'sneha.bhosale@mail.demo', phone: '+91 99231 66420', category: 'app_users',
        details: 'My date of birth shows 1996 but it is 1998, and since then my cycle predictions are off. Please correct it everywhere.',
        received: ago(28, 4), verified: { at: ago(28, 3), method: 'Signed in to the app (in-app request)' },
        answers: {
          sys_analytics: A('Sahil Mehra', ago(25), false, 'Amplio does not store date of birth.'),
          sys_crash: A('Harsh Patil', ago(26), false, 'Crash logs do not hold date of birth.'),
          sys_bigquery: A('Kunal Shah', ago(24), true, 'Age band recalculated from the corrected date of birth.'),
          sys_insights_ml: A('Dr. Nandini Rao', ago(25, 4), false, 'Not in the Insights cohort.'),
          sys_employer_dashboard: A('Karan Bhatia', ago(26, 2), false, 'No individual data.'),
          sys_newsletter: A('Tanvi Kulkarni', ago(27), false, 'Newsletter holds only name and email.'),
        },
        openDue: { sys_clinic_portal: ahead(1) },
        status: 'in_progress',
        events: [[ago(2, 2), 'Rhea Dsouza', 'Reminder sent to Dr. Farah Siddiqui (Clinic sharing portal) — new deadline tomorrow', 'warning']],
      })
      // 4. Grievance — overdue, on hold because one owner has not answered
      make({
        id: 'dsr_nv_0139', ref: 'NV-DSR-0139', channel: 'email', requestType: 'grievance', country: 'IN', name: 'Mohammed Irfan', email: 'm.irfan@mail.demo', category: 'app_users',
        details: 'I deleted my account in August but I still get your newsletter every month. Please stop it and confirm my data is gone.',
        received: ago(33, 5), verified: { at: ago(33, 1), method: 'Reply from the email address on the account' },
        answers: {
          sys_analytics: A('Sahil Mehra', ago(30), false, 'No profile — removed when the account was deleted.'),
          sys_crash: A('Harsh Patil', ago(31), false, 'Nothing found.'),
          sys_bigquery: A('Kunal Shah', ago(29), false, 'Nothing found after the account deletion.'),
          sys_insights_ml: A('Dr. Nandini Rao', ago(30, 3), false, 'Nothing found.'),
          sys_employer_dashboard: A('Karan Bhatia', ago(31, 2), false, 'No individual data.'),
          sys_clinic_portal: A('Dr. Farah Siddiqui', ago(29, 6), false, 'No shared reports.'),
        },
        openDue: { sys_newsletter: ago(19) },
        status: 'on_hold',
        events: [[ago(18, 22), 'Secomp scheduler', 'On hold: Postwave email platform has not answered. The request is held, never closed silently.', 'warning'], [ago(10), 'Ananya Iyer', 'Escalated to Tanvi Kulkarni\'s manager (Arjun Deshpande)', 'warning']],
      })
      // 5. Withdrawal of consent (analytics and research) — in progress
      make({
        id: 'dsr_nv_0143', ref: 'NV-DSR-0143', channel: 'portal', requestType: 'withdraw_consent', country: 'IN', name: 'Ritika Sen', email: 'ritika.sen@mail.demo', category: 'app_users',
        details: 'Please stop using my data for analytics and research. I still want to use the app.',
        received: ago(12, 6), verified: { at: ago(12, 5.8), method: 'One-time code sent to the email address used with the app' },
        answers: {
          sys_analytics: A('Sahil Mehra', ago(10), true, 'Analytics consent switched off; her Amplio profile deleted.'),
          sys_crash: A('Harsh Patil', ago(11), false, 'Crash reporting does not rely on consent — no change needed.'),
          sys_employer_dashboard: A('Karan Bhatia', ago(11, 2), false, 'No individual data.'),
          sys_newsletter: A('Tanvi Kulkarni', ago(11, 5), false, 'Not subscribed.'),
          sys_clinic_portal: A('Dr. Farah Siddiqui', ago(10, 3), false, 'No shared reports.'),
        },
        openDue: { sys_insights_ml: ahead(2), sys_bigquery: ahead(2) },
        status: 'in_progress',
      })
      // 6. Access from France — completed on time and downloaded
      const camille = make({
        id: 'dsr_nv_0131', ref: 'NV-DSR-0131', channel: 'portal', requestType: 'access', country: 'FR', name: 'Camille Martin', email: 'camille.martin@mail.demo', category: 'app_users',
        details: 'I would like a copy of all my personal data, please.',
        received: ago(41, 2), verified: { at: ago(41, 1.9), method: 'One-time code sent to the email address used with the app' },
        answers: {
          sys_analytics: A('Sahil Mehra', ago(36), true, 'Exported 1,284 usage events (screens and features used).', [{ label: 'Usage events', value: '1,284' }]),
          sys_crash: A('Harsh Patil', ago(37), true, 'Exported 3 crash reports (device model, OS version, install ID).', [{ label: 'Crash reports', value: '3' }]),
          sys_bigquery: A('Kunal Shah', ago(35), true, 'Exported pseudonymised cycle statistics.', [{ label: 'Daily cycle statistics', value: '388 rows' }]),
          sys_insights_ml: A('Dr. Nandini Rao', ago(36, 4), false, 'Not in the Insights cohort.'),
          sys_employer_dashboard: A('Karan Bhatia', ago(37, 2), false, 'No individual data.'),
          sys_newsletter: A('Tanvi Kulkarni', ago(38), false, 'Not subscribed (India only).'),
          sys_clinic_portal: A('Dr. Farah Siddiqui', ago(35, 2), false, 'No shared reports.'),
        },
        events: [
          [ago(22, 4), 'Rhea Dsouza', 'Response drafted with AI — waiting for review', 'ai'],
          [ago(21, 2), 'Ananya Iyer', 'Response approved', 'success'],
          [ago(21), 'Ananya Iyer', 'Secure download link sent to c•••@mail.demo — works once, expires in 7 days', 'success'],
          [ago(19, 20), 'Camille Martin', 'Requester opened the secure download', 'success'],
        ],
      })
      ctx.store.update(camille.id, { responseMd: finish(camille.id), responseOrigin: 'ai', status: 'completed', outcome: 'answered', approvedBy: 'Ananya Iyer', approvedAt: ago(21, 2), sentAt: ago(21), closedAt: ago(21), download: { token: 'demo-used-camille', url: '', sentAt: ago(21), expiresAt: ago(14), downloadedAt: ago(19, 20) } } as any, { silent: true })
      // 7. Erasure in India — completed on time, link not downloaded
      const imtiaz = make({
        id: 'dsr_nv_0128', ref: 'NV-DSR-0128', channel: 'email', requestType: 'erasure', country: 'IN', name: 'Imtiaz Khan', email: 'imtiaz.khan@mail.demo', category: 'app_users',
        details: 'Delete my account and everything you have about me. I have moved to another app.',
        received: ago(50, 3), verified: { at: ago(49, 6), method: 'Reply from the email address on the account' },
        answers: {
          sys_analytics: A('Sahil Mehra', ago(45), true, 'Deleted his Amplio profile and events.'),
          sys_crash: A('Harsh Patil', ago(46), true, 'Install ID purge requested; logs expire within 90 days.'),
          sys_bigquery: A('Kunal Shah', ago(44), true, 'Deleted pseudonymised statistics.'),
          sys_insights_ml: A('Dr. Nandini Rao', ago(45, 2), false, 'Nothing found.'),
          sys_employer_dashboard: A('Karan Bhatia', ago(46, 3), false, 'No individual data.'),
          sys_newsletter: A('Tanvi Kulkarni', ago(47), true, 'Unsubscribed and deleted from the newsletter list.'),
          sys_clinic_portal: A('Dr. Farah Siddiqui', ago(44, 6), false, 'No shared reports.'),
        },
        extra: { exemptions: [{ text: 'Security and access logs that mention this account are kept for 180 days in India (CERT-In Directions 2022) and then deleted.', at: ago(33), by: 'Rhea Dsouza', origin: 'ai' }] },
        events: [
          [ago(33), 'Rhea Dsouza', 'Response drafted with AI — waiting for review', 'ai'],
          [ago(32, 3), 'Ananya Iyer', 'Response approved', 'success'],
          [ago(32), 'Ananya Iyer', 'Secure download link sent to i•••@mail.demo — works once, expires in 7 days', 'success'],
        ],
      })
      ctx.store.update(imtiaz.id, { responseMd: finish(imtiaz.id), responseOrigin: 'ai', status: 'completed', outcome: 'answered', approvedBy: 'Ananya Iyer', approvedAt: ago(32, 3), sentAt: ago(32), closedAt: ago(32), download: { token: 'demo-unused-imtiaz', url: '', sentAt: ago(32), expiresAt: ago(25), downloadedAt: null } } as any, { silent: true })
      // 8. Access from Spain — the code was never entered → closed unverified
      make({
        id: 'dsr_nv_0145', ref: 'NV-DSR-0145', channel: 'portal', requestType: 'access', country: 'ES', name: 'Marta García', email: 'marta.garcia@mail.demo', category: 'app_users',
        details: 'Quiero una copia de mis datos.',
        received: ago(12, 9),
        status: 'closed_unverified',
        extra: { closedAt: ago(5, 9), outcome: 'unverified', codeSentAt: ago(12, 9) },
        events: [[ago(5, 9), 'Secomp scheduler', 'Closed as unverified — the code was not entered within 7 days', 'neutral']],
      })

      // UK complaint — acknowledge within 30 days
      ctx.store.create(
        CMP,
        orgId,
        {
          ref: 'NV-UKC-0003',
          regime: 'uk_gdpr',
          name: 'Oliver Bennett',
          email: 'oliver.bennett@mail.demo',
          summary: 'I asked for a copy of my data in August and only got part of it — my symptom notes were missing. I live in Manchester.',
          channel: 'email',
          receivedAt: ago(24, 3),
          dueAckAt: iso(new Date(ago(24, 3)).getTime() + 30 * DAY),
          acknowledgedAt: null,
          status: 'received',
          outcome: '',
          history: [ev('Rhea Dsouza', 'Complaint logged from an email to privacy@nirvaya.demo', 'info', ago(24, 3))],
        },
        { at: ago(24, 3) },
      )
      return
    }

    // Kaveri — lighter: one open access request and one completed GDPR request via the Frankfurt office
    if (orgId === 'org_kaveri') {
      const A = (by: string, at: string, found: boolean, summary: string): Ans => ({ by, at, found, summary })
      make({
        id: 'dsr_kv_0102', ref: 'KV-DSR-0102', channel: 'email', requestType: 'access', country: 'IN', name: 'Manjula Nagaraj', email: 'manjula.nagaraj@mail.demo', phone: '+91 98450 22871', category: 'patients',
        details: 'I want copies of all my records from my treatment in 2025, including any CCTV of my visit.',
        received: ago(6, 4), verified: { at: ago(5, 22), method: 'Checked against the hospital registration (UHID and mobile number)' },
        answers: { sys_kv_sepsis: A('Dr. Deepa Shenoy', ago(4), false, 'Never admitted to ICU — no scores.'), sys_kv_ctms: A('Vinay Kumar', ago(3, 5), false, 'Not a trial participant.') },
        status: 'in_progress',
      })
      const klaus = make({
        id: 'dsr_kv_0101', ref: 'KV-DSR-0101', channel: 'portal', requestType: 'access', country: 'DE', name: 'Klaus Hoffmann', email: 'klaus.hoffmann@mail.demo', category: 'patients',
        details: 'Bitte senden Sie mir eine Kopie meiner Behandlungsunterlagen aus Bengaluru.',
        received: ago(40, 2), verified: { at: ago(40, 1.8), method: 'One-time code sent to the email address used with the Frankfurt office' },
        answers: {},
        events: [[ago(16), 'Dr. Lakshmi Rao', 'Response approved', 'success'], [ago(15, 20), 'Dr. Lakshmi Rao', 'Secure download link sent to k•••@mail.demo — works once, expires in 7 days', 'success'], [ago(15, 2), 'Klaus Hoffmann', 'Requester opened the secure download', 'success']],
      })
      for (const t of tasksOf(ctx, klaus.id)) if (t.data.status === 'open') ctx.store.update(t.id, { status: 'done', result: { found: /m365|his/.test(t.data.systemId), summary: /m365/.test(t.data.systemId) ? 'Two emails with his travel plans and medical report — exported.' : 'Nothing found.', items: [], by: personName(ctx, t.data.ownerPersonId) || 'System owner', at: ago(30) }, answeredAt: ago(30), answeredBy: personName(ctx, t.data.ownerPersonId) || 'System owner' } as any, { silent: true })
      for (const t of tasksOf(ctx, klaus.id)) if (t.data.coreTaskId) ctx.store.update(t.data.coreTaskId, { status: 'done' } as any, { silent: true })
      ctx.store.update(klaus.id, { responseMd: finish(klaus.id), responseOrigin: 'ai', status: 'completed', outcome: 'answered', approvedBy: 'Dr. Lakshmi Rao', approvedAt: ago(16), sentAt: ago(15, 20), closedAt: ago(15, 20), download: { token: 'demo-used-klaus', url: '', sentAt: ago(15, 20), expiresAt: ago(8, 20), downloadedAt: ago(15, 2) } } as any, { silent: true })
    }
  },
})
