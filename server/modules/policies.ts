// Server module: policies — policy library ("Draft my policies"), versions, approval and publishing,
// the retention schedule, lawful-basis suggestions and legitimate-interests assessments (LIA).
// Feature reference: docs/MODULES.md §9, ../automation-plan.md 5.1 and 5.3.
import { ApiError, daysAgo, daysFromNow, defineServerModule } from '../core/module'
import type { Ctx, Gate, Metric, Rec, WorkItem } from '../core/module'
import { policyPlaceholders } from '../catalog'

const P = 'policies.policy'
const V = 'policies.version'
const RS = 'policies.retention'
const LB = 'policies.lawful_basis'
const LIA = 'policies.lia'

/** The policies an organisation needs before Phase 3 can close. */
const CORE = ['data_protection_policy', 'information_security_policy', 'retention_policy', 'breach_response_procedure', 'dsr_procedure']
export const FLAG = '⚠ Needs your input'

// ------------------------------------------------------------------ templates
interface Tpl {
  key: string
  title: string
  kind: 'policy' | 'standard' | 'procedure'
  summary: string
  body: string
  extra?: boolean
}

/** A children's-data standard (automation-plan 5.3) that the catalog does not ship yet. */
const EXTRA_TEMPLATES: Tpl[] = [
  {
    key: 'children_data_standard',
    title: "Children's Data Standard",
    kind: 'standard',
    extra: true,
    summary: 'How we handle data about under-18s: age checks, verifiable parental consent (DPDP Rule 10), no tracking or targeted ads, and the Fourth Schedule exemptions.',
    body: `# Children's Data Standard

**Organisation:** {{org.legalName}} · **Version date:** {{date}}

## 1. Why this standard exists
Under India's DPDP Act anyone under 18 is a child (s.9). In the EU, each country sets the age at which a child can consent to online services on their own (between 13 and 16). {{org.name}} treats children's data with extra care.

## 2. Where we handle children's data
{{register.childrenActivities}}

## 3. Age checks
- Our services accept users from age {{children.minimumAge}}.
- We ask for the date of birth at sign-up and block anyone below the minimum age.
- If we learn that a user is below the minimum age, we close the account and delete the data within 30 days.

## 4. Verifiable parental consent (DPDP s.9(1), Rule 10)
Before we process the personal data of a user under 18 in India, a parent or lawful guardian must give verifiable consent. We confirm that the person consenting is an identifiable adult using one of these methods:
- **Details we already hold:** the parent is an existing user whose identity and age we have checked.
- **Details the parent gives us:** identity and age details, checked against a reliable source.
- **A virtual token:** an identity and age token from an authorised provider, such as DigiLocker.

Our chosen method: {{children.vpcMethod}}

## 5. What we never do
- Track or monitor the behaviour of children (DPDP s.9(3)).
- Show targeted advertising to children.
- Process children's data in a way likely to harm their well-being.

## 6. Exemptions (DPDP Fourth Schedule)
Some organisations may process children's data without parental consent for narrow purposes — for example clinics and healthcare professionals providing health services, schools for safety and educational activities, and crèches and day-care centres for safety. We record any exemption we rely on in the activity register.

## 7. Responsibilities
The DPO ({{contacts.dpo}}) owns this standard. Product teams check it before launching any feature that children may use.`,
  },
]

/** Org-specific sections the tailoring adds to some templates — they use facts that may be missing. */
const ADDENDA: Record<string, string> = {
  data_protection_policy: `\n\n## 8. Who is responsible in each team\nEach department head is the process owner for the activities of their team:\n\n{{register.departments}}`,
  information_security_policy: `\n\n## Security contacts\n- **Security lead:** {{contacts.security_lead}}\n- **CERT-In point of contact:** {{contacts.cert_in_poc}}`,
  breach_response_procedure: `\n\n## Who to call\n- **Incident lead:** {{contacts.security_lead}}\n- **Privacy lead:** {{contacts.dpo}}\n- **CERT-In point of contact:** {{contacts.cert_in_poc}}`,
  ai_use_policy: `\n\n## AI systems we use today\n{{register.aiSystems}}\n\n**AI lead:** {{contacts.ai_lead}}`,
}

const EXTRA_HINTS: Record<string, string> = {
  'contacts.cert_in_poc': 'the person registered with CERT-In as your point of contact',
  'contacts.ai_lead': 'the person who approves new AI tools',
  'contacts.security_lead': 'the head of security',
  'children.vpcMethod': 'which parental-consent method you use, and since when',
  'children.minimumAge': 'the minimum age of your users',
  'register.departments': 'departments and their heads',
  'register.childrenActivities': "activities that involve children's data",
  'register.aiSystems': 'AI and machine-learning systems',
}

function templates(ctx: Ctx): Tpl[] {
  return [...(ctx.catalog.policyTemplates as Tpl[]), ...EXTRA_TEMPLATES]
}

function templateOf(ctx: Ctx, key: string): Tpl | undefined {
  return templates(ctx).find((t) => t.key === key)
}

// ------------------------------------------------------------------ small helpers
const orgId = (ctx: Ctx) => ctx.org!.id
const acts = (ctx: Ctx) => ctx.store.list<any>('activity', orgId(ctx)).sort((a, b) => String(a.data.ref).localeCompare(String(b.data.ref)))
const nameOf = (ctx: Ctx, id?: string | null) => (id ? ctx.store.get<any>(id)?.data?.name || '' : '')
const countryName = (ctx: Ctx, code?: string) => ctx.catalog.countries.find((c) => c.code === code)?.name || code || ''
const fmtDay = (d: Date | string) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
const labelIn = (list: Array<{ key: string; label: string }>, key: string) => list.find((x) => x.key === key)?.label || key

export function countFlags(text: string): number {
  return (String(text || '').match(/⚠ Needs your input/g) || []).length
}

function flagFor(key: string): string {
  const hint = EXTRA_HINTS[key] || policyPlaceholders[key] || 'a fact that is not in the register yet'
  return `**${FLAG}:** ${hint} \`{{${key}}}\``
}

function contact(ctx: Ctx, kind: string) {
  return ctx.store.find<any>('contact', orgId(ctx), { kind })
}

function personByUser(ctx: Ctx, userId: string) {
  return ctx.store.find<any>('person', orgId(ctx), { userId })
}

/** The person who signs off policies: the client's executive, else the privacy manager. */
function approverPerson(ctx: Ctx) {
  const mem = ctx.store.find<any>('membership', orgId(ctx), { role: 'executive' }) || ctx.store.find<any>('membership', orgId(ctx), { role: 'privacy_manager' })
  return mem ? personByUser(ctx, mem.data.userId) : null
}

/** Default policy owner: the DPO (by name), else the privacy manager. */
function defaultOwner(ctx: Ctx): string | null {
  const dpo = contact(ctx, 'dpo')
  if (dpo) {
    const p = ctx.store.find<any>('person', orgId(ctx), (d: any) => d.name === dpo.data.name)
    if (p) return p.id
  }
  const mem = ctx.store.find<any>('membership', orgId(ctx), { role: 'privacy_manager' })
  return mem ? personByUser(ctx, mem.data.userId)?.id || null : null
}

function securityLead(ctx: Ctx): string | null {
  const dep = ctx.store.find<any>('department', orgId(ctx), (d: any) => /security/i.test(d.name) && !!d.headPersonId)
  const p = dep ? ctx.store.get<any>(dep.data.headPersonId) : null
  return p ? `${p.data.name}, ${p.data.title} (${p.data.email})` : null
}

// ------------------------------------------------------------------ placeholder filling ("Draft my policies")
let draftDate: Date | null = null

function resolver(ctx: Ctx, key: string): string | null {
  const org = ctx.org!.data as any
  const O = orgId(ctx)
  switch (key) {
    case 'org.name':
      return org.name || null
    case 'org.legalName':
      return org.legalName || org.name || null
    case 'org.dsrPublishedDays':
      return org.dsrPublishedDays ? String(org.dsrPublishedDays) : null
    case 'date':
      return fmtDay(draftDate || ctx.now)
    case 'children.minimumAge':
      return org.facts?.minimumAge ? String(org.facts.minimumAge) : null
    case 'contacts.security_lead':
      return securityLead(ctx)
    case 'register.purposes': {
      const list = acts(ctx)
      return list.length ? list.map((a) => `- **${a.data.ref} ${a.data.name}** — ${a.data.purpose || `${FLAG}: purpose not recorded`}`).join('\n') : null
    }
    case 'register.retention': {
      const list = acts(ctx)
      if (!list.length) return null
      return list
        .map((a) =>
          a.data.retentionPeriod
            ? `- **${a.data.ref} ${a.data.name}** — ${a.data.retentionPeriod}`
            : `- **${a.data.ref} ${a.data.name}** — **${FLAG}:** no retention period in the register yet (process owner: ${nameOf(ctx, a.data.processOwnerPersonId) || 'not assigned'})`,
        )
        .join('\n')
    }
    case 'register.vendors': {
      const list = ctx.store.list<any>('vendor', O)
      return list.length ? list.map((v) => `- **${v.data.name}** (${countryName(ctx, v.data.country)}) — ${v.data.services || 'services not recorded'} · DPA: ${String(v.data.dpaStatus || 'none').replace(/_/g, ' ')}`).join('\n') : null
    }
    case 'register.systems': {
      const list = ctx.store.list<any>('system', O)
      return list.length ? list.map((s) => `- **${s.data.name}** — ${s.data.provider || 'in-house'}, ${s.data.region || countryName(ctx, s.data.country)}`).join('\n') : null
    }
    case 'register.departments': {
      const deps = ctx.store.list<any>('department', O)
      if (!deps.length) return null
      return deps
        .filter((d) => !d.data.parentId)
        .map((d) => {
          const kids = deps.filter((k) => k.data.parentId === d.id)
          const head = nameOf(ctx, d.data.headPersonId) || 'no head recorded'
          return `- **${d.data.name}** — ${head}${kids.length ? ` (teams: ${kids.map((k) => k.data.name).join(', ')})` : ''}`
        })
        .join('\n')
    }
    case 'register.childrenActivities': {
      const list = acts(ctx).filter((a) => a.data.children || (a.data.subjectCategories || []).includes('children'))
      return list.length ? list.map((a) => `- **${a.data.ref} ${a.data.name}** — ${a.data.purpose}`).join('\n') : '- No activity in the register involves children today.'
    }
    case 'register.aiSystems': {
      const list = ctx.store.list<any>('system', O, (d: any) => /\b(ml|ai|model|vertex|score|scoring)\b/i.test(`${d.name} ${d.description} ${d.provider}`))
      return list.length ? list.map((s) => `- **${s.data.name}** — ${s.data.description || s.data.provider}`).join('\n') : null
    }
  }
  if (key.startsWith('contacts.')) {
    const c = contact(ctx, key.slice(9))
    return c ? `${c.data.name} (${c.data.email}${c.data.phone ? `, ${c.data.phone}` : ''})` : null
  }
  return null
}

/** Replace {{placeholders}} with org facts. Unknown ones stay visibly flagged — never invented. */
export function fillPlaceholders(ctx: Ctx, body: string): { body: string; filled: string[]; missing: string[] } {
  const filled: string[] = []
  const missing: string[] = []
  const out = body.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_m, key: string) => {
    const v = resolver(ctx, key)
    if (v === null || v === '') {
      if (!missing.includes(key)) missing.push(key)
      return flagFor(key)
    }
    if (!filled.includes(key)) filled.push(key)
    return v
  })
  return { body: out, filled, missing }
}

function factsForPrompt(ctx: Ctx): string {
  const keys = ['org.name', 'org.legalName', 'org.dsrPublishedDays', 'contacts.dpo', 'contacts.grievance_officer', 'register.purposes', 'register.retention', 'register.vendors', 'register.systems', 'register.departments']
  return keys.map((k) => `${k}: ${resolver(ctx, k) ?? '(unknown)'}`).join('\n')
}

async function tailor(ctx: Ctx, t: Tpl, at?: string): Promise<{ body: string; missing: string[]; filled: string[] }> {
  const raw = t.body + (ADDENDA[t.key] || '')
  draftDate = at ? new Date(at) : null
  const local = fillPlaceholders(ctx, raw)
  draftDate = null
  const body = await ctx.ai.text({
    task: 'policies.tailorPolicy',
    prompt: `Tailor this policy template for ${ctx.org!.data.name}. Replace each {{placeholder}} with the facts below. If a fact is missing or unknown, write "**${FLAG}:** <what is needed> \`{{placeholder}}\`" — never invent facts. Keep the structure and headings.\n\nFacts:\n${factsForPrompt(ctx)}\n\nTemplate:\n${raw}`,
    fallback: () => local.body,
  })
  return { body, missing: local.missing, filled: local.filled }
}

// ------------------------------------------------------------------ versions
function versionsOf(ctx: Ctx, policyId: string) {
  return ctx.store.list<any>(V, orgId(ctx), { policyId }).sort((a, b) => b.data.version - a.data.version)
}

function latestVersion(ctx: Ctx, policyId: string) {
  return versionsOf(ctx, policyId)[0] || null
}

function lineStats(a: string, b: string) {
  const A = new Set(a.split('\n'))
  const B = new Set(b.split('\n'))
  let added = 0
  let removed = 0
  for (const l of B) if (!A.has(l)) added++
  for (const l of A) if (!B.has(l)) removed++
  return { added, removed }
}

function getPolicy(ctx: Ctx, id: string): Rec<any> {
  const p = ctx.store.get<any>(id)
  if (!p || p.orgId !== orgId(ctx) || p.type !== P) throw new ApiError(404, 'Policy not found')
  return p
}

/** Create the policy record + version 1 from an AI-tailored template. */
async function draftPolicy(ctx: Ctx, t: Tpl, opts: { at?: string; status?: string } = {}) {
  const existing = ctx.store.find<any>(P, orgId(ctx), { templateKey: t.key })
  if (existing) throw new ApiError(409, `${t.title} is already in your library`)
  const r = await tailor(ctx, t, opts.at)
  const pol = ctx.store.create(
    P,
    orgId(ctx),
    {
      templateKey: t.key,
      title: t.title,
      kind: t.kind,
      status: 'draft',
      currentVersion: 1,
      ownerPersonId: defaultOwner(ctx),
      reviewDueAt: null,
      flags: countFlags(r.body),
      origin: 'ai',
    },
    { at: opts.at },
  )
  ctx.store.create(
    V,
    orgId(ctx),
    {
      policyId: pol.id,
      version: 1,
      bodyMd: r.body,
      origin: 'ai',
      changesSummary: `AI draft from the "${t.title}" template — filled ${r.filled.length} facts from your register${r.missing.length ? `, ${r.missing.length} left for you to fill` : ''}`,
      createdBy: 'AI assistant',
      flags: countFlags(r.body),
      filled: r.filled,
      missing: r.missing,
    },
    { at: opts.at, silent: true },
  )
  return { policy: pol, flags: countFlags(r.body), missing: r.missing }
}

function saveVersion(ctx: Ctx, pol: Rec<any>, bodyMd: string, summary?: string) {
  const latest = latestVersion(ctx, pol.id)
  if (latest && latest.data.bodyMd === bodyMd) return { policy: pol, version: latest, changed: false }
  const recent = latest && latest.data.origin === 'human' && latest.data.createdBy === ctx.actor && !latest.data.approvedAt && Date.now() - new Date(latest.updatedAt).getTime() < 30 * 60000 && pol.data.status === 'draft'
  const stats = lineStats(latest?.data.bodyMd || '', bodyMd)
  const changesSummary = summary || `Edited by ${ctx.actor}: ${stats.added} line${stats.added === 1 ? '' : 's'} added or changed, ${stats.removed} removed`
  let version: Rec<any>
  if (recent) {
    version = ctx.store.update(latest!.id, { bodyMd, flags: countFlags(bodyMd), changesSummary }, { silent: true })
  } else {
    const n = (latest?.data.version || 0) + 1
    version = ctx.store.create(V, orgId(ctx), { policyId: pol.id, version: n, bodyMd, origin: 'human', changesSummary, createdBy: ctx.actor, flags: countFlags(bodyMd) }, { silent: true })
  }
  const status = pol.data.status === 'published' || pol.data.status === 'approved' ? 'draft' : pol.data.status
  const updated = ctx.store.update(pol.id, { currentVersion: version.data.version, flags: countFlags(bodyMd), status, approvedAt: status === 'draft' ? null : pol.data.approvedAt, approvedBy: status === 'draft' ? null : pol.data.approvedBy })
  return { policy: updated, version, changed: true }
}

function publishPolicy(ctx: Ctx, pol: Rec<any>, opts: { at?: string } = {}) {
  const v = latestVersion(ctx, pol.id)
  if (!v) throw new ApiError(400, 'Nothing to publish yet')
  const at = opts.at || new Date().toISOString()
  // retire the previous published document for this policy
  for (const d of ctx.store.list<any>('document', orgId(ctx), { kind: 'policy', key: pol.data.templateKey, status: 'published' })) ctx.store.update(d.id, { status: 'retired', retiredAt: at }, { silent: true })
  const contentHash = ctx.hash(v.data.bodyMd)
  const doc = ctx.store.create(
    'document',
    orgId(ctx),
    {
      kind: pol.data.kind === 'policy' ? 'policy' : pol.data.kind,
      key: pol.data.templateKey,
      version: v.data.version,
      title: pol.data.title,
      language: 'en',
      audience: 'employees',
      bodyMd: v.data.bodyMd,
      status: 'published',
      publishedAt: at,
      requiresAttestation: true,
      contentHash,
      sourceType: P,
      sourceId: pol.id,
    },
    { at: opts.at },
  )
  ctx.store.update(v.id, { documentId: doc.id, contentHash, publishedAt: at }, { silent: true })
  return ctx.store.update(pol.id, {
    status: 'published',
    publishedAt: at,
    publishedVersion: v.data.version,
    documentId: doc.id,
    reviewDueAt: daysFromNow(365, new Date(at)),
    contentHash,
  })
}

// ------------------------------------------------------------------ evidence check (policies.checkContradictions)
interface CheckItem {
  severity: 'high' | 'medium' | 'low'
  promise: string
  evidence: string
  href: string
}

function checkAgainstEvidence(ctx: Ctx, body: string): CheckItem[] {
  const O = orgId(ctx)
  const base = `/o/${O}`
  const out: CheckItem[] = []
  if (/data processing agreement|\bDPA\b/i.test(body)) {
    const missing = ctx.store.list<any>('vendor', O, (d: any) => ['processor', 'sub_processor'].includes(d.role) && !['signed', 'not_required'].includes(d.dpaStatus))
    if (missing.length)
      out.push({
        severity: 'high',
        promise: 'Vendors must have a signed data processing agreement.',
        evidence: `${missing.length} vendor${missing.length === 1 ? ' does' : 's do'} not have one yet: ${missing.map((v) => `${v.data.name} (${String(v.data.dpaStatus || 'none').replace(/_/g, ' ')})`).join(', ')}.`,
        href: `${base}/vendors`,
      })
  }
  if (/transfer mechanism|send personal data abroad|international transfer/i.test(body)) {
    const bad = ctx.store.list<any>('flow', O, (d: any) => d.sourceCountry && d.destCountry && d.sourceCountry !== d.destCountry && (!d.mechanism || d.mechanism === 'none'))
    if (bad.length)
      out.push({
        severity: 'high',
        promise: 'Personal data is not sent abroad without a transfer mechanism.',
        evidence: `${bad.length} transfer${bad.length === 1 ? ' has' : 's have'} no mechanism in the register: ${bad.map((f) => `${f.data.sourceLabel || countryName(ctx, f.data.sourceCountry)} → ${f.data.destLabel || countryName(ctx, f.data.destCountry)} (${ctx.store.get<any>(f.data.activityId)?.data?.ref || 'no activity'})`).join(', ')}.`,
        href: `${base}/flows`,
      })
  }
  if (/retention|delete it when|storage limitation|time-limited/i.test(body)) {
    const none = acts(ctx).filter((a) => !a.data.retentionPeriod)
    if (none.length)
      out.push({
        severity: 'medium',
        promise: 'Data is deleted when its retention period ends.',
        evidence: `${none.length} activit${none.length === 1 ? 'y has' : 'ies have'} no retention period yet: ${none.map((a) => `${a.data.ref} ${a.data.name}`).join(', ')}.`,
        href: `${base}/policies/retention`,
      })
  }
  if (/DPIA/i.test(body)) {
    const need = acts(ctx).filter((a) => a.data.answers?.dpia_status === 'required')
    if (need.length)
      out.push({
        severity: 'medium',
        promise: 'High-risk activities are screened and get a DPIA before they go live.',
        evidence: `${need.map((a) => `${a.data.ref} ${a.data.name}`).join(', ')} need${need.length === 1 ? 's' : ''} a DPIA that has not started.`,
        href: `${base}/dpia`,
      })
  }
  const days = /requests? within (\d+) days/i.exec(body)
  const org = ctx.org!.data as any
  if (days && org.dsrPublishedDays && Number(days[1]) !== Number(org.dsrPublishedDays))
    out.push({ severity: 'medium', promise: `Privacy requests are answered within ${days[1]} days.`, evidence: `Your published response time is ${org.dsrPublishedDays} days.`, href: `${base}/settings/profile` })
  if (/parental consent|verifiable consent/i.test(body)) {
    const risk = ctx.store.find<any>('risk', O, (d: any) => /parental consent/i.test(d.title) && ['open', 'proposed', 'accepted'].includes(d.status))
    if (risk)
      out.push({
        severity: 'high',
        promise: 'A parent gives verifiable consent before we use the data of anyone under 18.',
        evidence: `The risk "${risk.data.title}" (score ${risk.data.score}) is still ${risk.data.status} — the app does not do this yet.`,
        href: `${base}/dpia`,
      })
  }
  if (/multi-factor/i.test(body) && !out.some((o) => o.promise.includes('multi-factor')))
    out.push({ severity: 'low', promise: 'Multi-factor authentication is required for email, admin consoles and SaaS tools.', evidence: 'The register cannot confirm this — attach a screenshot of your identity-provider settings as evidence.', href: `${base}/assurance` })
  return out
}

// ------------------------------------------------------------------ retention schedule (policies.suggestRetention)
interface RetRow {
  key: string
  activityId: string | null
  ref: string
  data: string
  period: string
  periodDays: number | null
  trigger: string
  legalBasis: string
  systems: string[]
  source: 'register' | 'ai' | 'law'
  note: string
  current?: { period: string; days: number | null; trigger: string } | null
}

const STORAGE_LIMITATION = 'Storage limitation — GDPR Art. 5(1)(e), DPDP s.8(7)'

function ruleFor(ctx: Ctx, key: string) {
  return ctx.catalog.retentionRules.find((r) => r.key === key)
}

function statutoryFor(ctx: Ctx, a: any): string | null {
  const c: string[] = a.dataCategories || []
  const s: string[] = a.subjectCategories || []
  if (c.includes('health') && s.includes('patients') && /hospital|clinic|health_care|healthcare/i.test(String((ctx.org!.data as any).sector) + (ctx.org!.data as any).name)) return ruleFor(ctx, 'in_medical_records')?.law || null
  if ((c.includes('payment_transaction') || c.includes('payment_card')) && (ctx.org!.data as any).country === 'IN') return `${ruleFor(ctx, 'in_gst')?.law} (72 months) · ${ruleFor(ctx, 'in_companies_act')?.law} (8 years)`
  if (s.includes('borrowers') && (c.includes('government_id') || c.includes('financial') || c.includes('credit'))) return ruleFor(ctx, 'in_pmla')?.law || null
  return null
}

function proposeFor(ctx: Ctx, a: any): Pick<RetRow, 'period' | 'periodDays' | 'trigger' | 'legalBasis' | 'note'> {
  const c: string[] = a.dataCategories || []
  const s: string[] = a.subjectCategories || []
  const text = `${a.name} ${a.purpose} ${a.description}`.toLowerCase()
  if (s.includes('borrowers'))
    return { period: '5 years after the loan is closed', periodDays: 1826, trigger: 'from_contract_end', legalBasis: ruleFor(ctx, 'in_pmla')?.law || 'PMLA 2002, s.12', note: 'KYC and transaction records must be kept for 5 years after the relationship ends.' }
  if (/support|complaint|ticket|helpdesk|help desk/.test(text))
    return { period: '24 months after the ticket is closed', periodDays: 730, trigger: 'from_last_interaction', legalBasis: STORAGE_LIMITATION, note: 'No legal minimum applies. Two years covers repeat complaints and disputes; health details shared in tickets should be masked sooner.' }
  if (/share|clinic|report/.test(text) && (c.includes('health') || c.includes('reproductive_health')))
    return { period: '30 days after the report is shared (links expire after 7 days)', periodDays: 30, trigger: 'from_collection', legalBasis: STORAGE_LIMITATION, note: 'The clinic keeps its own copy as a separate controller; we only need the shared report long enough to deliver it.' }
  if (/newsletter|marketing|email/.test(text))
    return { period: 'Until the person unsubscribes, then 30 days', periodDays: 30, trigger: 'from_last_interaction', legalBasis: 'Consent withdrawn — DPDP s.6(6); GDPR Art. 17(1)(b)', note: 'Keep a suppression list of hashed emails so unsubscribed people are not mailed again.' }
  if (c.includes('system_logs'))
    return { period: '1 year', periodDays: 365, trigger: 'from_collection', legalBasis: `${ruleFor(ctx, 'in_cert_in_logs')?.law} (180 days) · ${ruleFor(ctx, 'in_dpdp_logs')?.law} (1 year)`, note: 'Logs must be kept for at least 180 days in India and 1 year under the DPDP Rules.' }
  return { period: '12 months after last use', periodDays: 365, trigger: 'from_last_interaction', legalBasis: STORAGE_LIMITATION, note: 'No legal minimum found — confirm the business need with the process owner.' }
}

function buildRetentionRows(ctx: Ctx): RetRow[] {
  const O = orgId(ctx)
  const systems = ctx.store.list<any>('system', O)
  const sysName = (id: string) => systems.find((s) => s.id === id)?.data.name || ''
  const rows: RetRow[] = []
  for (const a of acts(ctx)) {
    const d = a.data
    const cats = (d.dataCategories || []).map((k: string) => labelIn(ctx.catalog.dataCategories as any, k).split(' (')[0]).join(', ')
    const law = statutoryFor(ctx, d)
    const sys = (d.systemIds || []).map(sysName).filter(Boolean)
    if (d.retentionPeriod) {
      rows.push({ key: a.id, activityId: a.id, ref: d.ref, data: `${d.name}: ${cats}`, period: d.retentionPeriod, periodDays: d.retentionDays ?? null, trigger: d.retentionTrigger || 'from_collection', legalBasis: law || STORAGE_LIMITATION, systems: sys, source: 'register', note: 'Already in the register — kept as it is.', current: { period: d.retentionPeriod, days: d.retentionDays ?? null, trigger: d.retentionTrigger || '' } })
    } else {
      const p = proposeFor(ctx, d)
      rows.push({ key: a.id, activityId: a.id, ref: d.ref, data: `${d.name}: ${cats}`, ...p, legalBasis: law || p.legalBasis, systems: sys, source: 'ai', current: { period: '', days: null, trigger: '' } })
    }
  }
  // statutory rows that do not belong to one activity
  const logSystems = systems.filter((s) => (s.data.dataCategories || []).includes('system_logs')).map((s) => s.data.name)
  if (logSystems.length || ctx.store.count('system', O) > 0)
    rows.push({ key: 'law_logs', activityId: null, ref: '—', data: 'ICT system, access and security logs', period: '1 year (at least 180 days kept in India)', periodDays: 365, trigger: 'from_collection', legalBasis: `${ruleFor(ctx, 'in_cert_in_logs')?.law} · ${ruleFor(ctx, 'in_dpdp_logs')?.law}`, systems: logSystems.length ? logSystems : systems.slice(0, 3).map((s) => s.data.name), source: 'law', note: ruleFor(ctx, 'in_dpdp_logs')?.note || '' })
  const hrSystems = systems.filter((s) => (s.data.dataCategories || []).includes('employment')).map((s) => s.data.name)
  if (hrSystems.length)
    rows.push({ key: 'law_hr', activityId: null, ref: '—', data: 'Staff records: wage, attendance and leave registers', period: '5 years after employment ends', periodDays: 1826, trigger: 'from_contract_end', legalBasis: ruleFor(ctx, 'in_labour')?.law || 'Labour codes', systems: hrSystems, source: 'law', note: 'Indicative — the labour codes and state rules ask for 3 to 5 years.' })
  if ((ctx.org!.data as any).country === 'IN')
    rows.push({ key: 'law_books', activityId: null, ref: '—', data: 'Books of account, invoices and vouchers', period: '8 years', periodDays: 2922, trigger: 'from_transaction', legalBasis: `${ruleFor(ctx, 'in_companies_act')?.law} · ${ruleFor(ctx, 'in_gst')?.law}`, systems: [], source: 'law', note: 'Applies to customer and vendor contact details kept inside invoices.' })
  const de = ctx.store.find<any>('entity', O, { country: 'DE' })
  if (de)
    rows.push({ key: 'law_de', activityId: null, ref: '—', data: `${de.data.name}: commercial books and accounting records`, period: '10 years (vouchers 8 years)', periodDays: 3652, trigger: 'from_transaction', legalBasis: ruleFor(ctx, 'de_hgb')?.law || 'HGB §257', systems: [], source: 'law', note: '' })
  return rows
}

async function suggestRetention(ctx: Ctx, opts: { at?: string } = {}) {
  const rows = buildRetentionRows(ctx)
  const final = await ctx.ai.json<RetRow[]>({
    task: 'policies.suggestRetention',
    prompt: `Suggest a retention schedule for these activities using the statutory library. Return JSON rows.\n${JSON.stringify(rows.map((r) => ({ ref: r.ref, data: r.data, current: r.current })))}`,
    fallback: () => rows,
  })
  const use = Array.isArray(final) && final.length && (final[0] as any).key ? final : rows
  const existing = ctx.store.find<any>(RS, orgId(ctx), () => true)
  const data = { status: 'draft', rows: use, origin: 'ai', suggestedAt: opts.at || new Date().toISOString(), suggestedBy: ctx.actor, approvedBy: null, approvedAt: null, version: (existing?.data.version || 0) + (existing?.data.status === 'approved' ? 1 : existing ? 0 : 1) }
  return existing ? ctx.store.update(existing.id, data) : ctx.store.create(RS, orgId(ctx), data, { at: opts.at })
}

// ------------------------------------------------------------------ lawful basis (policies.suggestLawfulBasis)
function gdprApplies(ctx: Ctx) {
  const f: string[] = (ctx.org!.data as any).frameworks || []
  return f.includes('gdpr') || f.includes('uk_gdpr')
}

const basisLabel = (ctx: Ctx, regime: string, key: string) => {
  if (!key) return 'Not recorded'
  if (key === 'not_applicable') return 'Not applicable'
  const b = ctx.catalog.lawfulBases.find((x) => x.regime === regime && x.key === key)
  return b ? `${b.label} (${b.ref})` : key
}

function isConfirmed(ctx: Ctx, a: Rec<any>) {
  return !!a.data.lawfulBasisConfirmed || ['approved', 'signed'].includes(a.data.status)
}

function suggestionFor(ctx: Ctx, a: Rec<any>) {
  const d = a.data
  const cats: string[] = d.dataCategories || []
  const subj: string[] = d.subjectCategories || []
  const special = d.specialCategories || cats.some((k) => ctx.catalog.dataCategories.find((c) => c.key === k)?.special)
  const text = `${d.name} ${d.purpose} ${d.description}`.toLowerCase()
  const why: string[] = []
  let gdpr = d.lawfulBasisGdpr || ''
  let art9 = d.answers?.special_condition || ''
  let dpdp = d.lawfulBasisDpdp || 'consent'
  let confidence = 0.7
  const G = gdprApplies(ctx)
  const vendorNames = (d.vendorIds || []).map((id: string) => nameOf(ctx, id)).filter(Boolean)

  if (!G) {
    gdpr = 'not_applicable'
    why.push(`${ctx.org!.data.name} has no EU or UK users in scope, so the GDPR does not apply to this activity.`)
  } else if (/support|complaint|ticket/.test(text)) {
    gdpr = 'contract'
    why.push(`Answering a user's own question about the service is part of providing it, so **performance of a contract (Art. 6(1)(b))** fits better than consent — users cannot be asked to "consent" to getting help.`)
  } else if (/analytic|how people use|funnel|screen view/.test(text) || ((cats.includes('behavioural') || cats.includes('device')) && (d.sources || []).includes('devices'))) {
    gdpr = 'consent'
    const sdks = (d.systemIds || []).map((id: string) => nameOf(ctx, id)).filter((n: string) => /sdk/i.test(n))
    why.push(`${sdks.length ? `The ${sdks.join(' and the ')} ${sdks.length > 1 ? 'read' : 'reads'}` : 'The analytics tools read'} device identifiers on the phone, which needs **consent** under the ePrivacy rules (Art. 5(3)) before any GDPR basis is considered.`)
    why.push(`Legitimate interests is not a safe choice: events from a period-tracking app reveal reproductive health, so users would not reasonably expect them to reach an analytics vendor.`)
    confidence = 0.86
  } else if (/newsletter|marketing/.test(text)) {
    gdpr = 'consent'
    why.push('Marketing emails to individuals need opt-in **consent**.')
  } else if (d.recordType === 'processor') {
    gdpr = 'not_applicable'
    why.push('You act as a processor here — the controller chooses the lawful basis. Record it in the contract instead.')
  } else if (!gdpr) {
    gdpr = 'consent'
    why.push('No basis is recorded; consent is the safest default until the process owner confirms the purpose.')
    confidence = 0.55
  } else {
    why.push(`The recorded basis (${basisLabel(ctx, 'gdpr', gdpr)}) fits the purpose "${d.purpose}".`)
  }

  if (G && special) {
    if (/hospital|patient care|provide care/.test(text)) art9 = 'art9_health_care'
    else if (/support|ticket/.test(text)) {
      art9 = 'art9_explicit_consent'
      why.push(`Users sometimes share health details in tickets. Ask for **explicit consent (Art. 9(2)(a))** on the chat start screen, and mask health details after the ticket closes.`)
    } else art9 = art9 || 'art9_explicit_consent'
  } else if (!special) art9 = ''

  if (/support|complaint|ticket/.test(text)) {
    dpdp = 'voluntary_disclosure'
    why.push(`Under the DPDP Act, people who write to support give their data voluntarily for that purpose, so **s.7(a) "data volunteered for a specified purpose"** applies — as long as it is only used to answer them.`)
    confidence = 0.82
  } else if (subj.includes('employees') && !subj.includes('app_users') && /payroll|hr|staff|employment/.test(text)) {
    dpdp = 'employment'
    why.push('DPDP s.7(i) covers processing for employment purposes.')
  } else {
    dpdp = d.lawfulBasisDpdp && d.lawfulBasisDpdp !== 'not_applicable' ? d.lawfulBasisDpdp : 'consent'
    why.push(`Under the DPDP Act, **${basisLabel(ctx, 'dpdp', dpdp)}** applies — none of the s.7 "legitimate uses" covers ${String(d.name).toLowerCase()}.`)
  }
  if ((d.inferredFields || []).some((f: string) => /lawfulBasis/.test(f))) why.push('The current values were inferred by discovery and have never been confirmed by a person.')
  const changed = gdpr !== (d.lawfulBasisGdpr || '') || dpdp !== (d.lawfulBasisDpdp || '')
  return { gdpr, art9, dpdp, confidence, changed, reasoning: why.map((w) => `- ${w}`).join('\n') }
}

async function proposeBasis(ctx: Ctx, a: Rec<any>, opts: { at?: string } = {}) {
  const s = suggestionFor(ctx, a)
  const out = await ctx.ai.json<typeof s>({ task: 'policies.suggestLawfulBasis', prompt: `Suggest the GDPR and DPDP lawful basis for this activity, with reasons. Return JSON {gdpr, art9, dpdp, confidence, reasoning}.\n${JSON.stringify(a.data)}`, fallback: () => s })
  const sug = out && typeof out === 'object' && (out as any).dpdp ? out : s
  for (const old of ctx.store.list<any>(LB, orgId(ctx), { activityId: a.id, state: 'proposed' })) ctx.store.update(old.id, { state: 'replaced' }, { silent: true })
  return ctx.store.create(
    LB,
    orgId(ctx),
    { activityId: a.id, ref: a.data.ref, name: a.data.name, gdpr: sug.gdpr, art9: sug.art9 || '', dpdp: sug.dpdp, confidence: sug.confidence, reasoning: sug.reasoning, changed: s.changed, current: { gdpr: a.data.lawfulBasisGdpr || '', dpdp: a.data.lawfulBasisDpdp || '', art9: a.data.answers?.special_condition || '' }, state: 'proposed', origin: 'ai' },
    { at: opts.at },
  )
}

// ------------------------------------------------------------------ LIA
const VOLUME: Record<string, string> = { lt_1k: 'under 1,000 people', '1k_10k': '1,000 to 10,000 people', '10k_100k': '10,000 to 100,000 people', '100k_1m': '100,000 to 1 million people', gt_1m: 'over 1 million people' }

function liaDraft(ctx: Ctx, a: Rec<any>) {
  const d = a.data
  const cats = (d.dataCategories || []).map((k: string) => labelIn(ctx.catalog.dataCategories as any, k).split(' (')[0].toLowerCase())
  const special = d.specialCategories || (d.dataCategories || []).some((k: string) => ctx.catalog.dataCategories.find((c) => c.key === k)?.special)
  const vendors = (d.vendorIds || []).map((id: string) => nameOf(ctx, id)).filter(Boolean)
  const org = ctx.org!.data.name
  const fails = special || d.children
  return {
    purposeInterest: `${org} wants to ${String(d.purpose || '').replace(/\.$/, '').replace(/^./, (c: string) => c.toLowerCase())}.`,
    purposeBenefit: `${org} benefits by improving and running the service. People benefit indirectly${/safe|security|theft/i.test(d.purpose) ? ' because the premises are safer' : ' through a better product'}.`,
    purposeLawful: 'The interest is lawful and clearly stated in the register. No law forbids it.',
    necessity: `Data used: ${cats.join(', ')}. ${vendors.length ? `It is shared with ${vendors.join(', ')}.` : ''} The purpose cannot be met without some of this data.`,
    alternatives: special
      ? 'Aggregated or pseudonymised statistics would meet most of the need. Strip health-related events before they leave our systems.'
      : 'Shorter retention, fewer fields and access limited to named staff would reduce the impact without losing the purpose.',
    expectations: special
      ? `People using a ${(ctx.org!.data as any).sector === 'digital_health' ? 'health app' : 'sensitive service'} would not expect this data to be used beyond the service they asked for.`
      : d.children
        ? `Some users are under 18. Teenagers and their parents would not expect their app use to be tracked${vendors.length ? ` and shared with ${vendors.join(', ')}` : ''}, and the DPDP Act forbids tracking children (s.9(3)).`
        : 'People are told about this in the privacy notice, so they can reasonably expect it.',
    impact: `${special ? 'The data includes special category (sensitive) data. ' : ''}${d.children ? 'Children may be affected. ' : ''}${d.profiling ? 'The activity involves profiling. ' : ''}Scale: ${VOLUME[d.volumeBand] || 'not recorded'}.`.trim(),
    safeguards: d.securityMeasures || 'Access limited by role; retention as in the register.',
    suggestedOutcome: fails ? 'fails' : 'passes_with_safeguards',
    suggestion: fails
      ? 'Legitimate interests is unlikely to pass: the data is sensitive or about children, so people\'s interests override ours. Rely on consent instead.'
      : 'Legitimate interests can be relied on if the safeguards above are in place and people can object easily.',
  }
}

// ------------------------------------------------------------------ module
export default defineServerModule({
  id: 'policies',

  actions: {
    /** "Draft my policies": AI-tailor every template not yet in the library (or the keys given). */
    async draftMine(ctx, body) {
      const have = new Set(ctx.store.list<any>(P, orgId(ctx)).map((p) => p.data.templateKey))
      const keys: string[] | undefined = Array.isArray(body?.keys) && body.keys.length ? body.keys : undefined
      const todo = templates(ctx).filter((t) => !have.has(t.key) && (!keys || keys.includes(t.key)))
      if (!todo.length) throw new ApiError(400, 'Every policy in the library has been drafted already')
      const results = []
      for (const t of todo) results.push(await draftPolicy(ctx, t))
      const flags = results.reduce((n, r) => n + r.flags, 0)
      return { drafted: results.length, flags, ids: results.map((r) => r.policy.id) }
    },

    async draftOne(ctx, body) {
      const t = templateOf(ctx, body?.key)
      if (!t) throw new ApiError(404, 'Template not found')
      const r = await draftPolicy(ctx, t)
      return { id: r.policy.id, flags: r.flags }
    },

    /** Re-run the AI tailoring as a new version (keeps history). */
    async redraft(ctx, body) {
      const pol = getPolicy(ctx, body?.id)
      const t = templateOf(ctx, pol.data.templateKey)
      if (!t) throw new ApiError(404, 'Template not found')
      const r = await tailor(ctx, t)
      const latest = latestVersion(ctx, pol.id)
      const n = (latest?.data.version || 0) + 1
      ctx.store.create(V, orgId(ctx), { policyId: pol.id, version: n, bodyMd: r.body, origin: 'ai', changesSummary: `AI redraft from the template with today's register — ${r.filled.length} facts filled${r.missing.length ? `, ${r.missing.length} left for you` : ''}`, createdBy: 'AI assistant', flags: countFlags(r.body), filled: r.filled, missing: r.missing }, { silent: true })
      return ctx.store.update(pol.id, { currentVersion: n, flags: countFlags(r.body), status: 'draft', approvedAt: null, approvedBy: null })
    },

    async save(ctx, body) {
      const pol = getPolicy(ctx, body?.id)
      if (typeof body?.bodyMd !== 'string' || !body.bodyMd.trim()) throw new ApiError(400, 'The policy text is empty')
      const r = saveVersion(ctx, pol, body.bodyMd, body.changesSummary)
      return { policy: r.policy, version: r.version.data.version, changed: r.changed }
    },

    async submit(ctx, body) {
      const pol = getPolicy(ctx, body?.id)
      if (pol.data.status !== 'draft') throw new ApiError(400, 'Only drafts can be sent for review')
      const approver = approverPerson(ctx)
      if (approver) ctx.task({ title: `Approve the ${pol.data.title}`, detail: `${ctx.actor} sent version ${pol.data.currentVersion} for approval.`, module: 'policies', refType: P, refId: pol.id, assigneePersonId: approver.id, assigneeUserId: approver.data.userId || undefined, dueAt: daysFromNow(5), priority: 'normal' })
      return ctx.store.update(pol.id, { status: 'in_review', submittedAt: new Date().toISOString(), submittedBy: ctx.actor, reviewerPersonId: approver?.id || null })
    },

    async backToDraft(ctx, body) {
      const pol = getPolicy(ctx, body?.id)
      return ctx.store.update(pol.id, { status: 'draft', approvedAt: null, approvedBy: null })
    },

    async approve(ctx, body) {
      const pol = getPolicy(ctx, body?.id)
      if (!['draft', 'in_review'].includes(pol.data.status)) throw new ApiError(400, 'This version is already approved')
      const v = latestVersion(ctx, pol.id)
      const flags = countFlags(v?.data.bodyMd || '')
      if (flags) throw new ApiError(400, `This draft still has ${flags} item${flags === 1 ? '' : 's'} marked "${FLAG}". Fill ${flags === 1 ? 'it' : 'them'} in (or delete the line), save, then approve.`)
      const at = new Date().toISOString()
      if (v) ctx.store.update(v.id, { approvedBy: ctx.actor, approvedAt: at }, { silent: true })
      for (const t of ctx.store.list<any>('task', orgId(ctx), { refId: pol.id, status: 'open' })) ctx.store.update(t.id, { status: 'done', completedAt: at, completedBy: ctx.actor }, { silent: true })
      return ctx.store.update(pol.id, { status: 'approved', approvedBy: ctx.actor, approvedAt: at })
    },

    async publish(ctx, body) {
      const pol = getPolicy(ctx, body?.id)
      if (pol.data.status !== 'approved') throw new ApiError(400, 'Approve the policy before publishing it')
      return publishPolicy(ctx, pol)
    },

    /** Start the next version of a published policy (annual review or a change). */
    async newVersion(ctx, body) {
      const pol = getPolicy(ctx, body?.id)
      const v = latestVersion(ctx, pol.id)
      const n = (v?.data.version || 0) + 1
      ctx.store.create(V, orgId(ctx), { policyId: pol.id, version: n, bodyMd: v?.data.bodyMd || '', origin: 'human', changesSummary: `Started version ${n} from version ${v?.data.version} (${body?.reason || 'review'})`, createdBy: ctx.actor, flags: countFlags(v?.data.bodyMd || '') }, { silent: true })
      return ctx.store.update(pol.id, { status: 'draft', currentVersion: n, approvedAt: null, approvedBy: null })
    },

    async checkEvidence(ctx, body) {
      const pol = getPolicy(ctx, body?.id)
      const v = latestVersion(ctx, pol.id)
      const items = await ctx.ai.json<CheckItem[]>({ task: 'policies.checkContradictions', prompt: `Find promises in this policy that the register evidence contradicts.\n${v?.data.bodyMd}`, fallback: () => checkAgainstEvidence(ctx, v?.data.bodyMd || '') })
      const list = Array.isArray(items) ? items : checkAgainstEvidence(ctx, v?.data.bodyMd || '')
      ctx.store.update(pol.id, { checks: { at: new Date().toISOString(), version: v?.data.version, items: list } }, { silent: true })
      return { items: list }
    },

    // ---- retention schedule
    async suggestRetention(ctx) {
      return suggestRetention(ctx)
    },

    async saveRetentionRow(ctx, body) {
      const sch = ctx.store.find<any>(RS, orgId(ctx), () => true)
      if (!sch) throw new ApiError(404, 'No retention schedule yet')
      const rows: RetRow[] = (sch.data.rows || []).map((r: RetRow) => (r.key === body?.key ? { ...r, ...body.patch, source: r.source === 'law' ? 'law' : r.activityId && body.patch?.period !== r.current?.period ? 'ai' : r.source, editedBy: ctx.actor } : r))
      return ctx.store.update(sch.id, { rows, status: 'draft', approvedAt: null, approvedBy: null })
    },

    async approveRetention(ctx) {
      const sch = ctx.store.find<any>(RS, orgId(ctx), () => true)
      if (!sch) throw new ApiError(404, 'Ask the AI for a retention schedule first')
      if (sch.data.status === 'approved') throw new ApiError(400, 'The schedule is already approved')
      let updated = 0
      for (const r of (sch.data.rows || []) as RetRow[]) {
        if (!r.activityId) continue
        const a = ctx.store.get<any>(r.activityId)
        if (!a) continue
        if (a.data.retentionPeriod === r.period && (a.data.retentionDays ?? null) === (r.periodDays ?? null)) continue
        ctx.store.update(a.id, { retentionPeriod: r.period, retentionDays: r.periodDays, retentionTrigger: r.trigger, retentionLegalBasis: r.legalBasis, retentionSource: 'Retention schedule', inferredFields: (a.data.inferredFields || []).filter((f: string) => f !== 'retentionPeriod') })
        updated++
      }
      const at = new Date().toISOString()
      const rows = (sch.data.rows || []).map((r: RetRow) => (r.activityId ? { ...r, source: 'register', current: { period: r.period, days: r.periodDays, trigger: r.trigger } } : r))
      ctx.store.update(sch.id, { status: 'approved', approvedBy: ctx.actor, approvedAt: at, rows, lastApprovalUpdated: updated })
      return { updated }
    },

    // ---- lawful basis
    async suggestLawfulBasis(ctx, body) {
      const list = body?.activityId ? [ctx.store.get<any>(body.activityId)].filter(Boolean) as Rec<any>[] : acts(ctx).filter((a) => !isConfirmed(ctx, a) && !ctx.store.find(LB, orgId(ctx), { activityId: a.id, state: 'proposed' }))
      if (!list.length) throw new ApiError(400, 'Every activity already has a confirmed basis or a suggestion waiting')
      const out = []
      for (const a of list) out.push(await proposeBasis(ctx, a))
      return { suggested: out.length }
    },

    async acceptLawfulBasis(ctx, body) {
      const s = ctx.store.get<any>(body?.id)
      if (!s || s.type !== LB || s.orgId !== orgId(ctx)) throw new ApiError(404, 'Suggestion not found')
      const a = ctx.store.get<any>(s.data.activityId)
      if (!a) throw new ApiError(404, 'Activity not found')
      const gdpr = body?.gdpr ?? s.data.gdpr
      const dpdp = body?.dpdp ?? s.data.dpdp
      const at = new Date().toISOString()
      ctx.store.update(a.id, {
        lawfulBasisGdpr: gdpr,
        lawfulBasisDpdp: dpdp,
        answers: { ...(a.data.answers || {}), ...(s.data.art9 ? { special_condition: s.data.art9 } : {}) },
        lawfulBasisConfirmed: true,
        lawfulBasisConfirmedBy: ctx.actor,
        lawfulBasisConfirmedAt: at,
        lawfulBasisReason: s.data.reasoning,
        inferredFields: (a.data.inferredFields || []).filter((f: string) => !/lawfulBasis/.test(f)),
      })
      return ctx.store.update(s.id, { state: 'accepted', decidedBy: ctx.actor, decidedAt: at })
    },

    async dismissLawfulBasis(ctx, body) {
      const s = ctx.store.get<any>(body?.id)
      if (!s || s.type !== LB) throw new ApiError(404, 'Suggestion not found')
      return ctx.store.update(s.id, { state: 'dismissed', decidedBy: ctx.actor, decidedAt: new Date().toISOString() })
    },

    async confirmLawfulBasis(ctx, body) {
      const a = ctx.store.get<any>(body?.activityId)
      if (!a || a.orgId !== orgId(ctx)) throw new ApiError(404, 'Activity not found')
      return ctx.store.update(a.id, { lawfulBasisConfirmed: true, lawfulBasisConfirmedBy: ctx.actor, lawfulBasisConfirmedAt: new Date().toISOString(), inferredFields: (a.data.inferredFields || []).filter((f: string) => !/lawfulBasis/.test(f)) })
    },

    // ---- LIA
    async draftLia(ctx, body) {
      const a = ctx.store.get<any>(body?.activityId)
      if (!a || a.orgId !== orgId(ctx)) throw new ApiError(404, 'Activity not found')
      const draft = await ctx.ai.json({ task: 'policies.draftLia', prompt: `Draft a GDPR legitimate-interests assessment (purpose, necessity, balancing) for: ${JSON.stringify(a.data)}`, fallback: () => liaDraft(ctx, a) })
      const existing = ctx.store.find<any>(LIA, orgId(ctx), (d: any) => d.activityId === a.id && d.status === 'draft')
      const data = { activityId: a.id, ref: a.data.ref, name: a.data.name, ...liaDraft(ctx, a), ...(draft && typeof draft === 'object' ? (draft as any) : {}), outcome: existing?.data.outcome || '', status: 'draft', origin: 'ai' }
      return existing ? ctx.store.update(existing.id, data) : ctx.store.create(LIA, orgId(ctx), data)
    },

    async concludeLia(ctx, body) {
      const l = ctx.store.get<any>(body?.id)
      if (!l || l.type !== LIA || l.orgId !== orgId(ctx)) throw new ApiError(404, 'Assessment not found')
      const outcome = body?.outcome || l.data.outcome
      if (!outcome) throw new ApiError(400, 'Choose an outcome first')
      const updated = ctx.store.update(l.id, { outcome, status: 'concluded', decidedBy: ctx.actor, decidedAt: new Date().toISOString() })
      if (body?.applyBasis && outcome !== 'fails') {
        const a = ctx.store.get<any>(l.data.activityId)
        if (a) ctx.store.update(a.id, { lawfulBasisGdpr: 'legitimate_interests', liaId: l.id, lawfulBasisConfirmed: true, lawfulBasisConfirmedBy: ctx.actor, lawfulBasisConfirmedAt: new Date().toISOString() })
      }
      return updated
    },
  },

  // ------------------------------------------------------------------ hooks
  gates(ctx): Gate[] {
    const O = orgId(ctx)
    const pols = ctx.store.list<any>(P, O)
    const pub = CORE.filter((k) => pols.some((p) => p.data.templateKey === k && p.data.publishedVersion))
    const sch = ctx.store.find<any>(RS, O, () => true)
    const all = acts(ctx)
    const conf = all.filter((a) => isConfirmed(ctx, a))
    return [
      { phase: 3, label: 'Core policies approved and published', ok: pub.length === CORE.length, detail: `${pub.length} of ${CORE.length} core policies published`, href: `/o/${O}/policies`, module: 'policies' },
      { phase: 3, label: 'Retention schedule approved', ok: sch?.data.status === 'approved', detail: sch ? (sch.data.status === 'approved' ? `Approved by ${sch.data.approvedBy}` : 'Draft waiting for approval') : 'Not started', href: `/o/${O}/policies/retention`, module: 'policies' },
      { phase: 3, label: 'Every activity has a confirmed lawful basis', ok: all.length > 0 && conf.length === all.length, detail: `${conf.length} of ${all.length} activities confirmed`, href: `/o/${O}/policies/lawful-basis`, module: 'policies' },
    ]
  },

  workItems(ctx): WorkItem[] {
    const O = orgId(ctx)
    const out: WorkItem[] = []
    const now = Date.now()
    for (const p of ctx.store.list<any>(P, O)) {
      const href = `/o/${O}/policies/${p.id}`
      if (p.data.status === 'in_review') out.push({ title: `Approve the ${p.data.title}`, severity: 'medium', href, module: 'policies', due: p.data.submittedAt ? daysFromNow(5, new Date(p.data.submittedAt)) : undefined })
      if (p.data.status === 'approved') out.push({ title: `Publish the ${p.data.title}`, severity: 'low', href, module: 'policies' })
      if (p.data.reviewDueAt && p.data.status === 'published') {
        const due = new Date(p.data.reviewDueAt).getTime()
        if (due < now) out.push({ title: `Annual review overdue: ${p.data.title}`, severity: 'high', href, module: 'policies', due: p.data.reviewDueAt })
        else if (due - now < 30 * 86400000) out.push({ title: `Annual review due soon: ${p.data.title}`, severity: 'medium', href, module: 'policies', due: p.data.reviewDueAt })
      }
    }
    const sch = ctx.store.find<any>(RS, O, () => true)
    if (sch && sch.data.status !== 'approved') {
      const changes = (sch.data.rows || []).filter((r: RetRow) => r.activityId && r.source === 'ai').length
      out.push({ title: `Approve the retention schedule (${changes} change${changes === 1 ? '' : 's'} to the register)`, severity: 'medium', href: `/o/${O}/policies/retention`, module: 'policies' })
    }
    for (const s of ctx.store.list<any>(LB, O, { state: 'proposed' })) out.push({ title: `Review the AI lawful-basis suggestion for ${s.data.ref} ${s.data.name}`, severity: 'low', href: `/o/${O}/policies/lawful-basis`, module: 'policies' })
    return out
  },

  metrics(ctx): Metric[] {
    const O = orgId(ctx)
    const pols = ctx.store.list<any>(P, O)
    const now = Date.now()
    const all = acts(ctx)
    return [
      { key: 'policies_published', label: 'Policies published', value: pols.filter((p) => p.data.publishedVersion).length, good: 'up' },
      { key: 'policy_reviews_overdue', label: 'Policy reviews overdue', value: pols.filter((p) => p.data.reviewDueAt && new Date(p.data.reviewDueAt).getTime() < now).length, good: 'down' },
      { key: 'lawful_basis_confirmed', label: 'Activities with a confirmed lawful basis', value: all.length ? Math.round((all.filter((a) => isConfirmed(ctx, a)).length / all.length) * 100) : 0, unit: '%', good: 'up' },
    ]
  },

  // ------------------------------------------------------------------ seed
  async seed(ctx) {
    const O = orgId(ctx)
    if (O === 'org_nirvaya') await seedNirvaya(ctx)
    else if (O === 'org_kaveri') await seedKaveri(ctx)
  },
})

// ------------------------------------------------------------------ seeds
function audit(ctx: Ctx, at: string, actor: string, action: string, rec: Rec<any>, summary: string) {
  ctx.store.create('audit', orgId(ctx), { action, recType: rec.type, recId: rec.id, actor, summary }, { at, silent: true })
}

/** Seed helper: draft a policy at a past date, optionally edit it, and move it along the workflow. */
async function seedPolicy(
  ctx: Ctx,
  key: string,
  opts: { draftedDaysAgo: number; edits?: Array<[string, string]>; editor?: string; editDaysAgo?: number; status: 'draft' | 'in_review' | 'approved' | 'published'; approver?: string; approvedDaysAgo?: number; publishedDaysAgo?: number; extraVersion?: { daysAgo: number; replace: Array<[string, string]>; summary: string } },
) {
  const t = templateOf(ctx, key)!
  const at = daysAgo(opts.draftedDaysAgo)
  const { policy } = await draftPolicy(ctx, t, { at })
  audit(ctx, at, 'Ananya Iyer', 'create', policy, `Drafted "${t.title}" with AI from the template library`)
  let pol = ctx.store.get<any>(policy.id)!
  const editor = opts.editor || 'Ananya Iyer'
  if (opts.edits?.length) {
    const v1 = latestVersion(ctx, pol.id)!
    let body = v1.data.bodyMd
    for (const [from, to] of opts.edits) body = body.split(from).join(to)
    const eAt = daysAgo(opts.editDaysAgo ?? opts.draftedDaysAgo - 1)
    ctx.store.create(V, O(ctx), { policyId: pol.id, version: 2, bodyMd: body, origin: 'human', changesSummary: `Edited by ${editor}: filled the open items and matched the text to how the team really works`, createdBy: editor, flags: countFlags(body) }, { at: eAt, silent: true })
    pol = ctx.store.update(pol.id, { currentVersion: 2, flags: countFlags(body) }, { silent: true, at: eAt })
    audit(ctx, eAt, editor, 'update', pol, `Edited "${t.title}" (version 2)`)
  }
  if (opts.status === 'in_review') {
    const sAt = daysAgo(Math.max(1, (opts.editDaysAgo ?? 3) - 1))
    const approver = approverPerson(ctx)
    pol = ctx.store.update(pol.id, { status: 'in_review', submittedAt: sAt, submittedBy: editor, reviewerPersonId: approver?.id || null }, { silent: true, at: sAt })
    if (approver) ctx.store.create('task', O(ctx), { title: `Approve the ${t.title}`, detail: `${editor} sent version ${pol.data.currentVersion} for approval.`, module: 'policies', refType: P, refId: pol.id, assigneePersonId: approver.id, assigneeUserId: approver.data.userId || null, dueAt: daysFromNow(3), priority: 'normal', status: 'open' }, { at: sAt, silent: true })
    audit(ctx, sAt, editor, 'update', pol, `Sent "${t.title}" for approval`)
  }
  if (opts.status === 'approved' || opts.status === 'published') {
    const aAt = daysAgo(opts.approvedDaysAgo ?? 2)
    const v = latestVersion(ctx, pol.id)!
    ctx.store.update(v.id, { approvedBy: opts.approver || 'Vikram Sethi', approvedAt: aAt }, { silent: true, at: aAt })
    pol = ctx.store.update(pol.id, { status: 'approved', approvedBy: opts.approver || 'Vikram Sethi', approvedAt: aAt, submittedAt: daysAgo((opts.approvedDaysAgo ?? 2) + 2), submittedBy: editor }, { silent: true, at: aAt })
    audit(ctx, aAt, opts.approver || 'Vikram Sethi', 'approve', pol, `Approved "${t.title}" (version ${v.data.version})`)
  }
  if (opts.status === 'published') {
    const pAt = daysAgo(opts.publishedDaysAgo ?? 1)
    pol = publishPolicy(ctx, pol, { at: pAt })
    ctx.store.update(pol.id, {}, { silent: true, at: pAt })
    audit(ctx, pAt, editor, 'publish', pol, `Published "${t.title}" (version ${pol.data.publishedVersion}) for staff to read and accept`)
  }
  if (opts.extraVersion) {
    const v = latestVersion(ctx, pol.id)!
    let body = v.data.bodyMd
    for (const [from, to] of opts.extraVersion.replace) body = body.split(from).join(to)
    const xAt = daysAgo(opts.extraVersion.daysAgo)
    ctx.store.create(V, O(ctx), { policyId: pol.id, version: v.data.version + 1, bodyMd: body, origin: 'human', changesSummary: opts.extraVersion.summary, createdBy: editor, flags: countFlags(body) }, { at: xAt, silent: true })
    pol = ctx.store.update(pol.id, { currentVersion: v.data.version + 1, status: 'draft', approvedAt: null, approvedBy: null }, { silent: true, at: xAt })
  }
  return pol
}

function O(ctx: Ctx) {
  return orgId(ctx)
}

const FILL = (key: string) => flagFor(key)

async function seedNirvaya(ctx: Ctx) {
  const cert = 'Vivek Joshi, Head of Platform & Security (vivek.joshi@nirvaya.demo) — registered with CERT-In on 3 October 2026'
  // 3 published
  await seedPolicy(ctx, 'data_protection_policy', { draftedDaysAgo: 70, editDaysAgo: 66, edits: [['Breaches may lead to disciplinary action.', 'Breaches may lead to disciplinary action. Questions go to the privacy team on Slack (#privacy) or privacy@nirvaya.demo.']], status: 'published', approvedDaysAgo: 62, publishedDaysAgo: 61 })
  await seedPolicy(ctx, 'information_security_policy', { draftedDaysAgo: 140, editDaysAgo: 135, edits: [[FILL('contacts.cert_in_poc'), cert]], status: 'published', approver: 'Vikram Sethi', approvedDaysAgo: 128, publishedDaysAgo: 127 })
  const aup = await seedPolicy(ctx, 'acceptable_use_standard', { draftedDaysAgo: 395, editDaysAgo: 390, edits: [['Ask the privacy team:', 'Ask the privacy team or the IT helpdesk (it@nirvaya.demo):']], status: 'published', approvedDaysAgo: 382, publishedDaysAgo: 380 })
  ctx.store.update(aup.id, { reviewDueAt: daysAgo(15) }, { silent: true, at: daysAgo(380) })
  // approved, waiting to be published
  await seedPolicy(ctx, 'dsr_procedure', { draftedDaysAgo: 21, editDaysAgo: 12, edits: [['Every reply includes our contact', 'Requests from the app arrive through Settings → Privacy → My data. Every reply includes our contact']], status: 'approved', approvedDaysAgo: 2 })
  // in review
  await seedPolicy(ctx, 'breach_response_procedure', { draftedDaysAgo: 16, editDaysAgo: 4, edits: [[FILL('contacts.cert_in_poc'), cert]], status: 'in_review' })
  // 3 drafts
  await seedPolicy(ctx, 'retention_policy', { draftedDaysAgo: 6, status: 'draft' })
  await seedPolicy(ctx, 'transfer_policy', { draftedDaysAgo: 5, status: 'draft' })
  await seedPolicy(ctx, 'children_data_standard', { draftedDaysAgo: 3, status: 'draft' })

  // retention schedule: AI suggestion waiting for approval
  const rs = await suggestRetention(ctx, { at: daysAgo(4) })
  audit(ctx, daysAgo(4), 'Rhea Dsouza', 'create', rs, 'Asked the AI for a retention schedule from the statutory library and the register')

  // lawful-basis suggestions for 2 activities
  for (const [id, d] of [['act_nv07', 3], ['act_nv02', 2]] as Array<[string, number]>) {
    const a = ctx.store.get<any>(id)
    if (a) await proposeBasis(ctx, a, { at: daysAgo(d) })
  }

  // a legitimate-interests assessment that shows why LI does not work for analytics
  const nv02 = ctx.store.get<any>('act_nv02')
  if (nv02) ctx.store.create(LIA, O(ctx), { activityId: nv02.id, ref: nv02.data.ref, name: nv02.data.name, ...liaDraft(ctx, nv02), outcome: 'fails', status: 'concluded', origin: 'ai', decidedBy: 'Ananya Iyer', decidedAt: daysAgo(8), note: 'Keep consent as the basis for analytics.' }, { at: daysAgo(9) })
}

async function seedKaveri(ctx: Ctx) {
  await seedPolicy(ctx, 'data_protection_policy', { draftedDaysAgo: 50, editDaysAgo: 45, edits: [['All employees, contractors', 'All doctors, nurses, employees, contractors']], editor: 'Dr. Lakshmi Rao', status: 'published', approver: 'Dr. Suresh Hegde', approvedDaysAgo: 40, publishedDaysAgo: 39 })
  await seedPolicy(ctx, 'retention_policy', { draftedDaysAgo: 7, editor: 'Dr. Lakshmi Rao', status: 'draft' })
  const kv02 = ctx.store.get<any>('act_kv02')
  if (kv02) ctx.store.create(LIA, O(ctx), { activityId: kv02.id, ref: kv02.data.ref, name: kv02.data.name, ...liaDraft(ctx, kv02), purposeBenefit: 'Kaveri benefits through fewer thefts of drugs and equipment; patients, visitors and staff benefit because the hospital is safer.', expectations: 'Signs at every entrance tell people about CCTV, so they reasonably expect cameras in corridors and car parks — but not inside ICU bays.', alternatives: 'Turn ICU bay cameras away from beds, or blur patient areas, and keep footage for 30 days only.', outcome: 'passes_with_safeguards', suggestedOutcome: 'passes_with_safeguards', suggestion: 'Legitimate interests can be relied on for corridors, entrances, car parks and pharmacy counters, provided ICU bay cameras are re-angled or masked.', status: 'draft', origin: 'ai' }, { at: daysAgo(5) })
}
