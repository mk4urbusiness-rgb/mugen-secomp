// Server module: notices — privacy notices generated as a view of the register, checked, translated,
// approved per language and published to a public page with version history. Staleness is detected
// automatically when the register changes after publishing.
// Feature reference: docs/MODULES.md §10, ../automation-plan.md 5.2.
import { ApiError, daysAgo, defineServerModule } from '../core/module'
import type { Ctx, Gate, Metric, Rec, WorkItem } from '../core/module'

const N = 'notices.notice'
const NV = 'notices.version'
const REL = 'notices.release' // public: one row per published version and language

export interface Audience {
  key: string
  label: string
  title: string
  phrase: string
  subjects: string[]
  exclude?: string[]
}

export const AUDIENCES: Audience[] = [
  { key: 'app_users', label: 'App users and customers', title: 'Privacy notice for app users', phrase: 'someone who uses our app or services', subjects: ['app_users', 'customers'] },
  { key: 'website_visitors', label: 'Website visitors and subscribers', title: 'Privacy notice for website visitors', phrase: 'a visitor to our website or a subscriber', subjects: ['website_visitors', 'prospects'] },
  { key: 'patients', label: 'Patients and families', title: 'Privacy notice for patients', phrase: 'a patient or a family member', subjects: ['patients', 'dependants'], exclude: ['app_users'] },
  { key: 'employees', label: 'Employees', title: 'Privacy notice for employees', phrase: 'a member of our staff', subjects: ['employees', 'contractors'], exclude: ['app_users', 'customers'] },
  { key: 'job_applicants', label: 'Job applicants', title: 'Privacy notice for job applicants', phrase: 'someone applying for a job with us', subjects: ['job_applicants'] },
  { key: 'clinics', label: 'Partner clinics and clinicians', title: 'Privacy notice for partner clinics', phrase: 'a doctor or staff member at a partner clinic', subjects: ['clinicians'] },
  { key: 'research_participants', label: 'Research participants', title: 'Privacy notice for research participants', phrase: 'a research participant', subjects: ['research_participants'], exclude: ['app_users', 'patients'] },
  { key: 'borrowers', label: 'Borrowers and applicants', title: 'Privacy notice for borrowers', phrase: 'someone who applies for or has a loan with us', subjects: ['borrowers', 'guarantors'] },
  { key: 'vendors', label: 'Vendor and partner contacts', title: 'Privacy notice for vendor contacts', phrase: 'a contact at one of our vendors or partners', subjects: ['vendor_contacts'] },
]

export const audienceOf = (key: string): Audience => AUDIENCES.find((a) => a.key === key) || { key, label: key, title: `Privacy notice (${key.replace(/_/g, ' ')})`, phrase: 'someone whose data we use', subjects: [key] }

// ------------------------------------------------------------------ helpers
const orgId = (ctx: Ctx) => ctx.org!.id
const fmtDay = (d: Date | string) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
const countryName = (ctx: Ctx, code?: string) => ctx.catalog.countries.find((c) => c.code === code)?.name || code || ''
const frameworks = (ctx: Ctx): string[] => (ctx.org!.data as any).frameworks || []
const isGdpr = (ctx: Ctx) => frameworks(ctx).some((f) => f === 'gdpr' || f === 'uk_gdpr')
const isDpdp = (ctx: Ctx) => frameworks(ctx).includes('dpdp')
const contact = (ctx: Ctx, kind: string) => ctx.store.find<any>('contact', orgId(ctx), { kind })
const langName = (ctx: Ctx, code: string) => {
  const l = ctx.catalog.languages.find((x) => x.code === code)
  return l ? (l.code === 'en' ? 'English' : `${l.native} (${l.name})`) : code
}
const flagCount = (s: string) => (String(s || '').match(/⚠/g) || []).length
const NEEDS = '⚠ Needs your input'

export function inScope(aud: Audience, a: Rec<any>) {
  if (a.data.recordType === 'processor') return false
  const s: string[] = a.data.subjectCategories || []
  if (!s.some((x) => aud.subjects.includes(x))) return false
  if (aud.exclude && s.some((x) => aud.exclude!.includes(x))) return false
  return true
}

function allActs(ctx: Ctx) {
  return ctx.store.list<any>('activity', orgId(ctx)).sort((a, b) => String(a.data.ref).localeCompare(String(b.data.ref)))
}

function scopeOf(ctx: Ctx, notice: Rec<any>): Rec<any>[] {
  const all = allActs(ctx)
  if (Array.isArray(notice.data.activityIds)) return all.filter((a) => notice.data.activityIds.includes(a.id))
  const aud = audienceOf(notice.data.audience)
  return all.filter((a) => inScope(aud, a))
}

/** Lower-case the first letter and speak to the reader ("users" → "you") for app-user notices. */
function personal(text: string, audience: string) {
  let t = String(text || '').trim()
  if (!t) return t
  if (audience === 'app_users') {
    t = t
      .replace(/\bapp users\b/gi, 'you')
      .replace(/\bthe user\b/gi, 'you')
      .replace(/\busers\b/gi, 'you')
      .replace(/\bthey choose\b/gi, 'you choose')
      .replace(/\btheir\b/gi, 'your')
      .replace(/\bpeople use\b/gi, 'you use')
      .replace(/\bthe person unsubscribes\b/gi, 'you unsubscribe')
      .replace(/\bthe account\b/gi, 'your account')
  }
  return t
}

// ------------------------------------------------------------------ snapshot + staleness
const FIELDS: Record<string, string> = {
  name: 'name',
  purpose: 'purpose',
  dataCategories: 'kinds of data',
  subjectCategories: 'people covered',
  lawfulBasisGdpr: 'GDPR legal basis',
  lawfulBasisDpdp: 'DPDP basis',
  retentionPeriod: 'retention period',
  vendorIds: 'vendors',
  children: "children's data",
}

function snapAct(a: Rec<any>) {
  const d = a.data
  return {
    ref: d.ref,
    name: d.name,
    purpose: d.purpose || '',
    dataCategories: [...(d.dataCategories || [])].sort(),
    subjectCategories: [...(d.subjectCategories || [])].sort(),
    lawfulBasisGdpr: d.lawfulBasisGdpr || '',
    lawfulBasisDpdp: d.lawfulBasisDpdp || '',
    retentionPeriod: d.retentionPeriod || '',
    vendorIds: [...(d.vendorIds || [])].sort(),
    children: !!d.children,
  }
}

function buildSnapshot(ctx: Ctx, acts: Rec<any>[]) {
  const O = orgId(ctx)
  const activities: Record<string, any> = {}
  const vendors: Record<string, any> = {}
  const flows: Record<string, any> = {}
  for (const a of acts) {
    activities[a.id] = snapAct(a)
    for (const vid of a.data.vendorIds || []) {
      const v = ctx.store.get<any>(vid)
      if (v) vendors[vid] = { name: v.data.name, country: v.data.country || '', role: v.data.role || '' }
    }
    for (const f of ctx.store.list<any>('flow', O, { activityId: a.id } as any)) flows[f.id] = { sourceCountry: f.data.sourceCountry, destCountry: f.data.destCountry, mechanism: f.data.mechanism || 'none', activityId: a.id }
  }
  const dpo = contact(ctx, 'dpo')
  const gro = contact(ctx, 'grievance_officer')
  return { at: new Date().toISOString(), activities, vendors, flows, contacts: { dpo: dpo ? `${dpo.data.name} <${dpo.data.email}>` : '', grievance_officer: gro ? `${gro.data.name} <${gro.data.email}>` : '' } }
}

export function staleReasons(ctx: Ctx, notice: Rec<any>): string[] {
  const snap = notice.data.publishedSnapshot
  if (!snap || !notice.data.publishedVersion) return []
  const now = buildSnapshot(ctx, scopeOf(ctx, notice))
  const out: string[] = []
  const aud = audienceOf(notice.data.audience)
  for (const [id, cur] of Object.entries<any>(now.activities)) {
    const old = snap.activities?.[id]
    if (!old) {
      out.push(`${cur.ref} ${cur.name} was added to the register after this notice was published`)
      continue
    }
    const changed = Object.keys(FIELDS).filter((k) => JSON.stringify(old[k] ?? '') !== JSON.stringify(cur[k] ?? ''))
    if (changed.length) out.push(`${cur.ref} ${cur.name}: ${changed.map((k) => FIELDS[k]).join(', ')} changed`)
  }
  for (const [id, old] of Object.entries<any>(snap.activities || {})) if (!now.activities[id]) out.push(`${old.ref} ${old.name} no longer covers ${aud.label.toLowerCase()} (or was removed from the register)`)
  for (const [id, v] of Object.entries<any>(now.vendors)) {
    const old = snap.vendors?.[id]
    if (!old) out.push(`New recipient: ${v.name}`)
    else if (old.country !== v.country || old.name !== v.name) out.push(`Vendor ${v.name}: details changed`)
  }
  for (const [id, f] of Object.entries<any>(now.flows)) {
    const old = snap.flows?.[id]
    if (!old) {
      if (f.sourceCountry !== f.destCountry && snap.activities?.[f.activityId]) out.push(`New transfer ${countryName(ctx, f.sourceCountry)} → ${countryName(ctx, f.destCountry)} for ${now.activities[f.activityId]?.ref}`)
    } else if (old.mechanism !== f.mechanism) out.push(`Transfer ${countryName(ctx, f.sourceCountry)} → ${countryName(ctx, f.destCountry)}: safeguard changed`)
  }
  if ((snap.contacts?.dpo || '') !== now.contacts.dpo) out.push('The DPO contact changed')
  if ((snap.contacts?.grievance_officer || '') !== now.contacts.grievance_officer) out.push('The grievance officer contact changed')
  return out
}

function refreshStale(ctx: Ctx): number {
  let changed = 0
  for (const n of ctx.store.list<any>(N, orgId(ctx))) {
    if (!n.data.publishedVersion) continue
    const reasons = staleReasons(ctx, n)
    const stale = reasons.length > 0
    if (stale !== !!n.data.stale || JSON.stringify(reasons) !== JSON.stringify(n.data.staleReasons || [])) {
      ctx.store.update(n.id, { stale, staleReasons: reasons, staleCheckedAt: new Date().toISOString() }, { silent: true })
      if (stale && !n.data.stale) ctx.store.create('audit', orgId(ctx), { action: 'update', recType: N, recId: n.id, actor: 'Secomp', summary: `Marked "${n.data.title}" as out of date: ${reasons[0]}` }, { silent: true })
      changed++
    }
  }
  return changed
}

// ------------------------------------------------------------------ the generator ("Generate from the register")
const SOURCE_TEXT: Record<string, string> = {
  directly_from_subject: 'From you, when you sign up, use our services or contact us',
  devices: 'From your device, for example the device model and app events',
  generated_by_us: 'Created by us, for example predictions and statistics',
  third_party: 'From other companies, such as credit bureaus or identity-check providers',
  public_sources: 'From public sources',
}
const ROLE_TEXT: Record<string, string> = {
  processor: 'service provider, works on our instructions',
  sub_processor: 'service provider',
  controller: 'independent organisation',
  joint_controller: 'joint controller — we decide together how the data is used',
}
const MECH_TEXT: Record<string, string> = {
  scc: 'EU Standard Contractual Clauses',
  adequacy: 'an EU adequacy decision',
  bcr: 'Binding Corporate Rules',
  idta: 'the UK International Data Transfer Agreement',
  uk_addendum: 'the UK Addendum to the EU Standard Contractual Clauses',
  dpdp_permitted: 'allowed under the DPDP Act — no restriction applies to this country',
}
const AUTHORITY: Record<string, string> = {
  DE: 'the data protection authority of your federal state in Germany',
  FR: 'the CNIL in France',
  ES: 'the AEPD in Spain',
  IE: 'the Data Protection Commission in Ireland',
  NL: 'the Autoriteit Persoonsgegevens in the Netherlands',
  IT: 'the Garante in Italy',
}
const EU_AGE: Record<string, string> = { DE: 'under 16 in Germany', FR: 'under 15 in France', ES: 'under 14 in Spain', IE: 'under 16 in Ireland', NL: 'under 16 in the Netherlands', IT: 'under 14 in Italy' }

function basisText(ctx: Ctx, regime: 'gdpr' | 'dpdp', key: string) {
  if (!key) return `**${NEEDS}:** no basis recorded`
  if (key === 'not_applicable') return regime === 'gdpr' ? 'Does not apply (India only)' : 'Does not apply'
  const b = ctx.catalog.lawfulBases.find((x) => x.regime === regime && x.key === key)
  return b ? `${b.label} — ${b.ref}` : key
}

function sectionTitle(ctx: Ctx, key: string) {
  return ctx.catalog.noticeSections.find((s) => s.key === key)?.title || key
}

export function generateNotice(ctx: Ctx, notice: Rec<any>, opts: { version: number; acts?: Rec<any>[]; effective?: Date | string; languages?: string[] }) {
  const O = orgId(ctx)
  const org = ctx.org!.data as any
  const aud = audienceOf(notice.data.audience)
  const acts = opts.acts || scopeOf(ctx, notice)
  const G = isGdpr(ctx)
  const D = isDpdp(ctx)
  const slug = org.slug
  const H = (k: string) => `## ${sectionTitle(ctx, k)}`
  const L: string[] = []
  const push = (...xs: string[]) => L.push(...xs)
  const name = (a: Rec<any>) => a.data.name
  const vendorsById = new Map(ctx.store.list<any>('vendor', O).map((v) => [v.id, v]))
  const flows = ctx.store.list<any>('flow', O, (d: any) => acts.some((a) => a.id === d.activityId))
  const dpo = contact(ctx, 'dpo')
  const gro = contact(ctx, 'grievance_officer')
  const privacy = contact(ctx, 'privacy_contact')
  const rep = contact(ctx, 'eu_representative')
  const ukRep = contact(ctx, 'uk_representative')
  const days = Math.min(Number(org.dsrPublishedDays) || 30, D ? 90 : 30)
  const effective = fmtDay(opts.effective || ctx.now)
  const languages: string[] = opts.languages || notice.data.languages || ['en']
  const none = !acts.length
  const noActsNote = `**${NEEDS}:** nothing in the register for ${aud.label.toLowerCase()} yet.`

  push(`# ${notice.data.title}`, '')
  push(`**${org.legalName || org.name}** ("${org.name}", "we") · Version ${opts.version} · Effective ${effective}`, '')
  push(`This notice explains, in plain words, what personal data we collect about you as ${aud.phrase}, why we use it, who we share it with, how long we keep it and how you can use your rights.${D ? " It is a standalone notice under India's Digital Personal Data Protection Act 2023 (DPDP Act)." : ''}${G ? ' It also gives the information required by Articles 13 and 14 of the EU GDPR.' : ''}`, '')
  if (none) push(`> ⚠ Draft note: no activity in the register covers ${aud.label.toLowerCase()} yet, so the sections about data, purposes, legal basis, recipients and retention are empty. Add their activities in the register (ROPA), then generate this notice again.`, '')

  // identity
  push(H('identity'))
  push(`${org.legalName || org.name}${org.address ? `, ${org.address}` : `, ${org.city ? `${org.city}, ` : ''}${countryName(ctx, org.country)}`}.${org.website ? ` Website: ${org.website}.` : ''} We decide why and how your personal data is used${G && D ? ' — we are the "controller" under the GDPR and the "Data Fiduciary" under the DPDP Act' : D ? ' — we are the "Data Fiduciary" under the DPDP Act' : ' — we are the "controller" under the GDPR'}.`)
  const joint = acts.filter((a) => a.data.recordType === 'joint_controller')
  for (const a of joint) {
    const partners = (a.data.vendorIds || []).map((id: string) => vendorsById.get(id)).filter((v: any) => v?.data.role === 'joint_controller').map((v: any) => v.data.name)
    if (partners.length) push('', `For ${name(a)} we work with ${partners.join(' and ')} as joint controllers. You can contact either of us about it.`)
  }
  push('')

  // contacts
  push(H('contact_dpo'))
  if (dpo) push(`- **Data Protection Officer:** ${dpo.data.name} — ${dpo.data.email}${dpo.data.phone ? ` · ${dpo.data.phone}` : ''}`)
  if (privacy) push(`- **Privacy team:** ${privacy.data.email}`)
  if (!dpo && !privacy) push(`- **${NEEDS}:** no DPO or privacy contact is recorded in the client profile.`)
  else if (!dpo && D) push(`- **${NEEDS}:** DPDP Rule 9 asks you to publish the contact of a person who can answer questions about your processing — add a DPO or privacy contact.`)
  push('')

  // representatives
  if (G && (rep || ukRep || !org.euEstablishment)) {
    push(H('representative'))
    if (rep) push(`- **EU representative (GDPR Art. 27):** ${rep.data.name} — ${rep.data.email}${rep.data.phone ? ` · ${rep.data.phone}` : ''}`)
    if (ukRep) push(`- **UK representative:** ${ukRep.data.name} — ${ukRep.data.email}`)
    if (!rep && !ukRep) push(`- **${NEEDS}:** you have EU users but no EU representative is recorded (GDPR Art. 27).`)
    push('')
  }

  // data collected
  push(H('data_collected'))
  if (none) push(noActsNote)
  else {
    const byCat = new Map<string, string[]>()
    for (const a of acts) for (const c of a.data.dataCategories || []) byCat.set(c, [...(byCat.get(c) || []), name(a)])
    const cats = ctx.catalog.dataCategories.filter((c) => byCat.has(c.key))
    push('| Personal data | What we use it for |', '| --- | --- |')
    for (const c of cats) push(`| ${c.label}${c.special ? ' ●' : ''} | ${byCat.get(c.key)!.join(', ')} |`)
    if (cats.some((c) => c.special)) push('', '● Sensitive data. We use it only for the purposes listed here, with your explicit consent where the law requires it, and we protect it with extra safeguards.')
  }
  push('')

  // purposes
  push(H('purposes'))
  if (none) push(noActsNote)
  else for (const a of acts) push(`- **${name(a)}** — ${personal(a.data.purpose, aud.key) || `**${NEEDS}:** purpose not recorded`}`)
  push('')

  // lawful basis
  push(H('lawful_basis'))
  if (none) push(noActsNote)
  else {
    if (G && D) push('| Purpose | Under the GDPR (EU) | Under the DPDP Act (India) |', '| --- | --- | --- |')
    else if (G) push('| Purpose | Under the GDPR |', '| --- | --- |')
    else push('| Purpose | Under the DPDP Act |', '| --- | --- |')
    for (const a of acts) {
      const art9 = a.data.answers?.special_condition
      const g = `${basisText(ctx, 'gdpr', a.data.lawfulBasisGdpr)}${art9 && a.data.lawfulBasisGdpr !== 'not_applicable' ? `; for sensitive data: ${basisText(ctx, 'gdpr', art9)}` : ''}`
      const d = basisText(ctx, 'dpdp', a.data.lawfulBasisDpdp)
      if (G && D) push(`| ${name(a)} | ${g} | ${d} |`)
      else if (G) push(`| ${name(a)} | ${g} |`)
      else push(`| ${name(a)} | ${d} |`)
    }
    if (acts.some((a) => a.data.lawfulBasisGdpr === 'legitimate_interests')) push('', 'Where we rely on legitimate interests, you can ask us for our balancing test and you can object at any time.')
  }
  push('')

  // sources
  if (G) {
    push(H('sources'))
    if (none) push(noActsNote)
    else {
      const srcs = new Set<string>()
      for (const a of acts) for (const s of a.data.sources || []) srcs.add(s)
      for (const s of srcs) {
        if (s === 'another_controller') push(`- From another organisation — for ${acts.filter((a) => (a.data.sources || []).includes(s)).map(name).join(', ')}${acts.some((a) => /employer/i.test(a.data.name)) ? ' (your employer, when they enrol you)' : ''}`)
        else if (SOURCE_TEXT[s]) push(`- ${SOURCE_TEXT[s]}`)
      }
    }
    push('')
  }

  // recipients
  push(H('recipients'))
  const vids = [...new Set(acts.flatMap((a) => a.data.vendorIds || []))]
  if (vids.length) {
    push('We share personal data only with organisations that help us provide our services, under contracts that protect it:')
    for (const id of vids) {
      const v = vendorsById.get(id)
      if (v) push(`- **${v.data.name}** (${countryName(ctx, v.data.country)}) — ${ROLE_TEXT[v.data.role] || 'recipient'}: ${v.data.services || ''}`)
    }
  } else if (!none) push('We do not share this data with other organisations.')
  else push(noActsNote)
  if (acts.some((a) => (a.data.answers?.recipient_categories || []).includes('healthcare_providers'))) push('- The healthcare provider you choose, when you ask us to share your information with them')
  push('')

  // transfers
  const cross = flows.filter((f) => f.data.sourceCountry && f.data.destCountry && f.data.sourceCountry !== f.data.destCountry)
  if (G || cross.length) {
    push(H('transfers'))
    if (!cross.length) push(none ? noActsNote : `The register records no transfers of this data outside ${countryName(ctx, org.country)}.`)
    const notes: string[] = []
    for (const f of cross) {
      const act = acts.find((a) => a.id === f.data.activityId)
      const m = f.data.mechanism && f.data.mechanism !== 'none' ? MECH_TEXT[f.data.mechanism] || f.data.mechanism : ''
      const tia = f.data.transferStatus === 'tia_concluded' ? ', with a transfer impact assessment' : ''
      const dest = String(f.data.destLabel || 'recipient').replace(/\s*\([^)]*\)\s*$/, '')
      if (m) push(`- **${countryName(ctx, f.data.sourceCountry)} → ${countryName(ctx, f.data.destCountry)}** (${dest}, for ${act ? name(act) : 'this activity'}): ${m}${tia}.`)
      if (!m) notes.push(`> ⚠ Draft note: the transfer ${f.data.sourceLabel} → ${f.data.destLabel} (${act?.data.ref}) has no safeguard in the register. Resolve it in Data flows before publishing.`)
      else if (f.data.transferStatus === 'restricted') notes.push(`> ⚠ Draft note: the transfer ${f.data.sourceLabel} → ${f.data.destLabel} (${act?.data.ref}) is marked restricted${f.data.restrictionReason ? ` — ${f.data.restrictionReason}` : ''}. Check before publishing.`)
      else if (f.data.transferStatus === 'tia_required' || f.data.transferStatus === 'tia_draft') notes.push(`> ⚠ Draft note: a transfer impact assessment is still open for ${f.data.sourceLabel} → ${f.data.destLabel} (${act?.data.ref}).`)
    }
    if (notes.length) push('', ...notes)
    push('')
  }

  // retention
  push(H('retention'))
  if (none) push(noActsNote)
  else for (const a of acts) push(`- **${name(a)}:** ${a.data.retentionPeriod ? personal(a.data.retentionPeriod.replace(/^./, (c: string) => c.toLowerCase()), aud.key) : `**${NEEDS}:** no retention period in the register yet`}`)
  push('')

  // rights
  push(H('rights'))
  const RIGHT_TEXT: Record<string, string> = {
    'dpdp:access': 'Get a summary of your data and how we use it',
    'dpdp:correction': 'Correct, complete or update your data',
    'dpdp:erasure': 'Ask us to erase your data',
    'dpdp:grievance': 'Raise a grievance with us',
    'dpdp:withdraw_consent': 'Withdraw your consent',
    'gdpr:rectification': 'Correct inaccurate data',
    'gdpr:erasure': 'Ask us to erase your data',
    'gdpr:restriction': 'Restrict how we use your data',
    'gdpr:portability': 'Receive your data in a portable format',
    'gdpr:objection': 'Object to how we use your data',
    'gdpr:automated_decision': 'Ask a person to review an automated decision',
    'gdpr:withdraw_consent': 'Withdraw your consent',
  }
  const ru = (s: string) => s.replace(/\btheir\b/g, 'your').replace(/\bthem\b/g, 'you')
  const rt = (regime: string, x: { code: string; label: string }) => RIGHT_TEXT[`${regime}:${x.code}`] || ru(x.label)
  if (D) {
    const r = ctx.catalog.dsrRules.find((x) => x.regime === 'dpdp')
    if (r) push('**In India (DPDP Act)** you can:', ...r.rights.map((x) => `- ${rt('dpdp', x)} (${x.ref})`), '')
  }
  if (G) {
    const r = ctx.catalog.dsrRules.find((x) => x.regime === 'gdpr')
    if (r) push('**In the EU (GDPR)** you can:', ...r.rights.map((x) => `- ${rt('gdpr', x)} (${x.ref})`), '')
  }
  push(`To use a right, fill in our [request form](/p/${slug}/request)${dpo ? ` or email ${dpo.data.email}` : privacy ? ` or email ${privacy.data.email}` : ''}. We reply within ${days} days. We may ask you to confirm who you are first.`, '')

  // withdraw consent
  push(H('withdraw_consent'))
  push(`Where we rely on your consent, you can withdraw it at any time, as easily as you gave it. This does not affect what we did before you withdrew${D ? ', and we then stop using the data and delete it unless a law requires us to keep it (DPDP s.6(4)–(6))' : ''}.`)
  for (const a of acts) if (a.data.answers?.consent_withdrawal) push(`- **${name(a)}:** ${a.data.answers.consent_withdrawal}`)
  push(`- At any time: use our [request form](/p/${slug}/request)${dpo ? ` or write to ${dpo.data.email}` : ''}.`, '')

  // complaints
  push(H('complaints'))
  if (D) push(`- **In India:** if you are not happy with how we handled your grievance, you can complain to the Data Protection Board of India.`)
  if (G) {
    const eu: string[] = (org.facts?.euCountries as string[]) || ctx.store.list<any>('entity', O).map((e) => e.data.country).filter((c: string) => AUTHORITY[c])
    const list = eu.map((c) => AUTHORITY[c]).filter(Boolean)
    push(`- **In the EU:** you can complain to the data protection authority in the country where you live or work${list.length ? ` — for example ${list.join(', ').replace(/, ([^,]*)$/, ' or $1')}` : ''}.`)
  }
  push('')

  // grievance officer
  if (D) {
    push(H('grievance_officer'))
    if (gro) push(`Please contact our Grievance Officer first: **${gro.data.name}** — ${gro.data.email}${gro.data.phone ? ` · ${gro.data.phone}` : ''}. We respond within ${days} days.`)
    else push(`**${NEEDS}:** no grievance officer is recorded. DPDP s.8(10) requires a way to raise grievances with you first.`)
    push('')
  }

  // statutory requirement
  if (G) {
    push(H('statutory_requirement'))
    const contract = acts.filter((a) => a.data.lawfulBasisGdpr === 'contract')
    push(`You do not have to give us your personal data.${contract.length ? ` Where we need it to provide a service you asked for (${contract.map(name).join(', ')}), we cannot provide that service without it.` : ''} Where we ask for your consent, saying no only switches off that feature.`, '')
  }

  // automated decisions
  if (G) {
    push(H('automated_decisions'))
    const auto = acts.filter((a) => a.data.automatedDecisions)
    const prof = acts.filter((a) => a.data.profiling)
    if (auto.length) push(`We make automated decisions for ${auto.map(name).join(', ')}. You can ask for a person to review any such decision, give your point of view and contest it.`)
    else push('We do not make decisions about you based only on automated processing that have legal or similarly significant effects on you.')
    if (prof.length) push('', `We use automated analysis (profiling) for: ${prof.map(name).join(', ')}.`)
    push('')
  }

  // children
  const kids = acts.filter((a) => a.data.children || (a.data.subjectCategories || []).includes('children'))
  if (kids.length) {
    push(H('children'))
    const minAge = org.facts?.minimumAge
    const euAges = ((org.facts?.euCountries as string[]) || []).map((c) => EU_AGE[c]).filter(Boolean)
    push(`${minAge ? `Our app is for people aged ${minAge} and over. ` : ''}${D ? "Under India's DPDP Act anyone under 18 is a child: before we use a child's data we need verifiable consent from a parent or lawful guardian, and we do not track children or show them targeted ads." : 'We take extra care with the data of children.'}${G && euAges.length ? ` In the EU, a parent must consent for children ${euAges.join(', ').replace(/, ([^,]*)$/, ' and $1')}.` : ''}`)
    const risk = ctx.store.find<any>('risk', O, (d: any) => /parental consent/i.test(d.title) && ['open', 'proposed', 'accepted'].includes(d.status))
    if (risk) push('', `> ⚠ Draft note: the risk "${risk.data.title}" is still ${risk.data.status}. Describe the parental-consent method you actually use before publishing.`)
    push('')
  }

  // languages
  if (D) {
    push(H('languages'))
    push(`This notice is available in ${languages.map((l) => langName(ctx, l)).join(', ').replace(/, ([^,]*)$/, ' and $1')}. You can switch language at the top of this page.`, '')
  }

  // changes
  push(H('changes'))
  push(`This is version ${opts.version}, effective ${effective}. When we make important changes we will tell you${aud.key === 'app_users' ? ' in the app or' : ''} by email before they apply. Earlier versions are listed on our [privacy centre](/p/${slug}/notice?audience=${aud.key}).`)

  const body = L.join('\n').replace(/\n{3,}/g, '\n\n').trim()
  return { body, snapshot: buildSnapshot(ctx, acts), scope: acts.map((a) => a.id) }
}

// ------------------------------------------------------------------ translation (notices.translate — mock keeps register details in English)
const HEAD: Record<string, Record<string, string>> = {
  hi: { identity: 'हम कौन हैं', contact_dpo: 'हमारी गोपनीयता टीम से कैसे संपर्क करें', representative: 'यूरोपीय संघ और यूके में हमारे प्रतिनिधि', data_collected: 'हम कौन-सा व्यक्तिगत डेटा एकत्र करते हैं', purposes: 'हम इसका उपयोग क्यों करते हैं', lawful_basis: 'हमारा कानूनी आधार', sources: 'हमें आपका डेटा कहाँ से मिलता है', recipients: 'हम इसे किसके साथ साझा करते हैं', transfers: 'अंतरराष्ट्रीय स्थानांतरण', retention: 'हम इसे कितने समय तक रखते हैं', rights: 'आपके अधिकार और उनका उपयोग कैसे करें', withdraw_consent: 'सहमति वापस लेना', complaints: 'शिकायतें', grievance_officer: 'शिकायत निवारण', statutory_requirement: 'क्या आपको हमें डेटा देना ज़रूरी है?', automated_decisions: 'स्वचालित निर्णय और प्रोफ़ाइलिंग', children: 'बच्चों का डेटा', languages: 'इस सूचना की भाषा', changes: 'इस सूचना में बदलाव' },
  mr: { identity: 'आम्ही कोण आहोत', contact_dpo: 'आमच्या गोपनीयता टीमशी संपर्क कसा साधावा', representative: 'युरोपियन युनियन आणि यूकेमधील आमचे प्रतिनिधी', data_collected: 'आम्ही कोणता वैयक्तिक डेटा गोळा करतो', purposes: 'आम्ही त्याचा वापर का करतो', lawful_basis: 'आमचा कायदेशीर आधार', sources: 'आम्हाला तुमचा डेटा कुठून मिळतो', recipients: 'आम्ही तो कोणासोबत शेअर करतो', transfers: 'आंतरराष्ट्रीय हस्तांतरण', retention: 'आम्ही तो किती काळ ठेवतो', rights: 'तुमचे अधिकार आणि ते कसे वापरावे', withdraw_consent: 'संमती मागे घेणे', complaints: 'तक्रारी', grievance_officer: 'तक्रार निवारण', statutory_requirement: 'तुम्हाला आम्हाला डेटा देणे बंधनकारक आहे का?', automated_decisions: 'स्वयंचलित निर्णय आणि प्रोफाइलिंग', children: 'मुलांचा डेटा', languages: 'या सूचनेची भाषा', changes: 'या सूचनेतील बदल' },
  ta: { identity: 'நாங்கள் யார்', contact_dpo: 'எங்கள் தனியுரிமைக் குழுவைத் தொடர்புகொள்வது எப்படி', representative: 'ஐரோப்பிய ஒன்றியம் மற்றும் இங்கிலாந்தில் எங்கள் பிரதிநிதிகள்', data_collected: 'நாங்கள் சேகரிக்கும் தனிப்பட்ட தரவு', purposes: 'நாங்கள் ஏன் இதைப் பயன்படுத்துகிறோம்', lawful_basis: 'எங்கள் சட்ட அடிப்படை', sources: 'உங்கள் தரவை நாங்கள் எங்கிருந்து பெறுகிறோம்', recipients: 'நாங்கள் இதை யாருடன் பகிர்கிறோம்', transfers: 'சர்வதேசப் பரிமாற்றங்கள்', retention: 'நாங்கள் இதை எவ்வளவு காலம் வைத்திருக்கிறோம்', rights: 'உங்கள் உரிமைகளும் அவற்றைப் பயன்படுத்தும் முறையும்', withdraw_consent: 'ஒப்புதலைத் திரும்பப் பெறுதல்', complaints: 'புகார்கள்', grievance_officer: 'குறை தீர்த்தல்', statutory_requirement: 'நீங்கள் எங்களுக்குத் தரவைக் கொடுக்க வேண்டுமா?', automated_decisions: 'தானியங்கி முடிவுகளும் விவரக்குறிப்பும்', children: 'குழந்தைகளின் தரவு', languages: 'இந்த அறிவிப்பின் மொழி', changes: 'இந்த அறிவிப்பில் மாற்றங்கள்' },
  de: { identity: 'Wer wir sind', contact_dpo: 'So erreichen Sie unser Datenschutzteam', representative: 'Unsere Vertreter in der EU und im Vereinigten Königreich', data_collected: 'Welche personenbezogenen Daten wir erheben', purposes: 'Wofür wir sie verwenden', lawful_basis: 'Unsere Rechtsgrundlage', sources: 'Woher wir Ihre Daten haben', recipients: 'An wen wir sie weitergeben', transfers: 'Übermittlungen in andere Länder', retention: 'Wie lange wir sie speichern', rights: 'Ihre Rechte und wie Sie sie ausüben', withdraw_consent: 'Widerruf der Einwilligung', complaints: 'Beschwerden', grievance_officer: 'Beschwerdestelle', statutory_requirement: 'Müssen Sie uns die Daten geben?', automated_decisions: 'Automatisierte Entscheidungen und Profiling', children: 'Daten von Kindern', languages: 'Sprache dieses Hinweises', changes: 'Änderungen dieses Hinweises' },
  fr: { identity: 'Qui sommes-nous', contact_dpo: 'Comment contacter notre équipe chargée de la protection des données', representative: "Nos représentants dans l'UE et au Royaume-Uni", data_collected: 'Les données personnelles que nous collectons', purposes: 'Pourquoi nous les utilisons', lawful_basis: 'Notre base légale', sources: "D'où proviennent vos données", recipients: 'Avec qui nous les partageons', transfers: 'Transferts internationaux', retention: 'Combien de temps nous les conservons', rights: 'Vos droits et comment les exercer', withdraw_consent: 'Retirer votre consentement', complaints: 'Réclamations', grievance_officer: 'Traitement des réclamations', statutory_requirement: 'Êtes-vous obligé de nous fournir ces données ?', automated_decisions: 'Décisions automatisées et profilage', children: 'Données des enfants', languages: 'Langue de cette notice', changes: 'Modifications de cette notice' },
}
const TITLE: Record<string, Record<string, string>> = {
  hi: { app_users: 'ऐप उपयोगकर्ताओं के लिए गोपनीयता सूचना', employees: 'कर्मचारियों के लिए गोपनीयता सूचना', patients: 'मरीज़ों के लिए गोपनीयता सूचना', _: 'गोपनीयता सूचना' },
  mr: { app_users: 'ॲप वापरकर्त्यांसाठी गोपनीयता सूचना', employees: 'कर्मचाऱ्यांसाठी गोपनीयता सूचना', patients: 'रुग्णांसाठी गोपनीयता सूचना', _: 'गोपनीयता सूचना' },
  ta: { app_users: 'செயலிப் பயனர்களுக்கான தனியுரிமை அறிவிப்பு', employees: 'ஊழியர்களுக்கான தனியுரிமை அறிவிப்பு', patients: 'நோயாளிகளுக்கான தனியுரிமை அறிவிப்பு', _: 'தனியுரிமை அறிவிப்பு' },
  de: { app_users: 'Datenschutzhinweis für App-Nutzer', employees: 'Datenschutzhinweis für Beschäftigte', patients: 'Datenschutzhinweis für Patienten', _: 'Datenschutzhinweis' },
  fr: { app_users: "Notice de confidentialité pour les utilisateurs de l'application", employees: 'Notice de confidentialité pour les salariés', patients: 'Notice de confidentialité pour les patients', _: 'Notice de confidentialité' },
}
const INTRO: Record<string, { base: string; dpdp: string; gdpr: string }> = {
  hi: { base: 'यह सूचना सरल शब्दों में बताती है कि हम आपके बारे में कौन-सा व्यक्तिगत डेटा एकत्र करते हैं, उसका उपयोग क्यों करते हैं, उसे किसके साथ साझा करते हैं, कितने समय तक रखते हैं और आप अपने अधिकारों का उपयोग कैसे कर सकते हैं।', dpdp: ' यह भारत के डिजिटल व्यक्तिगत डेटा संरक्षण अधिनियम, 2023 (DPDP अधिनियम) के तहत एक स्वतंत्र सूचना है।', gdpr: ' इसमें EU GDPR के अनुच्छेद 13 और 14 के तहत आवश्यक जानकारी भी दी गई है।' },
  mr: { base: 'ही सूचना सोप्या शब्दांत सांगते की आम्ही तुमच्याबद्दल कोणता वैयक्तिक डेटा गोळा करतो, तो का वापरतो, कोणासोबत शेअर करतो, किती काळ ठेवतो आणि तुम्ही तुमचे अधिकार कसे वापरू शकता.', dpdp: ' ही भारताच्या डिजिटल वैयक्तिक डेटा संरक्षण अधिनियम, 2023 (DPDP अधिनियम) अंतर्गत स्वतंत्र सूचना आहे.', gdpr: ' यात EU GDPR च्या कलम 13 आणि 14 नुसार आवश्यक माहितीही दिली आहे.' },
  ta: { base: 'இந்த அறிவிப்பு, உங்களைப் பற்றி நாங்கள் என்ன தனிப்பட்ட தரவைச் சேகரிக்கிறோம், ஏன் பயன்படுத்துகிறோம், யாருடன் பகிர்கிறோம், எவ்வளவு காலம் வைத்திருக்கிறோம், உங்கள் உரிமைகளை எப்படிப் பயன்படுத்தலாம் என்பதை எளிய சொற்களில் விளக்குகிறது.', dpdp: ' இது இந்தியாவின் டிஜிட்டல் தனிநபர் தரவுப் பாதுகாப்புச் சட்டம், 2023 (DPDP சட்டம்) கீழ் வழங்கப்படும் தனி அறிவிப்பு.', gdpr: ' EU GDPR பிரிவுகள் 13, 14 கோரும் தகவல்களும் இதில் உள்ளன.' },
  de: { base: 'Dieser Hinweis erklärt in einfachen Worten, welche personenbezogenen Daten wir über Sie erheben, wofür wir sie verwenden, an wen wir sie weitergeben, wie lange wir sie speichern und wie Sie Ihre Rechte ausüben können.', dpdp: ' Er ist ein eigenständiger Hinweis nach dem indischen Digital Personal Data Protection Act 2023 (DPDP Act).', gdpr: ' Er enthält die nach Art. 13 und 14 DSGVO erforderlichen Informationen.' },
  fr: { base: 'Cette notice explique simplement quelles données personnelles nous collectons à votre sujet, pourquoi nous les utilisons, avec qui nous les partageons, combien de temps nous les conservons et comment exercer vos droits.', dpdp: " Il s'agit d'une notice autonome au sens de la loi indienne Digital Personal Data Protection Act 2023 (DPDP Act).", gdpr: ' Elle fournit les informations exigées par les articles 13 et 14 du RGPD.' },
}
const PHRASES: Record<string, Array<[string, string]>> = {
  hi: [['**EU representative (GDPR Art. 27):**', '**EU प्रतिनिधि (GDPR अनु. 27):**'], ['**Data Protection Officer:**', '**डेटा संरक्षण अधिकारी:**'], ['**Privacy team:**', '**गोपनीयता टीम:**'], ['**In India (DPDP Act)** you can:', '**भारत में (DPDP अधिनियम)** आप:'], ['**In the EU (GDPR)** you can:', '**EU में (GDPR)** आप:'], ['| Personal data | What we use it for |', '| व्यक्तिगत डेटा | हम इसका उपयोग किसके लिए करते हैं |'], ['**In India:**', '**भारत में:**'], ['**In the EU:**', '**EU में:**'], ['Version ', 'संस्करण '], [' · Effective ', ' · प्रभावी तिथि: ']],
  mr: [['**EU representative (GDPR Art. 27):**', '**EU प्रतिनिधी (GDPR कलम 27):**'], ['**Data Protection Officer:**', '**डेटा संरक्षण अधिकारी:**'], ['**Privacy team:**', '**गोपनीयता टीम:**'], ['**In India (DPDP Act)** you can:', '**भारतात (DPDP अधिनियम)** तुम्ही:'], ['**In the EU (GDPR)** you can:', '**EU मध्ये (GDPR)** तुम्ही:'], ['| Personal data | What we use it for |', '| वैयक्तिक डेटा | आम्ही तो कशासाठी वापरतो |'], ['**In India:**', '**भारतात:**'], ['**In the EU:**', '**EU मध्ये:**'], ['Version ', 'आवृत्ती '], [' · Effective ', ' · लागू दिनांक: ']],
  ta: [['**EU representative (GDPR Art. 27):**', '**EU பிரதிநிதி (GDPR பிரிவு 27):**'], ['**Data Protection Officer:**', '**தரவுப் பாதுகாப்பு அலுவலர்:**'], ['**Privacy team:**', '**தனியுரிமைக் குழு:**'], ['**In India:**', '**இந்தியாவில்:**'], ['**In the EU:**', '**ஐரோப்பிய ஒன்றியத்தில்:**'], ['Version ', 'பதிப்பு '], [' · Effective ', ' · நடைமுறை தேதி: ']],
  de: [['**EU representative (GDPR Art. 27):**', '**EU-Vertreter (Art. 27 DSGVO):**'], ['**Data Protection Officer:**', '**Datenschutzbeauftragte:**'], ['**Privacy team:**', '**Datenschutzteam:**'], ['**In India (DPDP Act)** you can:', '**In Indien (DPDP Act)** können Sie:'], ['**In the EU (GDPR)** you can:', '**In der EU (DSGVO)** können Sie:'], ['| Personal data | What we use it for |', '| Personenbezogene Daten | Wofür wir sie verwenden |'], ['**In India:**', '**In Indien:**'], ['**In the EU:**', '**In der EU:**'], ['Version ', 'Version '], [' · Effective ', ' · gültig ab ']],
  fr: [['**EU representative (GDPR Art. 27):**', '**Représentant dans l’UE (art. 27 RGPD) :**'], ['**Data Protection Officer:**', '**Délégué à la protection des données :**'], ['**Privacy team:**', '**Équipe protection des données :**'], ['**In India (DPDP Act)** you can:', '**En Inde (DPDP Act)**, vous pouvez :'], ['**In the EU (GDPR)** you can:', '**Dans l’UE (RGPD)**, vous pouvez :'], ['| Personal data | What we use it for |', '| Données personnelles | Pourquoi nous les utilisons |'], ['**In India:**', '**En Inde :**'], ['**In the EU:**', '**Dans l’UE :**'], ['Version ', 'Version '], [' · Effective ', ' · en vigueur le ']],
}
export const FULL_TRANSLATION = Object.keys(HEAD)
const BANNER = '> **Translated draft — needs native-speaker review.**'

function translateBody(ctx: Ctx, en: string, lang: string, audience: string, baseVersion: number): string {
  const name = langName(ctx, lang)
  const H = HEAD[lang]
  const titles = Object.fromEntries(ctx.catalog.noticeSections.map((s) => [s.title, s.key]))
  const banner = H
    ? `${BANNER} AI translation of English version ${baseVersion} into ${name}. Headings and standard wording are translated; details taken from the register are still in English for the reviewer to finish.`
    : `${BANNER} ${name} is not yet covered by the demo translator, so the text below is still in English. In production this runs through IndicTrans2 or Bhashini; a native speaker then reviews it.`
  const out: string[] = [banner, '']
  for (const line of en.split('\n')) {
    if (!H) {
      out.push(line)
      continue
    }
    let l = line
    if (l.startsWith('# ')) l = `# ${TITLE[lang]?.[audience] || `${TITLE[lang]?._ || ''}: ${l.slice(2)}`}`
    else if (l.startsWith('## ')) {
      const key = titles[l.slice(3).trim()]
      if (key && H[key]) l = `## ${H[key]}`
    } else if (l.startsWith('This notice explains, in plain words')) {
      const i = INTRO[lang]
      l = i.base + (l.includes('DPDP Act') ? i.dpdp : '') + (l.includes('Articles 13 and 14') ? i.gdpr : '')
    } else for (const [from, to] of PHRASES[lang] || []) if (l.includes(from)) l = l.split(from).join(to)
    out.push(l)
  }
  return out.join('\n')
}

// ------------------------------------------------------------------ records
function getNotice(ctx: Ctx, id: string): Rec<any> {
  const n = ctx.store.get<any>(id)
  if (!n || n.type !== N || n.orgId !== orgId(ctx)) throw new ApiError(404, 'Notice not found')
  return n
}

function versionsOf(ctx: Ctx, noticeId: string, language?: string) {
  return ctx.store.list<any>(NV, orgId(ctx), (d: any) => d.noticeId === noticeId && (!language || d.language === language)).sort((a, b) => b.data.version - a.data.version || b.createdAt.localeCompare(a.createdAt))
}

function latest(ctx: Ctx, noticeId: string, language = 'en') {
  return versionsOf(ctx, noticeId, language)[0] || null
}

async function generateDraft(ctx: Ctx, n: Rec<any>, opts: { at?: string; acts?: Rec<any>[]; version?: number; strip?: boolean } = {}) {
  const cur = latest(ctx, n.id, 'en')
  const reuse = cur && ['draft', 'in_review'].includes(cur.data.status) && !opts.version
  const version = opts.version || (reuse ? cur!.data.version : Math.max(cur?.data.version || 0, n.data.currentVersion || 0) + 1)
  const g = generateNotice(ctx, n, { version, acts: opts.acts, effective: opts.at ? new Date(opts.at) : undefined })
  let body = await ctx.ai.text({
    task: 'notices.draftNotice',
    prompt: `Write a plain-language privacy notice for ${audienceOf(n.data.audience).label} of ${ctx.org!.data.name}, using ONLY the facts in this draft built from the register. Keep every heading, keep "⚠" notes where facts are missing.\n\n${g.body}`,
    fallback: () => g.body,
  })
  if (opts.strip) body = stripNotes(body)
  const data = { noticeId: n.id, version, language: 'en', bodyMd: body, origin: 'ai', status: 'draft', snapshot: g.snapshot, scope: g.scope, createdBy: 'AI assistant', approvedBy: null, approvedAt: null }
  const v = reuse ? ctx.store.update(cur!.id, { ...data, regeneratedAt: new Date().toISOString() }) : ctx.store.create(NV, orgId(ctx), data, { at: opts.at })
  ctx.store.update(n.id, { currentVersion: version, status: 'draft', lastGeneratedAt: opts.at || new Date().toISOString() }, { silent: !!opts.at, at: opts.at })
  return v
}

/** Remove "⚠ Draft note" lines and fill missing facts with neutral wording (used for seeded published versions). */
function stripNotes(body: string) {
  return body
    .split('\n')
    .filter((l) => !l.startsWith('> ⚠'))
    .join('\n')
    .replace(/\*\*⚠ Needs your input:\*\* no retention period in the register yet/g, 'only as long as we need it for this purpose, then we delete it')
    .replace(/\n{3,}/g, '\n\n')
}

function publishNotice(ctx: Ctx, n: Rec<any>, opts: { at?: string; by?: string } = {}) {
  const at = opts.at || new Date().toISOString()
  const by = opts.by || ctx.actor
  const en = latest(ctx, n.id, 'en')
  if (!en || en.data.status !== 'approved') throw new ApiError(400, 'Approve the English text before publishing')
  const version = en.data.version
  const langs = ['en', ...(n.data.languages || []).filter((l: string) => l !== 'en')]
  const published: string[] = []
  const skipped: string[] = []
  const slug = (ctx.org!.data as any).slug
  for (const lang of langs) {
    const v = lang === 'en' ? en : versionsOf(ctx, n.id, lang).find((x) => x.data.version === version && x.data.status === 'approved')
    if (!v) {
      if (lang !== 'en') skipped.push(lang)
      continue
    }
    for (const d of ctx.store.list<any>('document', orgId(ctx), { kind: 'notice', key: `notice:${n.data.audience}`, language: lang, status: 'published' } as any)) ctx.store.update(d.id, { status: 'retired', retiredAt: at }, { silent: true })
    for (const r of ctx.store.list<any>(REL, orgId(ctx), { noticeId: n.id, language: lang, current: true } as any)) ctx.store.update(r.id, { current: false }, { silent: true })
    const contentHash = ctx.hash(v.data.bodyMd)
    const url = `/p/${slug}/notice?audience=${n.data.audience}&lang=${lang}`
    const doc = ctx.store.create('document', orgId(ctx), { kind: 'notice', key: `notice:${n.data.audience}`, version, title: lang === 'en' ? n.data.title : `${n.data.title} (${langName(ctx, lang)})`, language: lang, audience: n.data.audience, bodyMd: v.data.bodyMd, status: 'published', publishedAt: at, requiresAttestation: false, contentHash, url, sourceType: N, sourceId: n.id }, { at: opts.at, silent: !!opts.at })
    ctx.store.create(REL, orgId(ctx), { noticeId: n.id, audience: n.data.audience, title: n.data.title, version, language: lang, languageName: langName(ctx, lang), bodyMd: v.data.bodyMd, publishedAt: at, publishedBy: by, contentHash, current: true, documentId: doc.id }, { at: opts.at, silent: true })
    for (const old of versionsOf(ctx, n.id, lang)) if (old.id !== v.id && old.data.status === 'published') ctx.store.update(old.id, { status: 'superseded' }, { silent: true })
    ctx.store.update(v.id, { status: 'published', publishedAt: at, documentId: doc.id, contentHash }, { silent: true })
    published.push(lang)
  }
  const updated = ctx.store.update(n.id, { status: 'published', publishedVersion: version, publishedAt: at, publishedBy: by, publishedSnapshot: en.data.snapshot || buildSnapshot(ctx, scopeOf(ctx, n)), publishedLanguages: published, stale: false, staleReasons: [], staleCheckedAt: at }, { silent: !!opts.at, at: opts.at })
  return { notice: updated, published, skipped }
}

// ------------------------------------------------------------------ module
export default defineServerModule({
  id: 'notices',
  publicTypes: [REL],

  actions: {
    async create(ctx, body) {
      const aud = audienceOf(String(body?.audience || ''))
      if (!body?.audience) throw new ApiError(400, 'Choose who the notice is for')
      if (ctx.store.find(N, orgId(ctx), { audience: aud.key })) throw new ApiError(409, `There is already a notice for ${aud.label.toLowerCase()}`)
      const languages = Array.from(new Set(['en', ...((body?.languages as string[]) || [])]))
      const n = ctx.store.create(N, orgId(ctx), { audience: aud.key, title: body?.title || aud.title, languages, status: 'draft', currentVersion: 0, publishedVersion: null, stale: false, staleReasons: [], activityIds: null })
      await generateDraft(ctx, n)
      return ctx.store.get(n.id)
    },

    /** "Generate from the register": a fresh AI draft built from the activities, vendors, flows and contacts. */
    async generate(ctx, body) {
      const n = getNotice(ctx, body?.id)
      const v = await generateDraft(ctx, n)
      return { version: v.data.version, notes: flagCount(v.data.bodyMd) }
    },

    async save(ctx, body) {
      const n = getNotice(ctx, body?.id)
      const lang = body?.language || 'en'
      if (typeof body?.bodyMd !== 'string' || !body.bodyMd.trim()) throw new ApiError(400, 'The notice text is empty')
      const cur = latest(ctx, n.id, lang)
      if (cur && ['draft', 'in_review'].includes(cur.data.status)) {
        return ctx.store.update(cur.id, { bodyMd: body.bodyMd, origin: cur.data.origin === 'ai' ? 'ai_edited' : cur.data.origin, editedBy: ctx.actor, editedAt: new Date().toISOString() })
      }
      if (lang !== 'en') throw new ApiError(400, 'Translate the current English version first')
      const version = Math.max(cur?.data.version || 0, n.data.currentVersion || 0) + 1
      const v = ctx.store.create(NV, orgId(ctx), { noticeId: n.id, version, language: 'en', bodyMd: body.bodyMd, origin: 'human', status: 'draft', snapshot: buildSnapshot(ctx, scopeOf(ctx, n)), createdBy: ctx.actor })
      ctx.store.update(n.id, { currentVersion: version, status: 'draft' })
      return v
    },

    /** Remove the team-only "⚠ Draft note" lines from the English draft. */
    async removeNotes(ctx, body) {
      const n = getNotice(ctx, body?.id)
      const cur = latest(ctx, n.id, 'en')
      if (!cur || !['draft', 'in_review'].includes(cur.data.status)) throw new ApiError(400, 'There is no draft to clean up')
      const bodyMd = cur.data.bodyMd.split('\n').filter((l: string) => !l.startsWith('> ⚠')).join('\n').replace(/\n{3,}/g, '\n\n')
      return ctx.store.update(cur.id, { bodyMd, editedBy: ctx.actor, editedAt: new Date().toISOString() })
    },

    /** Legal approval of the English text, or native-speaker approval of one translation. */
    async approve(ctx, body) {
      const n = getNotice(ctx, body?.id)
      const lang = body?.language || 'en'
      const cur = latest(ctx, n.id, lang)
      if (!cur || !['draft', 'in_review'].includes(cur.data.status)) throw new ApiError(400, 'There is nothing waiting for approval in this language')
      if (lang === 'en') {
        const left = flagCount(cur.data.bodyMd)
        if (left) throw new ApiError(400, `The English text still has ${left} item${left === 1 ? '' : 's'} marked ⚠. Fill them in or remove the draft notes, then approve.`)
        if (cur.data.version !== n.data.currentVersion) throw new ApiError(400, 'This is not the current version')
      } else if (cur.data.version !== n.data.currentVersion) throw new ApiError(400, `This translation is of version ${cur.data.version}, but the English text is now version ${n.data.currentVersion}. Translate it again first.`)
      const bodyMd = lang === 'en' ? cur.data.bodyMd : cur.data.bodyMd.split('\n').filter((l: string) => !l.startsWith(BANNER)).join('\n').replace(/^\n+/, '')
      const v = ctx.store.update(cur.id, { status: 'approved', bodyMd, approvedBy: ctx.actor, approvedAt: new Date().toISOString(), reviewNote: body?.note || (lang === 'en' ? 'Legal review' : 'Native-speaker review') })
      if (lang === 'en') ctx.store.update(n.id, { status: 'approved' })
      return v
    },

    async translate(ctx, body) {
      const n = getNotice(ctx, body?.id)
      const lang = String(body?.language || '')
      if (!lang || lang === 'en') throw new ApiError(400, 'Choose a language')
      const en = latest(ctx, n.id, 'en')
      if (!en) throw new ApiError(400, 'Generate the English notice first')
      const text = await ctx.ai.text({
        task: 'notices.translate',
        prompt: `Translate this privacy notice into ${langName(ctx, lang)}. Keep the Markdown structure, names, emails and links. Start with the line "${BANNER}".\n\n${en.data.bodyMd}`,
        fallback: () => translateBody(ctx, en.data.bodyMd, lang, n.data.audience, en.data.version),
      })
      const existing = versionsOf(ctx, n.id, lang).find((x) => x.data.version === en.data.version && ['draft', 'in_review'].includes(x.data.status))
      const data = { noticeId: n.id, version: en.data.version, language: lang, bodyMd: text, origin: 'ai', status: 'in_review', translatedFrom: en.data.version, createdBy: 'AI assistant', approvedBy: null, approvedAt: null }
      const v = existing ? ctx.store.update(existing.id, data) : ctx.store.create(NV, orgId(ctx), data)
      if (!(n.data.languages || []).includes(lang)) ctx.store.update(n.id, { languages: [...(n.data.languages || ['en']), lang] })
      return v
    },

    async removeLanguage(ctx, body) {
      const n = getNotice(ctx, body?.id)
      if (body?.language === 'en') throw new ApiError(400, 'English cannot be removed')
      return ctx.store.update(n.id, { languages: (n.data.languages || []).filter((l: string) => l !== body?.language) })
    },

    async publish(ctx, body) {
      const n = getNotice(ctx, body?.id)
      const r = publishNotice(ctx, n)
      ctx.store.create('audit', orgId(ctx), { action: 'publish', recType: N, recId: n.id, actor: ctx.actor, summary: `Published "${n.data.title}" version ${r.notice.data.publishedVersion} in ${r.published.map((l) => langName(ctx, l)).join(', ')}` }, { silent: true })
      return r
    },

    async setScope(ctx, body) {
      const n = getNotice(ctx, body?.id)
      return ctx.store.update(n.id, { activityIds: Array.isArray(body?.activityIds) ? body.activityIds : null })
    },

    async refreshStale(ctx) {
      return { changed: refreshStale(ctx) }
    },
  },

  jobs: [{ id: 'notices.stale', everySeconds: 20, run: (ctx) => void refreshStale(ctx) }],

  // ------------------------------------------------------------------ hooks
  gates(ctx): Gate[] {
    const O = orgId(ctx)
    const notices = ctx.store.list<any>(N, O)
    const acts = allActs(ctx)
    const needed = AUDIENCES.filter((a) => acts.some((x) => inScope(a, x)))
    const published = needed.filter((a) => notices.some((n) => n.data.audience === a.key && n.data.publishedVersion))
    const stale = notices.filter((n) => n.data.publishedVersion && staleReasons(ctx, n).length)
    return [
      { phase: 3, label: 'A published notice for every audience in the register', ok: needed.length > 0 && published.length === needed.length, detail: `${published.length} of ${needed.length} audiences (${needed.map((a) => a.label.toLowerCase()).join(', ') || 'none'})`, href: `/o/${O}/notices`, module: 'notices' },
      { phase: 3, label: 'No published notice is out of date', ok: stale.length === 0 && published.length > 0, detail: stale.length ? `Out of date: ${stale.map((n) => n.data.title).join(', ')}` : published.length ? 'All published notices match the register' : 'Nothing published yet', href: `/o/${O}/notices`, module: 'notices' },
    ]
  },

  workItems(ctx): WorkItem[] {
    const O = orgId(ctx)
    const out: WorkItem[] = []
    for (const n of ctx.store.list<any>(N, O)) {
      const href = `/o/${O}/notices/${n.id}`
      const reasons = n.data.publishedVersion ? staleReasons(ctx, n) : []
      if (reasons.length) out.push({ title: `Notice out of date: ${n.data.title} — ${reasons[0]}`, severity: 'high', href, module: 'notices' })
      const waiting = ctx.store.list<any>(NV, O, (d: any) => d.noticeId === n.id && d.language !== 'en' && d.status === 'in_review')
      for (const w of waiting) out.push({ title: `Review the ${langName(ctx, w.data.language)} translation of ${n.data.title}`, severity: 'medium', href, module: 'notices' })
      if (!n.data.publishedVersion) out.push({ title: `Finish and publish: ${n.data.title}`, severity: 'low', href, module: 'notices' })
    }
    return out
  },

  metrics(ctx): Metric[] {
    const O = orgId(ctx)
    const notices = ctx.store.list<any>(N, O)
    return [
      { key: 'notices_published', label: 'Notices published', value: notices.filter((n) => n.data.publishedVersion).length, good: 'up' },
      { key: 'notices_stale', label: 'Notices out of date', value: notices.filter((n) => n.data.publishedVersion && staleReasons(ctx, n).length).length, good: 'down' },
      { key: 'notice_languages', label: 'Notice languages live', value: new Set(ctx.store.list<any>(REL, O, { current: true } as any).map((r) => r.data.language)).size, good: 'up' },
    ]
  },

  // ------------------------------------------------------------------ seed
  async seed(ctx) {
    if (orgId(ctx) === 'org_nirvaya') await seedNirvaya(ctx)
    else if (orgId(ctx) === 'org_kaveri') await seedKaveri(ctx)
  },
})

// ------------------------------------------------------------------ seeds
function seedAudit(ctx: Ctx, at: string, actor: string, action: string, rec: Rec<any>, summary: string) {
  ctx.store.create('audit', orgId(ctx), { action, recType: rec.type, recId: rec.id, actor, summary }, { at, silent: true })
}

/** Approve a version as if a reviewer did it on a past date. */
function seedApprove(ctx: Ctx, v: Rec<any>, by: string, at: string, note: string) {
  const bodyMd = v.data.language === 'en' ? v.data.bodyMd : v.data.bodyMd.split('\n').filter((l: string) => !l.startsWith(BANNER)).join('\n').replace(/^\n+/, '')
  return ctx.store.update(v.id, { status: 'approved', bodyMd, approvedBy: by, approvedAt: at, reviewNote: note }, { silent: true, at })
}

async function seedNirvaya(ctx: Ctx) {
  const O = orgId(ctx)
  const all = allActs(ctx)
  const aud = audienceOf('app_users')
  const pick = (ids: string[]) => all.filter((a) => ids.includes(a.id) && inScope(aud, a))
  const n = ctx.store.create(N, O, { audience: 'app_users', title: aud.title, languages: ['en'], status: 'draft', currentVersion: 0, publishedVersion: null, stale: false, staleReasons: [], activityIds: null, ownerPersonId: 'per_ananya' }, { at: daysAgo(58) })

  // v1 — published 55 days ago, English only (NV-01 … NV-04 existed then)
  const v1at = daysAgo(56)
  const v1 = await generateDraft(ctx, n, { at: v1at, acts: pick(['act_nv01', 'act_nv02', 'act_nv03', 'act_nv04']).map(oldNv02), version: 1, strip: true })
  seedApprove(ctx, v1, 'Ananya Iyer', daysAgo(55.1), 'Legal review')
  publishNotice(ctx, ctx.store.get(n.id)!, { at: daysAgo(55), by: 'Ananya Iyer' })
  seedAudit(ctx, daysAgo(55), 'Ananya Iyer', 'publish', n, `Published "${aud.title}" version 1 in English`)

  // v2 — NV-05 and NV-06 added; published 30 days ago in English and Hindi
  ctx.store.update(n.id, { languages: ['en', 'hi'] }, { silent: true, at: daysAgo(33) })
  const v2at = daysAgo(33)
  const v2 = await generateDraft(ctx, ctx.store.get(n.id)!, { at: v2at, acts: pick(['act_nv01', 'act_nv02', 'act_nv03', 'act_nv04', 'act_nv05', 'act_nv06']).map(oldNv02), version: 2, strip: true })
  seedApprove(ctx, v2, 'Ananya Iyer', daysAgo(31), 'Legal review')
  const hi = ctx.store.create(NV, O, { noticeId: n.id, version: 2, language: 'hi', bodyMd: hindiV2(fmtDay(daysAgo(30))), origin: 'ai_edited', status: 'in_review', translatedFrom: 2, createdBy: 'AI assistant', editedBy: 'Sahil Mehra' }, { at: daysAgo(32), silent: true })
  seedApprove(ctx, hi, 'Sahil Mehra', daysAgo(31), 'Native-speaker review (Hindi)')
  publishNotice(ctx, ctx.store.get(n.id)!, { at: daysAgo(30), by: 'Ananya Iyer' })
  seedAudit(ctx, daysAgo(30), 'Ananya Iyer', 'publish', n, `Published "${aud.title}" version 2 in English and हिन्दी (Hindi)`)

  // Marathi — AI translated draft waiting for a native speaker
  const enV2 = latest(ctx, n.id, 'en')!
  ctx.store.create(NV, O, { noticeId: n.id, version: 2, language: 'mr', bodyMd: translateBody(ctx, enV2.data.bodyMd, 'mr', 'app_users', 2), origin: 'ai', status: 'in_review', translatedFrom: 2, createdBy: 'AI assistant' }, { at: daysAgo(6), silent: true })
  ctx.store.update(n.id, { languages: ['en', 'hi', 'mr'] }, { silent: true, at: daysAgo(6) })
  seedAudit(ctx, daysAgo(6), 'Rhea Dsouza', 'create', n, `Asked the AI to translate "${aud.title}" into मराठी (Marathi)`)

  // The register changed after v2 (NV-02 retention, NV-07 added) → the notice is out of date.
  refreshStale(ctx)

  // Employees — draft generated from the register (no staff activity yet, so the checklist shows gaps)
  const emp = audienceOf('employees')
  const e = ctx.store.create(N, O, { audience: 'employees', title: emp.title, languages: ['en'], status: 'draft', currentVersion: 0, publishedVersion: null, stale: false, staleReasons: [], activityIds: null, ownerPersonId: 'per_sunita' }, { at: daysAgo(3) })
  await generateDraft(ctx, e, { at: daysAgo(3) })
  seedAudit(ctx, daysAgo(3), 'Rhea Dsouza', 'create', e, `Generated a first draft of "${emp.title}" from the register`)
}

/** The published notices were written when NV-02 kept analytics for 13 months — the register says 25 now. */
function oldNv02(a: Rec<any>): Rec<any> {
  return a.id === 'act_nv02' ? { ...a, data: { ...a.data, retentionPeriod: '13 months in Amplio Analytics', retentionDays: 395 } } : a
}

async function seedKaveri(ctx: Ctx) {
  const aud = audienceOf('patients')
  const n = ctx.store.create(N, orgId(ctx), { audience: 'patients', title: aud.title, languages: ['en', 'kn'], status: 'draft', currentVersion: 0, publishedVersion: null, stale: false, staleReasons: [], activityIds: null }, { at: daysAgo(4) })
  await generateDraft(ctx, n, { at: daysAgo(4) })
}

function hindiV2(date: string) {
  return `# ऐप उपयोगकर्ताओं के लिए गोपनीयता सूचना

**Nirvaya Health Technologies Private Limited** ("Nirvaya Health", "हम") · संस्करण 2 · प्रभावी तिथि: ${date}

यह सूचना सरल शब्दों में बताती है कि जब आप हमारा ऐप या सेवाएँ इस्तेमाल करते हैं, तो हम आपके बारे में कौन-सा व्यक्तिगत डेटा एकत्र करते हैं, उसका उपयोग क्यों करते हैं, उसे किसके साथ साझा करते हैं, कितने समय तक रखते हैं और आप अपने अधिकारों का उपयोग कैसे कर सकते हैं। यह भारत के डिजिटल व्यक्तिगत डेटा संरक्षण अधिनियम, 2023 (DPDP अधिनियम) के तहत एक स्वतंत्र सूचना है। इसमें EU GDPR के अनुच्छेद 13 और 14 के तहत आवश्यक जानकारी भी दी गई है।

## हम कौन हैं
Nirvaya Health Technologies Private Limited, WorkNest Co-working, Baner Road, Pune 411045, महाराष्ट्र, भारत। वेबसाइट: https://nirvaya.demo। आपका व्यक्तिगत डेटा क्यों और कैसे इस्तेमाल होगा, यह हम तय करते हैं — GDPR के तहत हम "कंट्रोलर" और DPDP अधिनियम के तहत "डेटा फ़िड्यूशरी" हैं।

Nirvaya Insights के लिए हम Pune University Hospital के साथ संयुक्त नियंत्रक (joint controllers) के रूप में काम करते हैं। इसके बारे में आप हम दोनों में से किसी से भी संपर्क कर सकते हैं।

## हमारी गोपनीयता टीम से कैसे संपर्क करें
- **डेटा संरक्षण अधिकारी:** Ananya Iyer — dpo@nirvaya.demo · +91 20 4000 1100
- **गोपनीयता टीम:** privacy@nirvaya.demo

## यूरोपीय संघ और यूके में हमारे प्रतिनिधि
- **EU प्रतिनिधि (GDPR अनु. 27):** EuroRep Privacy GmbH (Jonas Weber) — nirvaya@eurorep.demo · +49 30 5550 2200

## हम कौन-सा व्यक्तिगत डेटा एकत्र करते हैं
| व्यक्तिगत डेटा | हम इसका उपयोग किसके लिए करते हैं |
| --- | --- |
| पहचान (नाम, जन्म तिथि, लिंग) | साइकिल ट्रैकिंग, Nirvaya for Employers, इंडिया न्यूज़लेटर, क्लिनिक के साथ रिपोर्ट साझा करना |
| संपर्क विवरण (ईमेल, फ़ोन, पता) | साइकिल ट्रैकिंग, Nirvaya for Employers, इंडिया न्यूज़लेटर, क्लिनिक के साथ रिपोर्ट साझा करना |
| रोज़गार (पद, नियोक्ता) | Nirvaya for Employers |
| स्थान का डेटा | ऐप के भीतर एनालिटिक्स |
| डिवाइस और ऑनलाइन पहचानकर्ता (IP, डिवाइस ID) | साइकिल ट्रैकिंग, ऐप के भीतर एनालिटिक्स, Nirvaya Insights |
| ऐप के उपयोग से जुड़ा डेटा | ऐप के भीतर एनालिटिक्स, Nirvaya Insights |
| सिस्टम और एक्सेस लॉग | ऐप के भीतर एनालिटिक्स |
| स्वास्थ्य और चिकित्सा डेटा ● | साइकिल ट्रैकिंग, Nirvaya Insights, Nirvaya for Employers, क्लिनिक के साथ रिपोर्ट साझा करना |
| प्रजनन और यौन स्वास्थ्य (मासिक चक्र, प्रजनन क्षमता, गर्भावस्था) ● | साइकिल ट्रैकिंग, Nirvaya Insights, Nirvaya for Employers, क्लिनिक के साथ रिपोर्ट साझा करना |
| यौन जीवन ● | साइकिल ट्रैकिंग |

● संवेदनशील डेटा। हम इसका उपयोग केवल यहाँ बताए गए उद्देश्यों के लिए करते हैं, जहाँ कानून कहता है वहाँ आपकी स्पष्ट सहमति से, और इसे अतिरिक्त सुरक्षा के साथ रखते हैं।

## हम इसका उपयोग क्यों करते हैं
- **साइकिल ट्रैकिंग** — ताकि आप पीरियड, लक्षण, मूड और प्रजनन संकेत दर्ज कर सकें और ऐप आपके अगले पीरियड और फ़र्टाइल विंडो का अनुमान लगा सके।
- **ऐप के भीतर एनालिटिक्स** — यह समझने के लिए कि आप ऐप कैसे इस्तेमाल करते हैं (स्क्रीन, फ़ीचर और फ़नल), ताकि प्रोडक्ट टीम उसे बेहतर बना सके।
- **Nirvaya Insights (PCOS पैटर्न संकेत)** — ऐसे चक्र पैटर्न पहचानने के लिए जो PCOS की ओर इशारा कर सकते हैं, ताकि आप डॉक्टर से बात कर सकें, और अस्पताल की शोध टीम के साथ मॉडल को बेहतर बनाने के लिए।
- **Nirvaya for Employers** — नियोक्ता ग्राहकों के कर्मचारियों को ऐप उपलब्ध कराने और नियोक्ताओं को केवल समग्र (aggregate) वेलबीइंग डैशबोर्ड देने के लिए।
- **इंडिया न्यूज़लेटर** — भारत में सब्सक्राइबर्स को मासिक वेलबीइंग न्यूज़लेटर और प्रोडक्ट समाचार भेजने के लिए।
- **क्लिनिक के साथ रिपोर्ट साझा करना** — जब आप चाहें, अपनी साइकिल रिपोर्ट अपने फ़र्टिलिटी क्लिनिक के साथ साझा करने के लिए।

## हमारा कानूनी आधार
DPDP अधिनियम के तहत हम इन सभी उद्देश्यों के लिए आपकी **सहमति** (धारा 6) पर निर्भर करते हैं। EU के उपयोगकर्ताओं के लिए GDPR के तहत भी आधार आपकी सहमति है (अनु. 6(1)(a)), और स्वास्थ्य डेटा के लिए आपकी स्पष्ट सहमति (अनु. 9(2)(a))। इंडिया न्यूज़लेटर पर GDPR लागू नहीं होता।

## हमें आपका डेटा कहाँ से मिलता है
- आपसे, जब आप साइन अप करते हैं, हमारी सेवाएँ इस्तेमाल करते हैं या हमसे संपर्क करते हैं
- हमारे द्वारा तैयार, जैसे अनुमान और आँकड़े
- आपके डिवाइस से, जैसे डिवाइस मॉडल और ऐप इवेंट
- किसी अन्य संगठन से — Nirvaya for Employers के लिए (आपका नियोक्ता, जब वह आपको नामांकित करता है)

## हम इसे किसके साथ साझा करते हैं
हम व्यक्तिगत डेटा केवल उन्हीं संगठनों के साथ साझा करते हैं जो हमारी सेवाएँ देने में मदद करते हैं, और वह भी ऐसे अनुबंधों के तहत जो डेटा की रक्षा करते हैं:
- **Google Cloud** (संयुक्त राज्य अमेरिका) — सेवा प्रदाता, हमारे निर्देशों पर काम करता है: क्लाउड होस्टिंग (मुंबई और फ़्रैंकफ़र्ट), BigQuery, Vertex AI, Google Workspace
- **Amplio Analytics Inc.** (संयुक्त राज्य अमेरिका) — सेवा प्रदाता: प्रोडक्ट एनालिटिक्स SDK और डैशबोर्ड
- **CrashLens Inc.** (संयुक्त राज्य अमेरिका) — सेवा प्रदाता: क्रैश और एरर रिपोर्टिंग SDK
- **Pune University Hospital** (भारत) — संयुक्त नियंत्रक, हम मिलकर तय करते हैं कि डेटा कैसे इस्तेमाल होगा: Nirvaya Insights के लिए क्लिनिकल शोध साझेदार
- **Postwave Communications Pvt Ltd** (भारत) — सेवा प्रदाता: ईमेल न्यूज़लेटर प्लेटफ़ॉर्म
- आपके द्वारा चुना गया स्वास्थ्य सेवा प्रदाता, जब आप हमसे अपनी जानकारी उनके साथ साझा करने को कहते हैं

## अंतरराष्ट्रीय स्थानांतरण
- **जर्मनी → भारत** (पुणे के सपोर्ट इंजीनियर, साइकिल ट्रैकिंग के लिए): EU मानक संविदात्मक खंड (Standard Contractual Clauses), स्थानांतरण प्रभाव आकलन के साथ।
- **जर्मनी → संयुक्त राज्य अमेरिका** (Amplio Analytics Inc., ऐप के भीतर एनालिटिक्स के लिए): EU मानक संविदात्मक खंड।
- **भारत → संयुक्त राज्य अमेरिका** (Amplio Analytics Inc. और CrashLens Inc.): DPDP अधिनियम के तहत अनुमत — इस देश पर कोई प्रतिबंध लागू नहीं है।

## हम इसे कितने समय तक रखते हैं
- **साइकिल ट्रैकिंग:** जब तक आपका खाता सक्रिय है, उसके बाद 30 दिन
- **ऐप के भीतर एनालिटिक्स:** Amplio Analytics में 13 महीने
- **Nirvaya Insights:** मॉडल सत्यापन के लिए प्रशिक्षण स्नैपशॉट 3 साल तक
- **Nirvaya for Employers:** नियोक्ता अनुबंध की अवधि और उसके बाद 90 दिन
- **इंडिया न्यूज़लेटर:** जब तक आप अनसब्सक्राइब नहीं करते, उसके बाद 30 दिन
- **क्लिनिक के साथ रिपोर्ट साझा करना:** केवल उतने समय तक जितना इस उद्देश्य के लिए ज़रूरी है, फिर हम इसे हटा देते हैं

## आपके अधिकार और उनका उपयोग कैसे करें
**भारत में (DPDP अधिनियम)** आप:
- अपने डेटा और उसके उपयोग का सारांश माँग सकते हैं (धारा 11)
- अपना डेटा सुधारने, पूरा करने या अपडेट करने को कह सकते हैं (धारा 12)
- अपना डेटा मिटाने को कह सकते हैं (धारा 12(3))
- शिकायत दर्ज कर सकते हैं (धारा 13)
- अपनी ओर से कार्य करने के लिए किसी व्यक्ति को नामित कर सकते हैं (धारा 14)
- अपनी सहमति वापस ले सकते हैं (धारा 6(4))

**EU में (GDPR)** आप अपने डेटा की प्रति माँगने, उसे सुधारने या मिटाने, प्रोसेसिंग सीमित करने, डेटा पोर्टेबिलिटी, आपत्ति करने, स्वचालित निर्णय की मानवीय समीक्षा और सहमति वापस लेने के अधिकार का उपयोग कर सकते हैं (अनु. 7(3), 15–22)।

किसी अधिकार का उपयोग करने के लिए हमारा [अनुरोध फ़ॉर्म](/p/nirvaya/request) भरें या dpo@nirvaya.demo पर ईमेल करें। हम 30 दिनों के भीतर जवाब देते हैं। हम पहले आपकी पहचान की पुष्टि करने को कह सकते हैं।

## सहमति वापस लेना
जहाँ हम आपकी सहमति पर निर्भर हैं, वहाँ आप उसे कभी भी उतनी ही आसानी से वापस ले सकते हैं जितनी आसानी से आपने दी थी। इससे पहले की प्रोसेसिंग पर असर नहीं पड़ता; इसके बाद हम डेटा का उपयोग बंद कर देते हैं और उसे हटा देते हैं, जब तक कि कोई कानून हमें उसे रखने को न कहे (DPDP धारा 6(4)–(6))।
- **साइकिल ट्रैकिंग:** ऐप में Settings → Privacy → Withdraw consent चुनें — प्रोसेसिंग रुक जाती है और डेटा हटाने का विकल्प मिलता है।
- कभी भी: हमारा [अनुरोध फ़ॉर्म](/p/nirvaya/request) इस्तेमाल करें या dpo@nirvaya.demo पर लिखें।

## शिकायतें
- **भारत में:** यदि आप हमारे शिकायत निवारण से संतुष्ट नहीं हैं, तो आप भारत के डेटा संरक्षण बोर्ड (Data Protection Board of India) से शिकायत कर सकते हैं।
- **EU में:** आप उस देश के डेटा संरक्षण प्राधिकरण से शिकायत कर सकते हैं जहाँ आप रहते या काम करते हैं — जैसे जर्मनी में आपके राज्य का प्राधिकरण, फ़्रांस में CNIL या स्पेन में AEPD।

## शिकायत निवारण
कृपया पहले हमारे शिकायत अधिकारी से संपर्क करें: **Ananya Iyer** — grievance@nirvaya.demo · +91 20 4000 1101। हम 30 दिनों के भीतर जवाब देते हैं।

## क्या आपको हमें डेटा देना ज़रूरी है?
आपको हमें अपना व्यक्तिगत डेटा देना ज़रूरी नहीं है। जहाँ हम आपकी सहमति माँगते हैं, वहाँ "नहीं" कहने पर केवल वही सुविधा बंद होती है।

## स्वचालित निर्णय और प्रोफ़ाइलिंग
हम आपके बारे में ऐसे निर्णय नहीं लेते जो केवल स्वचालित प्रोसेसिंग पर आधारित हों और आप पर कानूनी या उतना ही गंभीर प्रभाव डालें।

हम इनके लिए स्वचालित विश्लेषण (प्रोफ़ाइलिंग) का उपयोग करते हैं: साइकिल ट्रैकिंग, ऐप के भीतर एनालिटिक्स, Nirvaya Insights।

## बच्चों का डेटा
हमारा ऐप 13 वर्ष और उससे अधिक उम्र के लोगों के लिए है। DPDP अधिनियम के तहत 18 वर्ष से कम उम्र का हर व्यक्ति बच्चा है: किसी बच्चे का डेटा इस्तेमाल करने से पहले हमें माता-पिता या कानूनी अभिभावक की सत्यापन योग्य सहमति चाहिए, और हम बच्चों को ट्रैक नहीं करते और न ही उन्हें लक्षित विज्ञापन दिखाते हैं। EU में जर्मनी में 16, फ़्रांस में 15 और स्पेन में 14 वर्ष से कम उम्र के बच्चों के लिए माता-पिता की सहमति ज़रूरी है।

## इस सूचना की भाषा
यह सूचना अंग्रेज़ी और हिन्दी में उपलब्ध है। आप इस पेज के ऊपर भाषा बदल सकते हैं।

## इस सूचना में बदलाव
यह संस्करण 2 है, जो ${date} से प्रभावी है। महत्वपूर्ण बदलाव लागू होने से पहले हम आपको ऐप में या ईमेल से बताएँगे। पिछले संस्करण हमारे [प्राइवेसी सेंटर](/p/nirvaya/notice?audience=app_users) पर उपलब्ध हैं।`
}
