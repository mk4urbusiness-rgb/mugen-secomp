// Server module: retention — retention rules per system (built from the register), dry runs, approved deletion runs
// with deletion certificates, DPDP Rule 8 inactivity tracking (simulation for Third Schedule platforms), and the
// DPDP Rule 6 / CERT-In / GDPR Art. 32 safeguards checklist with AI-recommended protections.
import { createHash } from 'node:crypto'
import { ApiError, defineServerModule } from '../core/module'
import type { Ctx, Rec } from '../core/module'
import { store } from '../core/store'

const T = {
  rule: 'retention.rule',
  record: 'retention.record',
  run: 'retention.run',
  cert: 'retention.certificate',
  settings: 'retention.settings',
  account: 'retention.account',
  safeguard: 'retention.safeguard',
  pet: 'retention.pet',
}
const DAY = 86400000
const HOUR = 3600000
const LOG_FLOOR = 365
const LOG_CATEGORIES = ['system_logs', 'traffic_data']
const ACTIONS = ['delete', 'anonymise', 'review']
const TRIGGERS: Record<string, string> = {
  from_collection: 'from collection',
  from_last_interaction: 'after the last activity',
  from_account_closure: 'after the account is closed',
  from_unsubscribe: 'after unsubscribing',
  from_contract_end: 'after the contract ends',
  from_transaction: 'after the transaction',
  statutory: 'as the law requires',
}
const THIRD_SCHEDULE: Record<string, { label: string; threshold: string }> = {
  ecommerce: { label: 'E-commerce entity', threshold: 'at least 2 crore registered users in India' },
  gaming: { label: 'Online gaming intermediary', threshold: 'at least 50 lakh registered users in India' },
  social_media: { label: 'Social media intermediary', threshold: 'at least 2 crore registered users in India' },
}

const iso = (ms: number) => new Date(ms).toISOString()
const ago = (days: number, hours = 0) => iso(Date.now() - days * DAY - hours * HOUR)
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex')
const orgIdOf = (ctx: Ctx) => {
  if (!ctx.org) throw new ApiError(400, 'Open a client first')
  return ctx.org.id
}
const esc = (s: any) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)
const fmtDay = (v: string | number) => new Date(v).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
const fmtWhen = (v: string | number) => `${fmtDay(v)}, ${new Date(v).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`

function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
function catLabel(ctx: Ctx, key: string) {
  const hit = (ctx.catalog?.dataCategories || []).find((c: any) => c.key === key)
  return hit?.label || key.replace(/_/g, ' ')
}
const isLogRule = (r: any) => !!r.isLog || LOG_CATEGORIES.includes(r.dataCategory)
const daysText = (n: number) => (n % 365 === 0 && n >= 365 ? `${n / 365} year${n === 365 ? '' : 's'}` : n % 30 === 0 && n >= 60 ? `${n / 30} months` : `${n} days`)

// ------------------------------------------------------------------ rules + demo records
function validateRule(ctx: Ctx, r: any) {
  const sys = r.systemId ? ctx.store.get<any>(r.systemId) : null
  if (!sys || sys.orgId !== ctx.org!.id || sys.type !== 'system') throw new ApiError(400, 'Choose the system this rule applies to')
  const days = Number(r.retentionDays)
  if (!Number.isFinite(days) || days < 1) throw new ApiError(400, 'Keep data for at least 1 day')
  if (isLogRule(r) && days < LOG_FLOOR)
    throw new ApiError(400, `Logs must be kept for at least one year under DPDP (Rules 6(1)(e) and 8(3)), so ${days} days is too short. Use 365 days or more. CERT-In also expects ICT logs to stay in India for 180 days.`)
  if (!ACTIONS.includes(r.action)) throw new ApiError(400, 'Choose delete, anonymise or review')
  return sys
}

function recordLabel(sysId: string, category: string, i: number, rnd: () => number) {
  const n = 40000 + Math.floor(rnd() * 19999)
  const d = new Date(Date.now() - Math.floor(rnd() * 900) * DAY).toISOString().slice(0, 10)
  switch (sysId) {
    case 'sys_cycle_backend':
      return { ref: `acct-NV-${n}`, label: `Closed account NV-${n} — cycle logs (${120 + Math.floor(rnd() * 1800)} entries)` }
    case 'sys_eu_cluster':
      return { ref: `acct-EU-${n}`, label: `Closed EU account EU-${n} — cycle logs (${80 + Math.floor(rnd() * 900)} entries)` }
    case 'sys_bigquery':
      return { ref: `evt-part-${i}`, label: `App event partition #${1000 + i} (pseudonymised, ${(1 + rnd() * 9).toFixed(1)} GB)` }
    case 'sys_analytics':
      return { ref: `amp-${n.toString(36)}`, label: `Amplio user profile amp_${n.toString(36)} — usage events` }
    case 'sys_crash':
      return { ref: `crash-batch-${i}`, label: `Crash log batch (${['iOS', 'Android'][i % 2]} 4.${8 + (i % 5)}) — ${200 + Math.floor(rnd() * 2400)} reports` }
    case 'sys_newsletter':
      return { ref: `sub-${n.toString(16)}`, label: `Unsubscribed contact ${'abcdefghijklmnoprstuvy'[Math.floor(rnd() * 22)]}•••@${['gmail.com', 'yahoo.in', 'outlook.com', 'rediffmail.com'][i % 4]}` }
    case 'sys_kv_cctv':
      return { ref: `cctv-${i}`, label: `Footage — ${['Ward 3 corridor', 'Pharmacy counter', 'Car park B', 'Main lobby', 'ICU entrance'][i % 5]} (${d})` }
    case 'sys_kv_pos':
      return { ref: `rcpt-${n}`, label: `Card payment receipt #${n}` }
    case 'sys_kv_his':
      return { ref: `mrn-${n}`, label: `Discharged patient record MRN-${n}` }
    default:
      return { ref: `${sysId.replace(/^sys_/, '')}-${n}`, label: `${category.replace(/_/g, ' ')} record #${n}` }
  }
}

function makeRecords(orgId: string, rule: Rec<any>, total: number, overdue: number, seed: number, opts: { holdOne?: boolean; minAgeDays?: number } = {}) {
  const rnd = mulberry32(seed)
  const days = rule.data.retentionDays
  for (let i = 0; i < total; i++) {
    const isOver = i < overdue
    const age = isOver ? days + 1 + Math.floor(rnd() * Math.min(60, Math.max(5, days * 0.25))) : (opts.minAgeDays || 1) + Math.floor(rnd() * Math.max(1, days - 2 - (opts.minAgeDays || 1)))
    const { ref, label } = recordLabel(rule.data.systemId, rule.data.dataCategory, i + 1, rnd)
    const hold = !!opts.holdOne && i === overdue - 1
    store.create(
      T.record,
      orgId,
      { systemId: rule.data.systemId, ruleId: rule.id, ref, label, dataCategory: rule.data.dataCategory, eventAt: iso(Date.now() - age * DAY - Math.floor(rnd() * 20) * HOUR), legalHold: hold, legalHoldReason: hold ? 'Consumer complaint CC-2026-114 is open — keep until it is closed' : null, anonymised: false },
      { silent: true, at: iso(Date.now() - age * DAY) },
    )
  }
}

/** New rules get a small set of demo records from the "demo connector", so a dry run has something to find. */
function ensureDemoRecords(rule: Rec<any>) {
  if (store.count(T.record, rule.orgId, (d: any) => d.ruleId === rule.id)) return
  const seed = parseInt(sha256(rule.id).slice(0, 8), 16)
  makeRecords(rule.orgId!, rule, 12, 3, seed)
}

function candidatesFor(rule: Rec<any>) {
  const cutoffMs = Date.now() - rule.data.retentionDays * DAY
  const live = store.list<any>(T.record, rule.orgId, (d: any) => d.ruleId === rule.id && !d.anonymised)
  const due = live.filter((r) => Date.parse(r.data.eventAt) < cutoffMs).sort((a, b) => Date.parse(a.data.eventAt) - Date.parse(b.data.eventAt))
  const onHold = due.filter((r) => r.data.legalHold || rule.data.legalHold)
  const candidates = due.filter((r) => !(r.data.legalHold || rule.data.legalHold))
  return { cutoff: iso(cutoffMs), total: live.length, candidates, onHold }
}

function getRule(ctx: Ctx, id: string) {
  const r = store.get<any>(id)
  if (!r || r.orgId !== orgIdOf(ctx) || r.type !== T.rule) throw new ApiError(404, 'Retention rule not found')
  return r
}

function nextCertNo(orgId: string) {
  const year = new Date().getFullYear()
  const n = store.count(T.cert, orgId) + 1
  const pfx = ({ org_nirvaya: 'NV', org_kaveri: 'KV', org_peridot: 'PC' } as Record<string, string>)[orgId] || 'DC'
  return `DC-${pfx}-${year}-${String(n).padStart(4, '0')}`
}

function certificateHtml(o: any) {
  const rows = o.items
    .map((it: any, i: number) => `<tr><td>${i + 1}</td><td class="mono">${esc(it.ref)}</td><td>${esc(fmtDay(it.eventAt))}</td></tr>`)
    .join('')
  const verb = o.action === 'anonymise' ? 'irreversibly anonymised' : o.action === 'review' ? 'flagged for review' : 'permanently deleted'
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${esc(o.no)} — Deletion certificate</title>
<style>
body{margin:0;background:#f1f5f9;font-family:Georgia,'Times New Roman',serif;color:#0f172a}
.sheet{max-width:760px;margin:24px auto;background:#fff;border:1px solid #cbd5e1;box-shadow:0 4px 24px rgba(15,23,42,.08);padding:40px 48px;position:relative}
.sheet:before{content:"";position:absolute;inset:10px;border:2px solid #c7d2fe;pointer-events:none}
.top{display:flex;justify-content:space-between;align-items:flex-start;gap:16px}
.kicker{font:600 11px/1.4 system-ui,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#4f46e5}
h1{font-size:30px;margin:6px 0 2px;font-weight:700}
.no{font:600 13px system-ui,sans-serif;color:#475569}
.seal{width:84px;height:84px;border-radius:50%;border:3px double #4f46e5;color:#4f46e5;display:flex;align-items:center;justify-content:center;text-align:center;font:700 10px/1.25 system-ui,sans-serif;letter-spacing:.06em;text-transform:uppercase;transform:rotate(-8deg)}
p.lead{font-size:16px;line-height:1.6;margin:22px 0}
table.kv{width:100%;border-collapse:collapse;font:14px/1.5 system-ui,sans-serif;margin:8px 0 20px}
table.kv th{text-align:left;color:#64748b;font-weight:500;width:34%;padding:6px 10px 6px 0;vertical-align:top}
table.kv td{padding:6px 0}
h2{font:700 13px system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#334155;margin:24px 0 8px}
table.items{width:100%;border-collapse:collapse;font:12.5px system-ui,sans-serif}
table.items th,table.items td{border-bottom:1px solid #e2e8f0;padding:5px 8px;text-align:left}
table.items th{background:#f8fafc;color:#475569}
.mono{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12px;word-break:break-all}
.sign{display:flex;gap:32px;margin-top:28px;font:13px system-ui,sans-serif}
.sign div{flex:1;border-top:1px solid #94a3b8;padding-top:6px;color:#475569}
.sign b{display:block;color:#0f172a;font-size:14px}
.foot{margin-top:24px;font:11.5px/1.5 system-ui,sans-serif;color:#64748b}
</style></head><body><div class="sheet">
<div class="top"><div><div class="kicker">${esc(o.orgLegal)}</div><h1>Deletion certificate</h1><div class="no">${esc(o.no)} · issued ${esc(fmtWhen(o.executedAt))}</div></div><div class="seal">Retention<br>rule<br>executed</div></div>
<p class="lead">This certifies that the <b>${o.count} record${o.count === 1 ? '' : 's'}</b> listed below ${o.count === 1 ? 'was' : 'were'} <b>${verb}</b> from <b>${esc(o.systemName)}</b> on ${esc(fmtDay(o.executedAt))}, under retention rule <b>“${esc(o.ruleName)}”</b>, after a person approved the run.</p>
<table class="kv">
<tr><th>System</th><td>${esc(o.systemName)}${o.provider ? ` (${esc(o.provider)})` : ''}</td></tr>
<tr><th>Data</th><td>${esc(o.categoryLabel)}</td></tr>
<tr><th>Rule</th><td>Keep ${esc(daysText(o.days))} ${esc(TRIGGERS[o.trigger] || '')}, then ${esc(o.action)}</td></tr>
<tr><th>Cut-off date</th><td>Records older than ${esc(fmtDay(o.cutoff))}</td></tr>
<tr><th>Method</th><td>${esc(o.method)}</td></tr>
<tr><th>Records on legal hold (kept)</th><td>${o.onHold}</td></tr>
<tr><th>Approved by</th><td>${esc(o.approvedBy)} · ${esc(fmtWhen(o.approvedAt))}</td></tr>
<tr><th>Executed by</th><td>${esc(o.executedBy)}</td></tr>
${o.note ? `<tr><th>Note</th><td>${esc(o.note)}</td></tr>` : ''}
</table>
<h2>Records (pseudonymous references only)</h2>
<table class="items"><thead><tr><th>#</th><th>Reference</th><th>Date the clock started</th></tr></thead><tbody>${rows || '<tr><td colspan="3">No records</td></tr>'}</tbody></table>
<div class="sign"><div><b>${esc(o.approvedBy)}</b>Approved the run</div><div><b>Secomp</b>Recorded and sealed this certificate</div></div>
<div class="foot">SHA-256 of the record list: <span class="mono">${esc(o.listHash)}</span><br>The SHA-256 of this whole certificate is stored in Secomp next to it, so any later change to this file can be detected. Backups and processor copies follow their own deletion cycle — see the follow-up tasks.</div>
</div></body></html>`
}

function issueCertificate(ctx: Ctx, rule: Rec<any>, items: Rec<any>[], o: { approvedBy: string; approvedAt: string; executedAt: string; note?: string; onHold: number; cutoff: string; dryRunId?: string }) {
  const O = rule.orgId!
  const sys = store.get<any>(rule.data.systemId)
  const org = store.get<any>(O)
  const no = nextCertNo(O)
  const list = items.map((r) => ({ ref: r.data.ref, eventAt: r.data.eventAt }))
  const listHash = sha256(JSON.stringify(list))
  const method =
    rule.data.action === 'anonymise'
      ? 'Identifiers removed and rows aggregated by the demo connector (no way back to the person)'
      : sys?.data?.vendorId && sys?.data?.hosting === 'saas'
        ? `Deletion request sent through the ${sys?.data?.provider || 'vendor'} API by the demo connector; vendor confirmation received`
        : 'Hard delete by the demo connector, including search indexes'
  const html = certificateHtml({ no, orgLegal: org?.data?.legalName || org?.data?.name, systemName: sys?.data?.name || 'System', provider: sys?.data?.provider, ruleName: rule.data.name, categoryLabel: catLabel(ctx, rule.data.dataCategory), days: rule.data.retentionDays, trigger: rule.data.trigger, action: rule.data.action, cutoff: o.cutoff, count: items.length, approvedBy: o.approvedBy, approvedAt: o.approvedAt, executedAt: o.executedAt, executedBy: 'Secomp deletion connector (demo)', items: list, listHash, note: o.note, method, onHold: o.onHold })
  return store.create(
    T.cert,
    O,
    { no, ruleId: rule.id, systemId: rule.data.systemId, systemName: sys?.data?.name, ruleName: rule.data.name, action: rule.data.action, count: items.length, cutoff: o.cutoff, issuedAt: o.executedAt, approvedBy: o.approvedBy, approvedAt: o.approvedAt, executedBy: 'Secomp deletion connector (demo)', items: list, listHash, method, html, hash: sha256(html), dryRunId: o.dryRunId || null },
    { at: o.executedAt },
  )
}

// ------------------------------------------------------------------ Rule 8 inactivity
function settingsOf(orgId: string): Rec<any> | null {
  return store.list<any>(T.settings, orgId)[0] || null
}
function accountStatus(d: any, now = Date.now()) {
  if (d.erasedAt) return 'erased'
  if (d.noticeSentAt && now >= Date.parse(d.eraseDueAt)) return 'erase_due'
  if (d.noticeSentAt) return 'notice_sent'
  if (now >= Date.parse(d.noticeDueAt)) return 'notice_due'
  return 'active'
}
function seedAccounts(orgId: string) {
  const H = HOUR
  const now = Date.now()
  const Y3 = 3 * 365 * DAY
  const people = [
    ['Meghna R.', 'meghna.r@example.in', 30 * H, null],
    ['Arvind S.', 'arvind.s@example.in', 41 * H, null],
    ['Fatima K.', 'fatima.k@example.in', 28 * H, 20 * H],
    ['Joseph D.', 'joseph.d@example.in', -2 * H, 50 * H],
    ['Lata P.', 'lata.p@example.in', 12 * DAY, null],
    ['Rohit V.', 'rohit.v@example.in', 45 * DAY, null],
    ['Sneha M.', 'sneha.m@example.in', 96 * DAY, null],
    ['Kabir T.', 'kabir.t@example.in', 180 * DAY, null],
    ['Divya N.', 'divya.n@example.in', 260 * DAY, null],
  ] as Array<[string, string, number, number | null]>
  people.forEach(([name, email, untilErase, sentAgo], i) => {
    const eraseDue = now + untilErase
    store.create(T.account, orgId, { ref: `U-${310450 + i * 137}`, name, email, lastActivityAt: iso(eraseDue - Y3), eraseDueAt: iso(eraseDue), noticeDueAt: iso(eraseDue - 48 * H), noticeSentAt: sentAgo ? iso(now - sentAgo) : null, erasedAt: null, cancelledAt: null, note: null }, { silent: true })
  })
  // One person came back after the notice; one account was already erased.
  store.create(T.account, orgId, { ref: 'U-311902', name: 'Harini G.', email: 'harini.g@example.in', lastActivityAt: iso(now - 6 * H), eraseDueAt: iso(now - 6 * H + Y3), noticeDueAt: iso(now - 6 * H + Y3 - 48 * H), noticeSentAt: null, erasedAt: null, cancelledAt: iso(now - 6 * H), note: 'Logged in 30 hours after the 48-hour notice — erasure cancelled, clock restarted' }, { silent: true })
  store.create(T.account, orgId, { ref: 'U-298113', name: 'Account erased', email: 'erased', lastActivityAt: iso(now - 6 * DAY - Y3), eraseDueAt: iso(now - 6 * DAY), noticeDueAt: iso(now - 8 * DAY), noticeSentAt: iso(now - 8 * DAY), erasedAt: iso(now - 6 * DAY), cancelledAt: null, note: 'No response to the notice — erased by the scheduler' }, { silent: true })
}
function sendDueNotices(ctx: Ctx, orgId: string) {
  const org = store.get<any>(orgId)
  const due = store.list<any>(T.account, orgId, (d: any) => accountStatus(d) === 'notice_due')
  for (const a of due) {
    ctx.mail(
      a.data.email,
      `${org?.data?.name || 'Your account'}: your account will be erased in 48 hours`,
      `Hello ${a.data.name.split(' ')[0]},\n\nYou have not used your ${org?.data?.name || ''} account for nearly three years. Under India's Digital Personal Data Protection Rules (Rule 8) we will erase your personal data on **${fmtWhen(a.data.eraseDueAt)}**.\n\nIf you want to keep your account, just log in or reply to this email before then — nothing else is needed.\n\nThe ${org?.data?.name || ''} privacy team`,
      { kind: 'retention:rule8_notice' },
    )
    store.update(a.id, { noticeSentAt: new Date().toISOString(), noticeSentBy: ctx.actor }, { silent: true })
  }
  return due.length
}
function eraseDue(ctx: Ctx, orgId: string) {
  const due = store.list<any>(T.account, orgId, (d: any) => accountStatus(d) === 'erase_due')
  for (const a of due) store.update(a.id, { erasedAt: new Date().toISOString(), name: 'Account erased', email: 'erased', note: `No response to the notice sent ${fmtWhen(a.data.noticeSentAt)} — erased by ${ctx.actor}` }, { silent: true })
  return due.length
}

// ------------------------------------------------------------------ safeguards
const SAFEGUARDS = [
  { key: 'rule6_a_encryption', area: 'DPDP Rule 6', ref: 'Rule 6(1)(a)', title: 'Encryption, masking or virtual tokens', description: 'Personal data is protected by encryption, obfuscation, masking or virtual tokens mapped to it.' },
  { key: 'rule6_b_access', area: 'DPDP Rule 6', ref: 'Rule 6(1)(b)', title: 'Access control', description: 'Only the right people and services can reach the computers and accounts that hold personal data.' },
  { key: 'rule6_c_logs', area: 'DPDP Rule 6', ref: 'Rule 6(1)(c)', title: 'Access logs, monitoring and review', description: 'Every access to personal data is logged, watched and reviewed, so unauthorised access is spotted and investigated.' },
  { key: 'rule6_d_backups', area: 'DPDP Rule 6', ref: 'Rule 6(1)(d)', title: 'Backups and continuity', description: 'Data can be restored and processing can continue after an attack or a loss of access.' },
  { key: 'rule6_e_log_retention', area: 'DPDP Rule 6', ref: 'Rule 6(1)(e)', title: 'Logs and personal data kept for one year', description: 'Logs and the related personal data are kept for at least one year to detect, investigate and fix unauthorised access.' },
  { key: 'rule6_f_processor', area: 'DPDP Rule 6', ref: 'Rule 6(1)(f)', title: 'Security clauses in processor contracts', description: 'Every contract with a Data Processor requires reasonable security safeguards.' },
  { key: 'rule6_g_tom', area: 'DPDP Rule 6', ref: 'Rule 6(1)(g)', title: 'Technical and organisational measures', description: 'Policies, training, reviews and owners make sure the safeguards are actually followed.' },
  { key: 'certin_180', area: 'CERT-In', ref: 'CERT-In Directions 2022, para (iv)', title: 'ICT logs kept in India for 180 days', description: 'Logs of all ICT systems are kept for a rolling 180 days, within India.' },
  { key: 'gdpr32_pseudonymisation', area: 'GDPR Art. 32', ref: 'Art. 32(1)(a)', title: 'Pseudonymisation of EU data', description: 'EU personal data is pseudonymised wherever the full identity is not needed.' },
  { key: 'gdpr32_testing', area: 'GDPR Art. 32', ref: 'Art. 32(1)(d)', title: 'Regular testing of security measures', description: 'Security measures are tested and assessed regularly, for example by a yearly penetration test.' },
]

function autoChecks(ctx: Ctx, orgId: string): Record<string, { result: 'pass' | 'warn' | 'fail'; detail: string; at: string }> {
  const at = new Date().toISOString()
  const out: Record<string, { result: 'pass' | 'warn' | 'fail'; detail: string; at: string }> = {}
  const vendors = store.list<any>('vendor', orgId, (d: any) => d.role === 'processor' || d.role === 'sub_processor')
  if (vendors.length) {
    const unsigned = vendors.filter((v) => v.data.dpaStatus !== 'signed' && v.data.dpaStatus !== 'not_required')
    out.rule6_f_processor = { result: unsigned.length ? 'warn' : 'pass', detail: unsigned.length ? `${vendors.length - unsigned.length} of ${vendors.length} processors have a signed DPA. Missing: ${unsigned.map((v) => v.data.name).join(', ')}.` : `All ${vendors.length} processors have a signed DPA.`, at }
  }
  const logRules = store.list<any>(T.rule, orgId, (d: any) => isLogRule(d) && d.status === 'approved')
  out.rule6_e_log_retention = logRules.length
    ? { result: logRules.every((r) => r.data.retentionDays >= LOG_FLOOR) ? 'pass' : 'fail', detail: logRules.map((r) => `${store.get<any>(r.data.systemId)?.data?.name || 'System'}: ${daysText(r.data.retentionDays)}`).join('; ') + ' (rules on the Retention tab).', at }
    : { result: 'warn', detail: 'No approved retention rule for logs yet.', at }
  const logSystems = store.list<any>('system', orgId, (d: any) => (d.dataCategories || []).includes('system_logs'))
  const abroad = logSystems.filter((s) => s.data.country && s.data.country !== 'IN')
  if (logSystems.length) out.certin_180 = { result: abroad.length ? 'fail' : 'pass', detail: abroad.length ? `${abroad.map((s) => `${s.data.name} (${s.data.country})`).join(', ')} keeps logs outside India.` : 'All systems with logs are hosted in India.', at }
  const ids = store.list<any>('system', orgId, (d: any) => (d.dataCategories || []).some((c: string) => ['government_id', 'payment_card', 'biometric'].includes(c)))
  if (ids.length) out.rule6_a_encryption = { result: 'warn', detail: `${ids.map((s) => s.data.name).join(', ')} hold${ids.length === 1 ? 's' : ''} government IDs, card or biometric data — check these fields are tokenised, not just encrypted at rest.`, at }
  return out
}

function discoveryHints(orgId: string) {
  const recs = ['discovery.finding', 'discovery.cluster', 'discovery.scan'].flatMap((t) => store.list<any>(t, orgId))
  const hits: Record<string, { count: number; where: string[] }> = {}
  const note = (k: string, n: number, where?: string) => {
    hits[k] = hits[k] || { count: 0, where: [] }
    hits[k].count += n
    if (where && !hits[k].where.includes(where) && hits[k].where.length < 3) hits[k].where.push(where)
  }
  for (const r of recs) {
    const d = r.data || {}
    const text = JSON.stringify(d).toLowerCase()
    const where = String(d.location || d.path || d.name || d.sourceLabel || '').slice(0, 80) || undefined
    const counts = d.counts && typeof d.counts === 'object' ? d.counts : {}
    const sumFor = (re: RegExp) => Object.entries(counts).reduce((s, [k, v]) => (re.test(k) && typeof v === 'number' ? s + v : s), 0)
    if (text.includes('aadhaar')) note('aadhaar', sumFor(/aadhaar/i) || 0, where)
    if (/\bpan\b|"pan"/.test(text)) note('pan', sumFor(/^pan/i) || 0, where)
    if (/payment_card|card_number|"card"/.test(text)) note('card', sumFor(/card/i) || 0, where)
    if (/diagnos|health|symptom/.test(text)) note('health', sumFor(/health|diagnos/i) || 0, where)
  }
  return { hits, source: recs.length ? 'discovery' : 'systems' }
}

const fmtN = (n: number) => n.toLocaleString('en-IN')

/** Discovery findings grouped by the system (or scanned source) they were found in. */
function discoveryGroups(orgId: string) {
  const scans = Object.fromEntries(store.list<any>('discovery.scan', orgId).map((x) => [x.id, x]))
  const systems = store.list<any>('system', orgId)
  const groups: Record<string, { systemId: string | null; label: string; counts: Record<string, number>; whereBy: Record<string, string[]>; scan: string }> = {}
  for (const f of store.list<any>('discovery.finding', orgId)) {
    const d = f.data || {}
    const scan = scans[d.scanId]
    let sysId: string | null = d.knownSystemId || null
    if (!sysId && scan) {
      const first = String(scan.data.sourceLabel || scan.data.name || '').toLowerCase().split(/\s+/)[0]
      sysId = systems.find((x) => first.length > 3 && String(x.data.name).toLowerCase().split(/\s+/)[0] === first)?.id || null
    }
    const key = sysId || `scan:${d.scanId}`
    const g = (groups[key] = groups[key] || { systemId: sysId, label: sysId ? store.get<any>(sysId)?.data?.name || 'a system' : scan?.data?.sourceLabel || 'a scanned source', counts: {}, whereBy: {}, scan: scan?.data?.name || '' })
    for (const [k, v] of Object.entries(d.counts || {})) {
      if (typeof v !== 'number' || !v) continue
      g.counts[k] = (g.counts[k] || 0) + v
      const w = (g.whereBy[k] = g.whereBy[k] || [])
      if (d.location && w.length < 2 && !w.includes(d.location)) w.push(d.location)
    }
  }
  return Object.values(groups)
}

function buildPets(ctx: Ctx, orgId: string) {
  const out: any[] = []
  const where = (g: any, ...keys: string[]) => [...new Set(keys.flatMap((k) => g.whereBy[k] || []))].slice(0, 2).join(', ')
  // 1. From discovery findings (what the scanner actually found).
  const groups = discoveryGroups(orgId).sort((a, b) => (b.counts.aadhaar || 0) + (b.counts.pan || 0) - ((a.counts.aadhaar || 0) + (a.counts.pan || 0)))
  for (const g of groups) {
    const aad = g.counts.aadhaar || 0
    const pan = g.counts.pan || 0
    if (aad || pan)
      out.push({
        systemId: g.systemId,
        technique: 'Tokenisation',
        title: `Tokenise ${aad ? 'Aadhaar' : ''}${aad && pan ? ' and ' : ''}${pan ? 'PAN' : ''} numbers in ${g.label}`,
        body: 'Replace the numbers with tokens from an Aadhaar Data Vault (UIDAI requires one for anyone who stores Aadhaar) and keep only the last four digits for display. Exports and reports should carry the token, never the number.',
        finding: `Discovery found ${[aad && `${fmtN(aad)} Aadhaar`, pan && `${fmtN(pan)} PAN`].filter(Boolean).join(' and ')} numbers${where(g, 'aadhaar', 'pan') ? ` in ${where(g, 'aadhaar', 'pan')}` : ''}${g.scan ? ` (${g.scan})` : ''}.`,
        confidence: 0.9,
        reason: 'Encryption at rest still shows full numbers to anyone with access to the files; tokens limit the damage of a breach and meet Rule 6(1)(a) "virtual tokens mapped to that personal data".',
      })
    if ((g.counts.health || 0) >= 100 && /support|ticket|helphub|desk|cx/i.test(`${g.label} ${where(g, 'health')}`))
      out.push({ systemId: g.systemId, technique: 'Masking', title: `Mask health details in ${g.label}`, body: 'Turn on redaction for symptoms, medicines and diagnoses. Agents see “[health detail hidden]” unless they open it with a reason, which is logged. Card numbers pasted into tickets are masked to the last four digits.', finding: `Discovery found ${fmtN(g.counts.health)} health mentions${g.counts.card ? ` and ${fmtN(g.counts.card)} card numbers` : ''} in ${where(g, 'health', 'card')}.`, confidence: 0.8, reason: 'Support agents rarely need the health detail itself; masking shrinks who can see special-category data without slowing them down.' })
    if (g.counts.device_id && g.counts.health)
      out.push({ systemId: g.systemId, technique: 'Pseudonymisation', title: `Pseudonymise device IDs linked to health data in ${g.label}`, body: 'Replace device IDs with keyed hashes, coarsen location to city level and keep the key separately with access logging. Files on shared drives should move into an access-logged research project instead.', finding: `Discovery found ${fmtN(g.counts.device_id)} device IDs together with health and location data in ${where(g, 'device_id')}.`, confidence: 0.82, reason: 'Device ID + health + location in one file is enough to re-identify people; pseudonymisation keeps the file useful for analysis.' })
  }
  // 2. From the system inventory (data categories, hosting country).
  const systems = store.list<any>('system', orgId)
  const has = (x: Rec<any>, c: string) => (x.data.dataCategories || []).includes(c)
  for (const x of systems) {
    const name = x.data.name
    if (has(x, 'government_id') && !out.some((o) => o.technique === 'Tokenisation')) out.push({ systemId: x.id, technique: 'Tokenisation', title: `Tokenise Aadhaar and PAN numbers in ${name}`, body: 'Replace government ID numbers with vault tokens and keep only the last four digits for display.', finding: `${name} holds government IDs (Aadhaar, PAN) according to the system inventory.`, confidence: 0.78, reason: 'Tokens limit the damage of a breach and meet Rule 6(1)(a).' })
    if (has(x, 'payment_card')) out.push({ systemId: x.id, technique: 'Tokenisation', title: `Use network tokens for cards in ${name}`, body: 'Keep only the payment provider’s token and the last four digits; never store the full card number or CVV.', finding: `${name} handles card data.`, confidence: 0.85, reason: 'Matches RBI card-on-file tokenisation and shrinks PCI DSS scope.' })
    if (has(x, 'health') && (has(x, 'communications') || /support|crm|desk/i.test(name)) && !out.some((o) => o.technique === 'Masking')) out.push({ systemId: x.id, technique: 'Masking', title: `Mask health details in ${name}`, body: 'Turn on redaction for symptoms, medicines and diagnoses; agents open them only with a logged reason.', finding: `${name} receives free-text messages that sometimes contain health details.`, confidence: 0.74, reason: 'Support agents rarely need the health detail itself.' })
    if (has(x, 'system_logs') && x.data.country && x.data.country !== 'IN') out.push({ systemId: x.id, technique: 'Pseudonymisation', title: `Pseudonymise install IDs and drop IP addresses in ${name}`, body: 'Hash install IDs with a key kept in India and strip IP addresses before reports leave the device. Keep a 180-day copy of the logs in India for CERT-In.', finding: `${name} sends logs to ${x.data.country}.`, confidence: 0.81, reason: 'Removes direct identifiers from the transfer and fixes the CERT-In localisation gap at the same time.' })
    if (has(x, 'reproductive_health') && x.data.kind === 'application' && /backend/i.test(name)) out.push({ systemId: x.id, technique: 'Field-level encryption', title: `Encrypt symptom notes field-by-field in ${name}`, body: 'The database is already encrypted at rest. Add field-level encryption with per-user keys for free-text symptom notes, so support engineers and database admins never see them in plain text.', finding: `${name} holds sexual and reproductive health logs.`, confidence: 0.7, reason: 'Limits insider access to the most sensitive free text without changing how the app works for the user.' })
  }
  const seen = new Set<string>()
  return out.filter((o) => (seen.has(o.title) ? false : (seen.add(o.title), true))).slice(0, 6)
}

// ------------------------------------------------------------------ seed
function seedRules(ctx: Ctx, orgId: string, defs: any[]) {
  const out: Record<string, Rec<any>> = {}
  for (const d of defs) {
    const { id, total, overdue, holdOne, seed, ...data } = d
    const rec = store.create(T.rule, orgId, { legalHold: false, legalHoldReason: '', origin: 'register', lastRunAt: null, isLog: LOG_CATEGORIES.includes(data.dataCategory), ...data }, { id, at: ago(58) })
    out[id] = rec
    makeRecords(orgId, rec, total, overdue, seed, { holdOne })
  }
  return out
}

function seedSafeguards(orgId: string, states: Record<string, { status: string; evidence?: string; attestedBy?: string; attestedDaysAgo?: number }>) {
  SAFEGUARDS.forEach((s, i) => {
    const st = states[s.key] || { status: 'missing' }
    store.create(T.safeguard, orgId, { ...s, order: i, status: st.status, evidenceNote: st.evidence || '', attestedBy: st.attestedBy || null, attestedAt: st.attestedBy ? ago(st.attestedDaysAgo ?? 20) : null, autoCheck: null }, { silent: true, at: ago(60) })
  })
}

function pastExecution(ctx: Ctx, rule: Rec<any>, daysAgo: number, count: number, approvedBy: string, seed: number) {
  // Records that were deleted back then (they no longer exist; the certificate keeps their references).
  const rnd = mulberry32(seed)
  const executedAt = ago(daysAgo)
  const cutoffMs = Date.parse(executedAt) - rule.data.retentionDays * DAY
  const items = Array.from({ length: count }, (_, i) => {
    const { ref } = recordLabel(rule.data.systemId, rule.data.dataCategory, 100 + i, rnd)
    return { data: { ref, eventAt: iso(cutoffMs - (1 + Math.floor(rnd() * 40)) * DAY) } } as any
  })
  const dry = store.create(T.run, rule.orgId, { ruleId: rule.id, systemId: rule.data.systemId, mode: 'dry_run', status: 'executed', runAt: ago(daysAgo, 2), cutoff: iso(cutoffMs), total: count + 18, candidates: count, candidateIds: [], sample: items.map((it: any) => ({ ref: it.data.ref, eventAt: it.data.eventAt })), onHold: 0, requestedBy: approvedBy }, { at: ago(daysAgo, 2) })
  const cert = issueCertificate(ctx, rule, items, { approvedBy, approvedAt: ago(daysAgo, 1), executedAt, onHold: 0, cutoff: iso(cutoffMs), dryRunId: dry.id, note: 'Monthly run' })
  const exec = store.create(T.run, rule.orgId, { ruleId: rule.id, systemId: rule.data.systemId, mode: 'execute', status: 'executed', runAt: executedAt, cutoff: iso(cutoffMs), candidates: count, deleted: rule.data.action === 'delete' ? count : 0, anonymised: rule.data.action === 'anonymise' ? count : 0, errors: [], approvedBy, approvedAt: ago(daysAgo, 1), executedBy: 'Secomp deletion connector (demo)', dryRunId: dry.id, certificateId: cert.id, note: 'Monthly run' }, { at: executedAt })
  store.update(dry.id, { executionId: exec.id }, { silent: true })
  store.update(cert.id, { runId: exec.id }, { silent: true })
  store.update(rule.id, { lastRunAt: executedAt, nextRunAt: iso(Date.parse(executedAt) + 30 * DAY) }, { silent: true })
}

function seedNirvaya(ctx: Ctx) {
  const O = ctx.org!.id
  const ananya = 'Ananya Iyer'
  const vivek = store.get<any>('per_vivek')?.data?.name || 'Vivek Joshi'
  const rules = seedRules(ctx, O, [
    { id: 'rr_nv_cycle_in', name: 'Cycle logs of closed accounts (India)', systemId: 'sys_cycle_backend', activityIds: ['act_nv01'], dataCategory: 'reproductive_health', retentionDays: 30, trigger: 'from_account_closure', action: 'delete', status: 'approved', approvedBy: ananya, approvedAt: ago(50), basis: 'NV-01 Cycle tracking — "While the account is active, then 30 days"', total: 22, overdue: 6, holdOne: true, seed: 11 },
    { id: 'rr_nv_cycle_eu', name: 'Cycle logs of closed accounts (EU)', systemId: 'sys_eu_cluster', activityIds: ['act_nv01'], dataCategory: 'reproductive_health', retentionDays: 30, trigger: 'from_account_closure', action: 'delete', status: 'approved', approvedBy: ananya, approvedAt: ago(50), basis: 'NV-01 Cycle tracking — same rule for the Frankfurt deployment', total: 14, overdue: 3, seed: 12 },
    { id: 'rr_nv_bigquery', name: 'App events and cycle statistics', systemId: 'sys_bigquery', activityIds: ['act_nv02', 'act_nv03'], dataCategory: 'behavioural', retentionDays: 395, trigger: 'from_collection', action: 'anonymise', status: 'approved', approvedBy: ananya, approvedAt: ago(47), basis: 'NV-02 In-app analytics — "13 months in BigQuery"', total: 24, overdue: 5, seed: 13 },
    { id: 'rr_nv_amplio', name: 'Product analytics events (processor)', systemId: 'sys_analytics', activityIds: ['act_nv02'], dataCategory: 'behavioural', retentionDays: 760, trigger: 'from_collection', action: 'delete', status: 'approved', approvedBy: ananya, approvedAt: ago(47), basis: 'NV-02 In-app analytics — "25 months in Amplio"', total: 20, overdue: 4, seed: 14 },
    { id: 'rr_nv_crash', name: 'Crash logs', systemId: 'sys_crash', activityIds: ['act_nv02'], dataCategory: 'system_logs', retentionDays: 365, trigger: 'from_collection', action: 'delete', status: 'approved', approvedBy: ananya, approvedAt: ago(70), basis: 'NV-02 In-app analytics — crash logs', history: [{ at: ago(72), by: 'Rhea Dsouza', text: 'Proposed 90 days — refused: logs must be kept at least one year under DPDP' }, { at: ago(70), by: ananya, text: 'Set to 365 days and approved' }], total: 24, overdue: 3, seed: 15, minAge: 0 },
    { id: 'rr_nv_newsletter', name: 'Unsubscribed newsletter contacts', systemId: 'sys_newsletter', activityIds: ['act_nv05'], dataCategory: 'contact', retentionDays: 30, trigger: 'from_unsubscribe', action: 'delete', status: 'proposed', approvedBy: null, approvedAt: null, basis: 'NV-05 India newsletter — "Until the person unsubscribes, then 30 days"', total: 16, overdue: 5, seed: 16 },
  ])
  pastExecution(ctx, rules.rr_nv_crash, 38, 14, ananya, 99)
  store.create(T.settings, O, { simulate: false, thirdScheduleClass: '', simulateClass: 'ecommerce', updatedAt: ago(30) }, { silent: true })
  seedSafeguards(O, {
    rule6_a_encryption: { status: 'partial', evidence: 'Cloud SQL and Cloud Storage use customer-managed keys in Mumbai and Frankfurt; TLS 1.2+ everywhere. Not yet done: HR exports with Aadhaar on the shared drive are not tokenised.' },
    rule6_b_access: { status: 'implemented', evidence: 'Google Workspace SSO with hardware keys for admins; production access through just-in-time groups, reviewed monthly.', attestedBy: vivek, attestedDaysAgo: 18 },
    rule6_c_logs: { status: 'implemented', evidence: 'Cloud Audit Logs on all projects; alerts for bulk exports from the cycle database go to the on-call engineer.', attestedBy: vivek, attestedDaysAgo: 18 },
    rule6_d_backups: { status: 'implemented', evidence: 'Point-in-time recovery (7 days) plus nightly encrypted backups kept 35 days; restore tested on 2 Sep 2026.', attestedBy: vivek, attestedDaysAgo: 31 },
    rule6_e_log_retention: { status: 'implemented', evidence: 'Cloud Logging buckets kept 400 days; crash logs kept 365 days (retention rule).', attestedBy: ananya, attestedDaysAgo: 12 },
    rule6_f_processor: { status: 'partial', evidence: 'DPAs signed with Google Cloud, HelpHub, Keka and Postwave. Amplio in review, CrashLens requested, Pixelcraft missing.' },
    rule6_g_tom: { status: 'implemented', evidence: 'Information security policy v2.1, yearly training (94% done), quarterly access reviews.', attestedBy: ananya, attestedDaysAgo: 25 },
    certin_180: { status: 'missing', evidence: 'CrashLens keeps crash logs in the US only. Plan: mirror 180 days of logs to Cloud Logging in Mumbai.' },
    gdpr32_pseudonymisation: { status: 'implemented', evidence: 'Pune support engineers use a pseudonymised console for EU accounts; keys stay in the EU.', attestedBy: ananya, attestedDaysAgo: 40 },
    gdpr32_testing: { status: 'implemented', evidence: 'Penetration test by a CERT-In empanelled auditor in June 2026; 2 medium findings fixed.', attestedBy: vivek, attestedDaysAgo: 110 },
  })
  const checks = autoChecks(ctx, O)
  for (const s of store.list<any>(T.safeguard, O)) if (checks[s.data.key]) store.update(s.id, { autoCheck: { ...checks[s.data.key], at: ago(1) } }, { silent: true })
}

function seedKaveri(ctx: Ctx) {
  const O = ctx.org!.id
  const who = 'Dr. Lakshmi Rao'
  const rules = seedRules(ctx, O, [
    { id: 'rr_kv_cctv', name: 'CCTV footage', systemId: 'sys_kv_cctv', activityIds: ['act_kv02'], dataCategory: 'images', retentionDays: 30, trigger: 'from_collection', action: 'delete', status: 'approved', approvedBy: who, approvedAt: ago(40), basis: 'KV-02 CCTV surveillance — "30 days, unless needed for an incident"', total: 12, overdue: 3, seed: 21 },
    { id: 'rr_kv_pos', name: 'Card payment receipts', systemId: 'sys_kv_pos', activityIds: ['act_kv05'], dataCategory: 'payment_transaction', retentionDays: 2920, trigger: 'from_transaction', action: 'delete', status: 'approved', approvedBy: who, approvedAt: ago(30), basis: 'KV-05 Card payments — "8 years (tax law)"', total: 8, overdue: 1, seed: 22 },
    { id: 'rr_kv_his', name: 'Discharged patient records', systemId: 'sys_kv_his', activityIds: ['act_kv01'], dataCategory: 'health', retentionDays: 3650, trigger: 'from_last_interaction', action: 'review', status: 'proposed', approvedBy: null, approvedAt: null, basis: 'KV-01 Patient records — "10 years for in-patients"; review before deleting (medico-legal cases)', total: 6, overdue: 1, seed: 23 },
  ])
  pastExecution(ctx, rules.rr_kv_cctv, 9, 31, who, 77)
  store.create(T.settings, O, { simulate: false, thirdScheduleClass: '', simulateClass: 'ecommerce', updatedAt: ago(20) }, { silent: true })
  seedSafeguards(O, {
    rule6_a_encryption: { status: 'implemented', evidence: 'HIS database encrypted; backups encrypted.', attestedBy: who, attestedDaysAgo: 14 },
    rule6_b_access: { status: 'implemented', evidence: 'Role-based access by ward; break-glass logged.', attestedBy: who, attestedDaysAgo: 14 },
    rule6_c_logs: { status: 'implemented', evidence: 'Audit trail of every chart view.', attestedBy: who, attestedDaysAgo: 14 },
    rule6_d_backups: { status: 'partial', evidence: 'Nightly backups; restore not tested this year.' },
    rule6_f_processor: { status: 'partial', evidence: 'SecureSight contract has no security schedule yet.' },
    certin_180: { status: 'implemented', evidence: 'SIEM in the Bengaluru data centre keeps 365 days.', attestedBy: who, attestedDaysAgo: 30 },
  })
}

// ------------------------------------------------------------------ module
export default defineServerModule({
  id: 'retention',

  actions: {
    // ---------------- rules
    suggestRules(ctx) {
      const O = orgIdOf(ctx)
      const acts = store.list<any>('activity', O)
      const rules = store.list<any>(T.rule, O)
      const created: Rec<any>[] = []
      const gapMap: Record<string, { name: string; refs: string[] }> = {}
      for (const a of acts) {
        for (const sysId of a.data.systemIds || []) {
          const sys = store.get<any>(sysId)
          if (!sys || !(sys.data.dataCategories || []).length) continue
          if (rules.some((r) => r.data.systemId === sysId) || created.some((r) => r.data.systemId === sysId)) continue
          if (!a.data.retentionDays) {
            gapMap[sysId] = gapMap[sysId] || { name: sys.data.name, refs: [] }
            if (!gapMap[sysId].refs.includes(a.data.ref)) gapMap[sysId].refs.push(a.data.ref)
            continue
          }
          const cats: string[] = sys.data.dataCategories || []
          const category = cats.find((c) => (a.data.dataCategories || []).includes(c)) || cats[0]
          const isLog = LOG_CATEGORIES.includes(category)
          const days = isLog ? Math.max(LOG_FLOOR, a.data.retentionDays) : a.data.retentionDays
          const trigger = a.data.retentionTrigger && TRIGGERS[a.data.retentionTrigger] ? a.data.retentionTrigger : 'from_collection'
          const rec = store.create(T.rule, O, { name: `${catLabel(ctx, category).split(' (')[0]} data in ${sys.data.name}`, systemId: sysId, activityIds: [a.id], dataCategory: category, retentionDays: days, trigger, action: a.data.specialCategories ? 'delete' : 'delete', status: 'proposed', approvedBy: null, approvedAt: null, legalHold: false, legalHoldReason: '', origin: 'register', isLog, basis: `${a.data.ref} ${a.data.name} — "${a.data.retentionPeriod || `${a.data.retentionDays} days`}"`, lastRunAt: null, history: [{ at: new Date().toISOString(), by: ctx.actor, text: 'Suggested from the register' }] })
          ensureDemoRecords(rec)
          created.push(rec)
        }
      }
      const gaps = Object.entries(gapMap).filter(([id]) => !created.some((r) => r.data.systemId === id)).map(([, g]) => `${g.name} (${g.refs.join(', ')} ${g.refs.length === 1 ? 'has' : 'have'} no retention period yet)`)
      return { created: created.length, items: created, gaps }
    },
    saveRule(ctx, body) {
      const O = orgIdOf(ctx)
      const fields = ['name', 'systemId', 'dataCategory', 'retentionDays', 'trigger', 'action', 'legalHold', 'legalHoldReason', 'basis']
      const patch: any = {}
      for (const k of fields) if (body?.[k] !== undefined) patch[k] = body[k]
      if (patch.retentionDays !== undefined) patch.retentionDays = Number(patch.retentionDays)
      if (patch.legalHold && !String(patch.legalHoldReason || '').trim()) throw new ApiError(400, 'Say why the legal hold applies')
      if (body?.id) {
        const cur = getRule(ctx, body.id)
        const next = { ...cur.data, ...patch }
        const sys = validateRule(ctx, next)
        const material = ['systemId', 'dataCategory', 'retentionDays', 'trigger', 'action'].some((k) => k in patch && patch[k] !== cur.data[k])
        const text = material ? `Changed to keep ${daysText(next.retentionDays)} ${TRIGGERS[next.trigger] || ''}, then ${next.action} — needs approval again` : patch.legalHold !== undefined && patch.legalHold !== cur.data.legalHold ? (patch.legalHold ? `Legal hold set: ${patch.legalHoldReason}` : 'Legal hold lifted') : 'Details edited'
        return store.update(cur.id, { ...patch, isLog: isLogRule(next), name: next.name || `${catLabel(ctx, next.dataCategory)} in ${sys.data.name}`, ...(material ? { status: 'proposed', approvedBy: null, approvedAt: null } : {}), history: [...(cur.data.history || []), { at: new Date().toISOString(), by: ctx.actor, text }] })
      }
      const data = { trigger: 'from_collection', action: 'delete', legalHold: false, legalHoldReason: '', ...patch }
      const sys = validateRule(ctx, data)
      const rec = store.create(T.rule, O, { ...data, name: String(data.name || '').trim() || `${catLabel(ctx, data.dataCategory || 'other').split(' (')[0]} in ${sys.data.name}`, isLog: isLogRule(data), status: 'proposed', approvedBy: null, approvedAt: null, origin: 'human', activityIds: (store.list<any>('activity', O, (d: any) => (d.systemIds || []).includes(sys.id)) || []).map((a) => a.id), lastRunAt: null, history: [{ at: new Date().toISOString(), by: ctx.actor, text: 'Rule created' }] })
      ensureDemoRecords(rec)
      return rec
    },
    approveRule(ctx, body) {
      const r = getRule(ctx, body?.id)
      if (ctx.role === 'auditor') throw new ApiError(403, 'Auditors can review rules but cannot approve them')
      validateRule(ctx, r.data)
      return store.update(r.id, { status: 'approved', approvedBy: ctx.actor, approvedAt: new Date().toISOString(), history: [...(r.data.history || []), { at: new Date().toISOString(), by: ctx.actor, text: 'Approved' }] })
    },
    rejectRule(ctx, body) {
      const r = getRule(ctx, body?.id)
      return store.update(r.id, { status: 'rejected', history: [...(r.data.history || []), { at: new Date().toISOString(), by: ctx.actor, text: `Rejected${body?.reason ? `: ${body.reason}` : ''}` }] })
    },

    // ---------------- runs
    dryRun(ctx, body) {
      const r = getRule(ctx, body?.ruleId)
      const c = candidatesFor(r)
      const now = new Date().toISOString()
      const run = store.create(T.run, r.orgId, { ruleId: r.id, systemId: r.data.systemId, mode: 'dry_run', status: 'dry_run', runAt: now, cutoff: c.cutoff, total: c.total, candidates: c.candidates.length, candidateIds: c.candidates.map((x) => x.id), sample: c.candidates.slice(0, 60).map((x) => ({ id: x.id, ref: x.data.ref, label: x.data.label, eventAt: x.data.eventAt })), onHold: c.onHold.length, onHoldSample: c.onHold.slice(0, 5).map((x) => ({ ref: x.data.ref, label: x.data.label, reason: x.data.legalHoldReason || r.data.legalHoldReason })), requestedBy: ctx.actor, ruleStatus: r.data.status })
      store.update(r.id, { lastDryRunAt: now }, { silent: true })
      return run
    },
    async explainRun(ctx, body) {
      const run = store.get<any>(body?.runId)
      if (!run || run.orgId !== orgIdOf(ctx) || run.type !== T.run) throw new ApiError(404, 'Run not found')
      const rule = store.get<any>(run.data.ruleId)
      const sys = store.get<any>(run.data.systemId)
      const oldest = (run.data.sample || [])[0]
      const text = await ctx.ai.text({
        task: 'retention.explainRun',
        prompt: `Explain this retention dry run in plain words for a privacy manager: ${JSON.stringify({ rule: rule?.data, system: sys?.data?.name, run: { ...run.data, candidateIds: undefined } })}`,
        fallback: () =>
          `**What this run would do.** ${run.data.candidates} of the ${run.data.total} records under “${rule?.data?.name || 'this rule'}” in ${sys?.data?.name} are past the ${daysText(rule?.data?.retentionDays || 0)} limit (${TRIGGERS[rule?.data?.trigger] || ''}), so they would be ${rule?.data?.action === 'anonymise' ? 'anonymised' : 'deleted'}.${oldest ? ` The oldest started its clock on ${fmtDay(oldest.eventAt)}.` : ''}\n\n` +
          `**What stays.** ${run.data.onHold ? `${run.data.onHold} record${run.data.onHold === 1 ? ' is' : 's are'} on legal hold and will be kept. ` : ''}Everything newer than ${fmtDay(run.data.cutoff)} is untouched.\n\n` +
          `**Before you approve.** ${rule?.data?.status === 'approved' ? `The rule was approved by ${rule?.data?.approvedBy}.` : 'The rule itself still needs approval.'} ${sys?.data?.hosting === 'saas' ? `${sys?.data?.provider} holds this data as a processor, so the connector sends a deletion request through their API and Secomp creates a task to confirm it.` : 'Backups follow their own rotation — a follow-up task will ask the system owner to confirm.'}`,
      })
      store.update(run.id, { explanation: text }, { silent: true })
      return { text }
    },
    execute(ctx, body) {
      const O = orgIdOf(ctx)
      if (ctx.role === 'auditor') throw new ApiError(403, 'Auditors can review deletion runs but cannot approve them')
      const run = store.get<any>(body?.runId)
      if (!run || run.orgId !== O || run.type !== T.run) throw new ApiError(404, 'Dry run not found')
      if (run.data.mode !== 'dry_run' || run.data.status !== 'dry_run') throw new ApiError(400, 'This dry run was already used — start a new dry run')
      const rule = store.get<any>(run.data.ruleId)
      if (!rule) throw new ApiError(404, 'The rule for this run no longer exists')
      if (rule.data.status !== 'approved') throw new ApiError(400, 'Approve the rule first — nothing is deleted without an approved rule')
      if (body?.approve !== true) throw new ApiError(400, 'A person must approve each deletion run — tick the approval box first')
      if (Date.now() - Date.parse(run.data.runAt) > 7 * DAY) throw new ApiError(400, 'This dry run is more than 7 days old — run it again')
      const items = (run.data.candidateIds || []).map((id: string) => store.get<any>(id)).filter((r: any) => r && !r.data.anonymised && !r.data.legalHold) as Rec<any>[]
      if (!items.length) throw new ApiError(400, 'Nothing to delete — the dry run found no records past retention')
      const now = new Date().toISOString()
      const action = rule.data.action
      const sys = store.get<any>(rule.data.systemId)
      // Certificate first (it keeps the references), then the deletion itself.
      const cert = issueCertificate(ctx, rule, items, { approvedBy: ctx.actor, approvedAt: now, executedAt: now, note: body?.note ? String(body.note).slice(0, 300) : undefined, onHold: run.data.onHold || 0, cutoff: run.data.cutoff, dryRunId: run.id })
      for (const r of items) {
        if (action === 'delete') store.remove(r.id, { silent: true })
        else if (action === 'anonymise') store.update(r.id, { anonymised: true, ref: `anon-${sha256(r.id).slice(0, 8)}`, label: 'Anonymised aggregate (no identifiers)' }, { silent: true })
      }
      if (action === 'review') ctx.task({ title: `Review ${items.length} records past retention in ${sys?.data?.name}`, detail: `Rule "${rule.data.name}" says review, not delete. Decide for each record whether it must be kept (for example a medico-legal case) or deleted.`, module: 'retention', refType: 'retention.rule', refId: rule.id, assigneePersonId: sys?.data?.ownerPersonId, dueAt: iso(Date.now() + 14 * DAY), priority: 'normal' })
      const exec = store.create(T.run, O, { ruleId: rule.id, systemId: rule.data.systemId, mode: 'execute', status: 'executed', runAt: now, cutoff: run.data.cutoff, candidates: items.length, deleted: action === 'delete' ? items.length : 0, anonymised: action === 'anonymise' ? items.length : 0, reviewed: action === 'review' ? items.length : 0, errors: [], approvedBy: ctx.actor, approvedAt: now, executedBy: 'Secomp deletion connector (demo)', dryRunId: run.id, certificateId: cert.id, note: body?.note || null })
      store.update(run.id, { status: 'executed', executionId: exec.id })
      store.update(cert.id, { runId: exec.id }, { silent: true })
      store.update(rule.id, { lastRunAt: now, nextRunAt: iso(Date.now() + 30 * DAY) }, { silent: true })
      if (action !== 'review') {
        ctx.task({ title: `Confirm backups of ${sys?.data?.name} drop the ${items.length} ${action === 'anonymise' ? 'anonymised' : 'deleted'} records`, detail: `Certificate ${cert.data.no}. The EDPB's 2025 review of the right to erasure found backups are often missed — confirm the backup rotation removes these records and note the date.`, module: 'retention', refType: 'retention.certificate', refId: cert.id, assigneePersonId: sys?.data?.ownerPersonId, dueAt: iso(Date.now() + 14 * DAY), priority: 'normal' })
        const vendor = sys?.data?.vendorId ? store.get<any>(sys.data.vendorId) : null
        if (vendor && sys?.data?.hosting === 'saas') ctx.task({ title: `Get written confirmation of deletion from ${vendor.data.name}`, detail: `Processors must delete too (DPDP s.8(7), GDPR Art. 28(3)(g)). Certificate ${cert.data.no}.`, module: 'retention', refType: 'retention.certificate', refId: cert.id, assigneePersonId: sys?.data?.ownerPersonId, dueAt: iso(Date.now() + 10 * DAY), priority: 'normal' })
      }
      return { run: exec, certificate: { ...cert, data: { ...cert.data, runId: exec.id } } }
    },

    // ---------------- Rule 8
    setThirdSchedule(ctx, body) {
      const O = orgIdOf(ctx)
      const cur = settingsOf(O) || store.create(T.settings, O, { simulate: false, thirdScheduleClass: '', simulateClass: 'ecommerce' })
      const simulate = !!body?.simulate
      const cls = THIRD_SCHEDULE[body?.simulateClass] ? body.simulateClass : cur.data.simulateClass || 'ecommerce'
      if (simulate && !cur.data.simulate) {
        for (const a of store.list(T.account, O)) store.remove(a.id, { silent: true })
        seedAccounts(O)
      }
      if (!simulate && cur.data.simulate) for (const a of store.list(T.account, O)) store.remove(a.id, { silent: true })
      return store.update(cur.id, { simulate, simulateClass: cls, updatedAt: new Date().toISOString() })
    },
    sendNotices(ctx) {
      const O = orgIdOf(ctx)
      const n = sendDueNotices(ctx, O)
      return { sent: n }
    },
    eraseNow(ctx) {
      const O = orgIdOf(ctx)
      return { erased: eraseDue(ctx, O) }
    },
    recordActivity(ctx, body) {
      const a = store.get<any>(body?.id)
      if (!a || a.orgId !== orgIdOf(ctx) || a.type !== T.account) throw new ApiError(404, 'Account not found')
      if (a.data.erasedAt) throw new ApiError(400, 'This account was already erased')
      const now = Date.now()
      const Y3 = 3 * 365 * DAY
      return store.update(a.id, { lastActivityAt: iso(now), eraseDueAt: iso(now + Y3), noticeDueAt: iso(now + Y3 - 48 * HOUR), cancelledAt: a.data.noticeSentAt ? iso(now) : a.data.cancelledAt, noticeSentAt: null, note: a.data.noticeSentAt ? 'Logged in after the 48-hour notice — erasure cancelled, clock restarted' : 'Logged in — clock restarted' })
    },

    // ---------------- safeguards
    updateSafeguard(ctx, body) {
      const s = store.get<any>(body?.id)
      if (!s || s.orgId !== orgIdOf(ctx) || s.type !== T.safeguard) throw new ApiError(404, 'Safeguard not found')
      const patch: any = {}
      if (body.status !== undefined) {
        if (!['implemented', 'partial', 'missing', 'na'].includes(body.status)) throw new ApiError(400, 'Unknown status')
        patch.status = body.status
      }
      if (typeof body.evidenceNote === 'string') patch.evidenceNote = body.evidenceNote
      const material = 'status' in patch && patch.status !== s.data.status
      if (material && s.data.attestedBy) Object.assign(patch, { attestedBy: null, attestedAt: null })
      return store.update(s.id, patch)
    },
    attestSafeguard(ctx, body) {
      const s = store.get<any>(body?.id)
      if (!s || s.orgId !== orgIdOf(ctx) || s.type !== T.safeguard) throw new ApiError(404, 'Safeguard not found')
      if (s.data.status !== 'implemented' && s.data.status !== 'na') throw new ApiError(400, 'You can only attest a safeguard that is in place (or not applicable). Mark it implemented first.')
      if (!String(s.data.evidenceNote || '').trim()) throw new ApiError(400, 'Add a short note on the evidence before attesting')
      return store.update(s.id, { attestedBy: ctx.actor, attestedAt: new Date().toISOString() })
    },
    runChecks(ctx) {
      const O = orgIdOf(ctx)
      const checks = autoChecks(ctx, O)
      let n = 0
      for (const s of store.list<any>(T.safeguard, O))
        if (checks[s.data.key]) {
          store.update(s.id, { autoCheck: checks[s.data.key] }, { silent: true })
          n++
        }
      return { checked: n }
    },
    async recommendPets(ctx) {
      const O = orgIdOf(ctx)
      const disc = discoveryHints(O)
      const systems = store.list<any>('system', O).map((s) => ({ id: s.id, name: s.data.name, kind: s.data.kind, country: s.data.country, dataCategories: s.data.dataCategories }))
      const recs = await ctx.ai.json<any[]>({
        task: 'retention.recommendPets',
        prompt: `Recommend privacy-enhancing techniques (tokenisation, masking, pseudonymisation, aggregation, field-level encryption) for these systems, based on the data they hold and the discovery findings. Return a JSON array of {systemId, technique, title, body, finding, confidence, reason}.\nSystems: ${JSON.stringify(systems)}\nDiscovery: ${JSON.stringify(disc)}`,
        fallback: () => buildPets(ctx, O),
      })
      for (const p of store.list<any>(T.pet, O, { status: 'proposed' })) store.remove(p.id, { silent: true })
      const created: Rec<any>[] = []
      ;(Array.isArray(recs) ? recs : []).slice(0, 8).forEach((r: any, i: number) => {
        if (!r?.title) return
        if (store.find(T.pet, O, (d: any) => d.title === r.title && d.status === 'accepted')) return
        created.push(store.create(T.pet, O, { ...r, order: i, status: 'proposed', origin: 'ai', source: disc.source }))
      })
      return { created: created.length, source: disc.source }
    },
    acceptPet(ctx, body) {
      const p = store.get<any>(body?.id)
      if (!p || p.orgId !== orgIdOf(ctx) || p.type !== T.pet) throw new ApiError(404, 'Recommendation not found')
      const sys = p.data.systemId ? store.get<any>(p.data.systemId) : null
      const task = ctx.task({ title: p.data.title, detail: `${p.data.body}\n\nWhy: ${p.data.reason}`, module: 'retention', refType: 'system', refId: p.data.systemId, assigneePersonId: sys?.data?.ownerPersonId, dueAt: iso(Date.now() + 30 * DAY), priority: 'normal' })
      return store.update(p.id, { status: 'accepted', acceptedBy: ctx.actor, acceptedAt: new Date().toISOString(), taskId: task.id })
    },
    dismissPet(ctx, body) {
      const p = store.get<any>(body?.id)
      if (!p || p.orgId !== orgIdOf(ctx) || p.type !== T.pet) throw new ApiError(404, 'Recommendation not found')
      return store.update(p.id, { status: 'dismissed' })
    },
  },

  jobs: [
    {
      // DPDP Rule 8 (simulation): send the 48-hour notice when due, erase when the notice period ran out.
      id: 'rule8',
      everySeconds: 60,
      run(ctx) {
        const O = ctx.org!.id
        if (!settingsOf(O)?.data.simulate) return
        sendDueNotices(ctx, O)
        eraseDue(ctx, O)
      },
    },
  ],

  gates(ctx) {
    const O = ctx.org!.id
    const href = (p: string) => `/o/${O}/${p}`
    const systems = store.list<any>('system', O, (d: any) => (d.dataCategories || []).length > 0 && d.source !== 'ai_proposed')
    const rules = store.list<any>(T.rule, O)
    const approved = rules.filter((r) => r.data.status === 'approved')
    const covered = systems.filter((s) => approved.some((r) => r.data.systemId === s.id))
    const yearAgo = Date.now() - 365 * DAY
    const ran = approved.filter((r) => store.find(T.run, O, (d: any) => d.ruleId === r.id && d.mode === 'execute' && Date.parse(d.runAt) >= yearAgo))
    const sg = store.list<any>(T.safeguard, O).filter((s) => s.data.status !== 'na' || s.data.attestedBy)
    const attested = sg.filter((s) => s.data.attestedBy)
    return [
      { phase: 4, label: 'Approved retention rule for every system holding personal data', ok: systems.length > 0 && covered.length === systems.length, detail: `${covered.length} of ${systems.length} systems`, href: href('retention') },
      { phase: 4, label: 'Every approved rule has run in the last 12 months', ok: approved.length > 0 && ran.length === approved.length, detail: `${ran.length} of ${approved.length} rules`, href: href('retention') },
      { phase: 4, label: 'Security safeguards attested (DPDP Rule 6)', ok: sg.length > 0 && attested.length === sg.length, detail: `${attested.length} of ${sg.length} attested`, href: href('retention/safeguards') },
    ]
  },

  workItems(ctx) {
    const O = ctx.org!.id
    const href = (p: string) => `/o/${O}/${p}`
    const out: any[] = []
    const overdue: Array<{ rule: Rec<any>; n: number; oldest: number; sys: string }> = []
    for (const r of store.list<any>(T.rule, O)) {
      if (r.data.status === 'proposed') out.push({ title: `Approve retention rule: ${r.data.name}`, severity: 'medium', href: href(`retention/rule/${r.id}`), module: 'retention' })
      if (r.data.status !== 'approved') continue
      const c = candidatesFor(r)
      if (c.candidates.length) overdue.push({ rule: r, n: c.candidates.length, oldest: Date.parse(c.candidates[0].data.eventAt) + r.data.retentionDays * DAY, sys: store.get<any>(r.data.systemId)?.data?.name || 'a system' })
    }
    overdue.sort((a, b) => a.oldest - b.oldest)
    if (overdue.length > 2) {
      const n = overdue.reduce((s, x) => s + x.n, 0)
      out.push({ title: `${n} records past retention in ${overdue.length} systems — run the deletions (oldest: ${overdue[0].sys})`, severity: Date.now() - overdue[0].oldest > 30 * DAY ? 'high' : 'medium', due: iso(overdue[0].oldest), href: href(`retention/rule/${overdue[0].rule.id}`), module: 'retention' })
    } else
      for (const x of overdue) out.push({ title: `${x.n} record${x.n === 1 ? '' : 's'} past retention in ${x.sys}`, severity: Date.now() - x.oldest > 30 * DAY ? 'high' : 'medium', due: iso(x.oldest), href: href(`retention/rule/${x.rule.id}`), module: 'retention' })
    const st = settingsOf(O)
    if (st?.data.simulate) {
      const due = store.count(T.account, O, (d: any) => accountStatus(d) === 'notice_due')
      if (due) out.push({ title: `${due} Rule 8 erasure notice${due === 1 ? '' : 's'} due (simulation)`, severity: 'high', href: href('retention/inactivity'), module: 'retention' })
    }
    const missing = store.list<any>(T.safeguard, O, (d: any) => d.status === 'missing' || d.status === 'partial').sort((a, b) => (a.data.status === 'missing' ? 0 : 1) - (b.data.status === 'missing' ? 0 : 1) || (a.data.order ?? 0) - (b.data.order ?? 0))
    for (const s of missing.slice(0, 2)) out.push({ title: `Safeguard ${s.data.status === 'missing' ? 'missing' : 'only partly in place'}: ${s.data.title}`, severity: s.data.status === 'missing' ? 'high' : 'medium', href: href('retention/safeguards'), module: 'retention' })
    return out
  },

  metrics(ctx) {
    const O = ctx.org!.id
    const since = Date.now() - 90 * DAY
    const runs = store.list<any>(T.run, O, (d: any) => d.mode === 'execute' && Date.parse(d.runAt) >= since)
    const deleted = runs.reduce((s, r) => s + (r.data.deleted || 0) + (r.data.anonymised || 0), 0)
    const overdue = store.list<any>(T.rule, O, { status: 'approved' }).filter((r) => candidatesFor(r).candidates.length > 0).length
    const sg = store.list<any>(T.safeguard, O)
    const pct = sg.length ? Math.round((100 * sg.filter((s) => s.data.attestedBy).length) / sg.length) : 0
    return [
      { key: 'retention_deleted_90d', label: 'Records deleted (90 days)', value: deleted, good: 'up' },
      { key: 'retention_overdue_rules', label: 'Rules with data past retention', value: overdue, good: 'down' },
      { key: 'retention_safeguards', label: 'Safeguards attested', value: pct, unit: '%', good: 'up' },
    ]
  },

  seed(ctx) {
    const O = ctx.org!.id
    if (O === 'org_nirvaya') return seedNirvaya(ctx)
    if (O === 'org_kaveri') return seedKaveri(ctx)
    // Peridot (self-serve, just starting): one suggested rule and an empty safeguards checklist.
    const sys = store.get<any>('sys_pc_lms')
    if (sys && sys.orgId === O) {
      const rec = store.create(T.rule, O, { name: 'Closed loan files and KYC records', systemId: 'sys_pc_lms', activityIds: ['act_pc01'], dataCategory: 'government_id', retentionDays: 1825, trigger: 'from_contract_end', action: 'delete', status: 'proposed', approvedBy: null, approvedAt: null, legalHold: false, legalHoldReason: '', origin: 'register', isLog: false, basis: 'PC-01 Loan applications and KYC — "5 years after the loan closes (RBI KYC rules)"', lastRunAt: null, history: [{ at: ago(5), by: ctx.actor, text: 'Suggested from the register' }] }, { at: ago(5) })
      ensureDemoRecords(rec)
    }
    store.create(T.settings, O, { simulate: false, thirdScheduleClass: '', simulateClass: 'ecommerce' }, { silent: true })
    const noEu = 'Peridot lends only to people in India and has no EU establishment, so GDPR Art. 32 does not apply.'
    seedSafeguards(O, O === 'org_peridot' ? { gdpr32_pseudonymisation: { status: 'na', evidence: noEu }, gdpr32_testing: { status: 'na', evidence: noEu } } : {})
  },

  onOrgCreated(ctx) {
    const O = ctx.org!.id
    if (!store.count(T.safeguard, O)) seedSafeguards(O, {})
    if (!settingsOf(O)) store.create(T.settings, O, { simulate: false, thirdScheduleClass: '', simulateClass: 'ecommerce' }, { silent: true })
  },
})
