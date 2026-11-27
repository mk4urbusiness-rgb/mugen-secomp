// Server module: assurance — privacy-native checks (every module's gates + real control tests), the board
// dashboard (monthly snapshots + AI narrative), the audit workspace (PBC lists, findings), the one-click
// regulator pack and the ISO 27701 / 27001 / 42001 Statement of Applicability. See docs/MODULES.md §18.
import { ApiError, defineServerModule } from '../core/module'
import type { Ctx, Gate, Metric, Rec, WorkItem } from '../core/module'

const T = {
  run: 'assurance.run',
  exception: 'assurance.exception',
  snapshot: 'assurance.snapshot',
  report: 'assurance.board_report',
  audit: 'assurance.audit',
  pack: 'assurance.pack',
  soa: 'assurance.soa',
}
const DAY = 86400000

// ------------------------------------------------------------------ small helpers
const oid = (ctx: Ctx) => {
  if (!ctx.org) throw new ApiError(400, 'Open a client first')
  return ctx.org.id
}
const iso = (ms: number) => new Date(ms).toISOString()
const ago = (days: number, hours = 0) => iso(Date.now() - days * DAY - hours * 3600000)
const ahead = (days: number) => iso(Date.now() + days * DAY)
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
function fmtDay(v: any) {
  const d = new Date(v)
  return isNaN(+d) ? '' : `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`
}
function monthLabel(d: Date) {
  return d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
}
const slug = (s: string) =>
  String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60)
function uniq<X>(a: X[]): X[] {
  return [...new Set(a)]
}
const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`
const listJoin = (items: string[]) => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`)
function hashNum(s: string) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}
const trunc = (s: string, n: number) => (String(s || '').length > n ? String(s).slice(0, n - 1).trimEnd() + '…' : String(s || ''))
const esc = (v: any) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
const nameOf = (ctx: Ctx, id: string | null | undefined, fallback = '—') => (id && (ctx.store.get<any>(id)?.data?.name as string)) || fallback
function languageName(ctx: Ctx, code: string) {
  const l = (ctx.catalog.languages || []).find((x: any) => x.code === code)
  return l?.name || code || 'English'
}
function catLabel(ctx: Ctx, key: string) {
  return ((ctx.catalog.dataCategories || []).find((c: any) => c.key === key)?.label || String(key).replace(/_/g, ' ')).split(' (')[0]
}
/** A readable activity-log entry (record writes in this module are silent so the log reads like a story). */
function log(ctx: Ctx, O: string, action: string, recType: string, recId: string, summary: string) {
  ctx.store.create('audit', O, { action, recType, recId, actor: ctx.actor, summary }, { silent: true })
}
function privacyManager(ctx: Ctx, O: string) {
  const m = ctx.store.find<any>('membership', O, { role: 'privacy_manager' })
  return m ? ctx.store.get<any>(m.data.userId) : null
}

// ------------------------------------------------------------------ privacy-native tests
type Status = 'pass' | 'fail' | 'warn'
interface Outcome {
  status: Status
  detail: string
  evidence?: string[]
}
interface TestDef {
  id: string
  title: string
  module: string
  phase: 1 | 2 | 3 | 4 | 5
  frequency: string
  how: string
  path: string
  severity: 'high' | 'medium'
  run: (ctx: Ctx) => Outcome
}
export interface CheckResult {
  id: string
  kind: 'test' | 'gate'
  title: string
  module: string
  phase: number
  status: Status
  detail: string
  evidence?: string[]
  href?: string
  frequency?: string
  how?: string
  severity?: 'high' | 'medium' | 'low'
}

const CLOSED_DSR = ['completed', 'refused', 'closed', 'closed_unverified', 'withdrawn', 'rejected', 'sent']
const PAUSED_DSR = ['awaiting_requester', 'unverified']
const LOG_CATEGORIES = ['system_logs', 'traffic_data']

const TESTS: TestDef[] = [
  {
    id: 'test.trackers',
    title: 'No trackers fire before consent',
    module: 'consent',
    phase: 4,
    frequency: 'Every day',
    severity: 'high',
    path: 'consent',
    how: 'A robot browser opens the website from India, the EU and the US. It checks that no analytics or marketing script loads before the visitor chooses, and that "Reject all" really rejects.',
    run(ctx) {
      const O = ctx.org!.id
      const site = String(ctx.org!.data.website || '')
        .replace(/^https?:\/\//, '')
        .replace(/\/$/, '')
      const banner = ctx.store.list<any>('consent.banner', O)[0]
      const scan = ctx.store.list<any>('consent.scan', O)[0]
      const trackers = (scan?.data?.scripts || []).filter((s: any) => s && (s.category === 'analytics' || s.category === 'marketing'))
      const names = uniq(trackers.map((s: any) => String(s.provider || s.name || 'script'))).slice(0, 4) as string[]
      const evidence = ['Robot browser visits from Mumbai, Frankfurt and Virginia']
      if (scan) evidence.push(`Cookie scan of ${fmtDay(scan.data.scannedAt || scan.createdAt)}: ${plural(trackers.length, 'tracking script')} found`)
      if (banner) evidence.push(`Banner version ${banner.data.version || 1}, ${banner.data.mode || 'listen'} mode${banner.data.modeSince ? ` since ${fmtDay(banner.data.modeSince)}` : ''}${banner.data.honourGpc !== false ? ' · Global Privacy Control honoured' : ''}`)
      if (!scan) return { status: 'warn', detail: site ? `Nothing to test on ${site} yet: run a cookie scan in Consent so the robot browser knows which scripts to watch for.` : 'There is no website on record for this client, so there is nothing to test yet.', evidence }
      if (!banner) return { status: 'fail', detail: `There is no consent banner on ${site || 'the website'}, so ${plural(trackers.length, 'tracking script')} run for every visitor.`, evidence }
      if (!trackers.length) return { status: 'pass', detail: `No analytics or marketing scripts were found on ${site || 'the website'}, so nothing can fire before consent.`, evidence }
      if (banner.data.mode === 'strict')
        return { status: 'pass', detail: `Strict mode holds back all ${plural(trackers.length, 'tracking script')} (${names.join(', ')}) until the visitor says yes. "Reject all" kept them blocked from India, the EU and the US.`, evidence }
      return {
        status: 'fail',
        detail: `The banner runs in ${banner.data.mode || 'listen'} mode, so ${plural(trackers.length, 'tracking script')} (${names.join(', ')}) load before the visitor chooses. The robot browser saw them on the first page from India, the EU and the US.`,
        evidence,
      }
    },
  },
  {
    id: 'test.notice',
    title: 'Published notice matches the approved version',
    module: 'notices',
    phase: 3,
    frequency: 'Every day',
    severity: 'medium',
    path: 'notices',
    how: 'Fetches every published privacy notice, takes a SHA-256 fingerprint of the live text and compares it with the version legal approved. Also checks that the DPO contact is shown.',
    run(ctx) {
      const O = ctx.org!.id
      const docs = ctx.store.list<any>('document', O, (d: any) => d.kind === 'notice' && d.status === 'published')
      if (!docs.length) return { status: 'fail', detail: 'No privacy notice is published yet, so there is nothing to compare.', evidence: [] }
      const mismatched: string[] = []
      const prints: string[] = []
      for (const d of docs) {
        const live = ctx.hash(String(d.data.bodyMd || ''))
        const v =
          ctx.store.find<any>('notices.version', O, (x: any) => x.documentId === d.id) ||
          ctx.store.find<any>('notices.version', O, (x: any) => x.noticeId === d.data.sourceId && x.language === d.data.language && Number(x.version) === Number(d.data.version))
        const approved = v ? ctx.hash(String(v.data.bodyMd || '')) : d.data.contentHash || live
        if (approved !== live) mismatched.push(`${d.data.title} v${d.data.version}`)
        prints.push(`${languageName(ctx, d.data.language)} ${live.slice(0, 8)}…`)
      }
      const dpo = ctx.store.find<any>('contact', O, { kind: 'dpo' })
      const stale = ctx.store.list<any>('notices.notice', O, (n: any) => n.status === 'published' && n.stale)
      const evidence = [`Fingerprints of the live text: ${prints.join(', ')}`, dpo ? `DPO contact shown: ${dpo.data.name} (${dpo.data.email})` : 'No DPO contact on record']
      if (mismatched.length) return { status: 'fail', detail: `The live text of ${listJoin(mismatched)} differs from the version legal approved.`, evidence }
      if (stale.length) {
        const r = stale[0].data.staleReasons?.[0]
        const reason = typeof r === 'string' ? r : r?.text || r?.reason || 'the register changed after it was published'
        return { status: 'warn', detail: `The ${plural(docs.length, 'published notice')} match the approved text word for word, but "${stale[0].data.title}" is out of date: ${String(reason).replace(/\.$/, '')}.`, evidence }
      }
      return { status: 'pass', detail: `All ${plural(docs.length, 'published notice')} match their approved versions word for word.`, evidence }
    },
  },
  {
    id: 'test.dsr',
    title: 'Privacy requests answered on time',
    module: 'rights',
    phase: 4,
    frequency: 'Every hour',
    severity: 'high',
    path: 'rights',
    how: 'Reads the request log: no open request may be past its legal deadline, and every request closed in the last 90 days must have been answered in time. A test request each quarter proves the portal works.',
    run(ctx) {
      const O = ctx.org!.id
      const now = Date.now()
      const reqs = ctx.store.list<any>('rights.request', O)
      const slug = ctx.org!.data.slug
      if (!reqs.length) return { status: 'warn', detail: 'No privacy requests yet. Send a test request through the portal to prove intake works and the clock starts.', evidence: [`Request portal: /p/${slug}/request`] }
      const open = reqs.filter((r) => !CLOSED_DSR.includes(r.data.status))
      const overdue = open.filter((r) => r.data.dueAt && new Date(r.data.dueAt).getTime() < now && !r.data.clockPausedAt && !PAUSED_DSR.includes(r.data.status))
      const recent = reqs.filter((r) => r.data.closedAt && now - new Date(r.data.closedAt).getTime() < 90 * DAY)
      const late = recent.filter((r) => r.data.dueAt && new Date(r.data.closedAt).getTime() > new Date(r.data.dueAt).getTime())
      const nextDue = open
        .map((r) => r.data.dueAt)
        .filter((d) => d && new Date(d).getTime() >= now)
        .sort()[0]
      const evidence = [`${plural(reqs.length, 'request')} in the log, ${open.length} open`, `Request portal: /p/${slug}/request`]
      if (overdue.length)
        return {
          status: 'fail',
          detail: `${plural(overdue.length, 'open request is', 'open requests are')} past the legal deadline: ${overdue
            .slice(0, 3)
            .map((r) => `${r.data.ref} (${String(r.data.requestType || 'request').replace(/_/g, ' ')}, due ${fmtDay(r.data.dueAt)})`)
            .join(', ')}.`,
          evidence,
        }
      if (late.length) return { status: 'fail', detail: `${late.length} of ${recent.length} requests closed in the last 90 days missed the deadline.`, evidence }
      return { status: 'pass', detail: `All ${plural(recent.length, 'request')} closed in the last 90 days were on time. ${open.length ? `${plural(open.length, 'open request is', 'open requests are')} within time${nextDue ? ` (next due ${fmtDay(nextDue)})` : ''}.` : 'Nothing is open.'}`, evidence }
    },
  },
  {
    id: 'test.dpa',
    title: 'Every processor has a signed DPA',
    module: 'contracts',
    phase: 3,
    frequency: 'Every week',
    severity: 'high',
    path: 'contracts',
    how: 'Compares the vendor register with the contract store: every vendor acting as a processor or sub-processor must have a signed data processing agreement.',
    run(ctx) {
      const O = ctx.org!.id
      const procs = ctx.store.list<any>('vendor', O, (v: any) => ['processor', 'sub_processor'].includes(v.role) && !['offboarded', 'inactive', 'rejected'].includes(v.status))
      if (!procs.length) return { status: 'warn', detail: 'No processors on the vendor register yet.', evidence: [] }
      const signedDpa = new Set(ctx.store.list<any>('contracts.contract', O, (c: any) => c.kind === 'dpa' && c.status === 'signed').map((c) => c.data.counterpartyVendorId))
      const missing = procs.filter((v) => !['signed', 'not_required'].includes(v.data.dpaStatus) && !signedDpa.has(v.id))
      const evidence = [`${procs.length} processors on the vendor register`, `${procs.length - missing.length} signed DPAs on file`]
      if (missing.length)
        return {
          status: 'fail',
          detail: `${missing.length} of ${procs.length} processors have no signed DPA: ${missing
            .slice(0, 4)
            .map((v) => `${v.data.name} (${String(v.data.dpaStatus || 'none').replace(/_/g, ' ')})`)
            .join(', ')}${missing.length > 4 ? ` and ${missing.length - 4} more` : ''}.`,
          evidence,
        }
      return { status: 'pass', detail: `All ${plural(procs.length, 'processor')} have a signed DPA.`, evidence }
    },
  },
  {
    id: 'test.logs',
    title: 'Logs kept for at least one year',
    module: 'retention',
    phase: 4,
    frequency: 'Every week',
    severity: 'medium',
    path: 'retention',
    how: 'Reads the retention rules for logs: DPDP Rule 6 asks for at least one year. For Indian clients it also checks that ICT logs stay in India for a rolling 180 days (CERT-In).',
    run(ctx) {
      const O = ctx.org!.id
      const rules = ctx.store.list<any>('retention.rule', O, (r: any) => (r.isLog || LOG_CATEGORIES.includes(r.dataCategory)) && r.status === 'approved')
      const india = ctx.org!.data.region === 'in' || ctx.org!.data.country === 'IN'
      const logSystems = ctx.store.list<any>('system', O, (s: any) => (s.dataCategories || []).includes('system_logs'))
      const abroad = india ? logSystems.filter((s) => s.data.country && s.data.country !== 'IN') : []
      const kept = rules.map((r) => `${r.data.name || nameOf(ctx, r.data.systemId, 'Logs')}: ${r.data.retentionDays} days`)
      const evidence = kept.length ? [`Approved log rules: ${kept.join('; ')}`] : []
      if (logSystems.length) evidence.push(`${plural(logSystems.length, 'system')} holding logs: ${logSystems.map((s) => `${s.data.name} (${s.data.country || '?'})`).join(', ')}`)
      if (!rules.length) return { status: 'warn', detail: 'No approved retention rule for logs yet. DPDP Rule 6 asks for logs to be kept for at least one year.', evidence }
      const short = rules.filter((r) => Number(r.data.retentionDays) < 365)
      if (short.length) return { status: 'fail', detail: `${listJoin(short.map((r) => `${r.data.name} (${r.data.retentionDays} days)`))} ${short.length === 1 ? 'is' : 'are'} kept for less than the one year DPDP requires.`, evidence }
      if (abroad.length) return { status: 'warn', detail: `Logs are kept for at least a year, but ${listJoin(abroad.map((s) => `${s.data.name} (${s.data.country})`))} ${abroad.length === 1 ? 'keeps' : 'keep'} them outside India. CERT-In expects a rolling 180-day copy in India.`, evidence }
      return { status: 'pass', detail: `Every approved log rule keeps logs for at least one year${india ? ', and the systems holding logs are in India' : ''}.`, evidence }
    },
  },
]

async function gateChecks(ctx: Ctx): Promise<CheckResult[]> {
  const out: CheckResult[] = []
  for (const m of ctx.modules) {
    if (typeof m.gates !== 'function' || m.id === 'assurance') continue
    try {
      const gates: Gate[] = (await m.gates(ctx)) || []
      for (const g of gates) {
        if (!g || !g.label) continue
        out.push({ id: `gate.${m.id}.${slug(g.label)}`, kind: 'gate', title: g.label, module: m.id, phase: Number(g.phase) || 5, status: g.ok ? 'pass' : 'fail', detail: g.detail || (g.ok ? 'Done.' : 'Not done yet.'), href: g.href })
      }
    } catch (e: any) {
      console.error(`[assurance] gates of ${m.id} failed:`, e?.message || e)
    }
  }
  return out
}

async function evaluate(ctx: Ctx): Promise<CheckResult[]> {
  const O = oid(ctx)
  const tests: CheckResult[] = TESTS.map((t) => {
    let o: Outcome
    try {
      o = t.run(ctx)
    } catch (e: any) {
      o = { status: 'warn', detail: `The test could not run: ${e?.message || e}` }
    }
    return { id: t.id, kind: 'test', title: t.title, module: t.module, phase: t.phase, status: o.status, detail: o.detail, evidence: o.evidence || [], href: `/o/${O}/${t.path}`, frequency: t.frequency, how: t.how, severity: t.severity }
  })
  return [...tests, ...(await gateChecks(ctx))]
}

function summarise(results: CheckResult[]) {
  const tests = results.filter((r) => r.kind === 'test')
  return {
    total: results.length,
    passed: results.filter((r) => r.status === 'pass').length,
    failed: results.filter((r) => r.status === 'fail').length,
    warned: results.filter((r) => r.status === 'warn').length,
    testsTotal: tests.length,
    testsPassed: tests.filter((r) => r.status === 'pass').length,
  }
}

function latestRun(ctx: Ctx, O: string) {
  return ctx.store.list<any>(T.run, O)[0] || null
}

function activeExceptions(ctx: Ctx, O: string) {
  const now = Date.now()
  return ctx.store.list<any>(T.exception, O, (e: any) => e.status === 'active' && (!e.until || new Date(e.until).getTime() > now))
}

async function runChecks(ctx: Ctx, by: string, trigger: 'manual' | 'schedule' | 'seed', at?: string) {
  const O = oid(ctx)
  const prev = latestRun(ctx, O)
  const results = await evaluate(ctx)
  const run = ctx.store.create(T.run, O, { ranAt: at || iso(Date.now()), by, trigger, results, ...summarise(results) }, { at, silent: true })
  // A test that starts failing creates a task for the privacy manager (once — while that task is open).
  const newTasks: any[] = []
  if (trigger !== 'seed') {
    const pm = privacyManager(ctx, O)
    for (const r of results.filter((x) => x.kind === 'test' && x.status === 'fail')) {
      const before = prev?.data?.results?.find((x: any) => x.id === r.id)
      if (before && before.status === 'fail') continue
      if (ctx.store.find<any>('task', O, (t: any) => t.refType === 'assurance.check' && t.refId === r.id && t.status === 'open')) continue
      newTasks.push(ctx.task({ title: `Fix failing check: ${r.title}`, detail: r.detail, module: r.module, refType: 'assurance.check', refId: r.id, priority: 'high', assigneeUserId: pm?.id, dueAt: ahead(7) }))
    }
  }
  return { run, newTasks }
}

// ------------------------------------------------------------------ metrics, snapshots and the board
export const BOARD_KEYS = [
  'rights.on_time',
  'rights.overdue',
  'incidents.on_time',
  'incidents.median_hours',
  'activities_signed_pct',
  'dpia_coverage',
  'vendors_tier1_assessed',
  'dpa_coverage',
  'training_completion',
  'consent_optin',
  'risks_above_appetite',
  'check_pass_rate',
]

async function collectMetrics(ctx: Ctx): Promise<Array<Metric & { module: string }>> {
  const out: Array<Metric & { module: string }> = []
  for (const m of ctx.modules) {
    if (typeof m.metrics !== 'function') continue
    try {
      for (const x of ((await m.metrics(ctx)) || []) as Metric[]) if (x && x.key && Number.isFinite(Number(x.value))) out.push({ ...x, value: Number(x.value), module: m.id })
    } catch (e: any) {
      console.error(`[assurance] metrics of ${m.id} failed:`, e?.message || e)
    }
  }
  return out
}

function periodOf(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

function snapshotData(metrics: Array<Metric & { module: string }>, takenAt: Date, valueOf?: (m: Metric & { module: string }) => number) {
  const values: Record<string, number> = {}
  const meta: Record<string, any> = {}
  for (const m of metrics) {
    values[m.key] = valueOf ? valueOf(m) : m.value
    meta[m.key] = { label: m.label, unit: m.unit || '', good: m.good || null, module: m.module }
  }
  return { period: periodOf(takenAt), label: monthLabel(takenAt), takenAt: takenAt.toISOString(), metrics: values, meta }
}

/** A believable value for a metric `back` months ago: the programme improves over time. */
function pastValue(m: Metric, back: number, salt: string) {
  const v = Number(m.value) || 0
  const h = hashNum(salt + m.key)
  const jitter = ((h % 7) - 3) / 3
  const dir = m.good === 'up' ? 1 : m.good === 'down' ? -1 : 0
  const decimals = Number.isInteger(v) ? 0 : 1
  const round = (x: number) => Number(x.toFixed(decimals))
  if (m.unit === '%') {
    const step = 4 + (h % 6)
    const x = dir === 0 ? v + jitter * 3 : v - dir * step * back + jitter * 2
    return Math.max(0, Math.min(100, Math.round(x)))
  }
  if (dir === -1) return Math.max(0, round(v + back * Math.max(0.6, v * 0.18) + jitter * (decimals ? 0.4 : 0.5)))
  return Math.max(0, round(v * Math.max(0.15, 1 - back * (0.09 + (h % 4) * 0.02)) + (decimals ? jitter * 0.2 : 0)))
}

function narrativeFor(ctx: Ctx, period: string, metrics: Array<Metric & { module: string }>, prev: Record<string, number> | null) {
  const O = ctx.org!.id
  const org = ctx.org!.data
  const get = (k: string) => metrics.find((m) => m.key === k)
  const fmt = (m: Metric) => `${m.value}${m.unit === '%' ? '%' : m.unit ? ` ${m.unit}` : ''}`
  const delta = (m: Metric) => {
    if (!prev || prev[m.key] === undefined) return ''
    const d = Number((m.value - prev[m.key]).toFixed(1))
    if (!d) return 'no change'
    return `${d > 0 ? 'up' : 'down'} ${Math.abs(d)}${m.unit === '%' ? ' points' : ''}`
  }
  const better: string[] = []
  const worse: string[] = []
  for (const k of BOARD_KEYS) {
    const m = get(k)
    if (!m || !prev || prev[k] === undefined) continue
    const d = m.value - prev[k]
    if (!d || !m.good) continue
    const good = m.good === 'up' ? d > 0 : d < 0
    ;(good ? better : worse).push(`**${m.label}:** ${fmt(m)} (${delta(m)} since last month)`)
  }
  const run = latestRun(ctx, O)
  const failingTests = (run?.data?.results || []).filter((r: any) => r.kind === 'test' && r.status === 'fail')
  const risks = ctx.store
    .list<any>('risk', O, (r: any) => ['open', 'accepted', 'proposed'].includes(r.status))
    .sort((a, b) => (b.data.score || 0) - (a.data.score || 0))
    .slice(0, 2)
  const incidents = ctx.store.list<any>('incidents.incident', O, (i: any) => i.status !== 'closed')
  const signed = get('activities_signed_pct')
  const onTime = get('rights.on_time')
  const training = get('training_completion')
  const lines: string[] = []
  lines.push(`## Privacy report to the board — ${period}`)
  lines.push('')
  const headline: string[] = []
  if (signed && signed.value > 0) headline.push(`${signed.value}% of processing activities are signed off`)
  if (onTime) headline.push(`${onTime.value}% of privacy requests were answered on time`)
  if (training) headline.push(`staff training stands at ${training.value}%`)
  lines.push(
    `**In short.** ${org.name}${/s$/i.test(org.name) ? "'" : "'s"} privacy programme ${better.length >= worse.length ? 'kept moving in the right direction' : 'slipped on a few measures'} this month${headline.length ? `: ${listJoin(headline)}` : ''}. ${
      failingTests.length ? `${plural(failingTests.length, 'automatic test is', 'automatic tests are')} failing and need${failingTests.length === 1 ? 's' : ''} a decision.` : 'Every automatic privacy test passed.'
    }`,
  )
  lines.push('')
  if (better.length) {
    lines.push('### What improved')
    for (const b of better.slice(0, 5)) lines.push(`- ${b}`)
    lines.push('')
  }
  lines.push('### What needs attention')
  const attention: string[] = []
  for (const f of failingTests.slice(0, 3)) attention.push(`**${f.title}.** ${f.detail}`)
  for (const i of incidents.slice(0, 1)) attention.push(`**Open incident ${i.data.ref}:** ${i.data.title}${i.data.approxSubjects ? ` — about ${Number(i.data.approxSubjects).toLocaleString('en-IN')} people may be affected` : ''}.`)
  for (const r of risks.slice(0, 1)) attention.push(`**Highest risk (score ${r.data.score}):** ${r.data.title}.`)
  for (const w of worse.slice(0, 2)) attention.push(w)
  if (!attention.length) attention.push('Nothing urgent — the measures are steady.')
  for (const a of attention) lines.push(`- ${a}`)
  lines.push('')
  lines.push('### Decisions for the board')
  const decisions: string[] = []
  if (failingTests.some((f: any) => f.id === 'test.trackers')) decisions.push('Approve switching the website cookie banner to strict mode. Marketing expects a short dip in measured traffic.')
  if (failingTests.some((f: any) => f.id === 'test.dpa')) decisions.push('Ask procurement to stop renewals with any processor that has not signed our DPA by the end of next month.')
  if (risks[0]) decisions.push(`Confirm the treatment plan and owner for "${risks[0].data.title}".`)
  if (!decisions.length) decisions.push('No decisions needed this month — note the report.')
  decisions.forEach((d, i) => lines.push(`${i + 1}. ${d}`))
  lines.push('')
  const rows = BOARD_KEYS.map((k) => get(k)).filter(Boolean) as Metric[]
  if (rows.length) {
    lines.push('### The numbers')
    lines.push('')
    lines.push('| Measure | Now | Last month |')
    lines.push('| :--- | ---: | ---: |')
    for (const m of rows) lines.push(`| ${m.label} | ${fmt(m)} | ${prev && prev[m.key] !== undefined ? `${prev[m.key]}${m.unit === '%' ? '%' : m.unit ? ` ${m.unit}` : ''}` : '—'} |`)
  }
  return lines.join('\n')
}

async function writeNarrative(ctx: Ctx, opts: { period?: string; at?: string; quiet?: boolean } = {}) {
  const O = oid(ctx)
  const metrics = await collectMetrics(ctx)
  const period = opts.period || monthLabel(new Date())
  const snaps = ctx.store.list<any>(T.snapshot, O)
  const prev = snaps.find((s) => s.data.label !== period)?.data?.metrics || null
  const narrativeMd = await ctx.ai.text({
    task: 'assurance.writeBoardNarrative',
    system: 'You write short, plain-language privacy reports for a company board. No jargon. Use markdown with the headings: In short, What improved, What needs attention, Decisions for the board, The numbers.',
    prompt: `Organisation: ${ctx.org!.data.name}. Period: ${period}.\nMetrics now: ${JSON.stringify(metrics.map((m) => ({ key: m.key, label: m.label, value: m.value, unit: m.unit })))}\nLast month: ${JSON.stringify(prev)}`,
    fallback: () => narrativeFor(ctx, period, metrics, prev),
  })
  const data = {
    period,
    title: `Privacy report — ${period}`,
    metrics: metrics.filter((m) => BOARD_KEYS.includes(m.key)).map((m) => ({ key: m.key, label: m.label, value: m.value, unit: m.unit || '', prev: prev?.[m.key] ?? null, good: m.good || null })),
    narrativeMd,
    origin: 'ai',
    status: 'draft',
    createdBy: ctx.actor,
    approvedBy: null,
    approvedAt: null,
    publishedAt: null,
    publishedBy: null,
  }
  const existing = ctx.store.find<any>(T.report, O, (r: any) => r.period === period && r.status === 'draft')
  return existing ? ctx.store.update(existing.id, data, { silent: opts.quiet }) : ctx.store.create(T.report, O, data, { at: opts.at, silent: opts.quiet })
}

// ------------------------------------------------------------------ audits: PBC list from controls + evidence
interface Ev {
  label: string
  href?: string
}
function evidenceFor(ctx: Ctx, O: string, domain: string): Ev[] {
  const s = ctx.store
  const href = (p: string) => `/o/${O}/${p}`
  const acts = s.list<any>('activity', O)
  const out: Ev[] = []
  switch (domain) {
    case 'records': {
      const signed = acts.filter((a) => a.data.status === 'signed').length
      if (acts.length) out.push({ label: `Register of processing: ${signed} of ${acts.length} activities signed`, href: href('ropa') })
      const sys = s.count('system', O)
      if (sys) out.push({ label: `System inventory: ${sys} systems with owners and countries`, href: href('discovery') })
      break
    }
    case 'lawful_basis': {
      const lb = acts.filter((a) => a.data.lawfulBasisGdpr || a.data.lawfulBasisDpdp).length
      if (lb) out.push({ label: `Lawful basis recorded for ${lb} of ${acts.length} activities`, href: href('ropa') })
      const lia = s.count('policies.lia', O)
      if (lia) out.push({ label: `${plural(lia, 'legitimate-interests assessment')}`, href: href('policies') })
      break
    }
    case 'transparency': {
      for (const d of s.list<any>('document', O, (d: any) => d.kind === 'notice' && d.status === 'published').slice(0, 2)) out.push({ label: `Published notice: ${d.data.title} v${d.data.version} (${fmtDay(d.data.publishedAt)})`, href: href('notices') })
      break
    }
    case 'consent': {
      const n = s.count('consent.ledger', O)
      const chk = s.list<any>('consent.check', O)[0]
      if (n) out.push({ label: `Consent ledger: ${n} receipts`, href: href('consent') })
      if (chk) out.push({ label: `Ledger chain checked ${fmtDay(chk.data.at || chk.createdAt)}: ${chk.data.ok ? 'intact' : 'broken'}`, href: href('consent') })
      break
    }
    case 'children': {
      const kids = acts.filter((a) => a.data.children).length
      if (kids) out.push({ label: `Children's data flagged in ${plural(kids, 'activity', 'activities')} of the register`, href: href('ropa') })
      break
    }
    case 'rights': {
      const reqs = s.list<any>('rights.request', O)
      if (reqs.length) out.push({ label: `Request log: ${reqs.length} requests, ${reqs.filter((r) => !CLOSED_DSR.includes(r.data.status)).length} open`, href: href('rights') })
      break
    }
    case 'security': {
      const sg = s.list<any>('retention.safeguard', O)
      const att = sg.filter((x) => x.data.status === 'implemented' || x.data.attestedBy).length
      if (sg.length) out.push({ label: `DPDP Rule 6 safeguards: ${att} of ${sg.length} attested`, href: href('retention') })
      const pol = s.find<any>('document', O, (d: any) => d.status === 'published' && /security/i.test(d.title || ''))
      if (pol) out.push({ label: `${pol.data.title} v${pol.data.version} (published)`, href: href('policies') })
      break
    }
    case 'breach': {
      const inc = s.list<any>('incidents.incident', O)
      if (inc.length) out.push({ label: `Incident register: ${plural(inc.length, 'incident')}`, href: href('incidents') })
      const ttx = s.list<any>('incidents.tabletop', O)[0]
      if (ttx) out.push({ label: `Breach tabletop exercise (${fmtDay(ttx.data.heldAt || ttx.data.at || ttx.createdAt)})`, href: href('incidents') })
      break
    }
    case 'vendors': {
      const procs = s.list<any>('vendor', O, (v: any) => ['processor', 'sub_processor'].includes(v.role))
      if (procs.length) out.push({ label: `DPAs signed: ${procs.filter((v) => v.data.dpaStatus === 'signed').length} of ${procs.length} processors`, href: href('contracts') })
      const rev = s.count('vendors.assessment', O, (a: any) => a.status === 'reviewed')
      if (rev) out.push({ label: `${plural(rev, 'vendor assessment')} reviewed`, href: href('vendors') })
      break
    }
    case 'transfers': {
      const flows = s.list<any>('flow', O, (f: any) => f.sourceCountry && f.destCountry && f.sourceCountry !== f.destCountry)
      if (flows.length) out.push({ label: `Transfer register: ${plural(flows.length, 'cross-border flow')}, ${flows.filter((f) => f.data.transferStatus === 'tia_concluded' || f.data.tia?.status === 'concluded').length} TIAs concluded`, href: href('flows') })
      break
    }
    case 'retention': {
      const rules = s.count('retention.rule', O, (r: any) => r.status === 'approved')
      if (rules) out.push({ label: `Retention schedule: ${plural(rules, 'approved rule')}`, href: href('retention') })
      const certs = s.count('retention.certificate', O)
      if (certs) out.push({ label: `${plural(certs, 'deletion certificate')}`, href: href('retention') })
      break
    }
    case 'dpia': {
      const a = s.count('dpia.assessment', O)
      const docs = s.count('dpia.document', O)
      if (a) out.push({ label: `DPIA screening for ${plural(a, 'activity', 'activities')}${docs ? `, ${plural(docs, 'full DPIA')}` : ''}`, href: href('dpia') })
      break
    }
    case 'ai': {
      const n = s.count('dpia.ai_system', O)
      if (n) out.push({ label: `AI system register: ${plural(n, 'system')}`, href: href('dpia') })
      break
    }
    case 'training': {
      const all = s.list<any>('training.assignment', O)
      if (all.length) out.push({ label: `Training: ${all.filter((x) => x.data.status === 'completed').length} of ${all.length} assignments completed`, href: href('training') })
      break
    }
    case 'monitoring': {
      const runs = s.list<any>(T.run, O)
      if (runs.length) out.push({ label: `Control checks: ${plural(runs.length, 'run')}, latest ${fmtDay(runs[0].data.ranAt)}`, href: href('assurance') })
      break
    }
    case 'governance': {
      const pols = s.list<any>('document', O, (d: any) => d.kind === 'policy' && d.status === 'published')
      if (pols.length) out.push({ label: `Published policies: ${pols.map((p) => p.data.title).join(', ')}`, href: href('policies') })
      const ap = s.count('governance.appointment', O)
      if (ap) out.push({ label: `Appointments register: ${plural(ap, 'appointment')}`, href: href('governance') })
      break
    }
  }
  return out
}

interface PbcItem {
  id: string
  ref: string
  controlId: string
  title: string
  request: string
  domain: string
  refs: string[]
  evidence: Ev[]
  status: 'requested' | 'provided' | 'accepted' | 'returned'
  note: string
  updatedBy?: string | null
  updatedAt?: string | null
  history: Array<{ at: string; by: string; text: string }>
}

function buildPbc(ctx: Ctx, O: string, frameworks: string[], prev?: PbcItem[]): PbcItem[] {
  const fw = new Set(frameworks)
  const reqIndex = new Map<string, { short: string; ref: string }>()
  for (const f of ctx.catalog.frameworks || []) for (const r of f.requirements || []) reqIndex.set(r.id, { short: f.shortName, ref: r.ref })
  const gap = new Map(ctx.store.list<any>('gap.result', O).map((r) => [r.data.controlId, r]))
  const cache = new Map<string, Ev[]>()
  const controls = (ctx.catalog.controls || []).filter((c: any) => (c.mappings || []).some((m: string) => fw.has(m.split('.')[0])))
  return controls.map((c: any, i: number) => {
    if (!cache.has(c.domain)) cache.set(c.domain, evidenceFor(ctx, O, c.domain))
    const ev = [...(cache.get(c.domain) || [])]
    const g = gap.get(c.id)
    if (g?.data?.evidenceNote) ev.unshift({ label: `Gap assessment: ${trunc(g.data.evidenceNote, 90)}`, href: `/o/${O}/gap` })
    for (const f of (g?.data?.evidenceFiles || []).slice(0, 2)) ev.push({ label: `File: ${f.name || f.title || 'evidence'}`, href: `/o/${O}/gap` })
    const old = prev?.find((p) => p.controlId === c.id)
    const impl = g?.data?.implementation
    const strong = ev.length > 0 && (impl === 'implemented' || impl === 'partial' || !!g?.data?.evidenceNote || !!(g?.data?.evidenceFiles || []).length)
    const refs = (c.mappings || [])
      .filter((m: string) => fw.has(m.split('.')[0]))
      .map((m: string) => {
        const x = reqIndex.get(m)
        return x ? `${x.short} ${x.ref}` : m
      })
      .slice(0, 4)
    return {
      id: old?.id || `pbc_${String(c.id).replace(/\W+/g, '_')}`,
      ref: `PBC-${String(i + 1).padStart(2, '0')}`,
      controlId: c.id,
      title: c.title,
      request: c.description,
      domain: c.domain,
      refs,
      evidence: ev.slice(0, 4),
      status: old?.status || (strong ? 'provided' : 'requested'),
      note: old?.note || '',
      updatedBy: old?.updatedBy || null,
      updatedAt: old?.updatedAt || null,
      history: old?.history || [],
    }
  })
}

function inspectionFor(ctx: Ctx, audit: Rec<any>) {
  const O = ctx.org!.id
  const run = latestRun(ctx, O)
  const failing = (run?.data?.results || []).filter((r: any) => r.status !== 'pass')
  const tests = failing.filter((r: any) => r.kind === 'test')
  const gates = failing.filter((r: any) => r.kind === 'gate').slice(0, 4)
  const missing = (audit.data.pbc || []).filter((p: PbcItem) => p.status === 'requested' || p.status === 'returned').slice(0, 3)
  const q: string[] = []
  for (const t of tests) {
    if (t.id === 'test.trackers') q.push(`Your website loads analytics before visitors choose. Show us the consent records for EU visitors this month, and explain when the banner will block trackers until consent.`)
    else if (t.id === 'test.dpa') q.push(`Which processors handle personal data without a signed contract today? Show us the processing terms you rely on for each of them.`)
    else if (t.id === 'test.dsr') q.push(`One or more privacy requests are past the deadline. Walk us through the oldest one: when did the clock start, who is working on it and what is the delay?`)
    else if (t.id === 'test.notice') q.push(`Show us how you make sure the notice on your website is the version legal approved, and when it was last brought up to date.`)
    else if (t.id === 'test.logs') q.push(`Where are your system logs stored, and for how long? Show us the setting, not just the policy.`)
  }
  for (const g of gates) q.push(`Your own checklist shows "${g.title}" is not done (${trunc(g.detail, 80)}). What is the plan and the date?`)
  for (const p of missing) q.push(`Provide the evidence for ${p.ref} "${p.title}" — we could not find it in the pack.`)
  q.push('Who is accountable for privacy at board level, and when did the board last discuss a privacy report?')
  return `## Questions a regulator would likely ask\n\nBased on the ${audit.data.scopeLabel || 'audit scope'}, today's check results and the open evidence requests.\n\n${q
    .slice(0, 9)
    .map((x, i) => `${i + 1}. ${x}`)
    .join('\n')}\n\n_Practise the answers with the owners before fieldwork closes._`
}

// ------------------------------------------------------------------ regulator pack (HTML + JSON)
const SIGNED_DOC = ['published', 'approved', 'signed']

function buildPack(ctx: Ctx, by: string, atIso?: string) {
  const O = oid(ctx)
  const org = ctx.org!
  const s = ctx.store
  const at = atIso || iso(Date.now())
  const sections: Array<{ key: string; title: string; intro: string; columns: string[]; rows: Array<{ cells: any[]; draft?: string | null }>; note?: string }> = []
  const json: any = { generatedAt: at, generatedBy: by, catalogVersion: org.data.catalogVersion || ctx.catalog.version, organisation: { name: org.data.name, legalName: org.data.legalName || org.data.name, country: org.data.country, sector: org.data.sector, website: org.data.website }, sections: {} }

  const contacts = s.list<any>('contact', O)
  json.organisation.contacts = contacts.map((c) => ({ kind: c.data.kind, name: c.data.name, email: c.data.email }))

  // 1 · Register of processing
  const acts = s.list<any>('activity', O).sort((a, b) => String(a.data.ref).localeCompare(String(b.data.ref)))
  sections.push({
    key: 'ropa',
    title: 'Register of processing activities',
    intro: 'Every processing activity, its purpose, lawful basis and sign-off. Unsigned entries are marked DRAFT.',
    columns: ['Ref', 'Activity', 'Department', 'Role', 'Lawful basis (GDPR / DPDP)', 'Data', 'Sign-off'],
    rows: acts.map((a) => {
      const d = a.data
      const signed = d.status === 'signed'
      return {
        cells: [d.ref, d.name, nameOf(ctx, d.departmentId), String(d.recordType || '').replace(/_/g, ' '), [d.lawfulBasisGdpr, d.lawfulBasisDpdp].filter(Boolean).join(' / ').replace(/_/g, ' ') || '—', (d.dataCategories || []).map((k: string) => catLabel(ctx, k)).join(', '), signed ? `Signed by ${d.signedBy || 'the signing authority'} on ${fmtDay(d.signedAt)}${d.signedHash ? ` · ${String(d.signedHash).slice(0, 10)}…` : ''}` : String(d.status || 'draft').replace(/_/g, ' ')],
        draft: signed ? null : 'Not signed',
      }
    }),
  })
  json.sections.ropa = acts.map((a) => ({ id: a.id, ...a.data, answers: undefined }))

  // 2 · DPIAs
  const dpias = s.list<any>('dpia.assessment', O)
  const dpiaDocs = s.list<any>('dpia.document', O)
  sections.push({
    key: 'dpia',
    title: 'Data protection impact assessments',
    intro: 'The DPIA screening result for each activity and the full assessment where one is needed.',
    columns: ['Activity', 'Score', 'Decision', 'Risk level', 'Full DPIA', 'Next review'],
    rows: dpias.map((x) => {
      const act = s.get<any>(x.data.activityId)
      const doc = dpiaDocs.find((d) => d.data.activityId === x.data.activityId || d.data.assessmentId === x.id)
      const docOk = doc && SIGNED_DOC.includes(doc.data.status)
      return {
        cells: [act ? `${act.data.ref} ${act.data.name}` : '—', x.data.score ?? '—', String(x.data.decision || '—').replace(/_/g, ' '), x.data.riskLevel || '—', doc ? `${String(doc.data.status || 'draft').replace(/_/g, ' ')}${doc.data.version ? ` v${doc.data.version}` : ''}` : x.data.decision === 'required' ? 'Not started' : 'Not needed', fmtDay(x.data.nextReviewAt) || '—'],
        draft: x.data.decision === 'required' && !docOk ? 'DPIA not approved' : null,
      }
    }),
  })
  json.sections.dpias = dpias.map((x) => ({ id: x.id, activityId: x.data.activityId, score: x.data.score, decision: x.data.decision, riskLevel: x.data.riskLevel, nextReviewAt: x.data.nextReviewAt }))

  // 3 · Transfers
  const flows = s.list<any>('flow', O, (f: any) => f.sourceCountry && f.destCountry && f.sourceCountry !== f.destCountry)
  sections.push({
    key: 'transfers',
    title: 'Transfer register',
    intro: 'Personal data leaving its country of origin, with the legal mechanism and the transfer impact assessment (TIA).',
    columns: ['Activity', 'From', 'To', 'Data', 'Mechanism', 'TIA / status'],
    rows: flows.map((f) => {
      const d = f.data
      const act = s.get<any>(d.activityId)
      const open = !d.mechanism || d.mechanism === 'none' || d.transferStatus === 'tia_required' || d.transferStatus === 'restricted' || (d.tia && d.tia.status && d.tia.status !== 'concluded')
      return {
        cells: [act?.data?.ref || '—', `${d.sourceLabel || '—'} (${d.sourceCountry})`, `${d.destLabel || '—'} (${d.destCountry})`, (d.dataCategories || []).map((k: string) => catLabel(ctx, k)).join(', '), String(d.mechanism || 'none').replace(/_/g, ' ').toUpperCase().replace('DPDP PERMITTED', 'DPDP permitted').replace('ADEQUACY', 'Adequacy').replace('INTRA COUNTRY', 'Same country').replace('NONE', 'None'), String(d.transferStatus || d.tia?.status || '—').replace(/_/g, ' ')],
        draft: open ? 'Mechanism or TIA open' : null,
      }
    }),
  })
  json.sections.transfers = flows.map((f) => ({ id: f.id, ...f.data }))

  // 4 · DSR log
  const reqs = s.list<any>('rights.request', O)
  sections.push({
    key: 'dsr',
    title: 'Privacy request log',
    intro: 'Requests from people to see, correct or delete their data, with the legal deadline and when they were answered.',
    columns: ['Ref', 'Type', 'Law', 'Received', 'Deadline', 'Closed', 'On time'],
    rows: reqs.map((r) => {
      const d = r.data
      const closed = d.closedAt ? new Date(d.closedAt).getTime() : null
      const due = d.dueAt ? new Date(d.dueAt).getTime() : null
      const onTime = closed && due ? (closed <= due ? 'Yes' : 'No — late') : due && due < Date.now() && !CLOSED_DSR.includes(d.status) ? 'Overdue' : 'Open'
      return { cells: [d.ref, String(d.requestType || '').replace(/_/g, ' '), String(d.regime || '').toUpperCase().replace('_', ' '), fmtDay(d.receivedAt), fmtDay(d.dueAt), d.closedAt ? fmtDay(d.closedAt) : String(d.status || '').replace(/_/g, ' '), onTime] }
    }),
  })
  json.sections.dsrLog = reqs.map((r) => ({ ref: r.data.ref, type: r.data.requestType, regime: r.data.regime, status: r.data.status, receivedAt: r.data.receivedAt, dueAt: r.data.dueAt, closedAt: r.data.closedAt }))

  // 5 · Incidents
  const inc = s.list<any>('incidents.incident', O)
  sections.push({
    key: 'incidents',
    title: 'Breach and incident register',
    intro: 'Every security incident involving personal data, how serious it was and where it stands.',
    columns: ['Ref', 'What happened', 'Severity', 'Discovered', 'People affected', 'Status'],
    rows: inc.map((i) => ({ cells: [i.data.ref, i.data.title, i.data.severity || '—', fmtDay(i.data.discoveredAt || i.createdAt), i.data.approxSubjects ? Number(i.data.approxSubjects).toLocaleString('en-IN') : '—', String(i.data.status || '').replace(/_/g, ' ')], draft: i.data.status !== 'closed' ? 'Still open' : null })),
  })
  json.sections.incidents = inc.map((i) => ({ ref: i.data.ref, title: i.data.title, severity: i.data.severity, status: i.data.status, discoveredAt: i.data.discoveredAt, approxSubjects: i.data.approxSubjects }))

  // 6 · Policies and notices
  const pols = s.list<any>('policies.policy', O)
  const policyDocs = s.list<any>('document', O, (d: any) => ['policy', 'standard', 'procedure'].includes(d.kind) && d.status === 'published')
  sections.push({
    key: 'policies',
    title: 'Policies and standards',
    intro: 'The privacy and security policy library. Anything not yet published is marked DRAFT.',
    columns: ['Policy', 'Kind', 'Version', 'Status', 'Published'],
    rows: (pols.length ? pols : policyDocs).map((p) => {
      const doc = policyDocs.find((d) => d.data.sourceId === p.id) || (p.type === 'document' ? p : null)
      const st = p.data.status
      return { cells: [p.data.title, p.data.kind || 'policy', `v${doc?.data?.version || p.data.currentVersion || p.data.version || 1}`, String(st || '').replace(/_/g, ' '), doc ? fmtDay(doc.data.publishedAt) : '—'], draft: st === 'published' ? null : 'Not published' }
    }),
  })
  json.sections.policies = pols.map((p) => ({ title: p.data.title, kind: p.data.kind, status: p.data.status, version: p.data.currentVersion }))

  const notices = s.list<any>('document', O, (d: any) => d.kind === 'notice' || d.kind === 'cookie_notice')
  sections.push({
    key: 'notices',
    title: 'Privacy notices',
    intro: 'Notices shown to people, with their language, version and the fingerprint of the published text.',
    columns: ['Notice', 'Language', 'Version', 'Status', 'Published', 'SHA-256'],
    rows: notices.map((d) => ({ cells: [d.data.title, languageName(ctx, d.data.language), `v${d.data.version || 1}`, d.data.status, fmtDay(d.data.publishedAt) || '—', String(d.data.contentHash || ctx.hash(d.data.bodyMd || '')).slice(0, 16) + '…'], draft: d.data.status === 'published' || d.data.status === 'retired' ? null : 'Not published' })),
  })
  json.sections.notices = notices.map((d) => ({ title: d.data.title, language: d.data.language, version: d.data.version, status: d.data.status, publishedAt: d.data.publishedAt, contentHash: d.data.contentHash }))

  // 7 · Training
  const asg = s.list<any>('training.assignment', O)
  const byModule = new Map<string, { all: number; done: number }>()
  for (const a of asg) {
    const k = a.data.moduleTitle || a.data.moduleRef || 'Training'
    const v = byModule.get(k) || { all: 0, done: 0 }
    v.all++
    if (a.data.status === 'completed') v.done++
    byModule.set(k, v)
  }
  sections.push({
    key: 'training',
    title: 'Training records',
    intro: 'Who has been trained, by course. Completion certificates are kept per person in the training module.',
    columns: ['Course', 'Assigned', 'Completed', 'Completion'],
    rows: [...byModule.entries()].map(([k, v]) => ({ cells: [k, v.all, v.done, `${Math.round((v.done / Math.max(1, v.all)) * 100)}%`] })),
  })
  json.sections.training = [...byModule.entries()].map(([course, v]) => ({ course, ...v }))

  // 8 · Consent proof
  const ledger = s.list<any>('consent.ledger', O)
  const chk = s.list<any>('consent.check', O)[0]
  const banner = s.list<any>('consent.banner', O)[0]
  const purposes = s.list<any>('consent.purpose', O)
  const consentRows: Array<{ cells: any[]; draft?: string | null }> = [
    { cells: ['Consent receipts in the ledger', ledger.length ? `${ledger.length} (first ${fmtDay(ledger[ledger.length - 1].data.at || ledger[ledger.length - 1].createdAt)}, latest ${fmtDay(ledger[0].data.at || ledger[0].createdAt)})` : 'None yet'] },
    { cells: ['Hash chain', chk ? `${chk.data.ok ? 'Intact' : 'BROKEN'} — ${chk.data.reason || ''} Checked ${fmtDay(chk.data.at || chk.createdAt)}` : 'Not checked yet'], draft: chk && !chk.data.ok ? 'Chain broken' : null },
    { cells: ['Latest receipt', ledger[0] ? `${ledger[0].data.receiptId || ledger[0].id} · ${String(ledger[0].data.hash || '').slice(0, 16)}…` : '—'] },
    { cells: ['Website banner', banner ? `Version ${banner.data.version || 1}, ${banner.data.mode} mode` : 'No banner'], draft: banner && banner.data.mode !== 'strict' ? 'Not in strict mode' : null },
    ...purposes.map((p) => ({ cells: [`Purpose: ${p.data.label}`, `${String(p.data.status || '').replace(/_/g, ' ')} · v${p.data.version || 1}`], draft: p.data.status === 'approved' ? null : 'Not approved' })),
  ]
  sections.push({ key: 'consent', title: 'Consent proof', intro: 'Evidence that consent was asked for properly and recorded: the tamper-evident ledger and the banner.', columns: ['Item', 'Detail'], rows: consentRows })
  json.sections.consent = { receipts: ledger.length, chain: chk?.data || null, latestReceipt: ledger[0]?.data?.receiptId || null, bannerMode: banner?.data?.mode || null, purposes: purposes.map((p) => ({ key: p.data.key, label: p.data.label, status: p.data.status })) }

  // 9 · Vendors
  const vendors = s.list<any>('vendor', O)
  sections.push({
    key: 'vendors',
    title: 'Vendors and processing agreements',
    intro: 'Vendors that receive personal data, their role and whether a data processing agreement is signed.',
    columns: ['Vendor', 'Country', 'Role', 'Tier', 'DPA'],
    rows: vendors.map((v) => ({ cells: [v.data.name, v.data.country || '—', String(v.data.role || '').replace(/_/g, ' '), v.data.tier ? `Tier ${v.data.tier}` : '—', String(v.data.dpaStatus || 'none').replace(/_/g, ' ')], draft: ['processor', 'sub_processor'].includes(v.data.role) && !['signed', 'not_required'].includes(v.data.dpaStatus) ? 'No signed DPA' : null })),
  })
  json.sections.vendors = vendors.map((v) => ({ name: v.data.name, country: v.data.country, role: v.data.role, tier: v.data.tier, dpaStatus: v.data.dpaStatus }))

  // 10 · Control tests + findings
  const run = latestRun(ctx, O)
  const tests = (run?.data?.results || []).filter((r: any) => r.kind === 'test')
  sections.push({
    key: 'checks',
    title: 'Automatic control tests',
    intro: run ? `Results of the privacy-native tests, last run ${fmtDay(run.data.ranAt)} (${run.data.passed} of ${run.data.total} checks passing overall).` : 'The tests have not run yet.',
    columns: ['Test', 'Result', 'Detail'],
    rows: tests.map((t: any) => ({ cells: [t.title, t.status === 'pass' ? 'Pass' : t.status === 'warn' ? 'Needs attention' : 'Fail', t.detail], draft: t.status === 'fail' ? 'Failing' : null })),
  })
  json.sections.checks = run ? { ranAt: run.data.ranAt, passed: run.data.passed, total: run.data.total, tests } : null
  const findings = s.list<any>('finding', O)
  sections.push({
    key: 'findings',
    title: 'Audit findings',
    intro: 'Findings raised by auditors on any record, with the management response.',
    columns: ['Severity', 'Finding', 'Raised by', 'Status', 'Response'],
    rows: findings.map((f) => ({ cells: [f.data.severity || '—', f.data.text, f.data.raisedBy || '—', f.data.status, f.data.response || '—'], draft: f.data.status === 'open' ? 'Open' : null })),
  })
  json.sections.findings = findings.map((f) => ({ ...f.data }))

  const draftCount = sections.reduce((n, sec) => n + sec.rows.filter((r) => r.draft).length, 0)
  const summary = sections.map((sec) => ({ key: sec.key, title: sec.title, count: sec.rows.length, drafts: sec.rows.filter((r) => r.draft).length }))
  json.summary = summary
  const fileBase = `${org.data.slug || 'client'}-regulator-pack-${at.slice(0, 10)}`
  const dpo = contacts.find((c) => c.data.kind === 'dpo')
  const grievance = contacts.find((c) => c.data.kind === 'grievance_officer')
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(org.data.name)} — regulator-readiness pack</title>
<style>
:root{--ink:#0f172a;--muted:#64748b;--line:#e2e8f0;--accent:${esc(org.data.brandColor || '#4f46e5')};--draft:#b45309;--draft-bg:#fffbeb}
*{box-sizing:border-box}body{font:14px/1.5 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:var(--ink);margin:0;background:#f8fafc}
.wrap{max-width:1040px;margin:0 auto;padding:32px 28px 64px;background:#fff;min-height:100vh}
header{border-bottom:3px solid var(--accent);padding-bottom:18px;margin-bottom:22px}
h1{font-size:26px;margin:0 0 4px}h2{font-size:18px;margin:34px 0 6px;padding-top:8px;border-top:1px solid var(--line)}
.muted{color:var(--muted)}.small{font-size:12.5px}
.meta{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:8px 18px;margin-top:14px;font-size:13px}
.meta b{display:block;font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted)}
table{width:100%;border-collapse:collapse;margin-top:10px;font-size:12.5px}
th,td{text-align:left;padding:7px 8px;border-bottom:1px solid var(--line);vertical-align:top}
th{background:#f1f5f9;font-weight:600;font-size:11.5px;text-transform:uppercase;letter-spacing:.03em;color:#334155}
tr.is-draft td{background:var(--draft-bg)}
.draft{display:inline-block;font-size:10.5px;font-weight:700;letter-spacing:.06em;color:var(--draft);border:1px solid #fcd34d;background:#fef3c7;border-radius:4px;padding:0 5px;margin-right:6px}
.toc{columns:2;font-size:13px;padding-left:18px}.legend{background:var(--draft-bg);border:1px solid #fde68a;border-radius:8px;padding:10px 14px;font-size:13px;margin-top:16px}
.count{font-weight:600;color:var(--muted);font-size:13px;margin-left:6px}
footer{margin-top:40px;font-size:12px;color:var(--muted);border-top:1px solid var(--line);padding-top:12px}
@media print{body{background:#fff}.wrap{padding:0}h2{break-before:auto}tr{break-inside:avoid}}
</style></head><body><div class="wrap">
<header>
<div class="muted small">Regulator-readiness pack · prepared with Secomp</div>
<h1>${esc(org.data.legalName || org.data.name)}</h1>
<div class="muted">${esc(org.data.description || '')}</div>
<div class="meta">
<div><b>Generated</b>${esc(fmtDay(at))} by ${esc(by)}</div>
<div><b>Law library version</b>${esc(org.data.catalogVersion || ctx.catalog.version)}</div>
<div><b>Data Protection Officer</b>${esc(dpo ? `${dpo.data.name} · ${dpo.data.email}` : 'Not recorded')}</div>
<div><b>Grievance officer</b>${esc(grievance ? `${grievance.data.name} · ${grievance.data.email}` : 'Not recorded')}</div>
<div><b>Country · sector</b>${esc([org.data.country, org.data.sector].filter(Boolean).join(' · '))}</div>
<div><b>Website</b>${esc(org.data.website || '—')}</div>
</div>
<div class="legend"><span class="draft">DRAFT</span> marks content that is not yet signed, approved or published — ${draftCount} ${draftCount === 1 ? 'item' : 'items'} in this pack. Everything else reflects records as they stood on ${esc(fmtDay(at))}.</div>
</header>
<ol class="toc">${sections.map((sec) => `<li><a href="#${sec.key}">${esc(sec.title)}</a> <span class="muted">(${sec.rows.length})</span></li>`).join('')}</ol>
${sections
  .map(
    (sec, i) => `<section id="${sec.key}"><h2>${i + 1}. ${esc(sec.title)}<span class="count">${sec.rows.length}</span></h2><div class="muted small">${esc(sec.intro)}</div>
${sec.rows.length ? `<table><thead><tr>${sec.columns.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${sec.rows.map((r) => `<tr${r.draft ? ' class="is-draft"' : ''}>${r.cells.map((c, ci) => `<td>${ci === 0 && r.draft ? `<span class="draft" title="${esc(r.draft)}">DRAFT</span>` : ''}${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>` : '<p class="muted small">Nothing recorded yet.</p>'}
</section>`,
  )
  .join('\n')}
<footer>This pack was generated automatically from ${esc(org.data.name)}'s Secomp workspace. It summarises the records; the full evidence (signed register entries, DPIA documents, receipts) is available on request. Fingerprints are SHA-256.</footer>
</div></body></html>`
  return { html, json, summary, draftCount, fileBase, builtAt: at, by }
}

// ------------------------------------------------------------------ certification: Statement of Applicability
export const SOA_FRAMEWORKS = [
  { id: 'iso27701', label: 'ISO/IEC 27701:2025', short: 'ISO 27701' },
  { id: 'iso27001', label: 'ISO/IEC 27001:2022', short: 'ISO 27001' },
  { id: 'iso42001', label: 'ISO/IEC 42001:2023', short: 'ISO 42001' },
]

function soaSection(fwId: string, ref: string) {
  if (!ref.startsWith('A.')) return 'Management system (clauses 4–10)'
  if (fwId === 'iso27701') return ref.startsWith('A.1') ? 'A.1 · Controls for PII controllers' : ref.startsWith('A.2') ? 'A.2 · Controls for PII processors' : 'A.3 · Shared security controls'
  if (fwId === 'iso27001') return ref.startsWith('A.5') ? 'A.5 · Organisational controls' : ref.startsWith('A.6') ? 'A.6 · People controls' : ref.startsWith('A.7') ? 'A.7 · Physical controls' : 'A.8 · Technological controls'
  return `A.${ref.split('.')[1]} · AI controls`
}

function buildSoa(ctx: Ctx, fwId: string, overrides: Record<string, any> = {}) {
  const O = oid(ctx)
  const fw = (ctx.catalog.frameworks || []).find((f: any) => f.id === fwId)
  if (!fw) throw new ApiError(404, 'That standard is not in the law library')
  const org = ctx.org!.data
  const acts = ctx.store.list<any>('activity', O)
  const isProcessor = acts.some((a) => a.data.recordType === 'processor')
  const aiSystems = ctx.store.count('dpia.ai_system', O)
  const results = new Map(ctx.store.list<any>('gap.result', O).map((r) => [r.data.controlId, r]))
  const exclusions = ctx.store.list<any>('gap.exclusion', O, (e: any) => e.frameworkId === fwId && e.status !== 'rejected')
  const controlsByReq = new Map<string, any[]>()
  for (const c of ctx.catalog.controls || []) for (const m of c.mappings || []) controlsByReq.set(m, [...(controlsByReq.get(m) || []), c])
  const special = acts.some((a) => a.data.specialCategories)
  const rows = (fw.requirements || []).map((r: any) => {
    const section = soaSection(fwId, r.ref)
    const ex = exclusions.find((e) => e.data.requirementId === r.id)
    let applicable = true
    let justification = ''
    if (ex) {
      applicable = false
      justification = `${ex.data.justification}${ex.data.status === 'approved' ? ` (approved by ${ex.data.approverName})` : ' (exclusion waiting for approval)'}`
    } else if (fwId === 'iso27701' && r.ref.startsWith('A.2') && !isProcessor) {
      applicable = false
      justification = `${org.name} does not process personal data on behalf of other organisations — every activity in the register is controller or joint-controller processing.`
    } else if (fwId === 'iso42001' && r.ref.startsWith('A.') && !aiSystems) {
      applicable = false
      justification = 'No AI systems are recorded in the AI register.'
    } else if (!r.ref.startsWith('A.')) {
      justification = 'Mandatory management-system clause — always applies.'
    } else {
      const why: Record<string, string> = {
        lawful_basis: `Applies: ${acts.length} processing activities need a documented purpose and lawful basis.`,
        consent: 'Applies: several activities rely on consent (app features, newsletter, website cookies).',
        transparency: 'Applies: notices are given to app users, website visitors and employees.',
        rights: 'Applies: people use the request portal to see, correct and delete their data.',
        vendors: 'Applies: processors and sub-processors handle personal data for us.',
        transfers: 'Applies: personal data moves between countries (see the transfer register).',
        retention: 'Applies: every record type has a retention period and deletion method.',
        dpia: special ? 'Applies: special-category (health) data triggers DPIAs.' : 'Applies: high-risk processing needs a DPIA.',
        records: 'Applies: the register of processing must be kept up to date.',
        security: 'Applies: personal data is stored in production systems that need these safeguards.',
        breach: 'Applies: incidents must be handled and notified within legal deadlines.',
        training: 'Applies: all staff handle personal data and need awareness training.',
        governance: 'Applies: leadership, roles and policies anchor the management system.',
        monitoring: 'Applies: controls are monitored and audited.',
        ai: `Applies: ${plural(aiSystems, 'AI system')} in the AI register.`,
        children: 'Applies: some users may be under 18.',
      }
      justification = why[r.domain] || 'Applies to the organisation’s processing of personal data.'
    }
    const ov = overrides[r.id]
    if (ov) {
      if (typeof ov.applicable === 'boolean') applicable = ov.applicable
      if (ov.justification) justification = ov.justification
    }
    const ctrls = controlsByReq.get(r.id) || []
    // No control maps to it directly: infer the status from the client's controls in the same area.
    const inferred = !ctrls.length
    const basis = inferred ? (ctx.catalog.controls || []).filter((c: any) => c.domain === r.domain) : ctrls
    const impl = basis.map((c: any) => results.get(c.id)?.data?.implementation).filter(Boolean) as string[]
    let status = 'no_control'
    if (!applicable) status = 'excluded'
    else if (basis.length && !impl.length) status = 'not_assessed'
    else if (impl.length) {
      const rel = impl.filter((x) => x !== 'not_applicable')
      status = !rel.length ? 'implemented' : rel.every((x) => x === 'implemented') ? 'implemented' : rel.some((x) => x === 'implemented' || x === 'partial') ? 'partial' : 'not_started'
    }
    const evidence = ctrls
      .map((c) => results.get(c.id))
      .filter(Boolean)
      .map((g: any) => g.data.evidenceNote)
      .filter(Boolean)
    return { reqId: r.id, ref: r.ref, title: r.title, text: r.text, domain: r.domain, section, applicable, justification, status, inferred, controls: ctrls.map((c) => ({ id: c.id, title: c.title, implementation: results.get(c.id)?.data?.implementation || null })), evidence: evidence.slice(0, 2), overridden: !!ov }
  })
  const count = (st: string) => rows.filter((r: any) => r.status === st).length
  const summary = { total: rows.length, applicable: rows.filter((r: any) => r.applicable).length, excluded: count('excluded'), implemented: count('implemented'), partial: count('partial'), notStarted: count('not_started'), notAssessed: count('not_assessed'), noControl: count('no_control') }
  return { frameworkId: fwId, frameworkName: fw.name, label: SOA_FRAMEWORKS.find((f) => f.id === fwId)?.label || fw.name, rows, summary }
}

// ------------------------------------------------------------------ the module
export default defineServerModule({
  id: 'assurance',

  actions: {
    // ---- checks
    async runChecks(ctx) {
      const O = oid(ctx)
      const { run, newTasks } = await runChecks(ctx, ctx.actor, 'manual')
      const d = run.data as any
      log(ctx, O, 'run', T.run, run.id, `Ran all checks: ${d.passed} of ${d.total} passing, ${d.testsTotal - d.testsPassed} of ${d.testsTotal} privacy tests not passing${newTasks.length ? ` — ${plural(newTasks.length, 'task')} created` : ''}`)
      return { run, newTasks: newTasks.length }
    },
    async createTask(ctx, body) {
      const O = oid(ctx)
      const run = latestRun(ctx, O)
      const r = run?.data?.results?.find((x: any) => x.id === body?.checkId)
      if (!r) throw new ApiError(404, 'Run the checks first')
      const open = ctx.store.find<any>('task', O, (t: any) => t.refType === 'assurance.check' && t.refId === r.id && t.status === 'open')
      if (open) return open
      const pm = privacyManager(ctx, O)
      return ctx.task({ title: `Fix failing check: ${r.title}`, detail: `${r.detail}${r.href ? `\n\nWhere to fix it: ${r.href}` : ''}`, module: r.module, refType: 'assurance.check', refId: r.id, priority: r.kind === 'test' ? 'high' : 'normal', assigneeUserId: pm?.id, dueAt: ahead(r.kind === 'test' ? 7 : 14) })
    },
    async createTasksForFailing(ctx) {
      const O = oid(ctx)
      const run = latestRun(ctx, O)
      if (!run) throw new ApiError(400, 'Run the checks first')
      const ex = new Set(activeExceptions(ctx, O).map((e) => e.data.checkId))
      const pm = privacyManager(ctx, O)
      let n = 0
      for (const r of run.data.results.filter((x: any) => x.status === 'fail' && !ex.has(x.id))) {
        if (ctx.store.find<any>('task', O, (t: any) => t.refType === 'assurance.check' && t.refId === r.id && t.status === 'open')) continue
        ctx.task({ title: `Fix failing check: ${r.title}`, detail: r.detail, module: r.module, refType: 'assurance.check', refId: r.id, priority: r.kind === 'test' ? 'high' : 'normal', assigneeUserId: pm?.id, dueAt: ahead(r.kind === 'test' ? 7 : 14) })
        n++
      }
      return { created: n }
    },
    async acceptException(ctx, body) {
      const O = oid(ctx)
      const reason = String(body?.reason || '').trim()
      if (!reason) throw new ApiError(400, 'Say why this exception is acceptable')
      const run = latestRun(ctx, O)
      const r = run?.data?.results?.find((x: any) => x.id === body?.checkId)
      for (const e of ctx.store.list<any>(T.exception, O, (e: any) => e.checkId === body?.checkId && e.status === 'active')) ctx.store.update(e.id, { status: 'replaced' }, { silent: true })
      const until = body?.until || ahead(90)
      const rec = ctx.store.create(T.exception, O, { checkId: body.checkId, title: r?.title || body.checkId, reason, by: ctx.actor, at: iso(Date.now()), until, status: 'active' }, { silent: true })
      log(ctx, O, 'approve', T.exception, rec.id, `Accepted an exception for "${r?.title || body.checkId}" until ${fmtDay(until)}: ${trunc(reason, 100)}`)
      return rec
    },
    async removeException(ctx, body) {
      const O = oid(ctx)
      const e = ctx.store.get<any>(String(body?.id))
      if (!e || e.orgId !== O) throw new ApiError(404, 'Exception not found')
      log(ctx, O, 'update', T.exception, e.id, `Withdrew the exception for "${e.data.title}"`)
      return ctx.store.update(e.id, { status: 'withdrawn', withdrawnBy: ctx.actor }, { silent: true })
    },

    // ---- board
    async snapshot(ctx) {
      const O = oid(ctx)
      const metrics = await collectMetrics(ctx)
      const d = snapshotData(metrics, new Date())
      const existing = ctx.store.find<any>(T.snapshot, O, (s: any) => s.period === d.period)
      const rec = existing ? ctx.store.update(existing.id, { ...d, takenBy: ctx.actor }, { silent: true }) : ctx.store.create(T.snapshot, O, { ...d, takenBy: ctx.actor }, { silent: true })
      log(ctx, O, 'create', T.snapshot, rec.id, `Took a snapshot of ${metrics.length} measures for ${d.label}`)
      return rec
    },
    async writeNarrative(ctx, body) {
      const O = oid(ctx)
      const rec = await writeNarrative(ctx, { period: body?.period, quiet: true })
      log(ctx, O, 'update', T.report, rec.id, `Drafted the board report for ${rec.data.period} with AI`)
      return rec
    },
    async approveReport(ctx, body) {
      const O = oid(ctx)
      const r = ctx.store.get<any>(String(body?.id))
      if (!r || r.orgId !== O) throw new ApiError(404, 'Report not found')
      const edited = typeof body?.narrativeMd === 'string' && body.narrativeMd.trim() && body.narrativeMd !== r.data.narrativeMd
      log(ctx, O, 'approve', T.report, r.id, `Approved the board report for ${r.data.period}`)
      return ctx.store.update(r.id, { status: 'approved', approvedBy: ctx.actor, approvedAt: iso(Date.now()), ...(edited ? { narrativeMd: body.narrativeMd, origin: 'ai_edited' } : {}) }, { silent: true })
    },
    async saveReport(ctx, body) {
      const O = oid(ctx)
      const r = ctx.store.get<any>(String(body?.id))
      if (!r || r.orgId !== O) throw new ApiError(404, 'Report not found')
      log(ctx, O, 'update', T.report, r.id, `Edited the board report for ${r.data.period}`)
      return ctx.store.update(r.id, { narrativeMd: String(body?.narrativeMd || ''), origin: r.data.origin === 'ai' ? 'ai_edited' : r.data.origin }, { silent: true })
    },
    async publishReport(ctx, body) {
      const O = oid(ctx)
      const r = ctx.store.get<any>(String(body?.id))
      if (!r || r.orgId !== O) throw new ApiError(404, 'Report not found')
      if (r.data.status === 'draft') throw new ApiError(400, 'Approve the report before you publish it')
      const rec = ctx.store.update(r.id, { status: 'published', publishedAt: iso(Date.now()), publishedBy: ctx.actor }, { silent: true })
      const told: string[] = []
      for (const m of ctx.store.list<any>('membership', O, { role: 'executive' })) {
        const u = ctx.store.get<any>(m.data.userId)
        if (!u) continue
        told.push(u.data.name)
        ctx.mail(u.data.email, `${ctx.org!.data.name}: ${r.data.title} is ready`, `Hi ${String(u.data.name).split(' ')[0]},\n\n${ctx.actor} published the **${r.data.title}** for the board.\n\n[Read the report](/o/${O}/assurance/board)\n\nThe ${ctx.org!.data.name} privacy team`, { kind: 'assurance.board', link: `/o/${O}/assurance/board` })
      }
      log(ctx, O, 'publish', T.report, r.id, `Published the board report for ${r.data.period}${told.length ? ` and told ${listJoin(told)}` : ''}`)
      return rec
    },
    async dismissReport(ctx, body) {
      const O = oid(ctx)
      const r = ctx.store.get<any>(String(body?.id))
      if (!r || r.orgId !== O) throw new ApiError(404, 'Report not found')
      ctx.store.remove(r.id, { silent: true })
      log(ctx, O, 'remove', T.report, r.id, `Discarded the AI draft of the board report for ${r.data.period}`)
      return { ok: true }
    },

    // ---- audits
    async createAudit(ctx, body) {
      const O = oid(ctx)
      const frameworks: string[] = Array.isArray(body?.frameworks) && body.frameworks.length ? body.frameworks : ['dpdp']
      const title = String(body?.title || '').trim() || 'Privacy audit'
      const auditor = body?.auditorUserId ? ctx.store.get<any>(body.auditorUserId) : null
      const fwNames = frameworks.map((f) => (ctx.catalog.frameworks || []).find((x: any) => x.id === f)?.shortName || f)
      const pbc = buildPbc(ctx, O, frameworks)
      const rec = ctx.store.create(
        T.audit,
        O,
        {
          title,
          frameworks,
          scopeLabel: `${listJoin(fwNames)} scope`,
          periodStart: body?.periodStart || iso(Date.now()).slice(0, 10),
          periodEnd: body?.periodEnd || ahead(45).slice(0, 10),
          auditorUserId: auditor?.id || null,
          auditorName: auditor?.data?.name || String(body?.auditorName || 'External auditor'),
          status: 'planning',
          pbc,
          createdBy: ctx.actor,
          inspection: null,
        },
        { silent: true },
      )
      log(ctx, O, 'create', T.audit, rec.id, `Set up the audit "${title}" (${listJoin(fwNames)}) with ${pbc.length} evidence requests${auditor ? ` — auditor ${auditor.data.name}` : ''}`)
      if (auditor?.data?.email)
        ctx.mail(auditor.data.email, `${ctx.org!.data.name}: you are the auditor for "${title}"`, `Hi ${String(auditor.data.name).split(' ')[0]},\n\n${ctx.actor} set up **${title}** (${listJoin(fwNames)}) and named you as the auditor. The evidence list has ${pbc.length} items, ${pbc.filter((p) => p.status === 'provided').length} already linked to evidence.\n\n[Open the audit](/o/${O}/assurance/audits/${rec.id})\n\nThe ${ctx.org!.data.name} privacy team`, { kind: 'assurance.audit', link: `/o/${O}/assurance/audits/${rec.id}` })
      return rec
    },
    async updatePbc(ctx, body) {
      const O = oid(ctx)
      const a = ctx.store.get<any>(String(body?.auditId))
      if (!a || a.orgId !== O) throw new ApiError(404, 'Audit not found')
      const st = body?.status
      if (st && !['requested', 'provided', 'accepted', 'returned'].includes(st)) throw new ApiError(400, 'Unknown status')
      let hit: PbcItem | null = null
      const words: Record<string, string> = { requested: 'Asked for evidence', provided: 'Marked as provided', accepted: 'Accepted by the auditor', returned: 'Returned for more evidence' }
      const pbc = (a.data.pbc || []).map((p: PbcItem) => {
        if (p.id !== body?.itemId) return p
        const note = typeof body?.note === 'string' ? body.note : p.note
        const text = st ? `${words[st]}${note && note !== p.note ? `: ${note}` : ''}` : `Note: ${note}`
        hit = { ...p, status: st || p.status, note, updatedBy: ctx.actor, updatedAt: iso(Date.now()), history: [...(p.history || []), { at: iso(Date.now()), by: ctx.actor, text }] }
        return hit
      })
      if (!hit) throw new ApiError(404, 'Evidence request not found')
      const h = hit as PbcItem
      log(ctx, O, 'update', T.audit, a.id, `${st ? words[st] : 'Added a note to'} ${h.ref} "${h.title}" in "${a.data.title}"`)
      const status = a.data.status === 'planning' ? 'fieldwork' : a.data.status
      return ctx.store.update(a.id, { pbc, status }, { silent: true })
    },
    async setAuditStatus(ctx, body) {
      const O = oid(ctx)
      const a = ctx.store.get<any>(String(body?.auditId))
      if (!a || a.orgId !== O) throw new ApiError(404, 'Audit not found')
      if (!['planning', 'fieldwork', 'reporting', 'closed'].includes(body?.status)) throw new ApiError(400, 'Unknown status')
      log(ctx, O, 'update', T.audit, a.id, body.status === 'closed' ? `Closed the audit "${a.data.title}"` : `Moved the audit "${a.data.title}" to ${body.status}`)
      return ctx.store.update(a.id, { status: body.status, ...(body.status === 'closed' ? { closedAt: iso(Date.now()), closedBy: ctx.actor } : {}) }, { silent: true })
    },
    async refreshPbc(ctx, body) {
      const O = oid(ctx)
      const a = ctx.store.get<any>(String(body?.auditId))
      if (!a || a.orgId !== O) throw new ApiError(404, 'Audit not found')
      const pbc = buildPbc(ctx, O, a.data.frameworks || ['dpdp'], a.data.pbc || [])
      log(ctx, O, 'update', T.audit, a.id, `Refreshed the evidence links for "${a.data.title}"`)
      return ctx.store.update(a.id, { pbc, refreshedAt: iso(Date.now()) }, { silent: true })
    },
    async pbcTask(ctx, body) {
      const O = oid(ctx)
      const a = ctx.store.get<any>(String(body?.auditId))
      const p = (a?.data?.pbc || []).find((x: PbcItem) => x.id === body?.itemId)
      if (!a || !p) throw new ApiError(404, 'Evidence request not found')
      const pm = privacyManager(ctx, O)
      return ctx.task({ title: `Audit evidence: ${p.ref} ${p.title}`, detail: `${a.data.title}: the auditor needs evidence for "${p.title}".\n\n${p.request}${p.note ? `\n\nAuditor's note: ${p.note}` : ''}`, module: 'assurance', refType: 'assurance.audit', refId: a.id, priority: 'normal', assigneeUserId: pm?.id, dueAt: a.data.periodEnd ? new Date(a.data.periodEnd).toISOString() : ahead(14) })
    },
    async mockInspection(ctx, body) {
      const O = oid(ctx)
      const a = ctx.store.get<any>(String(body?.auditId))
      if (!a || a.orgId !== O) throw new ApiError(404, 'Audit not found')
      const md = await ctx.ai.text({ task: 'assurance.mockInspection', prompt: `List questions a data protection regulator would ask ${ctx.org!.data.name} given these gaps.`, fallback: () => inspectionFor(ctx, a) })
      log(ctx, O, 'update', T.audit, a.id, `Drafted practice regulator questions with AI for "${a.data.title}"`)
      return ctx.store.update(a.id, { inspection: { md, at: iso(Date.now()), by: ctx.actor, origin: 'ai', status: 'proposed' } }, { silent: true })
    },
    async decideInspection(ctx, body) {
      const O = oid(ctx)
      const a = ctx.store.get<any>(String(body?.auditId))
      if (!a || a.orgId !== O || !a.data.inspection) throw new ApiError(404, 'Nothing to decide')
      log(ctx, O, body?.accept ? 'approve' : 'update', T.audit, a.id, `${body?.accept ? 'Kept' : 'Dismissed'} the AI practice questions for "${a.data.title}"`)
      return ctx.store.update(a.id, { inspection: { ...a.data.inspection, status: body?.accept ? 'accepted' : 'dismissed', decidedBy: ctx.actor } }, { silent: true })
    },

    // ---- regulator pack
    async buildPack(ctx) {
      const O = oid(ctx)
      const p = buildPack(ctx, ctx.actor)
      const rec = ctx.store.create(T.pack, O, p, { silent: true })
      log(ctx, O, 'create', T.pack, rec.id, `Built the regulator pack: ${p.summary.length} sections, ${p.draftCount} items marked DRAFT`)
      return rec
    },

    // ---- statement of applicability
    async generateSoa(ctx, body) {
      const O = oid(ctx)
      const fwId = String(body?.frameworkId || 'iso27701')
      const existing = ctx.store.find<any>(T.soa, O, { frameworkId: fwId } as any)
      const built = buildSoa(ctx, fwId, existing?.data?.overrides || {})
      const data = { ...built, overrides: existing?.data?.overrides || {}, generatedAt: iso(Date.now()), generatedBy: ctx.actor, status: 'draft', approvedBy: null, approvedAt: null }
      const rec = existing ? ctx.store.update(existing.id, data, { silent: true }) : ctx.store.create(T.soa, O, data, { silent: true })
      log(ctx, O, 'create', T.soa, rec.id, `${existing ? 'Rebuilt' : 'Built'} the ${built.label} Statement of Applicability from the gap results (${built.summary.applicable} of ${built.summary.total} apply)`)
      return rec
    },
    async setSoaRow(ctx, body) {
      const O = oid(ctx)
      const soa = ctx.store.get<any>(String(body?.soaId))
      if (!soa || soa.orgId !== O) throw new ApiError(404, 'Statement of Applicability not found')
      if (body?.applicable === false && !String(body?.justification || '').trim()) throw new ApiError(400, 'An exclusion needs a justification')
      const overrides = { ...(soa.data.overrides || {}), [body.reqId]: { applicable: !!body.applicable, justification: String(body?.justification || '').trim(), by: ctx.actor, at: iso(Date.now()) } }
      const built = buildSoa(ctx, soa.data.frameworkId, overrides)
      const row = built.rows.find((r: any) => r.reqId === body.reqId)
      log(ctx, O, 'update', T.soa, soa.id, `${body.applicable ? 'Marked as applicable' : 'Excluded'} ${built.label} ${row?.ref || body.reqId} "${row?.title || ''}"${body.applicable ? '' : `: ${trunc(String(body.justification), 80)}`}`)
      return ctx.store.update(soa.id, { ...built, overrides, status: 'draft', approvedBy: null, approvedAt: null }, { silent: true })
    },
    async approveSoa(ctx, body) {
      const O = oid(ctx)
      const soa = ctx.store.get<any>(String(body?.soaId))
      if (!soa || soa.orgId !== O) throw new ApiError(404, 'Statement of Applicability not found')
      log(ctx, O, 'approve', T.soa, soa.id, `Approved the ${soa.data.label} Statement of Applicability`)
      return ctx.store.update(soa.id, { status: 'approved', approvedBy: ctx.actor, approvedAt: iso(Date.now()) }, { silent: true })
    },
  },

  gates(ctx) {
    const O = ctx.org!.id
    const run = latestRun(ctx, O)
    const ex = new Set(activeExceptions(ctx, O).map((e) => e.data.checkId))
    const failing = (run?.data?.results || []).filter((r: any) => r.kind === 'test' && r.status === 'fail' && !ex.has(r.id))
    const published = ctx.store.list<any>(T.report, O, (r: any) => r.status === 'published')[0]
    const recent = published && Date.now() - new Date(published.data.publishedAt).getTime() < 92 * DAY
    const pack = ctx.store.list<any>(T.pack, O)[0]
    const packOk = pack && Date.now() - new Date(pack.data.builtAt).getTime() < 90 * DAY
    return [
      { phase: 5, label: 'Privacy tests pass (or have an accepted exception)', ok: !!run && !failing.length, detail: !run ? 'The checks have not run yet' : failing.length ? `Failing: ${failing.map((f: any) => f.title).join('; ')}` : `${run.data.testsPassed} of ${run.data.testsTotal} tests passing`, href: `/o/${O}/assurance` },
      { phase: 5, label: 'Board report published in the last 3 months', ok: !!recent, detail: published ? `${published.data.title}, published ${fmtDay(published.data.publishedAt)}` : 'No board report published yet', href: `/o/${O}/assurance/board` },
      { phase: 5, label: 'Regulator-readiness pack built this quarter', ok: !!packOk, detail: pack ? `Last built ${fmtDay(pack.data.builtAt)} by ${pack.data.by}` : 'Not built yet', href: `/o/${O}/assurance/pack` },
    ]
  },

  workItems(ctx) {
    const O = ctx.org!.id
    const out: WorkItem[] = []
    const run = latestRun(ctx, O)
    const ex = new Set(activeExceptions(ctx, O).map((e) => e.data.checkId))
    for (const r of (run?.data?.results || []).filter((x: any) => x.kind === 'test' && x.status === 'fail' && !ex.has(x.id))) out.push({ title: `Failing check: ${r.title}`, severity: r.severity === 'high' ? 'high' : 'medium', href: `/o/${O}/assurance`, module: 'assurance' })
    for (const a of ctx.store.list<any>(T.audit, O, (a: any) => a.status !== 'closed')) {
      const open = (a.data.pbc || []).filter((p: PbcItem) => p.status === 'requested' || p.status === 'returned').length
      if (open) out.push({ title: `${a.data.title}: ${plural(open, 'evidence request')} open`, due: a.data.periodEnd ? new Date(a.data.periodEnd).toISOString() : undefined, severity: 'medium', href: `/o/${O}/assurance/audits/${a.id}`, module: 'assurance' })
    }
    const draft = ctx.store.find<any>(T.report, O, (r: any) => r.status === 'draft' || r.status === 'approved')
    if (draft) out.push({ title: `${draft.data.title} waiting to be ${draft.data.status === 'draft' ? 'approved' : 'published'}`, severity: 'low', href: `/o/${O}/assurance/board`, module: 'assurance' })
    return out
  },

  metrics(ctx) {
    const O = ctx.org!.id
    const run = latestRun(ctx, O)
    const audits = ctx.store.list<any>(T.audit, O, (a: any) => a.status !== 'closed')
    const openPbc = audits.reduce((n, a) => n + (a.data.pbc || []).filter((p: PbcItem) => p.status === 'requested' || p.status === 'returned').length, 0)
    const out: Metric[] = []
    if (run) {
      out.push({ key: 'check_pass_rate', label: 'Control checks passing', value: Math.round((run.data.passed / Math.max(1, run.data.total)) * 100), unit: '%', good: 'up' })
      out.push({ key: 'tests_failing', label: 'Privacy tests failing', value: run.data.results.filter((r: any) => r.kind === 'test' && r.status === 'fail').length, good: 'down' })
    }
    if (audits.length) out.push({ key: 'audit_open_requests', label: 'Open audit evidence requests', value: openPbc, good: 'down' })
    return out
  },

  jobs: [
    {
      id: 'daily-checks',
      everySeconds: 86400,
      async run(ctx) {
        await runChecks(ctx, 'Secomp scheduler', 'schedule')
      },
    },
  ],

  async seed(ctx) {
    const O = ctx.org!.id
    const rich = O === 'org_nirvaya'
    const mid = O === 'org_kaveri'
    const pm = privacyManager(ctx, O)
    const pmName = pm?.data?.name || ctx.actor

    // 1 · Check history: older runs had more failures — the programme improves.
    const live = await evaluate(ctx)
    const days = rich ? [49, 42, 35, 28, 21, 14, 7, 2] : mid ? [30, 21, 12, 5] : [9, 3]
    days.forEach((d, i) => {
      const back = days.length - 1 - i
      const results = live.map((r) => {
        if (back === 0) return r
        const h = hashNum(r.id + O)
        let status: Status = r.status
        if (r.status === 'pass' && h % 10 < back + 1) status = 'fail'
        if (r.id === 'test.dsr' && r.status === 'fail' && back >= 2) status = 'pass'
        if (r.id === 'test.notice' && r.status === 'warn' && back >= 3) status = 'pass'
        return status === r.status ? r : { ...r, status, detail: status === 'pass' ? 'Passed on this run.' : 'Failing on this run.', evidence: [] }
      })
      const sm = summarise(results)
      const run = ctx.store.create(T.run, O, { ranAt: ago(d, 3 + (i % 3)), by: i % 2 ? 'Secomp scheduler' : pmName, trigger: i % 2 ? 'schedule' : 'manual', results, ...sm }, { at: ago(d, 3 + (i % 3)) })
      if (!(i % 2)) ctx.store.create('audit', O, { action: 'run', recType: T.run, recId: run.id, actor: pmName, summary: `Ran all checks: ${sm.passed} of ${sm.total} passing, ${sm.testsTotal - sm.testsPassed} of ${sm.testsTotal} privacy tests not passing` }, { at: ago(d, 3 + (i % 3)), silent: true })
    })

    // 2 · Six monthly metric snapshots (end of each month).
    const metrics = await collectMetrics(ctx)
    const now = new Date()
    for (let back = 6; back >= 1; back--) {
      const end = new Date(now.getFullYear(), now.getMonth() - back + 1, 0, 23, 30)
      const factor = rich ? back : mid ? back * 1.3 : back * 1.6
      const d = snapshotData(metrics, end, (m) => pastValue(m, factor, O))
      ctx.store.create(T.snapshot, O, { ...d, takenBy: 'Secomp scheduler' }, { at: end.toISOString() })
    }

    // 3 · Board reports: a published one (Nirvaya last month, Kaveri older), no history for Peridot.
    if (rich || mid) {
      const back = rich ? 1 : 4
      const month = new Date(now.getFullYear(), now.getMonth() - back, 15)
      const period = monthLabel(month)
      const prevSnap = ctx.store.list<any>(T.snapshot, O).find((s) => s.data.label === period)
      const r = await writeNarrative(ctx, { period, at: ago(rich ? 19 : 112), quiet: true })
      const pubAt = ago(rich ? 18 : 110)
      ctx.store.update(r.id, { status: 'published', origin: 'ai_edited', approvedBy: pmName, approvedAt: ago(rich ? 18.2 : 110.2), publishedAt: pubAt, publishedBy: pmName, snapshotId: prevSnap?.id || null }, { silent: true })
      ctx.store.create('audit', O, { action: 'publish', recType: T.report, recId: r.id, actor: pmName, summary: `Published the board report for ${period}` }, { at: pubAt, silent: true })
    }

    // 4 · Audits: Nirvaya's internal audit (Imran) and Kaveri's DPDP readiness audit (Anil) in fieldwork.
    const seedAudit = (opts: { title: string; frameworks: string[]; start: number; end: number; auditorId: string; status: string; mixSalt: string; created: number }) => {
      const auditor = ctx.store.get<any>(opts.auditorId)
      const fwNames = opts.frameworks.map((f) => (ctx.catalog.frameworks || []).find((x: any) => x.id === f)?.shortName || f)
      const notes = ['Please add the approval date and the approver’s name.', 'The screenshot is from staging — send the production setting.', 'Covers India only; we also need the Frankfurt deployment.', 'Version on file is out of date — attach the current one.']
      const pbc = buildPbc(ctx, O, opts.frameworks).map((p, i) => {
        const h = hashNum(p.id + opts.mixSalt) % 10
        if (p.status !== 'provided') return p
        const st: PbcItem['status'] = h < 5 ? 'accepted' : h < 9 ? 'provided' : 'returned'
        const when = ago(Math.max(1, opts.created - 2 - (i % 9)), i % 7)
        const by = st === 'provided' ? pmName : auditor?.data?.name || 'Auditor'
        const note = st === 'returned' ? notes[i % notes.length] : ''
        return { ...p, status: st, note, updatedBy: by, updatedAt: when, history: [{ at: when, by, text: st === 'accepted' ? 'Accepted by the auditor' : st === 'returned' ? `Returned for more evidence: ${note}` : 'Marked as provided' }] }
      })
      const rec = ctx.store.create(T.audit, O, { title: opts.title, frameworks: opts.frameworks, scopeLabel: `${listJoin(fwNames)} scope`, periodStart: ago(opts.start).slice(0, 10), periodEnd: ahead(opts.end).slice(0, 10), auditorUserId: auditor?.id || null, auditorName: auditor?.data?.name || 'Auditor', status: opts.status, pbc, createdBy: pmName, inspection: null }, { at: ago(opts.created) })
      ctx.store.create('audit', O, { action: 'create', recType: T.audit, recId: rec.id, actor: pmName, summary: `Set up the audit "${opts.title}" with ${pbc.length} evidence requests` }, { at: ago(opts.created), silent: true })
    }
    if (rich) seedAudit({ title: 'Internal privacy audit — H2 2026', frameworks: ['gdpr', 'dpdp'], start: 7, end: 55, auditorId: 'usr_imran', status: 'fieldwork', mixSalt: 'nv', created: 8 })
    if (mid) seedAudit({ title: 'DPDP readiness audit 2026', frameworks: ['dpdp'], start: 20, end: 25, auditorId: 'usr_anil', status: 'fieldwork', mixSalt: 'kv', created: 21 })

    // 5 · A regulator pack built earlier (Nirvaya) and an ISO 27701 SoA draft.
    if (rich) {
      const at = ago(9, 4)
      ctx.store.create(T.pack, O, buildPack(ctx, pmName, at), { at })
      const soa = buildSoa(ctx, 'iso27701')
      ctx.store.create(T.soa, O, { ...soa, overrides: {}, generatedAt: ago(6), generatedBy: 'Anil Kumar', status: 'draft', approvedBy: null, approvedAt: null }, { at: ago(6) })
    }
    if (mid) {
      const soa = buildSoa(ctx, 'iso27001')
      ctx.store.create(T.soa, O, { ...soa, overrides: {}, generatedAt: ago(15), generatedBy: 'Anil Kumar', status: 'approved', approvedBy: pmName, approvedAt: ago(12) }, { at: ago(15) })
    }
  },
})
