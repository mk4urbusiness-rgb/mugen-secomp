// Contract rules — plain functions shared by the server module (server/modules/contracts.ts)
// and the web pages: the clause playbook check, the demo AI clause review, SCC module selection
// and the SCC / intra-group document builders. No imports on purpose.

type R = { id: string; data: any; orgId?: string | null; createdAt?: string; updatedAt?: string }

export const KIND_LABEL: Record<string, string> = {
  msa: 'MSA',
  dpa: 'DPA',
  scc: 'SCCs',
  idta: 'IDTA',
  uk_addendum: 'UK Addendum',
  intra_group: 'Intra-group',
  other: 'Other',
}

export const KIND_LONG: Record<string, string> = {
  msa: 'Master services agreement',
  dpa: 'Data processing agreement',
  scc: 'EU standard contractual clauses',
  idta: 'UK international data transfer agreement',
  uk_addendum: 'UK Addendum to the EU SCCs',
  intra_group: 'Intra-group data transfer agreement',
  other: 'Other agreement',
}

export const STATUS_INFO: Record<string, { label: string; tone: string }> = {
  draft: { label: 'Draft', tone: 'neutral' },
  in_review: { label: 'In review', tone: 'ai' },
  negotiating: { label: 'Negotiating', tone: 'warning' },
  sent_for_signature: { label: 'Out for signature', tone: 'info' },
  signed: { label: 'Signed', tone: 'success' },
  expired: { label: 'Expired', tone: 'danger' },
  terminated: { label: 'Terminated', tone: 'neutral' },
}

const DAY = 86400000

function daysUntil(iso: string | null | undefined, now = Date.now()): number | null {
  if (!iso) return null
  return Math.ceil((new Date(iso).getTime() - now) / DAY)
}

/** Renewal warning: the notice date is the expiry date minus the notice period. */
export function renewalInfo(c: any, now = Date.now()): { level: 'none' | 'ok' | 'soon' | 'due' | 'expired'; text: string; noticeDate: string | null; daysToExpiry: number | null } {
  if (!c?.expiryDate) return { level: 'none', text: 'No end date', noticeDate: null, daysToExpiry: null }
  if (c.status === 'terminated') return { level: 'none', text: 'Terminated', noticeDate: null, daysToExpiry: null }
  const exp = daysUntil(c.expiryDate, now) as number
  const noticeDays = Number(c.renewalNoticeDays) || 30
  const noticeDate = new Date(new Date(c.expiryDate).getTime() - noticeDays * DAY).toISOString()
  if (exp < 0) return { level: 'expired', text: `Expired ${-exp} day${exp === -1 ? '' : 's'} ago`, noticeDate, daysToExpiry: exp }
  const toNotice = exp - noticeDays
  if (toNotice < 0) return { level: 'due', text: `Notice period running — ends in ${exp} day${exp === 1 ? '' : 's'}`, noticeDate, daysToExpiry: exp }
  if (toNotice <= 30) return { level: 'soon', text: `Renewal notice due in ${toNotice} day${toNotice === 1 ? '' : 's'}`, noticeDate, daysToExpiry: exp }
  return { level: 'ok', text: `Runs ${exp} more days`, noticeDate, daysToExpiry: exp }
}

// ------------------------------------------------------------------ playbook check (rules)
export function normalizeText(t: string): string {
  return String(t || '')
    .toLowerCase()
    .replace(/[‐-―]/g, '-')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, ' ')
}

export interface PlaybookResult {
  key: string
  title: string
  ref: string
  requirement: string
  present: boolean
  matched: string[]
  fallback: string
}

export function playbookCheck(text: string, clauses: any[]): { results: PlaybookResult[]; present: number; missing: number } {
  const t = normalizeText(text)
  const results = (clauses || []).map((c: any) => {
    const matched = (c.signals || []).filter((s: string) => t.includes(normalizeText(s)))
    return { key: c.key, title: c.title, ref: c.ref, requirement: c.requirement, present: matched.length > 0, matched, fallback: c.fallback }
  })
  return { results, present: results.filter((r) => r.present).length, missing: results.filter((r) => !r.present).length }
}

// ------------------------------------------------------------------ clause review (the demo AI draft)
export interface ClauseReview {
  key: string
  title: string
  ref: string
  verdict: 'present' | 'weak' | 'missing'
  quote: string
  comment: string
  redline: string
}

/** Paragraphs when the text has them (a pasted contract), otherwise sentences. */
function chunks(text: string): string[] {
  const paras = String(text || '')
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean)
  if (paras.length >= 3) return paras
  return String(text || '')
    .split(/(?<=[.;])\s+(?=[A-Z(])/)
    .map((s) => s.trim())
    .filter(Boolean)
}

function quoteFor(text: string, signals: string[]): string {
  const ss = chunks(text)
  for (const sig of signals) {
    const hit = ss.find((s) => normalizeText(s).includes(normalizeText(sig)))
    if (hit) return hit.length > 240 ? hit.slice(0, 237) + '…' : hit
  }
  return ''
}

/** Weak-clause checks: a clause can be present but still not good enough. */
function weakness(key: string, t: string, who: string, org: string): string | null {
  switch (key) {
    case 'breach_notice':
      if (/72 hours|seventy-two/.test(t) && !/(24|48) hours/.test(t))
        return `${who} promises notice within 72 hours. That leaves ${org} no time to meet its own 72-hour GDPR deadline (Art. 33) and the DPDP duty to tell the Board without delay. Ask for 24 hours.`
      if (!/hours/.test(t)) return `The clause says "without undue delay" but gives no number of hours. Add a firm limit (24 hours) so ${org} can meet its own deadlines.`
      return null
    case 'liability':
      if (/(twelve|12)\W*(\(12\)\s*)?months/.test(t) && /fees/.test(t))
        return `Liability is capped at 12 months' fees with no separate cap for data protection breaches and no carve-out for fines caused by ${who}. That gives little real protection.`
      return null
    case 'audits':
      if (/not permitted|no on-site|will not be permitted|in lieu of/.test(t))
        return `Only audit reports are offered; on-site audits are excluded. Art. 28(3)(h) requires ${who} to allow and contribute to audits, including inspections.`
      return null
    case 'deletion_return':
      if (/(90|ninety) days/.test(t) && !/certif/.test(t)) return 'Deletion within 90 days and no written confirmation. Ask for 30 days and a deletion certificate.'
      return null
    case 'transfers':
      if (!/module (two|2)|module 2/.test(t) && /standard contractual clauses/.test(t)) return 'The SCCs are mentioned but the module is not named. Name Module 2 (controller to processor) and attach Annex I–III.'
      return null
    default:
      return null
  }
}

const MISSING_COMMENT: Record<string, (who: string, org: string) => string> = {
  sub_processors: (who) =>
    `There is no sub-processor clause. ${who} can bring in other companies without asking, with no list, no advance notice of changes and no right to object (Art. 28(2) and 28(4)).`,
  dpdp_contract: (who, org) => `Nothing covers Indian users' data under the DPDP Act. ${org} needs ${who} bound as its Data Processor with reasonable security safeguards (s.8(2), Rule 6).`,
  breach_notice: (who) => `No breach-notice clause. ${who} must tell you about a personal data breach fast enough for your own regulatory deadlines.`,
  instructions: (who) => `Nothing limits ${who} to your documented instructions (Art. 28(3)(a)).`,
  audits: (who) => `No audit or information rights over ${who} (Art. 28(3)(h)).`,
  deletion_return: (who) => `Nothing says what happens to the data when the contract ends (Art. 28(3)(g)).`,
}

export function reviewClauses(text: string, clauses: any[], who = 'The vendor', org = 'the company'): { items: ClauseReview[]; summary: string; counts: { present: number; weak: number; missing: number } } {
  const t = normalizeText(text)
  const items: ClauseReview[] = (clauses || []).map((c: any) => {
    const matched = (c.signals || []).filter((s: string) => t.includes(normalizeText(s)))
    if (!matched.length) {
      return {
        key: c.key,
        title: c.title,
        ref: c.ref,
        verdict: 'missing' as const,
        quote: '',
        comment: (MISSING_COMMENT[c.key] || (() => `No wording found for this requirement: ${c.requirement}`))(who, org),
        redline: c.fallback,
      }
    }
    const quote = quoteFor(text, matched)
    const weak = weakness(c.key, normalizeText(quote || t), who, org)
    if (weak) return { key: c.key, title: c.title, ref: c.ref, verdict: 'weak' as const, quote, comment: weak, redline: c.fallback }
    return { key: c.key, title: c.title, ref: c.ref, verdict: 'present' as const, quote, comment: 'Covered.', redline: '' }
  })
  const counts = {
    present: items.filter((i) => i.verdict === 'present').length,
    weak: items.filter((i) => i.verdict === 'weak').length,
    missing: items.filter((i) => i.verdict === 'missing').length,
  }
  const worst = items.find((i) => i.verdict === 'missing') || items.find((i) => i.verdict === 'weak')
  const summary =
    counts.missing + counts.weak === 0
      ? `All ${items.length} playbook clauses are covered. Nothing to change.`
      : `${counts.missing} clause${counts.missing === 1 ? '' : 's'} missing and ${counts.weak} weak out of ${items.length}. ${worst ? `Most important: ${worst.title.toLowerCase()} — ${worst.verdict === 'missing' ? 'not in the text' : 'needs tightening'}.` : ''}`
  return { items, summary, counts }
}

// ------------------------------------------------------------------ SCC module selection
export type Role = 'controller' | 'processor'

export function sccModuleFor(exporter: Role, importer: Role): '1' | '2' | '3' | '4' {
  if (exporter === 'controller') return importer === 'controller' ? '1' : '2'
  return importer === 'processor' ? '3' : '4'
}

export const MODULE_CODE: Record<string, string> = { '1': 'C2C', '2': 'C2P', '3': 'P2P', '4': 'P2C' }

const vendorRole = (v: R | undefined): Role => (v && (v.data?.role === 'processor' || v.data?.role === 'sub_processor') ? 'processor' : 'controller')

/** Default roles from the register: who exports, who imports, and why. */
export function defaultRoles(flow: R, activity: R | null, vendorsById: Record<string, R>): { exporter: Role; importer: Role; exporterWhy: string; importerWhy: string } {
  const f = flow.data || {}
  const orgRole: Role = activity?.data?.recordType === 'processor' ? 'processor' : 'controller'
  let exporter: Role
  let exporterWhy: string
  if (f.sourceType === 'vendor') {
    const v = vendorsById[f.sourceId]
    exporter = vendorRole(v)
    exporterWhy = `${v?.data?.name || f.sourceLabel} is a ${exporter} (vendor register).`
  } else {
    exporter = orgRole
    exporterWhy = `${activity ? `${activity.data.ref} ${activity.data.name}` : 'The activity'} is recorded with us as ${orgRole}.`
  }
  let importer: Role
  let importerWhy: string
  if (f.destType === 'vendor') {
    const v = vendorsById[f.destId]
    importer = vendorRole(v)
    importerWhy = `${v?.data?.name || f.destLabel} is a ${importer} (vendor register).`
  } else if (f.destType === 'entity') {
    if (exporter === 'processor' && f.sourceType === 'vendor') {
      importer = 'controller'
      importerWhy = 'The data comes back from our processor to us, the controller.'
    } else {
      importer = 'processor'
      importerWhy = `${f.destLabel || 'The group company'} works on the exporter's instructions (a service to the exporter).`
    }
  } else if (f.destType === 'system') {
    importer = orgRole
    importerWhy = `${f.destLabel || 'The receiving system'} is our own system, so we receive the data as ${orgRole}.`
  } else {
    importer = 'controller'
    importerWhy = `${f.destLabel || 'The recipient'} decides what to do with the data.`
  }
  return { exporter, importer, exporterWhy, importerWhy }
}

// ------------------------------------------------------------------ document builders
export interface Party {
  name: string
  address: string
  country: string
  contact: string
  role: Role
  activities?: string
}

export interface SccBuildInput {
  kind: 'scc' | 'idta' | 'uk_addendum'
  module: '1' | '2' | '3' | '4'
  moduleTitle: string
  exporter: Party
  importer: Party
  flow: R
  activity: R | null
  subjectLabels: string[]
  categoryLabels: string[]
  specialLabels: string[]
  measures: string[]
  subprocessors: Array<{ name: string; country: string; purpose: string }>
  euRep?: string
  supervisoryAuthority: string
  governingLaw: string
  date: string
}

const SA_BY_COUNTRY: Record<string, string> = {
  DE: 'The Hessian Commissioner for Data Protection and Freedom of Information (HBDI), Wiesbaden, Germany',
  IE: 'Data Protection Commission, Dublin, Ireland',
  FR: 'Commission nationale de l’informatique et des libertés (CNIL), France',
  ES: 'Agencia Española de Protección de Datos (AEPD), Spain',
  NL: 'Autoriteit Persoonsgegevens, the Netherlands',
  GB: "Information Commissioner's Office (ICO), United Kingdom",
}

export function supervisoryAuthorityFor(country: string | null | undefined, countryName: string): string {
  return (country && SA_BY_COUNTRY[country]) || `The data protection authority of ${countryName}`
}

const MODULE_CLAUSE_8: Record<string, string> = {
  '1': '8.1 Purpose limitation · 8.2 Transparency · 8.3 Accuracy and data minimisation · 8.4 Storage limitation · 8.5 Security of processing · 8.6 Sensitive data · 8.7 Onward transfers · 8.8 Processing under the authority of the importer · 8.9 Documentation and compliance',
  '2': '8.1 Instructions · 8.2 Purpose limitation · 8.3 Transparency · 8.4 Accuracy · 8.5 Duration of processing and erasure or return · 8.6 Security of processing · 8.7 Sensitive data · 8.8 Onward transfers · 8.9 Documentation and compliance',
  '3': '8.1 Instructions · 8.2 Purpose limitation · 8.3 Transparency · 8.4 Accuracy · 8.5 Duration of processing and erasure or return · 8.6 Security of processing · 8.7 Sensitive data · 8.8 Onward transfers · 8.9 Documentation and compliance',
  '4': '8.1 Instructions · 8.2 Security of processing · 8.3 Documentation and compliance',
}

function partyTable(p: Party, extra: Array<[string, string]> = []): string {
  const rows: Array<[string, string]> = [
    ['Name', p.name],
    ['Address', p.address || p.country],
    ['Contact person', p.contact || '—'],
    ...(p.activities ? ([['Activities relevant to the transfer', p.activities]] as Array<[string, string]>) : []),
    ['Role', p.role === 'controller' ? 'Controller' : 'Processor'],
    ...extra,
  ]
  return ['| Item | Details |', '|---|---|', ...rows.map(([k, v]) => `| ${k} | ${String(v).replace(/\|/g, '/')} |`)].join('\n')
}

export function buildSccMarkdown(i: SccBuildInput): string {
  const f = i.flow.data || {}
  const a = i.activity?.data || {}
  const head =
    i.kind === 'scc'
      ? `# Standard contractual clauses — ${i.moduleTitle}`
      : i.kind === 'idta'
        ? '# International data transfer agreement (UK IDTA)'
        : `# UK Addendum to the EU standard contractual clauses (${i.moduleTitle})`
  const intro =
    i.kind === 'scc'
      ? `The parties agree to the standard contractual clauses for the transfer of personal data to third countries adopted by Commission Implementing Decision (EU) 2021/914 of 4 June 2021, **${i.moduleTitle}**, which are incorporated into this agreement by reference. The options chosen and the annexes below complete them.`
      : i.kind === 'idta'
        ? 'The parties agree to the International Data Transfer Agreement issued by the UK Information Commissioner under s.119A of the Data Protection Act 2018 (version A1.0). Tables 1–4 are completed by the annexes below.'
        : `The parties agree to the International Data Transfer Addendum to the EU Commission Standard Contractual Clauses (version B1.0), issued under s.119A of the Data Protection Act 2018, which applies the EU SCCs (${i.moduleTitle}) to transfers from the UK.`
  const lines: string[] = []
  lines.push(head, '')
  lines.push(`**Transfer:** ${f.sourceLabel || '—'} → ${f.destLabel || '—'} · **Activity:** ${i.activity ? `${a.ref} ${a.name}` : '—'} · **Prepared:** ${i.date}`, '')
  lines.push('> Draft assembled by Secomp from the register of processing. A lawyer should check it before it is signed.', '')
  lines.push('## 1. Clauses and options', '', intro, '')
  lines.push('| Clause | Option chosen |', '|---|---|')
  lines.push('| Clause 7 — Docking clause | Included: other group companies may accede later |')
  if (i.module === '2' || i.module === '3') lines.push('| Clause 9(a) — Use of sub-processors | Option 2: general written authorisation; 30 days’ notice of changes, with a right to object |')
  lines.push('| Clause 11(a) — Redress | The optional independent dispute resolution body is not used |')
  lines.push(`| Clause 13 — Supervision | ${i.supervisoryAuthority} |`)
  lines.push(`| Clause 17 — Governing law | ${i.governingLaw} |`)
  lines.push(`| Clause 18(b) — Choice of forum | The courts of ${i.governingLaw.replace(/^The law of /, '')} |`)
  lines.push('', `**Data protection safeguards (Clause 8):** ${MODULE_CLAUSE_8[i.module]}.`, '')
  lines.push('## Annex I — Parties and description of the transfer', '')
  lines.push('### A. List of parties', '', '**Data exporter**', '', partyTable(i.exporter, i.euRep ? [['EU representative (Art. 27)', i.euRep]] : []), '')
  lines.push('**Data importer**', '', partyTable(i.importer), '')
  lines.push('### B. Description of the transfer', '')
  lines.push(`- **Categories of data subjects:** ${i.subjectLabels.join('; ') || '—'}`)
  lines.push(`- **Categories of personal data:** ${i.categoryLabels.join('; ') || '—'}`)
  lines.push(
    `- **Sensitive data:** ${i.specialLabels.length ? `${i.specialLabels.join('; ')}. Safeguards: strict purpose limitation, access only by named staff, and the measures in Annex II.` : 'None.'}`,
  )
  lines.push(`- **Frequency of the transfer:** ${humanFrequency(a.answers?.frequency)}`)
  lines.push(`- **Nature of the processing:** ${f.description || '—'}`)
  lines.push(`- **Purpose of the transfer and further processing:** ${a.purpose || '—'}`)
  lines.push(`- **Retention:** ${a.retentionPeriod || 'As set out in the register of processing'}`)
  lines.push(`- **Transfers to sub-processors:** ${i.subprocessors.length ? 'As listed in Annex III, for the same purposes and duration.' : 'None.'}`)
  lines.push('', '### C. Competent supervisory authority', '', i.supervisoryAuthority, '')
  lines.push('## Annex II — Technical and organisational measures', '')
  for (const m of i.measures) lines.push(`- ${m}`)
  lines.push('', '## Annex III — List of sub-processors', '')
  if (i.subprocessors.length) {
    lines.push('| Sub-processor | Country | What it does |', '|---|---|---|')
    for (const s of i.subprocessors) lines.push(`| ${s.name} | ${s.country} | ${s.purpose} |`)
  } else lines.push('The importer does not use sub-processors for this transfer.')
  lines.push('', '## Signatures', '', `**For the data exporter:** ${i.exporter.name} — name, title, date`, '', `**For the data importer:** ${i.importer.name} — name, title, date`)
  return lines.join('\n')
}

function humanFrequency(f: string | undefined): string {
  if (!f) return 'Continuous'
  const m: Record<string, string> = { continuous: 'Continuous', daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly', one_off: 'One-off', ad_hoc: 'Occasional, when needed' }
  return m[f] || f.replace(/_/g, ' ')
}

export interface IntraGroupInput {
  orgName: string
  entities: Array<{ id: string; name: string; country: string; countryName: string; kind: string; city?: string }>
  transfers: Array<{ from: string; to: string; fromCountry: string; toCountry: string; activity: string; categories: string; purpose: string; mechanism: string; module?: string }>
  measures: string[]
  dpoContact: string
  date: string
}

export function buildIntraGroupMarkdown(i: IntraGroupInput): string {
  const lines: string[] = []
  lines.push(`# Intra-group data transfer agreement — ${i.orgName}`, '')
  lines.push(`**Prepared:** ${i.date} · **Group privacy contact:** ${i.dpoContact}`, '')
  lines.push('> Draft assembled by Secomp from the entity list and the data flows between group companies. A lawyer should check it before it is signed.', '')
  lines.push('## 1. Parties', '')
  lines.push('| Group company | Country | Type |', '|---|---|---|')
  for (const e of i.entities) lines.push(`| ${e.name}${e.city ? `, ${e.city}` : ''} | ${e.countryName} | ${e.kind.replace(/_/g, ' ')} |`)
  lines.push('', '## 2. What this agreement does', '')
  lines.push(
    '1. Each group company that sends personal data to another group company (the **exporter**) and each one that receives it (the **importer**) agrees to protect it as set out here.',
    '2. Where data leaves the EU/EEA or the UK for a country without adequacy, the EU standard contractual clauses (Decision (EU) 2021/914) — and for UK data the UK Addendum — are incorporated by reference, using the module shown for each transfer in Schedule 1.',
    '3. Indian personal data may be shared within the group under the DPDP Act 2023; each importer acts only for the purposes in Schedule 1 and keeps reasonable security safeguards (s.8(5)).',
    '4. Importers help exporters answer rights requests, report personal data breaches to the group privacy contact within 24 hours, and delete or return data when it is no longer needed.',
    '5. New group companies join by signing an accession letter (docking clause).',
    '',
  )
  lines.push('## Schedule 1 — Transfers within the group', '')
  if (i.transfers.length) {
    lines.push('| From | To | Activity | Data | Purpose | Safeguard |', '|---|---|---|---|---|---|')
    for (const t of i.transfers) lines.push(`| ${t.from} (${t.fromCountry}) | ${t.to} (${t.toCountry}) | ${t.activity} | ${t.categories} | ${t.purpose} | ${t.mechanism}${t.module ? ` — Module ${t.module}` : ''} |`)
  } else lines.push('No transfers between group companies are recorded yet.')
  lines.push('', '## Schedule 2 — Security measures', '')
  for (const m of i.measures) lines.push(`- ${m}`)
  lines.push('', '## Signatures', '')
  for (const e of i.entities) lines.push(`**For ${e.name}:** name, title, date`, '')
  return lines.join('\n')
}

// ------------------------------------------------------------------ assemblers (register records → builder input)
function countryOf(catalog: any, code: string | null | undefined): any {
  return (catalog?.countries || []).find((c: any) => c.code === code) || null
}
function cName(catalog: any, code: string | null | undefined): string {
  if (!code) return '—'
  return countryOf(catalog, code)?.name || code
}
function catLabelOf(catalog: any, key: string): string {
  const c = (catalog?.dataCategories || []).find((x: any) => x.key === key)
  return c ? String(c.label).replace(/\s*\(.*\)\s*$/, '') : key.replace(/_/g, ' ')
}
function subjLabelOf(catalog: any, key: string): string {
  return (catalog?.subjectCategories || []).find((x: any) => x.key === key)?.label || key.replace(/_/g, ' ')
}
function cap(s: string) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s
}

/** Is this flow a transfer that needs SCCs / IDTA, and which signed contract covers it? */
export function flowCoverage(flow: R, contracts: R[], catalog: any): { needs: boolean; kind: 'scc' | 'idta'; reason: string; coveredBy: R | null; pending: R | null } {
  const need = needsClausesLite(flow.data, catalog)
  const linked = contracts.filter((c) => (c.data?.flowIds || []).includes(flow.id) && ['scc', 'idta', 'uk_addendum', 'intra_group'].includes(c.data?.kind))
  const coveredBy = linked.find((c) => c.data.status === 'signed') || null
  const pending = coveredBy ? null : linked.find((c) => !['expired', 'terminated'].includes(c.data.status)) || null
  return { ...need, coveredBy, pending }
}

function needsClausesLite(f: any, catalog: any): { needs: boolean; kind: 'scc' | 'idta'; reason: string } {
  const s = f?.sourceCountry
  const d = f?.destCountry
  if (!s || !d || s === d) return { needs: false, kind: 'scc', reason: 'The data stays in one country.' }
  const cs = countryOf(catalog, s)
  const cd = countryOf(catalog, d)
  const fromUk = s === 'GB' || f.regime === 'uk_gdpr'
  const fromEu = !fromUk && (cs?.eea || f.regime === 'gdpr')
  if (fromUk) {
    if (cd?.ukAdequacy === 'full' || cd?.eea) return { needs: false, kind: 'idta', reason: `${cd?.name || d} has a UK data bridge.` }
    return { needs: true, kind: 'idta', reason: `UK data to ${cd?.name || d} (no full UK adequacy): use the IDTA or the UK Addendum.` }
  }
  if (fromEu) {
    if (cd?.eea || cd?.euAdequacy === 'full') return { needs: false, kind: 'scc', reason: `${cd?.name || d} is adequate for the EU.` }
    return { needs: true, kind: 'scc', reason: `EU data to ${cd?.name || d}, which ${cd?.euAdequacy === 'partial' ? 'is only partly adequate' : 'has no EU adequacy decision'}: SCCs needed (Art. 46).` }
  }
  return { needs: false, kind: 'scc', reason: 'Indian data: DPDP allows the transfer unless the country is restricted (s.16).' }
}

export interface SccAssembleInput {
  catalog: any
  org: R
  flow: R
  activity: R | null
  vendors: R[]
  entities: R[]
  systems: R[]
  contacts: R[]
  subprocessors: R[]
  assessments: R[]
  exporterRole?: Role | null
  importerRole?: Role | null
  kind?: 'scc' | 'idta' | 'uk_addendum' | null
  date?: string
}

export interface SccAssembled {
  module: '1' | '2' | '3' | '4'
  moduleTitle: string
  kind: 'scc' | 'idta' | 'uk_addendum'
  roles: { exporter: Role; importer: Role; exporterWhy: string; importerWhy: string; defaultExporter: Role; defaultImporter: Role }
  need: { needs: boolean; kind: 'scc' | 'idta'; reason: string }
  exporter: Party
  importer: Party
  counterpartyVendorId: string | null
  counterpartyEntityId: string | null
  title: string
  input: SccBuildInput
  bodyMd: string
}

export function assembleScc(i: SccAssembleInput): SccAssembled {
  const { catalog, org, flow, activity } = i
  const f = flow.data || {}
  const vendorsById: Record<string, R> = Object.fromEntries(i.vendors.map((v) => [v.id, v]))
  const entitiesById: Record<string, R> = Object.fromEntries(i.entities.map((e) => [e.id, e]))
  const systemsById: Record<string, R> = Object.fromEntries(i.systems.map((s) => [s.id, s]))
  const dr = defaultRoles(flow, activity, vendorsById)
  const exporterRole = (i.exporterRole || dr.exporter) as Role
  const importerRole = (i.importerRole || dr.importer) as Role
  const module = sccModuleFor(exporterRole, importerRole)
  const moduleTitle = (catalog?.sccModules || []).find((m: any) => m.module === module)?.title || `Module ${module}`
  const need = needsClausesLite(f, catalog)
  const kind = (i.kind || (need.kind === 'idta' ? 'idta' : 'scc')) as 'scc' | 'idta' | 'uk_addendum'
  const dpo = i.contacts.find((c) => c.data?.kind === 'dpo') || i.contacts.find((c) => c.data?.kind === 'privacy_contact')
  const dpoText = dpo ? `${dpo.data.name}, ${dpo.data.kind === 'dpo' ? 'Data Protection Officer' : 'privacy contact'} — ${dpo.data.email}` : '—'
  const rep = i.contacts.find((c) => c.data?.kind === (f.sourceCountry === 'GB' ? 'uk_representative' : 'eu_representative'))
  const od = org.data || {}
  const orgLegal = od.legalName || od.name || 'The company'
  const actText = activity ? `${activity.data.ref} ${activity.data.name}` : ''

  const partyFor = (side: 'source' | 'dest', role: Role): Party => {
    const type = side === 'source' ? f.sourceType : f.destType
    const id = side === 'source' ? f.sourceId : f.destId
    const label = side === 'source' ? f.sourceLabel : f.destLabel
    const country = side === 'source' ? f.sourceCountry : f.destCountry
    if (type === 'vendor' && vendorsById[id]) {
      const v = vendorsById[id].data
      return { name: v.name, address: `${cName(catalog, v.country)}${v.website ? ` (${v.website.replace(/^https?:\/\//, '')})` : ''}`, country: cName(catalog, v.country), contact: v.contactName ? `${v.contactName} — ${v.contactEmail}` : v.contactEmail || '—', role, activities: v.services || actText }
    }
    if (type === 'entity' && entitiesById[id]) {
      const e = entitiesById[id].data
      return { name: label && !String(e.name).includes(label) ? `${e.name} (${label})` : e.name, address: `${e.city ? e.city + ', ' : ''}${cName(catalog, e.country)}`, country: cName(catalog, e.country), contact: dpoText, role, activities: actText }
    }
    if (type === 'system' || type === 'external') {
      if (side === 'dest' && type === 'external') return { name: label || 'Recipient', address: cName(catalog, country), country: cName(catalog, country), contact: '—', role, activities: actText }
      const sys = type === 'system' ? systemsById[id] : null
      const where = sys ? `${sys.data.name}, ${cName(catalog, sys.data.country || country)}` : label ? `${label}, ${cName(catalog, country)}` : cName(catalog, country)
      return { name: `${orgLegal}${country && country !== od.country ? ` (${side === 'source' ? 'data held in' : 'receiving at'} ${where})` : ''}`, address: od.address || cName(catalog, od.country), country: cName(catalog, od.country), contact: dpoText, role, activities: actText }
    }
    return { name: label || '—', address: cName(catalog, country), country: cName(catalog, country), contact: '—', role, activities: actText }
  }
  const exporter = partyFor('source', exporterRole)
  const importer = partyFor('dest', importerRole)

  // Annex I facts
  const a = activity?.data || {}
  const subjectLabels = (a.subjectCategories || []).map((k: string) => subjLabelOf(catalog, k))
  const cats: string[] = f.dataCategories?.length ? f.dataCategories : a.dataCategories || []
  const categoryLabels = cats.map((k) => catLabelOf(catalog, k))
  const specialLabels = cats.filter((k) => (catalog?.dataCategories || []).find((x: any) => x.key === k)?.special).map((k) => catLabelOf(catalog, k))

  // Annex II measures: the record's own security measures, the TIA measures and what the importer confirmed.
  const measures: string[] = []
  const add = (m: string) => {
    const t = cap(String(m || '').trim().replace(/\.$/, ''))
    if (t && !measures.some((x) => x.toLowerCase() === t.toLowerCase())) measures.push(t)
  }
  String(a.securityMeasures || '')
    .split(/;|\.\s+/)
    .forEach(add)
  for (const m of f.tia?.measures || []) add(m)
  const impVendor = f.destType === 'vendor' ? vendorsById[f.destId] : null
  if (impVendor) {
    const qa = i.assessments.filter((x) => x.data?.vendorId === impVendor.id && ['submitted', 'reviewed', 'in_progress'].includes(x.data?.status))[0]?.data?.answers || {}
    const vn = impVendor.data.name
    if (qa.encryption) add(`Encryption in transit and at rest (confirmed by ${vn})`)
    if (qa.mfa) add(`Multi-factor authentication for ${vn} staff with access`)
    if (qa.access_logging) add(`${vn} logs and reviews access to the data`)
    if (qa.pen_test) add(`Independent penetration test every year`)
    if (qa.certifications && qa.certifications !== 'Neither') add(`${vn} holds ${qa.certifications === 'Both' ? 'ISO 27001 and SOC 2 Type II' : qa.certifications}`)
  }
  add('Access limited to named staff who need it, reviewed every quarter')
  add('Staff bound by confidentiality obligations')
  add('Personal data breaches reported to the exporter within 24 hours')
  add('Data deleted or returned at the end of the service')

  // Annex III sub-processors
  let subprocessors: Array<{ name: string; country: string; purpose: string }> = []
  if (impVendor) {
    subprocessors = i.subprocessors.filter((s) => s.data?.vendorId === impVendor.id && !s.data?.removedAt).map((s) => ({ name: s.data.name, country: cName(catalog, s.data.country), purpose: s.data.purpose || '—' }))
  } else if (activity) {
    subprocessors = (a.vendorIds || [])
      .map((id: string) => vendorsById[id])
      .filter((v: R | undefined) => v && (v.data.role === 'processor' || v.data.role === 'sub_processor'))
      .map((v: R) => ({ name: v.data.name, country: cName(catalog, v.data.country), purpose: v.data.services || '—' }))
  }
  const srcName = cName(catalog, f.sourceCountry)
  const input: SccBuildInput = {
    kind,
    module,
    moduleTitle,
    exporter,
    importer,
    flow,
    activity,
    subjectLabels,
    categoryLabels,
    specialLabels,
    measures,
    subprocessors,
    euRep: rep && f.sourceType !== 'vendor' ? `${rep.data.name} — ${rep.data.email}` : undefined,
    supervisoryAuthority: supervisoryAuthorityFor(f.sourceCountry, srcName),
    governingLaw: `The law of ${f.sourceCountry === 'GB' ? 'England and Wales' : srcName}`,
    date: i.date || new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }),
  }
  const short = kind === 'scc' ? `SCCs (Module ${module})` : kind === 'idta' ? 'UK IDTA' : `UK Addendum (Module ${module})`
  const title = `${short} — ${f.sourceLabel || srcName} → ${f.destLabel || cName(catalog, f.destCountry)}`
  return {
    module,
    moduleTitle,
    kind,
    roles: { exporter: exporterRole, importer: importerRole, exporterWhy: dr.exporterWhy, importerWhy: dr.importerWhy, defaultExporter: dr.exporter, defaultImporter: dr.importer },
    need,
    exporter,
    importer,
    counterpartyVendorId: f.destType === 'vendor' ? f.destId : f.sourceType === 'vendor' ? f.sourceId : null,
    counterpartyEntityId: f.destType === 'entity' ? f.destId : f.sourceType === 'entity' ? f.sourceId : null,
    title,
    input,
    bodyMd: buildSccMarkdown(input),
  }
}

export interface IntraGroupAssembleInput {
  catalog: any
  org: R
  entities: R[]
  flows: R[]
  activities: R[]
  vendors: R[]
  contacts: R[]
  date?: string
}

/** Transfers inside the group: flows where one end is a group company and the other is the group's own system or company. */
export function groupFlows(flows: R[]): R[] {
  const inside = (t: string) => t === 'entity' || t === 'system'
  return flows.filter((f) => (f.data?.sourceType === 'entity' || f.data?.destType === 'entity') && inside(f.data?.sourceType) && inside(f.data?.destType))
}

export function assembleIntraGroup(i: IntraGroupAssembleInput): { bodyMd: string; transfers: IntraGroupInput['transfers']; flowIds: string[]; title: string } {
  const { catalog } = i
  const actById: Record<string, R> = Object.fromEntries(i.activities.map((a) => [a.id, a]))
  const vendorsById: Record<string, R> = Object.fromEntries(i.vendors.map((v) => [v.id, v]))
  const gf = groupFlows(i.flows)
  const measures: string[] = []
  const add = (m: string) => {
    const t = cap(String(m || '').trim().replace(/\.$/, ''))
    if (t && !measures.some((x) => x.toLowerCase() === t.toLowerCase())) measures.push(t)
  }
  const transfers = gf.map((f) => {
    const d = f.data
    const act = actById[d.activityId] || null
    String(act?.data?.securityMeasures || '')
      .split(/;|\.\s+/)
      .forEach(add)
    for (const m of d.tia?.measures || []) add(m)
    const need = needsClausesLite(d, catalog)
    const r = defaultRoles(f, act, vendorsById)
    return {
      from: d.sourceLabel || '—',
      to: d.destLabel || '—',
      fromCountry: cName(catalog, d.sourceCountry),
      toCountry: cName(catalog, d.destCountry),
      activity: act ? `${act.data.ref} ${act.data.name}` : '—',
      categories: (d.dataCategories || []).map((k: string) => catLabelOf(catalog, k)).join(', '),
      purpose: act?.data?.purpose || d.description || '—',
      mechanism: need.needs ? (need.kind === 'idta' ? 'UK Addendum' : 'EU SCCs') : d.sourceCountry === d.destCountry ? 'Same country' : 'DPDP s.16 (allowed)',
      module: need.needs ? sccModuleFor(r.exporter, r.importer) : undefined,
    }
  })
  add('Access limited to named staff who need it, reviewed every quarter')
  add('Encryption in transit between group sites')
  add('Personal data breaches reported to the group privacy contact within 24 hours')
  const dpo = i.contacts.find((c) => c.data?.kind === 'dpo') || i.contacts.find((c) => c.data?.kind === 'privacy_contact')
  const od = i.org.data || {}
  const bodyMd = buildIntraGroupMarkdown({
    orgName: od.legalName || od.name,
    entities: i.entities.map((e) => ({ id: e.id, name: e.data.name, country: e.data.country, countryName: cName(catalog, e.data.country), kind: e.data.kind || 'subsidiary', city: e.data.city })),
    transfers,
    measures,
    dpoContact: dpo ? `${dpo.data.name} — ${dpo.data.email}` : '—',
    date: i.date || new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }),
  })
  return { bodyMd, transfers, flowIds: gf.map((f) => f.id), title: `Intra-group data transfer agreement — ${od.name || od.legalName}` }
}
