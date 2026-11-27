// Server module: regwatch — the firm's regulatory watch. Official sources are checked, AI triages each change and
// proposes law-library edits, the content editor (firm admin) accepts / edits / rejects each one, and approved
// changes ship as a library release. Every client then sees what the release means for them ("Law updates").
// Firm-level data (orgId null) is served by raw routes under /api/firm/regwatch; org pages use normal actions.
import { currentUser } from '../core/auth'
import { makeCtx } from '../core/ctx'
import { ApiError, defineServerModule } from '../core/module'
import type { Ctx, Rec } from '../core/module'
import { actorScope, store } from '../core/store'

const T = { source: 'regwatch.source', item: 'regwatch.item', release: 'regwatch.release', impact: 'regwatch.impact' }
const DAY = 86400000
const iso = (ms: number) => new Date(ms).toISOString()
const ago = (days: number, hours = 0) => iso(Date.now() - days * DAY - hours * 3600000)
const ahead = (days: number) => iso(Date.now() + days * DAY)
const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`
const listJoin = (items: string[]) => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`)
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
function fmtDay(v: any) {
  const d = new Date(v)
  return isNaN(+d) ? '' : `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`
}

// ------------------------------------------------------------------ catalog lookups (the "before" side of a change)
function requirementOf(ctx: Ctx, id: string) {
  for (const f of ctx.catalog.frameworks || []) {
    const r = (f.requirements || []).find((x: any) => x.id === id)
    if (r) return { fw: f, r }
  }
  return null
}
function beforeValue(ctx: Ctx, op: string, target: string, field: string): string {
  const c: any = ctx.catalog
  if (op === 'update_requirement') return requirementOf(ctx, target)?.r?.text || ''
  if (op === 'update_country') return String((c.countries || []).find((x: any) => x.code === target)?.[field] ?? '')
  if (op === 'update_notice_section') return String((c.noticeSections || []).find((x: any) => x.key === target)?.[field] ?? '')
  if (op === 'update_rule') return String((c.notificationRules || []).find((x: any) => x.key === target)?.[field] ?? '')
  if (op === 'update_source') return String((c.regulatorySources || []).find((x: any) => x.key === target)?.[field] ?? '')
  if (op === 'update_deadline') return String((c.deadlines || []).find((x: any) => x.key === target)?.[field] ?? '')
  return ''
}
function targetLabel(ctx: Ctx, op: string, target: string) {
  const c: any = ctx.catalog
  if (op === 'update_requirement') {
    const x = requirementOf(ctx, target)
    return x ? `${x.fw.shortName} ${x.r.ref} — ${x.r.title}` : target
  }
  if (op === 'update_country') return `Country: ${(c.countries || []).find((x: any) => x.code === target)?.name || target}`
  if (op === 'update_notice_section') return `Notice section: ${(c.noticeSections || []).find((x: any) => x.key === target)?.title || target}`
  if (op === 'update_rule') return `Breach rule: ${(c.notificationRules || []).find((x: any) => x.key === target)?.recipient || target}`
  if (op === 'update_source') return `Source: ${(c.regulatorySources || []).find((x: any) => x.key === target)?.name || target}`
  if (op === 'update_deadline') return `Deadline: ${(c.deadlines || []).find((x: any) => x.key === target)?.title || target}`
  if (op === 'add_deadline') return 'New deadline'
  return target
}

// ------------------------------------------------------------------ the changes the watch "finds"
interface ChangeSpec {
  op: string
  target: string
  field: string
  after: string | ((before: string) => string)
  rationale: string
  affects: string[]
  jurisdictions: string[]
}
interface Fixture {
  key: string
  sourceKey: string
  title: string
  publishedAt: string
  excerpt: string
  added: string[]
  removed?: string[]
  triage: { summary: string; relevance: 'high' | 'medium' | 'low'; relevanceReason: string; topics: string[]; jurisdictions: string[]; confidence: number }
  changes: ChangeSpec[]
}

const FIXTURES: Fixture[] = [
  {
    key: 'dpb_cm_interop',
    sourceKey: 'meity',
    title: 'Data Protection Board publishes Consent Manager interoperability standard (draft)',
    publishedAt: ago(13),
    excerpt: 'Draft technical standard for how Consent Managers and Data Fiduciaries exchange consent: a common consent artefact, APIs to request, withdraw and check consent, and logging duties. Open for comments for 30 days.',
    added: [
      'Consent artefacts use a common machine-readable format: purpose, data items, validity period and the notice reference.',
      'Data Fiduciaries must accept consent and withdrawal events from any registered Consent Manager through the standard APIs.',
      'Both sides keep a log of every consent event for seven years.',
      'Comments are invited until 20 November 2026.',
    ],
    triage: {
      summary:
        'The Data Protection Board has published a draft technical standard for how Consent Managers and companies exchange consent. It sets a common consent record, APIs for asking for, withdrawing and checking consent, and logging duties. It is still a consultation draft, but it shows what Rule 4 integrations will need once Consent Manager registration opens on 13 November 2026.',
      relevance: 'high',
      relevanceReason: 'Every Indian client that relies on consent must be able to receive consents and withdrawals through registered Consent Managers.',
      topics: ['Consent', 'Consent Managers', 'Notices'],
      jurisdictions: ['IN'],
      confidence: 0.86,
    },
    changes: [
      { op: 'update_requirement', target: 'dpdp.r4', field: 'text', after: (b) => `${b} A draft interoperability standard (October 2026) sets a common consent artefact and APIs: plan to accept consent and withdrawal events from any registered Consent Manager.`, rationale: 'The draft standard says how the Rule 4 duty will work in practice.', affects: ['consent'], jurisdictions: ['IN'] },
      { op: 'update_requirement', target: 'dpdp.s6_7', field: 'text', after: (b) => `${b} Consents and withdrawals that arrive through a Consent Manager count exactly like direct ones.`, rationale: 'Makes clear that withdrawals through a Consent Manager must be honoured too.', affects: ['consent', 'notices'], jurisdictions: ['IN'] },
      { op: 'update_requirement', target: 'dpdp.s6_10', field: 'text', after: (b) => `${b} Keep the Consent Manager's artefact ID with each consent record so the two logs can be matched.`, rationale: 'The standard requires both sides to keep matching logs for seven years.', affects: ['consent'], jurisdictions: ['IN'] },
      { op: 'add_deadline', target: 'dpb_cm_interop_consultation', field: 'deadline', after: 'Comments on the draft Consent Manager interoperability standard close — 20 Nov 2026 (upcoming)', rationale: 'Clients may want to comment before the standard is final.', affects: ['consent'], jurisdictions: ['IN'] },
      { op: 'update_notice_section', target: 'withdraw_consent', field: 'help', after: (b) => `${b} For Indian users, say that they can also give, manage and withdraw consent through a registered Consent Manager.`, rationale: 'Notices should tell people about the Consent Manager route (DPDP s.5 and s.6(7)).', affects: ['notices'], jurisdictions: ['IN'] },
    ],
  },
  {
    key: 'dpdp_rod_2026',
    sourceKey: 'dpdp_rules',
    title: 'DPDP (Removal of Difficulties) Order 2026',
    publishedAt: '2026-10-05T06:30:00.000Z',
    excerpt: 'Order made under section 43 of the Digital Personal Data Protection Act, 2023, published in the Gazette of India (Extraordinary) on 5 October 2026.',
    added: ['The Digital Personal Data Protection (Removal of Difficulties) Order, 2026', 'Made under section 43 of the Act; comes into force on publication in the Official Gazette.'],
    triage: {
      summary:
        'The Government used its power to remove difficulties (section 43 of the DPDP Act) to clarify how parts of the Act apply during the transition. Our first reading: the dates in the law library do not move, but the Order should be listed next to the transition deadlines, and legal should confirm its effect on Consent Manager registration (13 November 2026) before clients are told anything.',
      relevance: 'high',
      relevanceReason: 'Touches the DPDP transition that every Indian client is planning against — needs a lawyer to confirm before anything changes for clients.',
      topics: ['Transition dates', 'Consent Managers'],
      jurisdictions: ['IN'],
      confidence: 0.58,
    },
    changes: [
      { op: 'add_deadline', target: 'dpdp_rod_order', field: 'deadline', after: 'DPDP (Removal of Difficulties) Order 2026 published — 5 Oct 2026 (in force)', rationale: 'Keeps the timeline complete so consultants can cite the Order.', affects: ['governance'], jurisdictions: ['IN'] },
    ],
  },
  {
    key: 'eu_adequacy_brazil',
    sourceKey: 'eu_adequacy',
    title: 'EU adequacy decision for Brazil',
    publishedAt: '2026-01-27T09:00:00.000Z',
    excerpt: "The European Commission's adequacy page now lists Brazil, with the decision published in the Official Journal. Personal data can flow from the EU to Brazil without further safeguards.",
    added: ['Brazil — Commission Implementing Decision (EU) 2026/179 on the adequate protection of personal data by Brazil (LGPD).'],
    triage: {
      summary:
        "The European Commission's adequacy page now lists Brazil. Personal data can go from the EU to Brazil without SCCs or a transfer impact assessment. The library already treats Brazil as adequate, so the change is to the guidance: existing SCCs may stay in place, and the decision is reviewed at least every four years (GDPR Art. 45(3)).",
      relevance: 'medium',
      relevanceReason: 'Matters for EU data going to Brazil. No current client has such a flow, so no client work is expected.',
      topics: ['Transfers', 'Adequacy'],
      jurisdictions: ['EU'],
      confidence: 0.9,
    },
    changes: [
      { op: 'update_country', target: 'BR', field: 'lawNotes', after: 'LGPD. EU adequacy decision in force (Implementing Decision (EU) 2026/179): EU→Brazil transfers need no SCCs or TIA, and existing SCCs may stay in place. The decision is reviewed at least every four years. No UK data bridge yet — use the IDTA for UK transfers.', rationale: 'Adds the practical effect and the review cycle to the country notes.', affects: ['flows'], jurisdictions: ['EU'] },
    ],
  },
  {
    key: 'edpb_dpia_template',
    sourceKey: 'edpb',
    title: 'EDPB adopts DPIA template v1.0',
    publishedAt: '2026-04-14T10:00:00.000Z',
    excerpt: 'The EDPB adopted version 1.0 of a common template for data protection impact assessments, so that DPIAs look the same across the EU. Using it is voluntary; national lists of when a DPIA is required stay in place.',
    added: ['Template for data protection impact assessments — version 1.0, adopted by the EDPB.', 'Sections: description of the processing, necessity and proportionality, risks to rights and freedoms, measures, consultation.'],
    triage: {
      summary:
        'The EDPB has adopted a common DPIA template (version 1.0). It is voluntary, but supervisory authorities will expect DPIAs to cover the same headings. Secomp DPIA documents should map their sections to the template so clients can hand one over in the layout regulators know.',
      relevance: 'medium',
      relevanceReason: 'Affects every client with EU processing that needs a DPIA (Nirvaya, Kaveri).',
      topics: ['DPIA'],
      jurisdictions: ['EU'],
      confidence: 0.82,
    },
    changes: [
      { op: 'update_requirement', target: 'gdpr.art35', field: 'text', after: (b) => `${b} The EDPB DPIA template (v1.0, 2026) is the reference layout: map each DPIA section to it.`, rationale: 'Points assessors to the common EU layout.', affects: ['dpia'], jurisdictions: ['EU'] },
    ],
  },
  {
    key: 'uk_information_commission',
    sourceKey: 'uk_regulator',
    title: 'UK: ICO becomes the Information Commission',
    publishedAt: '2026-09-30T08:00:00.000Z',
    excerpt: "From 30 September 2026 the Information Commissioner's Office is replaced by the Information Commission, a body with a chair and a board, under the Data (Use and Access) Act 2025. Duties and contact routes are unchanged.",
    added: ['The Information Commission is now the UK regulator for data protection.', 'Complaints and breach reports go to the Information Commission; existing reference numbers stay valid.'],
    removed: ["The Information Commissioner's Office (ICO) is the UK's independent authority…"],
    triage: {
      summary:
        "The UK regulator changed its legal form: the ICO became the Information Commission on 30 September 2026 (Data (Use and Access) Act 2025). Nobody's duties change, but notices, breach procedures and templates that name 'the ICO' should use the new name. The library already uses it in most places; two items still need the update.",
      relevance: 'medium',
      relevanceReason: 'Only clients with UK users or a UK presence are affected — none of the current clients today.',
      topics: ['Regulators', 'Notices', 'Breach'],
      jurisdictions: ['UK'],
      confidence: 0.92,
    },
    changes: [
      { op: 'update_notice_section', target: 'complaints', field: 'help', after: (b) => `${b} For UK users, name the Information Commission (formerly the ICO) as the regulator.`, rationale: 'Notices must name the right regulator for complaints.', affects: ['notices'], jurisdictions: ['UK'] },
      { op: 'update_source', target: 'uk_regulator', field: 'name', after: 'Information Commission (UK)', rationale: 'The source is now the Information Commission itself.', affects: [], jurisdictions: ['UK'] },
    ],
  },
]

// New changes that "Check sources now" can still find (one per check, in order).
const POOL: Fixture[] = [
  {
    key: 'certin_faq_logs',
    sourceKey: 'cert_in',
    title: 'CERT-In publishes updated FAQs on its 2022 Directions (log retention)',
    publishedAt: ago(1),
    excerpt: 'Updated FAQs on the April 2022 Directions. The answer on logs now says the rolling 180-day copy must be stored within India even when the main logging service runs abroad.',
    added: ['Q. Can logs be kept with a service provider outside India? A. The logs for the rolling 180-day period must be maintained within Indian jurisdiction.'],
    triage: {
      summary: 'CERT-In updated its FAQs on the 2022 Directions. The new answer on logs confirms that the rolling 180-day copy must sit in India even when the main logging tool is abroad. That matches the library, but the requirement text should say it plainly because several clients send crash and analytics logs to the US.',
      relevance: 'high',
      relevanceReason: 'Nirvaya and Peridot send logs to systems outside India.',
      topics: ['Logs', 'Localisation'],
      jurisdictions: ['IN'],
      confidence: 0.8,
    },
    changes: [{ op: 'update_requirement', target: 'cert_in.d5', field: 'text', after: (b) => `${b} The FAQs (updated ${fmtDay(ago(1))}) confirm this applies even when the main logging service is outside India — keep an Indian copy.`, rationale: 'Removes doubt for clients that use foreign logging tools.', affects: ['retention', 'flows'], jurisdictions: ['IN'] }],
  },
  {
    key: 'rbi_dl_update',
    sourceKey: 'rbi',
    title: 'RBI updates its Digital Lending Directions (data storage and deletion)',
    publishedAt: ago(0, 6),
    excerpt: 'Amended Directions on digital lending: borrower data collected through lending apps must be stored in India and deleted when the loan relationship ends, unless a law requires otherwise.',
    added: ['Regulated entities shall ensure that data collected through digital lending apps is stored only on servers located in India.', 'Data shall be deleted once the purpose is served, with the borrower informed.'],
    triage: {
      summary: 'The RBI amended its Digital Lending Directions: borrower data from lending apps must stay on servers in India and be deleted when the purpose ends. Relevant for lenders such as Peridot Credit; the library text for RBI digital lending should mention the deletion duty.',
      relevance: 'high',
      relevanceReason: 'Peridot Credit is a digital lender regulated by the RBI.',
      topics: ['Lending', 'Localisation', 'Retention'],
      jurisdictions: ['IN'],
      confidence: 0.77,
    },
    changes: [{ op: 'update_requirement', target: 'rbi.digital_lending', field: 'text', after: (b) => `${b} Delete borrower data once the purpose is served and tell the borrower (amended Directions).`, rationale: 'Adds the deletion duty from the amendment.', affects: ['retention'], jurisdictions: ['IN'] }],
  },
]

function materialise(ctx: Ctx, fx: Fixture) {
  return fx.changes.map((c, i) => {
    const before = beforeValue(ctx, c.op, c.target, c.field)
    const after = typeof c.after === 'function' ? c.after(before) : c.after
    return { id: `${fx.key}_${i + 1}`, op: c.op, target: c.target, field: c.field, label: targetLabel(ctx, c.op, c.target), before, after, rationale: c.rationale, affects: c.affects, jurisdictions: c.jurisdictions, status: 'proposed', edited: false, note: '', reviewedBy: null, reviewedAt: null, origin: 'ai' }
  })
}

function sourceOf(ctx: Ctx, key: string) {
  return (ctx.catalog.regulatorySources || []).find((s: any) => s.key === key) || { key, name: key, url: '', jurisdiction: '' }
}

function newItem(ctx: Ctx, fx: Fixture, detectedAt: string) {
  const src = sourceOf(ctx, fx.sourceKey)
  return { key: fx.key, sourceKey: fx.sourceKey, sourceName: src.name, jurisdiction: src.jurisdiction, url: src.url, title: fx.title, publishedAt: fx.publishedAt, detectedAt, excerpt: fx.excerpt, diff: { added: fx.added, removed: fx.removed || [] }, contentHash: ctx.hash(fx.excerpt + fx.added.join('|')).slice(0, 16), status: 'new', triage: null, changes: [], releaseId: null, releaseVersion: null }
}

// ------------------------------------------------------------------ releases and per-client impact
function cmpVersion(a: string, b: string) {
  const pa = String(a || '').split('.').map(Number)
  const pb = String(b || '').split('.').map(Number)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0)
    if (d) return d
  }
  return 0
}
function latestRelease(): Rec<any> | null {
  return store.list<any>(T.release, null)[0] || null
}
function nextVersion(ctx: Ctx) {
  const last = latestRelease()?.data?.version || ctx.catalog.version || '2026.10'
  const now = new Date()
  const month = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}`
  const [y, m, n] = String(last).split('.')
  if (`${y}.${m}` === month) return `${month}.${(Number(n) || 0) + 1}`
  return `${month}.1`
}

function orgJurisdictions(org: Rec<any>): string[] {
  const fw: string[] = org.data.frameworks || []
  const out = new Set<string>()
  if (org.data.region === 'in' || org.data.country === 'IN') out.add('IN')
  if (org.data.region === 'eu') out.add('EU')
  for (const f of fw) {
    if (['dpdp', 'cert_in', 'rbi', 'spdi'].includes(f)) out.add('IN')
    if (['gdpr', 'eu_ai_act'].includes(f)) out.add('EU')
    if (f === 'uk_gdpr') out.add('UK')
  }
  return [...out]
}

const AREAS: Record<string, { label: string; title: string; path: string }> = {
  consent: { label: 'consent setup', title: 'Your consent setup', path: 'consent' },
  notices: { label: 'notice', title: 'Your privacy notice', path: 'notices' },
  flows: { label: 'transfer register', title: 'Your transfer register', path: 'flows' },
  dpia: { label: 'DPIAs', title: 'Your DPIAs', path: 'dpia' },
  retention: { label: 'retention rules', title: 'Your retention rules', path: 'retention' },
  incidents: { label: 'breach procedure', title: 'Your breach procedure', path: 'incidents' },
  governance: { label: 'programme timeline', title: 'Your programme timeline', path: 'governance' },
}

function areaDetail(org: Rec<any>, area: string, changes: any[]): string {
  const O = org.id
  const refs = changes.filter((c) => c.op === 'update_requirement').map((c) => c.label.split(' — ')[0])
  const changed = refs.length ? ` Changed: ${listJoin(refs)}.` : ''
  if (area === 'consent') {
    const purposes = store.count('consent.purpose', O)
    const banner = store.list<any>('consent.banner', O)[0]
    const acts = store.count('activity', O, (a: any) => a.lawfulBasisDpdp === 'consent' || a.lawfulBasisGdpr === 'consent')
    const what = [purposes ? plural(purposes, 'consent purpose') : '', acts ? plural(acts, 'activity that relies', 'activities that rely') + ' on consent' : '', banner ? 'the website banner' : ''].filter(Boolean)
    return `${what.length ? `${listJoin(what)} — make` : 'Make'} sure consents and withdrawals can also arrive through a registered Consent Manager, and keep the Consent Manager's reference with each receipt.${changed}`
  }
  if (area === 'notices') {
    const docs = store.list<any>('document', O, (d: any) => d.kind === 'notice' && d.status === 'published')
    const names = [...new Set(docs.map((d) => `"${String(d.data.title).replace(/ \(.*\)$/, '')}" v${d.data.version}`))]
    return `${names.length ? `${listJoin(names)} should` : 'Your notice should'} tell people they can give and withdraw consent through a registered Consent Manager.${changed}`
  }
  if (area === 'flows') {
    const flows = store.count('flow', O, (f: any) => f.sourceCountry !== f.destCountry)
    return `${plural(flows, 'cross-border flow')} in the register — re-check the mechanism for the countries named in this release.${changed}`
  }
  if (area === 'dpia') return `${plural(store.count('dpia.assessment', O), 'DPIA screening')} on file — map full DPIAs to the updated layout.${changed}`
  if (area === 'retention') return `${plural(store.count('retention.rule', O), 'retention rule')} — check the rules for logs and closed accounts.${changed}`
  return `Review the timeline and update the roadmap where needed.${changed}`
}

function impactFor(org: Rec<any>, release: Rec<any>) {
  const jur = orgJurisdictions(org)
  const changes = (release.data.changes || []).filter((c: any) => (c.jurisdictions || []).some((j: string) => jur.includes(j)))
  if (!changes.length) return null
  const reqCount = changes.filter((c: any) => c.op === 'update_requirement').length
  const areas = [...new Set(changes.flatMap((c: any) => c.affects || []))].filter((a) => AREAS[a as string]) as string[]
  const items = areas.map((a) => {
    const cs = changes.filter((c: any) => (c.affects || []).includes(a))
    return { area: a, title: AREAS[a].title, detail: areaDetail(org, a, cs), href: `/o/${org.id}/${AREAS[a].path}`, changeIds: cs.map((c: any) => c.id), taskId: null }
  })
  const parts = [reqCount ? `${plural(reqCount, 'requirement')} changed` : `${plural(changes.length, 'library item')} changed`]
  if (areas.length) parts.push(`your ${listJoin(areas.map((a) => AREAS[a].label))} ${areas.length === 1 ? 'is' : 'are'} affected`)
  return {
    releaseId: release.id,
    version: release.data.version,
    releaseTitle: release.data.title,
    releaseNotes: release.data.notes,
    publishedAt: release.data.publishedAt,
    summary: parts.join('; '),
    changes,
    items,
    status: 'new',
    tasksCreated: false,
    reviewedBy: null,
    reviewedAt: null,
    adoptedBy: null,
    adoptedAt: null,
  }
}

function changelog(items: Rec<any>[]) {
  return items
    .map((it) => {
      const acc = (it.data.changes || []).filter((c: any) => c.status === 'accepted')
      return `### ${it.data.title}\n${it.data.triage?.summary ? `${it.data.triage.summary}\n` : ''}\n${acc.map((c: any) => `- **${c.label}**${c.edited ? ' (edited by the content editor)' : ''}: ${c.rationale}`).join('\n')}`
    })
    .join('\n\n')
}

function publishRelease(ctx: Ctx, opts: { by: string; title?: string; notes?: string; at?: string; quiet?: boolean; onlyOrgId?: string }) {
  const ready = store.list<any>(T.item, null, (d: any) => d.status === 'approved' && !d.releaseId)
  if (!ready.length) throw new ApiError(400, 'Nothing approved yet — accept at least one change first')
  const version = nextVersion(ctx)
  const at = opts.at || iso(Date.now())
  const changes = ready.flatMap((it) => (it.data.changes || []).filter((c: any) => c.status === 'accepted').map((c: any) => ({ ...c, itemId: it.id, itemTitle: it.data.title })))
  const release = store.create(T.release, null, { version, title: opts.title || `Law library ${version}`, notes: opts.notes || changelog(ready), publishedAt: at, publishedBy: opts.by, itemIds: ready.map((i) => i.id), changes, status: 'published' }, { at, actor: opts.by, silent: true })
  for (const it of ready) store.update(it.id, { status: 'released', releaseId: release.id, releaseVersion: version }, { actor: opts.by, silent: true })
  let orgs = 0
  for (const org of store.list<any>('org', null)) {
    if (opts.onlyOrgId && org.id !== opts.onlyOrgId) continue
    const imp = impactFor(org, release)
    if (!imp) continue
    const impRec = store.create(T.impact, org.id, imp, { at, actor: opts.by, silent: true })
    if (!opts.quiet) store.create('audit', org.id, { action: 'create', recType: T.impact, recId: impRec.id, actor: opts.by, summary: `Secomp Advisory published law library ${version}: ${imp.summary}` }, { silent: true })
    orgs++
    if (!opts.quiet) {
      const m = store.find<any>('membership', org.id, { role: 'privacy_manager' })
      const u = m ? store.get<any>(m.data.userId) : null
      if (u) makeCtx({ org, actor: opts.by }).mail(u.data.email, `${org.data.name}: law library ${version} — ${imp.summary}`, `Hi ${String(u.data.name).split(' ')[0]},\n\nSecomp Advisory published **law library ${version}**. For ${org.data.name}: ${imp.summary}.\n\n[See what changed and adopt the new version](/o/${org.id}/law-updates)\n\nSecomp Advisory`, { kind: 'regwatch.release', link: `/o/${org.id}/law-updates` })
    }
  }
  return { release, orgs }
}

// ------------------------------------------------------------------ firm-level raw API
/** Readable activity-log entry; record writes in this module are silent. */
function log(ctx: Ctx, orgId: string | null, action: string, recId: string, summary: string) {
  store.create('audit', orgId, { action, recType: store.get(recId)?.type || 'regwatch', recId, actor: ctx.actor, summary }, { silent: true })
}

function jsonRes(data: any, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })
}

async function firmRoute(req: Request, fn: (ctx: Ctx, body: any, url: URL) => any) {
  try {
    const user = currentUser(req)
    if (!user) return jsonRes({ error: 'Please sign in' }, 401)
    if (!user.data.firmRole) return jsonRes({ error: 'Only Secomp Advisory staff can use the law-update desk' }, 403)
    let body: any = {}
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      try {
        const t = await req.text()
        body = t ? JSON.parse(t) : {}
      } catch {
        body = {}
      }
    }
    const ctx = makeCtx({ user, role: user.data.firmRole === 'admin' ? 'firm_admin' : 'consultant' })
    const result = await actorScope.run({ actor: user.data.name }, () => fn(ctx, body, new URL(req.url)))
    return jsonRes(result ?? { ok: true })
  } catch (e: any) {
    const status = typeof e?.status === 'number' && e.status >= 400 ? e.status : 500
    if (status === 500) console.error('[regwatch]', e)
    return jsonRes({ error: e?.message || 'Something went wrong' }, status)
  }
}

function requireEditor(ctx: Ctx) {
  if (ctx.user?.firmRole !== 'admin') throw new ApiError(403, 'Only the content editor (the firm admin) can approve law-library changes. Nothing reaches clients unreviewed.')
}

function getItem(id: string) {
  const it = store.get<any>(id)
  if (!it || it.type !== T.item) throw new ApiError(404, 'Change not found')
  return it
}

function deskState(ctx: Ctx) {
  const items = store.list<any>(T.item, null).sort((a, b) => String(b.data.detectedAt).localeCompare(String(a.data.detectedAt)))
  const states = store.list<any>(T.source, null)
  const sources = (ctx.catalog.regulatorySources || []).map((s: any) => {
    const st = states.find((x) => x.data.key === s.key)
    return { ...s, lastCheckedAt: st?.data?.lastCheckedAt || null, lastChangeAt: st?.data?.lastChangeAt || null, items: items.filter((i) => i.data.sourceKey === s.key).length }
  })
  const releases = store.list<any>(T.release, null)
  const editor = store.list<any>('user', null, (u: any) => u.firmRole === 'admin')[0]
  const orgs = store.list<any>('org', null).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map((o) => {
    const imp = store.list<any>(T.impact, o.id)[0]
    return { id: o.id, name: o.data.name, catalogVersion: o.data.catalogVersion || ctx.catalog.version, impact: imp ? { version: imp.data.version, status: imp.data.status, summary: imp.data.summary } : null }
  })
  return {
    sources,
    items,
    releases,
    baseVersion: ctx.catalog.version,
    latestVersion: releases[0]?.data?.version || ctx.catalog.version,
    nextVersion: nextVersion(ctx),
    readyToRelease: items.filter((i) => i.data.status === 'approved' && !i.data.releaseId).length,
    canApprove: ctx.user?.firmRole === 'admin',
    editorName: editor?.data?.name || 'the firm admin',
    orgs,
  }
}

const DESK: Record<string, (ctx: Ctx, body: any) => any> = {
  async check(ctx, body) {
    const now = iso(Date.now())
    const keys = body?.sourceKey ? [String(body.sourceKey)] : (ctx.catalog.regulatorySources || []).map((s: any) => s.key)
    const existing = new Set(store.list<any>(T.item, null).map((i) => i.data.key))
    const fx = POOL.find((p) => !existing.has(p.key) && keys.includes(p.sourceKey)) || (!body?.sourceKey ? POOL.find((p) => !existing.has(p.key)) : null)
    for (const k of keys) {
      const st = store.find<any>(T.source, null, { key: k } as any)
      const patch: any = { lastCheckedAt: now }
      if (fx && fx.sourceKey === k) patch.lastChangeAt = now
      if (st) store.update(st.id, patch, { silent: true })
      else store.create(T.source, null, { key: k, ...patch }, { silent: true })
    }
    let found: any = null
    if (fx) {
      found = store.create(T.item, null, newItem(ctx, fx, now), { silent: true })
      log(ctx, null, 'create', found.id, `Source check found a change on ${found.data.sourceName}: "${fx.title}"`)
    }
    return { checked: keys.length, found: found ? [found.data.title] : [], item: found }
  },
  async triage(ctx, body) {
    const it = getItem(body?.itemId)
    const fx = [...FIXTURES, ...POOL].find((f) => f.key === it.data.key)
    const fallbackTriage = () => fx?.triage || { summary: `${it.data.title}: ${it.data.excerpt}`, relevance: 'medium', relevanceReason: 'Needs a lawyer to judge.', topics: [], jurisdictions: [it.data.jurisdiction], confidence: 0.5 }
    let triage: any = await ctx.ai.json({ task: 'regwatch.triageItem', system: 'Summarise a regulatory change for privacy consultants in plain words. Return JSON {summary, relevance (high|medium|low), relevanceReason, topics[], jurisdictions[], confidence}.', prompt: `${it.data.title}\n\n${it.data.excerpt}\n\nAdded text:\n${(it.data.diff?.added || []).join('\n')}`, fallback: fallbackTriage })
    if (!triage || typeof triage.summary !== 'string') triage = fallbackTriage()
    let changes: any = await ctx.ai.json({ task: 'regwatch.proposeChanges', prompt: `Propose law-library edits for: ${it.data.title}`, fallback: () => (fx ? materialise(ctx, fx) : []) })
    if (!Array.isArray(changes) || changes.some((c: any) => !c || !c.id || !c.label)) changes = fx ? materialise(ctx, fx) : []
    log(ctx, null, 'update', it.id, `Triaged "${it.data.title}" with AI — ${triage.relevance} relevance, ${plural(changes.length, 'proposed change')}`)
    return store.update(it.id, { status: 'triaged', triage: { ...triage, at: iso(Date.now()), by: ctx.actor, origin: 'ai' }, changes }, { silent: true })
  },
  async review(ctx, body) {
    requireEditor(ctx)
    const it = getItem(body?.itemId)
    const decision = body?.decision
    if (!['accept', 'reject', 'reset'].includes(decision)) throw new ApiError(400, 'Choose accept or reject')
    let hit = false
    const changes = (it.data.changes || []).map((c: any) => {
      if (body?.changeId && c.id !== body.changeId) return c
      if (!body?.changeId && c.status !== 'proposed') return c
      hit = true
      if (decision === 'reset') return { ...c, status: 'proposed', reviewedBy: null, reviewedAt: null }
      const after = typeof body?.after === 'string' && body.after.trim() && body.after !== c.after ? body.after : c.after
      return { ...c, after, edited: c.edited || after !== c.after, status: decision === 'accept' ? 'accepted' : 'rejected', note: typeof body?.note === 'string' ? body.note : c.note, reviewedBy: ctx.actor, reviewedAt: iso(Date.now()) }
    })
    if (!hit) throw new ApiError(404, 'Nothing to review')
    const open = changes.filter((c: any) => c.status === 'proposed').length
    const accepted = changes.filter((c: any) => c.status === 'accepted').length
    const status = open ? 'in_review' : accepted ? 'approved' : 'rejected'
    const acted = changes.filter((c: any, i: number) => c.status !== (it.data.changes || [])[i]?.status)
    log(ctx, null, decision === 'accept' ? 'approve' : 'update', it.id, `${decision === 'accept' ? 'Accepted' : decision === 'reject' ? 'Rejected' : 'Reopened'} ${acted.length === 1 ? `"${acted[0].label}"` : plural(acted.length, 'change')} for "${it.data.title}"${acted.some((c: any) => c.edited) && decision === 'accept' ? ' (with edits)' : ''}`)
    return store.update(it.id, { changes, status, reviewedBy: open ? it.data.reviewedBy || null : ctx.actor, reviewedAt: open ? it.data.reviewedAt || null : iso(Date.now()) }, { silent: true })
  },
  async ignore(ctx, body) {
    const it = getItem(body?.itemId)
    log(ctx, null, 'update', it.id, body?.undo ? `Moved "${it.data.title}" back to the inbox` : `Marked "${it.data.title}" as not relevant`)
    return store.update(it.id, { status: body?.undo ? (it.data.triage ? 'triaged' : 'new') : 'ignored', ignoredBy: body?.undo ? null : ctx.actor, ignoreReason: body?.reason || '' }, { silent: true })
  },
  async publish(ctx, body) {
    requireEditor(ctx)
    const { release, orgs } = publishRelease(ctx, { by: ctx.actor, title: body?.title, notes: body?.notes, quiet: false })
    log(ctx, null, 'publish', release.id, `Published law library ${release.data.version} (${plural(release.data.changes.length, 'change')}) — ${plural(orgs, 'client')} told what it means for them`)
    return { release, orgs }
  },
}

// ------------------------------------------------------------------ the module
export default defineServerModule({
  id: 'regwatch',

  rawRoutes: {
    '/api/firm/regwatch': (req) => firmRoute(req, (ctx) => deskState(ctx)),
    '/api/firm/regwatch/:action': (req, params) =>
      firmRoute(req, (ctx, body) => {
        const fn = DESK[params.action]
        if (!fn) throw new ApiError(404, `Unknown law-desk action "${params.action}"`)
        if (req.method !== 'POST') throw new ApiError(405, 'Use POST')
        return fn(ctx, body)
      }),
  },

  actions: {
    async createTasks(ctx, body) {
      const O = ctx.org!.id
      const imp = ctx.store.get<any>(String(body?.impactId))
      if (!imp || imp.orgId !== O) throw new ApiError(404, 'Law update not found')
      const pm = ctx.store.find<any>('membership', O, { role: 'privacy_manager' })
      const items = (imp.data.items || []).map((it: any) => {
        if (it.taskId && ctx.store.get(it.taskId)) return it
        const t = ctx.task({ title: `Law update ${imp.data.version}: review ${it.title.replace(/^Your /, 'your ')}`, detail: `${it.detail}\n\nOpen: ${it.href}`, module: it.area, refType: 'regwatch.impact', refId: imp.id, priority: 'normal', assigneeUserId: pm?.data?.userId, dueAt: ahead(14) })
        return { ...it, taskId: t.id }
      })
      log(ctx, O, 'update', imp.id, `Created ${plural(items.length, 'task')} for law update ${imp.data.version} (${items.map((i: any) => i.title.replace(/^Your /, '')).join(', ')})`)
      return ctx.store.update(imp.id, { items, tasksCreated: true, status: imp.data.status === 'new' ? 'reviewed' : imp.data.status, reviewedBy: imp.data.reviewedBy || ctx.actor, reviewedAt: imp.data.reviewedAt || iso(Date.now()) }, { silent: true })
    },
    async markReviewed(ctx, body) {
      const imp = ctx.store.get<any>(String(body?.impactId))
      if (!imp || imp.orgId !== ctx.org!.id) throw new ApiError(404, 'Law update not found')
      log(ctx, ctx.org!.id, 'update', imp.id, `Reviewed law update ${imp.data.version}: ${imp.data.summary}`)
      return ctx.store.update(imp.id, { status: imp.data.status === 'adopted' ? 'adopted' : 'reviewed', reviewedBy: ctx.actor, reviewedAt: iso(Date.now()) }, { silent: true })
    },
    async adopt(ctx, body) {
      const O = ctx.org!.id
      const imp = ctx.store.get<any>(String(body?.impactId))
      if (!imp || imp.orgId !== O) throw new ApiError(404, 'Law update not found')
      const current = ctx.org!.data.catalogVersion || ctx.catalog.version
      if (cmpVersion(imp.data.version, current) > 0) ctx.store.update(O, { catalogVersion: imp.data.version }, { silent: true })
      log(ctx, O, 'approve', imp.id, `Adopted law library ${imp.data.version} (was ${current})`)
      const now = iso(Date.now())
      // Adopting a version also adopts every earlier release that was still waiting.
      for (const other of ctx.store.list<any>(T.impact, O, (d: any) => d.status !== 'adopted'))
        if (other.id !== imp.id && cmpVersion(other.data.version, imp.data.version) < 0) ctx.store.update(other.id, { status: 'adopted', adoptedBy: ctx.actor, adoptedAt: now, reviewedBy: other.data.reviewedBy || ctx.actor, reviewedAt: other.data.reviewedAt || now, adoptedWith: imp.data.version }, { silent: true })
      return ctx.store.update(imp.id, { status: 'adopted', adoptedBy: ctx.actor, adoptedAt: now, reviewedBy: imp.data.reviewedBy || ctx.actor, reviewedAt: imp.data.reviewedAt || now }, { silent: true })
    },
  },

  gates(ctx) {
    const O = ctx.org!.id
    const imps = ctx.store.list<any>(T.impact, O)
    const waiting = imps.filter((i) => i.data.status === 'new')
    const version = ctx.org!.data.catalogVersion || ctx.catalog.version
    return [
      {
        phase: 5,
        label: 'Law library up to date (latest release reviewed or adopted)',
        ok: !waiting.length,
        detail: waiting.length ? `Release ${waiting.map((w) => w.data.version).join(', ')} not reviewed yet: ${waiting[0].data.summary}` : `Using law library ${version}`,
        href: `/o/${O}/law-updates`,
      },
    ]
  },

  workItems(ctx) {
    const O = ctx.org!.id
    return ctx.store
      .list<any>(T.impact, O, (d: any) => d.status !== 'adopted')
      .map((i) => ({ title: `Law update ${i.data.version}: ${i.data.summary}`, severity: (i.data.status === 'new' ? 'medium' : 'low') as 'medium' | 'low', href: `/o/${O}/law-updates`, module: 'regwatch' }))
  },

  metrics(ctx) {
    const O = ctx.org!.id
    const imps = ctx.store.list<any>(T.impact, O)
    if (!imps.length) return []
    return [{ key: 'law_updates_waiting', label: 'Law updates not adopted', value: imps.filter((i) => i.data.status !== 'adopted').length, good: 'down' }]
  },

  seed(ctx) {
    const O = ctx.org!.id
    // Firm-level desk data — created once, while seeding the first client.
    if (!store.count(T.item, null)) {
      const firstCrawl = 20
      for (const s of ctx.catalog.regulatorySources || []) store.create(T.source, null, { key: s.key, firstCheckedAt: ago(firstCrawl), lastCheckedAt: ago(0, 2 + (s.key.length % 5)), lastChangeAt: null }, { at: ago(firstCrawl), silent: true })
      const detected: Record<string, number> = { dpb_cm_interop: 12, dpdp_rod_2026: 16, eu_adequacy_brazil: firstCrawl, edpb_dpia_template: firstCrawl, uk_information_commission: firstCrawl }
      const made: Record<string, Rec<any>> = {}
      for (const fx of FIXTURES) {
        const at = ago(detected[fx.key] ?? 5, 1)
        made[fx.key] = store.create(T.item, null, { ...newItem(ctx, fx, at), backfill: (detected[fx.key] ?? 0) === firstCrawl }, { at, silent: true })
        const st = store.find<any>(T.source, null, { key: fx.sourceKey } as any)
        if (st) store.update(st.id, { lastChangeAt: at }, { silent: true })
      }
      // Two triaged items waiting for the content editor.
      for (const [key, days] of [['dpdp_rod_2026', 15], ['eu_adequacy_brazil', 3]] as const) {
        const fx = FIXTURES.find((f) => f.key === key)!
        store.update(made[key].id, { status: 'triaged', triage: { ...fx.triage, at: ago(days, 2), by: 'Anil Kumar', origin: 'ai' }, changes: materialise(ctx, fx) }, { silent: true })
      }
      // The Consent Manager standard: triaged, reviewed (one change edited), approved and released as 2026.10.1.
      const cm = FIXTURES[0]
      const changes = materialise(ctx, cm).map((c, i) => ({ ...c, status: 'accepted', reviewedBy: 'Midhun', reviewedAt: ago(7, 3), edited: i === 1, after: i === 1 ? `${c.before} Consents and withdrawals that arrive through a registered Consent Manager count exactly like direct ones — honour a withdrawal within the same time as an in-app one.` : c.after, note: i === 1 ? 'Tightened: withdrawal timing.' : '' }))
      store.update(made.dpb_cm_interop.id, { status: 'approved', triage: { ...cm.triage, at: ago(11, 5), by: 'Anil Kumar', origin: 'ai' }, changes, reviewedBy: 'Midhun', reviewedAt: ago(7, 3) }, { silent: true })
      publishRelease(ctx, { by: 'Midhun', title: 'Law library 2026.10.1 — Consent Managers', at: ago(6, 2), quiet: true, onlyOrgId: O })
      const rel = latestRelease()
      if (rel) store.create('audit', null, { action: 'publish', recType: T.release, recId: rel.id, actor: 'Midhun', summary: `Published law library ${rel.data.version}` }, { at: ago(6, 2), silent: true })
    }
    // Per client: the impact of the latest release (computed now, when this client's own records exist).
    let imp = store.list<any>(T.impact, O)[0]
    const rel = latestRelease()
    if (!imp && rel) {
      const d = impactFor(ctx.org!, rel)
      if (d) imp = store.create(T.impact, O, d, { at: rel.data.publishedAt, silent: true })
    }
    if (imp) store.create('audit', O, { action: 'create', recType: T.impact, recId: imp.id, actor: 'Midhun', summary: `Secomp Advisory published law library ${imp.data.version}: ${imp.data.summary}` }, { at: imp.data.publishedAt, silent: true })
    if (imp && O === 'org_kaveri') {
      const pm = store.find<any>('membership', O, { role: 'privacy_manager' })
      const items = (imp.data.items || []).map((it: any) => {
        const t = store.create('task', O, { title: `Law update ${imp!.data.version}: review ${it.title.replace(/^Your /, 'your ')}`, detail: it.detail, module: it.area, refType: 'regwatch.impact', refId: imp!.id, priority: 'normal', assigneeUserId: pm?.data?.userId, dueAt: ahead(9), status: it.area === 'notices' ? 'done' : 'open' }, { at: ago(4), silent: true })
        return { ...it, taskId: t.id }
      })
      store.update(imp.id, { items, tasksCreated: true, status: 'adopted', reviewedBy: ctx.actor, reviewedAt: ago(4), adoptedBy: ctx.actor, adoptedAt: ago(3) }, { silent: true })
      store.update(O, { catalogVersion: imp.data.version }, { silent: true })
      store.create('audit', O, { action: 'update', recType: T.impact, recId: imp.id, actor: ctx.actor, summary: `Created ${plural(items.length, 'task')} for law update ${imp.data.version}` }, { at: ago(4), silent: true })
      store.create('audit', O, { action: 'approve', recType: T.impact, recId: imp.id, actor: ctx.actor, summary: `Adopted law library ${imp.data.version} (was 2026.10)` }, { at: ago(3), silent: true })
    }
  },
})
