// Server module: firm — the managed-services console for Secomp Advisory: extras for the client overview,
// the work queue across every client, time tracking with CSV export, and client settings (service level,
// primary consultant, retainer and SLA — stored on the org record and saved with PATCH /api/orgs/:orgId).
// Firm-level reads and writes use raw routes under /api/firm/* (they need no client in the URL).
import { currentUser } from '../core/auth'
import { makeCtx } from '../core/ctx'
import { ApiError, defineServerModule } from '../core/module'
import type { Rec } from '../core/module'
import { actorScope, store } from '../core/store'

const TIME = 'firm.time'
const DAY = 86400000
export const ACTIVITIES = ['DPO-as-a-service', 'DSR desk', 'Vendor reassessment', 'DPIA refresh', 'Gap assessment', 'Workshop or training', 'Audit support', 'Incident response', 'Advisory call']

const dayStr = (ms: number) => new Date(ms).toISOString().slice(0, 10)
const monthOf = (d: string) => String(d || '').slice(0, 7)
const thisMonth = () => new Date().toISOString().slice(0, 7)

function jsonRes(data: any, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })
}

async function firmRoute(req: Request, fn: (user: Rec<any>, body: any, url: URL) => any) {
  try {
    const user = currentUser(req)
    if (!user) return jsonRes({ error: 'Please sign in' }, 401)
    if (!user.data.firmRole) return jsonRes({ error: 'Only Secomp Advisory staff can open the firm console' }, 403)
    let body: any = {}
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      try {
        const t = await req.text()
        body = t ? JSON.parse(t) : {}
      } catch {
        body = {}
      }
    }
    const result = await actorScope.run({ actor: user.data.name }, () => fn(user, body, new URL(req.url)))
    if (result instanceof Response) return result
    return jsonRes(result ?? { ok: true })
  } catch (e: any) {
    const status = typeof e?.status === 'number' && e.status >= 400 ? e.status : 500
    if (status === 500) console.error('[firm]', e)
    return jsonRes({ error: e?.message || 'Something went wrong' }, status)
  }
}

function firmUsers() {
  return store
    .list<any>('user', null, (u: any) => !!u.firmRole)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((u) => ({ id: u.id, name: u.data.name, email: u.data.email, firmRole: u.data.firmRole, title: u.data.title || '' }))
}

function clientOrgs() {
  return store.list<any>('org', null).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}

async function workItemsFor(org: Rec<any>, user: Rec<any>) {
  const ctx = makeCtx({ user, role: user.data.firmRole === 'admin' ? 'firm_admin' : 'consultant', org })
  const out: any[] = []
  for (const m of ctx.modules) {
    if (typeof m.workItems !== 'function') continue
    try {
      for (const w of ((await m.workItems(ctx)) || []) as any[]) if (w && w.title) out.push({ module: m.id, ...w })
    } catch (e: any) {
      console.error(`[firm] workItems of ${m.id} failed for ${org.id}:`, e?.message || e)
    }
  }
  return out
}

function timeRows(url: URL) {
  const month = url.searchParams.get('month') || ''
  const orgId = url.searchParams.get('orgId') || ''
  const users = new Map(firmUsers().map((u) => [u.id, u]))
  const orgs = new Map(clientOrgs().map((o) => [o.id, o]))
  return store
    .listAll<any>(TIME)
    .filter((t) => (!month || monthOf(t.data.date) === month) && (!orgId || t.orgId === orgId))
    .sort((a, b) => String(b.data.date).localeCompare(String(a.data.date)) || b.createdAt.localeCompare(a.createdAt))
    .map((t) => ({ id: t.id, orgId: t.orgId, orgName: orgs.get(t.orgId!)?.data?.name || 'Unknown client', userName: users.get(t.data.userId)?.name || t.data.userName || '—', ...t.data }))
}

const csvCell = (v: any) => {
  const s = String(v ?? '')
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export default defineServerModule({
  id: 'firm',

  rawRoutes: {
    // Every client's work items in one list.
    '/api/firm/queue': (req) =>
      firmRoute(req, async (user) => {
        const users = firmUsers()
        const items: any[] = []
        for (const org of clientOrgs()) {
          const consultant = users.find((u) => u.id === org.data.primaryConsultantId) || null
          for (const w of await workItemsFor(org, user)) items.push({ ...w, orgId: org.id, orgName: org.data.name, serviceLevel: org.data.serviceLevel || 'managed', consultantId: consultant?.id || null, consultantName: consultant?.name || null })
        }
        const rank: Record<string, number> = { high: 0, medium: 1, low: 2 }
        items.sort((a, b) => (rank[a.severity] ?? 3) - (rank[b.severity] ?? 3) || String(a.due || '9999').localeCompare(String(b.due || '9999')))
        return { items, orgs: clientOrgs().map((o) => ({ id: o.id, name: o.data.name })), consultants: users }
      }),

    // Extras for the client cards: last activity, hours this month against the retainer, the team.
    '/api/firm/summary': (req) =>
      firmRoute(req, () => {
        const m = thisMonth()
        const entries = store.listAll<any>(TIME)
        return {
          month: m,
          team: firmUsers(),
          activities: ACTIVITIES,
          orgs: clientOrgs().map((o) => {
            const last = store.list<any>('audit', o.id)[0]
            const mine = entries.filter((t) => t.orgId === o.id)
            return {
              id: o.id,
              retainerHours: o.data.retainerHours ?? null,
              sla: o.data.sla || null,
              billingRate: o.data.billingRate ?? null,
              minutesThisMonth: mine.filter((t) => monthOf(t.data.date) === m).reduce((s, t) => s + (Number(t.data.minutes) || 0), 0),
              hoursThisMonth: Math.round((mine.filter((t) => monthOf(t.data.date) === m).reduce((s, t) => s + (Number(t.data.minutes) || 0), 0) / 60) * 10) / 10,
              lastActivity: last ? { at: last.createdAt, actor: last.data.actor, summary: last.data.summary } : null,
            }
          }),
        }
      }),

    // Time entries: GET (month=YYYY-MM, orgId=…), POST to log time.
    '/api/firm/time': (req) =>
      firmRoute(req, (user, body, url) => {
        if (req.method === 'POST') {
          const org = store.get<any>(String(body?.orgId || ''))
          if (!org || org.type !== 'org') throw new ApiError(400, 'Choose a client')
          const minutes = Math.round(Number(body?.minutes) || Number(body?.hours) * 60 || 0)
          if (minutes <= 0 || minutes > 16 * 60) throw new ApiError(400, 'Enter the time spent (up to 16 hours)')
          const by = body?.userId ? store.get<any>(body.userId) : user
          const rec = store.create(TIME, org.id, { date: String(body?.date || dayStr(Date.now())).slice(0, 10), minutes, activity: body?.activity || 'Advisory call', note: String(body?.note || ''), userId: by?.id || user.id, userName: by?.data?.name || user.data.name, billable: body?.billable !== false }, { actor: user.data.name, silent: true })
          store.create('audit', null, { action: 'create', recType: TIME, recId: rec.id, actor: user.data.name, summary: `Logged ${(minutes / 60).toFixed(2).replace(/\.?0+$/, '')} h of ${rec.data.activity} for ${org.data.name}${by && by.id !== user.id ? ` (for ${by.data.name})` : ''}` }, { silent: true })
          return rec
        }
        const items = timeRows(url)
        return { items, totalMinutes: items.reduce((s, t) => s + (Number(t.minutes) || 0), 0), activities: ACTIVITIES, team: firmUsers(), orgs: clientOrgs().map((o) => ({ id: o.id, name: o.data.name, retainerHours: o.data.retainerHours ?? null })) }
      }),

    '/api/firm/time/:id': (req, params) =>
      firmRoute(req, (user) => {
        const rec = store.get<any>(params.id)
        if (!rec || rec.type !== TIME) throw new ApiError(404, 'Time entry not found')
        if (req.method === 'DELETE') {
          store.remove(rec.id, { actor: user.data.name, silent: true })
          store.create('audit', null, { action: 'remove', recType: TIME, recId: rec.id, actor: user.data.name, summary: `Deleted a time entry: ${(Number(rec.data.minutes) / 60).toFixed(1)} h on ${rec.data.date} (${rec.data.activity})` }, { silent: true })
          return { ok: true }
        }
        if (req.method === 'GET') return rec
        throw new ApiError(405, 'Use DELETE')
      }),

    // CSV for billing.
    '/api/firm/time.csv': (req) =>
      firmRoute(req, (_user, _body, url) => {
        const rows = timeRows(url)
        const head = ['Date', 'Client', 'Consultant', 'Activity', 'Hours', 'Billable', 'Note']
        const lines = [head.join(','), ...rows.map((r) => [r.date, r.orgName, r.userName, r.activity, (Number(r.minutes) / 60).toFixed(2), r.billable === false ? 'No' : 'Yes', r.note].map(csvCell).join(','))]
        const name = `secomp-time-${url.searchParams.get('month') || 'all'}${url.searchParams.get('orgId') ? '-' + url.searchParams.get('orgId') : ''}.csv`
        return new Response(lines.join('\n') + '\n', { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${name}"` } })
      }),
  },

  seed(ctx) {
    const O = ctx.org!.id
    const now = Date.now()
    const d = (daysAgo: number) => dayStr(now - daysAgo * DAY)
    // Service settings live on the org record (read by the client cards and the settings page).
    const settings: Record<string, any> = {
      org_nirvaya: { retainerHours: 40, billingRate: 6500, sla: { dsrDays: 20, responseHours: 24, reviewCadence: 'Monthly' } },
      org_kaveri: { retainerHours: 24, billingRate: 6500, sla: { dsrDays: 25, responseHours: 48, reviewCadence: 'Monthly' } },
      org_peridot: { retainerHours: 0, billingRate: 7500, sla: { dsrDays: 30, responseHours: 72, reviewCadence: 'Quarterly' } },
    }
    if (settings[O]) ctx.store.update(O, settings[O], { silent: true })
    const entries: Record<string, Array<[number, number, string, string, string]>> = {
      org_nirvaya: [
        [1, 90, 'usr_anil', 'Incident response', 'CrashLens log exposure: risk call with Ananya and Vivek, drafted the CERT-In report outline'],
        [2, 120, 'usr_anil', 'DPIA refresh', 'NV-04 employer wellness DPIA — reviewed the score change from 5 to 3 with Rhea'],
        [4, 60, 'usr_anil', 'DSR desk', 'Two access requests: checked the Amplio and HelpHub search results'],
        [6, 150, 'usr_anil', 'Vendor reassessment', 'Amplio DPA v3.2 playbook review — sub-processor and transfer clauses'],
        [8, 45, 'usr_midhun', 'Advisory call', 'Monthly service review with Vikram and Ananya'],
        [11, 180, 'usr_anil', 'Gap assessment', 'GDPR/DPDP gap workshop with Product and Engineering (controls 31–50)'],
        [13, 90, 'usr_anil', 'DPO-as-a-service', 'Prepared the Privacy Steering Committee pack and minutes'],
        [17, 60, 'usr_anil', 'Workshop or training', 'Privacy champions session for the Growth team'],
        [22, 120, 'usr_anil', 'DPO-as-a-service', 'Board privacy report for September — reviewed the AI draft with Ananya'],
        [34, 75, 'usr_midhun', 'Advisory call', 'Kick-off for the H2 internal audit with Imran'],
      ],
      org_kaveri: [
        [1, 120, 'usr_anil', 'Audit support', 'DPDP readiness audit: walked Lakshmi through the returned evidence requests'],
        [3, 90, 'usr_anil', 'DPIA refresh', 'KV-03 sepsis-prediction model — AI system classification'],
        [5, 60, 'usr_anil', 'DSR desk', 'Patient record correction request — checked HIS audit trail'],
        [9, 150, 'usr_anil', 'Audit support', 'Built the PBC list and sent the first evidence requests'],
        [12, 45, 'usr_midhun', 'Advisory call', 'Service review with Dr. Lakshmi Rao'],
        [19, 120, 'usr_anil', 'Vendor reassessment', 'SecureSight CCTV maintenance contract — DPA requested'],
        [38, 90, 'usr_anil', 'Workshop or training', 'Ward staff privacy briefing (Bengaluru main campus)'],
      ],
      org_peridot: [
        [2, 30, 'usr_midhun', 'Advisory call', 'Self-serve check-in: setup questions and RBI digital-lending scope'],
        [10, 45, 'usr_anil', 'Advisory call', 'Answered questions on the KYC vendor questionnaire'],
        [27, 30, 'usr_midhun', 'Advisory call', 'Onboarding call — how the self-serve workspace works'],
      ],
    }
    for (const [days, minutes, userId, activity, note] of entries[O] || []) {
      const u = ctx.store.get<any>(userId)
      ctx.store.create(TIME, O, { date: d(days), minutes, activity, note, userId, userName: u?.data?.name || '', billable: activity !== 'Advisory call' || O !== 'org_peridot' }, { at: new Date(now - days * DAY).toISOString(), silent: true })
    }
  },
})
