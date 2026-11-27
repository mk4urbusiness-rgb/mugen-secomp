// Server module: discovery — system inventory, CSV import, scan reports, AI clustering and the detector
// (docs/MODULES.md §4). Record types: system (spine), discovery.scan, discovery.finding, discovery.cluster,
// discovery.import. Scan reports never contain personal data values — only locations, kinds and counts.
import { ApiError, daysAgo, defineServerModule } from '../core/module'
import type { Ctx, Rec } from '../core/module'

const TSCAN = 'discovery.scan'
const TF = 'discovery.finding'
const TC = 'discovery.cluster'
const TI = 'discovery.import'

// ------------------------------------------------------------------ identifier kinds
export const ID_TYPES: Record<string, { label: string; sensitivity: 'high' | 'medium' | 'low'; category: string[]; business?: boolean }> = {
  aadhaar: { label: 'Aadhaar number', sensitivity: 'high', category: ['government_id'] },
  pan: { label: 'PAN', sensitivity: 'medium', category: ['government_id', 'financial'] },
  gstin: { label: 'GSTIN', sensitivity: 'low', category: ['financial'], business: true },
  ifsc: { label: 'IFSC code', sensitivity: 'low', category: ['financial'], business: true },
  card: { label: 'Payment card number', sensitivity: 'high', category: ['payment_card'] },
  iban: { label: 'IBAN', sensitivity: 'medium', category: ['financial'] },
  indian_mobile: { label: 'Indian mobile number', sensitivity: 'low', category: ['contact'] },
  email: { label: 'Email address', sensitivity: 'low', category: ['contact'] },
  upi: { label: 'UPI ID', sensitivity: 'medium', category: ['financial'] },
  abha: { label: 'ABHA health ID', sensitivity: 'high', category: ['government_id', 'health'] },
  dob: { label: 'Date of birth', sensitivity: 'medium', category: ['identity'] },
  ip: { label: 'IP address', sensitivity: 'low', category: ['device'] },
  name: { label: 'Names (column)', sensitivity: 'low', category: ['identity'] },
  address: { label: 'Addresses (column)', sensitivity: 'low', category: ['contact'] },
  salary: { label: 'Salary (column)', sensitivity: 'medium', category: ['employment', 'financial'] },
  health: { label: 'Health details', sensitivity: 'high', category: ['health'] },
  location: { label: 'Location (column)', sensitivity: 'low', category: ['location'] },
  device_id: { label: 'Device or install ID', sensitivity: 'low', category: ['device'] },
  credential: { label: 'Passwords or tokens', sensitivity: 'high', category: ['credentials'] },
  biometric: { label: 'Biometric data', sensitivity: 'high', category: ['biometric'] },
  voter_id: { label: 'Voter ID (EPIC)', sensitivity: 'medium', category: ['government_id'] },
  passport: { label: 'Passport number', sensitivity: 'medium', category: ['government_id'] },
}

// ------------------------------------------------------------------ detectors with check digits
const VD = [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 2, 3, 4, 0, 6, 7, 8, 9, 5], [2, 3, 4, 0, 1, 7, 8, 9, 5, 6], [3, 4, 0, 1, 2, 8, 9, 5, 6, 7], [4, 0, 1, 2, 3, 9, 5, 6, 7, 8], [5, 9, 8, 7, 6, 0, 4, 3, 2, 1], [6, 5, 9, 8, 7, 1, 0, 4, 3, 2], [7, 6, 5, 9, 8, 2, 1, 0, 4, 3], [8, 7, 6, 5, 9, 3, 2, 1, 0, 4], [9, 8, 7, 6, 5, 4, 3, 2, 1, 0]]
const VP = [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 5, 7, 6, 2, 8, 3, 0, 9, 4], [5, 8, 0, 3, 7, 9, 6, 1, 4, 2], [8, 9, 1, 6, 0, 4, 3, 5, 2, 7], [9, 4, 5, 3, 1, 2, 6, 8, 7, 0], [4, 2, 8, 6, 5, 7, 3, 9, 0, 1], [2, 7, 9, 3, 8, 0, 6, 4, 1, 5], [7, 0, 4, 6, 9, 1, 3, 2, 5, 8]]

export function verhoeffValid(digits: string): boolean {
  let c = 0
  const a = digits.split('').reverse().map(Number)
  for (let i = 0; i < a.length; i++) c = VD[c][VP[i % 8][a[i]]]
  return c === 0
}

export function luhnValid(digits: string): boolean {
  let sum = 0
  let alt = false
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = +digits[i]
    if (alt) {
      n *= 2
      if (n > 9) n -= 9
    }
    sum += n
    alt = !alt
  }
  return sum % 10 === 0
}

const B36 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'
export function gstinValid(g: string): boolean {
  if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(g)) return false
  const state = +g.slice(0, 2)
  if (!((state >= 1 && state <= 38) || state === 97 || state === 99)) return false
  let s = 0
  for (let i = 0; i < 14; i++) {
    const pr = B36.indexOf(g[i]) * (i % 2 === 0 ? 1 : 2)
    s += Math.floor(pr / 36) + (pr % 36)
  }
  return B36[(36 - (s % 36)) % 36] === g[14]
}

export function ibanValid(raw: string): boolean {
  const s = raw.replace(/\s+/g, '').toUpperCase()
  if (s.length < 15 || s.length > 34) return false
  const r = s.slice(4) + s.slice(0, 4)
  let m = 0
  for (const ch of r) {
    const v = /[A-Z]/.test(ch) ? String(ch.charCodeAt(0) - 55) : ch
    for (const d of v) m = (m * 10 + +d) % 97
  }
  return m === 1
}

const PAN_HOLDER: Record<string, string> = { P: 'a person', C: 'a company', H: 'a Hindu undivided family', F: 'a firm', A: 'an association of persons', T: 'a trust', B: 'a body of individuals', L: 'a local authority', J: 'an artificial juridical person', G: 'a government body' }

export const HOW: Record<string, string> = {
  aadhaar: 'Aadhaar numbers have 12 digits and the last one is a check digit worked out from the other 11 (the Verhoeff method). A typo or a random 12-digit number almost always fails the check, so it is not counted.',
  card: 'Card numbers end in a check digit (the Luhn formula): double every second digit from the right, add all the digits up, and a real card number gives a total ending in 0. Order numbers and phone numbers usually fail.',
  pan: 'PAN is 10 characters: 5 letters, 4 digits, 1 letter. The 4th letter says who holds it — P for a person, C for a company, H for a family business and so on — so we can tell personal PANs from company ones.',
  gstin: 'GSTIN is 15 characters: a 2-digit state code, the business PAN, an entity number, the letter Z and a check character calculated from the first 14. It identifies a business, so it is personal data only for sole traders.',
  ifsc: 'IFSC codes identify a bank branch: 4 letters for the bank, a 0, then 6 letters or digits. Not personal on its own, but it usually sits next to an account number.',
  iban: 'IBANs start with a country code and two check digits. Move the first four characters to the end, turn letters into numbers and divide by 97 — a real IBAN leaves 1.',
  indian_mobile: 'Indian mobile numbers have 10 digits starting with 6, 7, 8 or 9, with or without +91 in front.',
  email: 'Anything shaped like name@domain.tld.',
  upi: 'UPI IDs look like name@bank-handle (for example priya@okaxis) — like an email address, but with no dot after the @.',
  abha: 'ABHA health IDs are 14 digits written as 12-3456-7890-1234.',
  dob: 'A date written right after words like “DOB” or “date of birth”.',
  ip: 'Four numbers from 0 to 255 separated by dots.',
  health: 'Words like diagnosis, pregnancy, PCOS or miscarriage. A hint that health details are present, not proof.',
}

const HEALTH_WORDS = /\b(diagnos\w*|pregnan\w*|miscarriage|pcos|pcod|endometriosis|fertility|ivf|symptoms?|prescription|blood test|hiv|diabet\w*|depression|anxiety|medication|cycle length|periods? pain)\b/gi

function blank(text: string, start: number, len: number) {
  return text.slice(0, start) + ' '.repeat(len) + text.slice(start + len)
}

function mask(v: string) {
  const s = v.replace(/[\s-]/g, '')
  const tail = s.slice(-4)
  return '•'.repeat(Math.min(8, Math.max(3, s.length - 4))) + tail
}

export interface DetectHit {
  type: string
  label: string
  count: number
  masked: string[]
  how: string
  sensitivity: string
  note?: string
}

/** Runs every detector over free text. Returns kinds, counts and masked samples (last 4 characters) only. */
export function detect(text: string) {
  let work = String(text || '').slice(0, 200000)
  const hits = new Map<string, { count: number; masked: string[]; notes: Set<string> }>()
  const rejected = new Map<string, number>()
  const add = (type: string, value: string, note?: string) => {
    const h = hits.get(type) || { count: 0, masked: [], notes: new Set<string>() }
    h.count++
    if (h.masked.length < 3) h.masked.push(type === 'health' ? value.toLowerCase() : mask(value))
    if (note) h.notes.add(note)
    hits.set(type, h)
  }
  const reject = (type: string) => rejected.set(type, (rejected.get(type) || 0) + 1)
  const run = (type: string, re: RegExp, check?: (m: string) => boolean | string, keep = false, consumeRejected = false) => {
    re.lastIndex = 0
    const found: Array<[number, string]> = []
    let m: RegExpExecArray | null
    while ((m = re.exec(work))) {
      found.push([m.index, m[0]])
      if (m[0].length === 0) re.lastIndex++
    }
    for (const [i, v] of found) {
      const r = check ? check(v) : true
      if (r === false) {
        reject(type)
        if (consumeRejected) work = blank(work, i, v.length)
        continue
      }
      add(type, v, typeof r === 'string' ? r : undefined)
      if (!keep) work = blank(work, i, v.length)
    }
  }
  run('email', /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b/g)
  run('upi', /\b[A-Za-z0-9._-]{2,64}@[A-Za-z][A-Za-z0-9]{1,30}\b(?!\.[A-Za-z0-9])/g)
  run('iban', /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,4})?\b/g, (v) => ibanValid(v))
  run('gstin', /\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/g, (v) => gstinValid(v))
  run('pan', /\b[A-Z]{3}[ABCFGHJLPT][A-Z]\d{4}[A-Z]\b/g, (v) => `held by ${PAN_HOLDER[v[3]] || 'someone'}`)
  run('ifsc', /\b[A-Z]{4}0[A-Z0-9]{6}\b/g)
  run('abha', /\b\d{2}-\d{4}-\d{4}-\d{4}\b/g)
  run('card', /\b\d(?:[ -]?\d){12,18}\b/g, (v) => {
    const d = v.replace(/\D/g, '')
    return d.length >= 13 && d.length <= 19 && /^[2-6]|^8[12]/.test(d) && luhnValid(d)
  }, false, true)
  run('indian_mobile', /(?:\+91[\s-]?|\b91[\s-]|\b0)[6-9]\d{4}[\s-]?\d{5}\b/g)
  run('aadhaar', /\b[2-9]\d{3}[\s-]?\d{4}[\s-]?\d{4}\b/g, (v) => verhoeffValid(v.replace(/\D/g, '')))
  run('indian_mobile', /\b[6-9]\d{4}[\s-]?\d{5}\b/g)
  run('dob', /\b(?:dob|d\.o\.b\.?|date of birth|born on)\s*[:\-]?\s*\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}\b/gi)
  run('ip', /\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g)
  run('health', HEALTH_WORDS, undefined, true)
  const found: DetectHit[] = [...hits.entries()].map(([type, h]) => ({
    type,
    label: ID_TYPES[type]?.label || type,
    count: h.count,
    masked: h.masked,
    how: HOW[type] || '',
    sensitivity: ID_TYPES[type]?.sensitivity || 'low',
    note: h.notes.size ? [...h.notes].join('; ') : undefined,
  }))
  const order = ['aadhaar', 'card', 'pan', 'gstin', 'iban', 'upi', 'ifsc', 'indian_mobile', 'email', 'abha', 'dob', 'ip', 'health']
  found.sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type))
  const rej = [...rejected.entries()].map(([type, count]) => ({
    type,
    label: ID_TYPES[type]?.label || type,
    count,
    why:
      type === 'aadhaar'
        ? `${count} twelve-digit number${count === 1 ? '' : 's'} looked like an Aadhaar number but failed the check digit, so ${count === 1 ? 'it was' : 'they were'} ignored.`
        : type === 'card'
          ? `${count} long number${count === 1 ? '' : 's'} looked like a card number but failed the Luhn check, so ${count === 1 ? 'it was' : 'they were'} ignored.`
          : type === 'gstin'
            ? `${count} GSTIN-shaped code${count === 1 ? '' : 's'} had the wrong check character.`
            : `${count} IBAN-shaped code${count === 1 ? '' : 's'} failed the mod-97 check.`,
    how: HOW[type] || '',
  }))
  return { found, rejected: rej, total: found.reduce((n, f) => n + (f.type === 'health' ? 0 : f.count), 0), chars: String(text || '').length }
}

// ------------------------------------------------------------------ scan reports
const SCHEMA = 'secomp.scan-report/1'

interface ReportFinding {
  location: string
  kind?: string
  format?: string
  size?: number
  files?: number
  modifiedAt?: string
  owner?: string
  readableBy?: string
  readers?: number
  parsed?: boolean
  reason?: string
  identifiers?: Record<string, number>
  columns?: string[]
  hint?: string
  samples?: Record<string, string[]>
}
interface Report {
  schema: string
  scanner?: { name?: string; version?: string }
  source: { kind: string; label: string; root?: string; host?: string; country?: string; hosting?: string }
  startedAt?: string
  finishedAt?: string
  stats?: { filesSeen?: number; bytes?: number }
  findings: ReportFinding[]
}

function validateReport(r: any): Report {
  if (!r || typeof r !== 'object') throw new ApiError(400, 'That is not a scan report (expected a JSON object).')
  if (typeof r.schema !== 'string' || !r.schema.startsWith('secomp.scan-report/')) throw new ApiError(400, `Unknown report format. Expected "schema": "${SCHEMA}" — re-run the Secomp scanner to produce one.`)
  if (r.schema !== SCHEMA) throw new ApiError(400, `This app reads ${SCHEMA}; the report is ${r.schema}. Update the scanner or the app.`)
  if (!r.source || !r.source.label) throw new ApiError(400, 'The report has no "source" (what was scanned).')
  if (!Array.isArray(r.findings)) throw new ApiError(400, 'The report has no "findings" list.')
  for (const f of r.findings) {
    if (!f || typeof f.location !== 'string' || !f.location) throw new ApiError(400, 'A finding without a "location" was found — the report looks damaged.')
    for (const [k, list] of Object.entries(f.samples || {})) {
      for (const s of (list as any[]) || []) {
        const visible = String(s).replace(/[•*x#\s.\-]/gi, '')
        if (visible.length > 4) throw new ApiError(422, `Rejected: the report contains a sample for "${k}" at ${f.location} that looks unmasked. Secomp never stores personal data values — re-run the scanner without --samples, or with masking (last 4 characters only).`)
      }
    }
    for (const v of Object.values(f.identifiers || {})) if (typeof v !== 'number') throw new ApiError(400, `Counts must be numbers (see ${f.location}).`)
  }
  return r as Report
}

function groupKey(sourceKind: string, location: string) {
  if (sourceKind === 'database') return '__db__'
  return location.split(/[\\/]/).filter(Boolean)[0] || '(root)'
}

function importReport(ctx: Ctx, report: Report, opts: { name?: string; at?: string; id?: string; importedBy?: string } = {}) {
  const O = ctx.org!.id
  const at = opts.at || ctx.now.toISOString()
  const previous = ctx.store
    .list<any>(TSCAN, O, (d) => d.sourceLabel === report.source.label && d.root === (report.source.root || ''))
    .sort((a, b) => (b.data.finishedAt || b.createdAt).localeCompare(a.data.finishedAt || a.createdAt))[0]
  // Findings in folders already accepted as a system are "known" — only new stores need a look.
  const knownKeys = new Map<string, { systemId: string; clusterName: string }>()
  if (previous) {
    for (const c of ctx.store.list<any>(TC, O, { scanId: previous.id, status: 'accepted' })) {
      for (const fid of c.data.findingIds || []) {
        const f = ctx.store.get<any>(fid)
        if (f) knownKeys.set(groupKey(report.source.kind, f.data.location), { systemId: c.data.acceptedSystemId, clusterName: c.data.name })
      }
    }
  }
  const totals: Record<string, number> = {}
  let parsed = 0
  let notParsed = 0
  for (const f of report.findings) {
    if (f.parsed === false) notParsed++
    else parsed++
    for (const [k, v] of Object.entries(f.identifiers || {})) totals[k] = (totals[k] || 0) + v
  }
  const scan = ctx.store.create(
    TSCAN,
    O,
    {
      name: opts.name || `${report.source.label} — ${new Date(report.finishedAt || at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`,
      sourceKind: report.source.kind,
      sourceLabel: report.source.label,
      root: report.source.root || '',
      host: report.source.host || '',
      country: report.source.country || ctx.org?.data?.country || 'IN',
      hosting: report.source.hosting || (report.source.kind === 'database' ? 'cloud' : 'on_premise'),
      scanner: `${report.scanner?.name || 'secomp-scanner'} ${report.scanner?.version || ''}`.trim(),
      schema: report.schema,
      startedAt: report.startedAt || at,
      finishedAt: report.finishedAt || at,
      importedAt: at,
      importedBy: opts.importedBy || ctx.actor,
      baselineScanId: previous?.id || null,
      stats: { locations: report.findings.length, filesSeen: report.stats?.filesSeen ?? report.findings.reduce((n, f) => n + (f.files || 1), 0), bytes: report.stats?.bytes ?? 0, parsed, notParsed, totals, totalCount: Object.values(totals).reduce((a, b) => a + b, 0) },
    },
    { id: opts.id, at },
  )
  let known = 0
  for (const f of report.findings) {
    const key = groupKey(report.source.kind, f.location)
    const k = knownKeys.get(key)
    if (k) known++
    ctx.store.create(
      TF,
      O,
      {
        scanId: scan.id,
        location: f.location,
        kind: f.kind || (report.source.kind === 'database' ? 'column' : 'file'),
        format: f.format || '',
        size: f.size ?? null,
        files: f.files ?? null,
        modifiedAt: f.modifiedAt || null,
        owner: f.owner || '',
        readableBy: f.readableBy || '',
        readers: f.readers ?? null,
        parsed: f.parsed !== false,
        reason: f.reason || '',
        hint: f.hint || '',
        identifierTypes: Object.keys(f.identifiers || {}),
        counts: f.identifiers || {},
        columns: f.columns || [],
        samples: f.samples || {},
        status: k ? 'reviewed' : 'new',
        knownSystemId: k?.systemId || null,
        knownAs: k?.clusterName || null,
        clusterId: null,
      },
      { at, silent: true },
    )
  }
  return { scan, known, findings: report.findings.length }
}

// ------------------------------------------------------------------ clustering (the demo AI's grouping)
interface Profile {
  re: RegExp
  name: string
  system: string
  activity: string
  purpose: string
  dept: RegExp
  subjects: string[]
  matchActivity?: RegExp | RegExp[]
}
const PROFILES: Profile[] = [
  { re: /^(hr|people|human)/i, name: 'HR records', system: 'HR folder', activity: 'Payroll and employee records', purpose: 'Pay staff, meet tax and labour-law duties and keep employment records.', dept: /people|human|\bhr\b/i, subjects: ['employees', 'dependants'], matchActivity: /payroll|employee|hr\b/i },
  { re: /^(finance|accounts)/i, name: 'Finance payouts and claims', system: 'Finance folder', activity: 'Vendor payments and staff reimbursements', purpose: 'Pay suppliers and reimburse staff expenses.', dept: /financ|account/i, subjects: ['vendor_contacts', 'employees'] },
  { re: /^(cx|support|customer)/i, name: 'Support ticket exports', system: 'Support exports folder', activity: 'Customer support', purpose: 'Answer questions and complaints from users.', dept: /support|customer|cx/i, subjects: ['customers', 'app_users'], matchActivity: /support/i },
  { re: /^(growth|marketing|campaign|contest)/i, name: 'Marketing campaigns, contests and surveys', system: 'Marketing campaign files', activity: 'Marketing campaigns, contests and surveys', purpose: 'Run campaigns, contests and user research.', dept: /growth|marketing/i, subjects: ['prospects', 'app_users'], matchActivity: /marketing|campaign/i },
  { re: /^(partner)/i, name: 'Partner and clinic files', system: 'Partnerships folder', activity: 'Partner and clinic relationships', purpose: 'Work with clinics and employer customers.', dept: /partner|clinic/i, subjects: ['customers', 'clinicians'], matchActivity: /clinic/i },
  { re: /^(data|analytics|insight)/i, name: 'Data-science exports', system: 'Data-science exports folder', activity: 'Ad-hoc data analysis', purpose: 'Analyse app data to improve features and models.', dept: /data|insight|analytics/i, subjects: ['app_users'], matchActivity: [/insight/i, /analytic/i] },
  { re: /^(eng|it\b|tech|dev)/i, name: 'Engineering logs and dumps', system: 'Engineering files', activity: 'Testing and troubleshooting', purpose: 'Debug the app and test changes.', dept: /engineer|platform|technolog|\bit\b/i, subjects: ['app_users'] },
  { re: /^(legal|privacy|compliance)/i, name: 'Legal and privacy files', system: 'Legal and privacy folder', activity: 'Privacy requests and legal matters', purpose: 'Handle privacy requests, contracts and disputes.', dept: /legal|privacy|compliance/i, subjects: ['customers'] },
  { re: /^(billing|insurance|tpa|claims)/i, name: 'Billing and insurance claims', system: 'Billing folder', activity: 'Billing and insurance claims', purpose: 'Bill patients and process insurance claims.', dept: /billing|payment/i, subjects: ['patients', 'customers'], matchActivity: /billing|payment/i },
  { re: /^(kyc|onboarding|statements)/i, name: 'KYC documents', system: 'KYC document store', activity: 'Customer identity checks (KYC)', purpose: 'Check the identity of new customers as the law requires.', dept: /underwrit|credit|onboard|kyc/i, subjects: ['customers', 'borrowers'], matchActivity: /kyc|loan/i },
]

function profileFor(key: string): Profile {
  return PROFILES.find((p) => p.re.test(key)) || { re: /.*/, name: `${key} files`, system: `${key} folder`, activity: `Processing in ${key}`, purpose: 'To be confirmed with the owner.', dept: new RegExp(key.replace(/[^a-z]/gi, '').slice(0, 5) || 'zzz', 'i'), subjects: [] }
}

function categoriesFor(types: string[]) {
  const s = new Set<string>()
  for (const t of types) for (const c of ID_TYPES[t]?.category || []) s.add(c)
  if (types.includes('email') || types.includes('name')) s.add('identity')
  return [...s]
}

function buildClusters(ctx: Ctx, scan: Rec<any>, findings: Rec<any>[]) {
  const O = ctx.org!.id
  const groups = new Map<string, Rec<any>[]>()
  for (const f of findings) {
    const k = groupKey(scan.data.sourceKind, f.data.location)
    groups.set(k, [...(groups.get(k) || []), f])
  }
  const depts = ctx.store.list<any>('department', O)
  const acts = ctx.store.list<any>('activity', O).sort((a, b) => String(a.data.ref || '').localeCompare(String(b.data.ref || '')))
  const systems = ctx.store.list<any>('system', O)
  const out: any[] = []
  for (const [key, fs] of groups) {
    const isDb = key === '__db__'
    const prof = isDb ? null : profileFor(key)
    const totals: Record<string, number> = {}
    for (const f of fs) for (const [t, n] of Object.entries(f.data.counts || {})) totals[t] = (totals[t] || 0) + (n as number)
    const types = Object.keys(totals).sort((a, b) => totals[b] - totals[a])
    const total = Object.values(totals).reduce((a, b) => a + b, 0)
    const business = types.filter((t) => ID_TYPES[t]?.business).reduce((n, t) => n + totals[t], 0)
    const notParsed = fs.filter((f) => !f.data.parsed).length
    const testy = fs.some((f) => /staging|test|sample|dummy/i.test(f.data.location))
    let fpRisk: 'low' | 'medium' | 'high' = 'low'
    let fpNote = 'Several kinds of identifier appear together, which is typical of real personal data.'
    if (total && business / total >= 0.5) {
      fpRisk = 'high'
      fpNote = 'Mostly business identifiers (GSTIN, IFSC): only some belong to individuals, such as sole traders.'
    } else if (total && business / total >= 0.2) {
      fpRisk = 'medium'
      fpNote = 'Partly business identifiers (GSTIN, IFSC) that are not personal data; the UPI IDs, card numbers and emails next to them are.'
    } else if (notParsed / fs.length >= 0.5) {
      fpRisk = 'medium'
      fpNote = 'Most files could not be read (PDF, spreadsheets, archives) — the guess comes from file names and folders.'
    } else if (testy) {
      fpRisk = 'medium'
      fpNote = 'Some files look like test or staging copies — check whether they hold real people’s data.'
    }
    const dept = isDb ? null : depts.find((d) => prof!.dept.test(d.data.name))
    const label = scan.data.sourceLabel
    const dbMatch = isDb ? systems.find((s) => label.toLowerCase().split(/[\s_\-.]+/).some((w: string) => w.length > 4 && s.data.name.toLowerCase().includes(w))) : null
    const res = isDb ? (/support|ticket|helpdesk/i.test(label) ? [/support/i] : []) : ([] as RegExp[]).concat(prof!.matchActivity || [])
    const actMatch = res.map((re) => acts.find((a) => re.test(a.data.name))).find(Boolean) || null
    const broad = fs.filter((f) => (f.data.readers || 0) >= 50)
    const name = isDb ? `${label} (database)` : prof!.name
    const conf = Math.max(0.45, Math.min(0.95, 0.62 + Math.min(fs.length, 5) * 0.05 + (types.length >= 3 ? 0.08 : 0) - (fpRisk === 'high' ? 0.2 : fpRisk === 'medium' ? 0.08 : 0)))
    out.push({
      scanId: scan.id,
      name,
      groupKey: key,
      findingIds: fs.map((f) => f.id),
      locations: fs.length,
      dataTypes: types,
      totals,
      totalCount: total,
      confidence: Math.round(conf * 100) / 100,
      falsePositiveRisk: fpRisk,
      falsePositiveNote: fpNote,
      reason: (types.length
        ? `Grouped ${fs.length} location${fs.length === 1 ? '' : 's'} ${isDb ? 'in this database' : `under ${key}/`} that share ${types.slice(0, 3).map((t) => ID_TYPES[t]?.label || t).join(', ')}${types.length > 3 ? ` and ${types.length - 3} more kinds` : ''}.`
        : `${fs.length} location${fs.length === 1 ? '' : 's'} ${isDb ? 'in this database' : `under ${key}/`} could not be read (${[...new Set(fs.map((f) => f.data.format).filter(Boolean))].join(', ') || 'unknown format'}) — check by hand what ${fs.length === 1 ? 'it holds' : 'they hold'}.`) +
        (notParsed && types.length ? ` ${notParsed} could not be read and are counted from file names only.` : '') +
        (broad.length ? ` ${broad.length} of them can be read by ${broad[0].data.readableBy || 'many people'} — check who needs access.` : ''),
      suggestedSystem: {
        name: isDb ? label : `${prof!.system} (${label})`,
        kind: isDb ? 'database' : 'file_share',
        provider: 'In-house',
        country: scan.data.country || 'IN',
        region: scan.data.host || '',
        hosting: scan.data.hosting || 'on_premise',
        ownerPersonId: dept?.data?.headPersonId || null,
        description: `Found by the discovery scan of ${label}${isDb ? '' : ` (${key}/)`}: ${types.slice(0, 5).map((t) => ID_TYPES[t]?.label || t).join(', ')}.`,
        dataCategories: categoriesFor(types),
        matchSystemId: dbMatch?.id || null,
      },
      suggestedActivity: {
        name: actMatch?.data?.name || (isDb ? `Processing in ${label}` : prof!.activity),
        purpose: actMatch ? String(actMatch.data.purpose || '').slice(0, 140) : isDb ? 'To be confirmed with the owner.' : prof!.purpose,
        departmentId: dept?.id || null,
        subjectCategories: prof?.subjects || [],
        dataCategories: categoriesFor(types),
        matchActivityId: actMatch?.id || null,
        matchActivityRef: actMatch?.data?.ref || null,
      },
      status: 'proposed',
      origin: 'ai',
    })
  }
  return out
}

// ------------------------------------------------------------------ inventory import (CSV / TSV paste)
const HEADER_ALIASES: Record<string, string[]> = {
  name: ['name', 'system', 'system name', 'application', 'app', 'asset', 'tool'],
  kind: ['kind', 'type', 'category'],
  provider: ['provider', 'vendor', 'supplier', 'company'],
  country: ['country', 'country code', 'hosting country', 'data location'],
  region: ['region', 'location', 'data centre', 'datacenter'],
  owner: ['owner', 'owner email', 'business owner', 'contact', 'owner name'],
  hosting: ['hosting', 'hosted', 'deployment'],
  description: ['description', 'notes', 'purpose', 'what it does'],
}
const KINDS = ['application', 'database', 'file_share', 'saas', 'cloud_storage', 'data_warehouse', 'paper', 'other']

function splitLine(line: string, sep: string): string[] | null {
  const out: string[] = []
  let cur = ''
  let q = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (q) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"'
        i++
      } else if (ch === '"') q = false
      else cur += ch
    } else if (ch === '"') q = true
    else if (ch === sep) {
      out.push(cur.trim())
      cur = ''
    } else cur += ch
  }
  if (q) return null
  out.push(cur.trim())
  return out
}

function parseInventory(ctx: Ctx, text: string) {
  const lines = String(text || '').replace(/\r/g, '').split('\n')
  const nonEmpty = lines.map((l, i) => ({ l, n: i + 1 })).filter((x) => x.l.trim())
  if (!nonEmpty.length) throw new ApiError(400, 'Paste at least one line.')
  const first = nonEmpty[0].l
  const sep = [',', '\t', ';'].map((s) => [s, first.split(s).length] as [string, number]).sort((a, b) => b[1] - a[1])[0][0]
  const head = splitLine(first, sep) || []
  const map: Record<number, string> = {}
  head.forEach((h, i) => {
    const k = Object.entries(HEADER_ALIASES).find(([, al]) => al.includes(h.toLowerCase().trim()))
    if (k) map[i] = k[0]
  })
  const hasHeader = Object.values(map).includes('name')
  if (!hasHeader) ['name', 'kind', 'provider', 'country', 'owner', 'hosting', 'description'].forEach((k, i) => (map[i] = k))
  const rows = hasHeader ? nonEmpty.slice(1) : nonEmpty
  const O = ctx.org!.id
  const existing = ctx.store.list<any>('system', O)
  const people = ctx.store.list<any>('person', O)
  const countries = ctx.catalog.countries || []
  const seen = new Set(existing.map((s) => String(s.data.name).trim().toLowerCase()))
  const added: any[] = []
  const duplicates: Array<{ line: number; name: string; reason: string }> = []
  const unreadable: Array<{ line: number; text: string; reason: string }> = []
  const warnings: Array<{ line: number; text: string }> = []
  const colCount = hasHeader ? head.length : null
  for (const { l, n } of rows) {
    const cells = splitLine(l, sep)
    if (!cells) {
      unreadable.push({ line: n, text: l.slice(0, 80), reason: 'An opening quote is never closed' })
      continue
    }
    if (colCount && cells.length > colCount + 1) {
      unreadable.push({ line: n, text: l.slice(0, 80), reason: `Has ${cells.length} columns but the header has ${colCount}` })
      continue
    }
    const rec: any = {}
    cells.forEach((c, i) => map[i] && (rec[map[i]] = c))
    const name = String(rec.name || '').trim()
    if (!name) {
      unreadable.push({ line: n, text: l.slice(0, 80) || '(blank)', reason: 'No system name' })
      continue
    }
    if (seen.has(name.toLowerCase())) {
      duplicates.push({ line: n, name, reason: existing.some((s) => String(s.data.name).trim().toLowerCase() === name.toLowerCase()) ? 'Already in the inventory' : 'Appears twice in the pasted text' })
      continue
    }
    seen.add(name.toLowerCase())
    let country = ''
    if (rec.country) {
      const c = String(rec.country).trim()
      const hit = countries.find((x: any) => x.code.toLowerCase() === c.toLowerCase() || x.name.toLowerCase() === c.toLowerCase())
      if (hit) country = hit.code
      else warnings.push({ line: n, text: `${name}: country “${c}” not recognised — left blank` })
    }
    let ownerPersonId: string | null = null
    if (rec.owner) {
      const o = String(rec.owner).trim().toLowerCase()
      const p = people.find((x) => String(x.data.email || '').toLowerCase() === o || String(x.data.name || '').toLowerCase() === o || String(x.data.name || '').toLowerCase().replace(/^dr\.?\s+/, '') === o)
      if (p) ownerPersonId = p.id
      else warnings.push({ line: n, text: `${name}: owner “${rec.owner}” is not in People — left blank` })
    }
    const kindRaw = String(rec.kind || '').toLowerCase().replace(/[\s-]+/g, '_')
    const kind = KINDS.includes(kindRaw) ? kindRaw : /saas|cloud app/.test(kindRaw) ? 'saas' : /db|database/.test(kindRaw) ? 'database' : /share|drive|folder/.test(kindRaw) ? 'file_share' : kindRaw ? 'other' : 'saas'
    const hostingRaw = String(rec.hosting || '').toLowerCase()
    const hosting = /prem|office|on.?site/.test(hostingRaw) ? 'on_premise' : /saas/.test(hostingRaw) ? 'saas' : /cloud|aws|gcp|azure/.test(hostingRaw) ? 'cloud' : kind === 'saas' ? 'saas' : hostingRaw || 'cloud'
    added.push({ line: n, data: { name, kind, provider: rec.provider || '', country, region: rec.region || '', ownerPersonId, hosting, description: rec.description || '', source: 'import', dataCategories: [] } })
  }
  return { hasHeader, separator: sep === '\t' ? 'tab' : sep, added, duplicates, unreadable, warnings }
}

// ------------------------------------------------------------------ AI: software list → proposed systems
const KNOWN_TOOLS: Array<[RegExp, string, string, string, string, string[]]> = [
  [/slack/i, 'Slack workspace', 'Slack Technologies', 'US', 'saas', ['identity', 'contact', 'communications']],
  [/zoom/i, 'Zoom meetings', 'Zoom Video Communications', 'US', 'saas', ['identity', 'contact', 'communications', 'images']],
  [/hubspot/i, 'HubSpot CRM', 'HubSpot Inc.', 'US', 'saas', ['identity', 'contact', 'behavioural']],
  [/salesforce/i, 'Salesforce CRM', 'Salesforce', 'US', 'saas', ['identity', 'contact']],
  [/zoho/i, 'Zoho Books', 'Zoho Corporation', 'IN', 'saas', ['financial', 'identity', 'contact']],
  [/freshdesk|freshworks/i, 'Freshdesk', 'Freshworks', 'IN', 'saas', ['identity', 'contact', 'communications']],
  [/jira|atlassian|confluence/i, 'Jira and Confluence', 'Atlassian', 'US', 'saas', ['identity', 'contact']],
  [/notion/i, 'Notion', 'Notion Labs', 'US', 'saas', ['identity', 'contact']],
  [/razorpay/i, 'Razorpay', 'Razorpay Software', 'IN', 'saas', ['financial', 'payment_transaction', 'contact']],
  [/whatsapp/i, 'WhatsApp Business', 'Meta Platforms', 'US', 'saas', ['contact', 'communications']],
  [/calendly/i, 'Calendly', 'Calendly LLC', 'US', 'saas', ['identity', 'contact']],
  [/mailchimp/i, 'Mailchimp', 'Intuit Mailchimp', 'US', 'saas', ['identity', 'contact', 'behavioural']],
  [/github/i, 'GitHub', 'GitHub (Microsoft)', 'US', 'saas', ['identity', 'credentials']],
  [/figma/i, 'Figma', 'Figma Inc.', 'US', 'saas', ['identity']],
  [/aws|amazon web/i, 'AWS account', 'Amazon Web Services', 'IN', 'cloud', ['identity', 'contact']],
  [/typeform|google forms|survey/i, 'Survey tool', 'Typeform', 'ES', 'saas', ['identity', 'contact']],
]

// ------------------------------------------------------------------ helpers
function scanOf(ctx: Ctx, id: string) {
  const s = ctx.store.get<any>(id)
  if (!s || s.orgId !== ctx.org!.id || s.type !== TSCAN) throw new ApiError(404, 'Scan not found')
  return s
}

function nextRef(ctx: Ctx) {
  const acts = ctx.store.list<any>('activity', ctx.org!.id)
  const refs = acts.map((a) => String(a.data.ref || '')).filter(Boolean)
  const prefix = (refs[0] || 'ACT-00').split('-')[0]
  const max = refs.filter((r) => r.startsWith(prefix + '-')).reduce((m, r) => Math.max(m, parseInt(r.split('-')[1]) || 0), 0)
  return `${prefix}-${String(max + 1).padStart(2, '0')}`
}

function volumeBand(n: number) {
  return n < 1000 ? 'lt_1k' : n < 10000 ? '1k_10k' : n < 100000 ? '10k_100k' : n < 1000000 ? '100k_1m' : 'gt_1m'
}

// ------------------------------------------------------------------ module
export default defineServerModule({
  id: 'discovery',
  actions: {
    // The detector panel: paste text → kinds, counts, masked samples (never the values).
    detectText(_ctx, body) {
      const text = String(body.text || '')
      if (!text.trim()) throw new ApiError(400, 'Paste some text to check.')
      return detect(text)
    },

    demoReport(ctx) {
      return demoReportFor(ctx)
    },

    importScan(ctx, body) {
      let report: any = body.report
      if (body.demo) report = demoReportFor(ctx)
      if (typeof report === 'string') {
        try {
          report = JSON.parse(report)
        } catch {
          throw new ApiError(400, 'That is not valid JSON. Paste the whole report file, starting with {.')
        }
      }
      const r = validateReport(report)
      const out = importReport(ctx, r, { name: body.name })
      return { scan: out.scan, findings: out.findings, known: out.known, baselineScanId: out.scan.data.baselineScanId }
    },

    async clusterScan(ctx, body) {
      const scan = scanOf(ctx, body.scanId)
      const O = ctx.org!.id
      const findings = ctx.store.list<any>(TF, O, (d) => d.scanId === scan.id && d.status === 'new' && !d.clusterId)
      if (!findings.length) return { created: 0, clusters: [], message: 'Every finding is already in a cluster or belongs to a known system.' }
      const clusters = await ctx.ai.json<any[]>({
        task: 'discovery.clusterFindings',
        prompt: `Group these scan findings (locations, kinds and counts only — no values) into data stores. Source: ${scan.data.sourceLabel}.\n${findings.map((f) => `${f.id} ${f.data.location} ${JSON.stringify(f.data.counts)} readable by ${f.data.readableBy}`).join('\n')}\nReturn JSON [{name, findingIds, dataTypes, confidence, falsePositiveRisk, falsePositiveNote, reason, suggestedSystem, suggestedActivity}].`,
        fallback: () => buildClusters(ctx, scan, findings),
      })
      const valid = Array.isArray(clusters) && clusters.every((c) => Array.isArray(c?.findingIds) && c.findingIds.every((id: string) => findings.some((f) => f.id === id)))
      const list = valid ? clusters : buildClusters(ctx, scan, findings)
      const created = []
      for (const c of list) {
        const rec = ctx.store.create(TC, O, { ...c, scanId: scan.id, status: 'proposed', origin: 'ai' })
        for (const fid of c.findingIds) ctx.store.update(fid, { clusterId: rec.id, status: 'clustered' }, { silent: true })
        created.push(rec)
      }
      return { created: created.length, clusters: created }
    },

    acceptCluster(ctx, body) {
      const c = ctx.store.get<any>(body.clusterId)
      const O = ctx.org!.id
      if (!c || c.orgId !== O || c.type !== TC) throw new ApiError(404, 'Cluster not found')
      if (c.data.status === 'accepted') throw new ApiError(409, 'This cluster was already accepted.')
      const scan = scanOf(ctx, c.data.scanId)
      const sug = c.data.suggestedSystem || {}
      let systemId: string
      let systemName: string
      if (body.mode === 'existing') {
        const s = ctx.store.get<any>(body.systemId || sug.matchSystemId)
        if (!s || s.orgId !== O || s.type !== 'system') throw new ApiError(400, 'Choose the existing system this store belongs to.')
        const cats = [...new Set([...(s.data.dataCategories || []), ...(sug.dataCategories || [])])]
        ctx.store.update(s.id, { dataCategories: cats, lastDiscoveredAt: ctx.now.toISOString(), discoveredFrom: { scanId: scan.id, clusterId: c.id } })
        systemId = s.id
        systemName = s.data.name
      } else {
        const sys = body.system || {}
        const name = String(sys.name || sug.name || c.data.name).trim()
        if (!name) throw new ApiError(400, 'Give the system a name.')
        const created = ctx.store.create('system', O, {
          name,
          kind: sys.kind || sug.kind || 'file_share',
          provider: sys.provider ?? sug.provider ?? '',
          country: sys.country || sug.country || 'IN',
          region: sys.region ?? sug.region ?? '',
          ownerPersonId: sys.ownerPersonId ?? sug.ownerPersonId ?? null,
          hosting: sys.hosting || sug.hosting || 'on_premise',
          description: sys.description || sug.description || '',
          dataCategories: sug.dataCategories || [],
          source: 'discovery',
          discoveredFrom: { scanId: scan.id, clusterId: c.id },
        })
        systemId = created.id
        systemName = name
      }
      let activityId: string | null = null
      let activityRef: string | null = null
      const sa = c.data.suggestedActivity || {}
      if (body.activity === 'existing') {
        const a = ctx.store.get<any>(body.activityId || sa.matchActivityId)
        if (!a || a.orgId !== O || a.type !== 'activity') throw new ApiError(400, 'Choose the register record to link.')
        ctx.store.update(a.id, { systemIds: [...new Set([...(a.data.systemIds || []), systemId])] })
        activityId = a.id
        activityRef = a.data.ref
      } else if (body.activity === 'new') {
        const ref = nextRef(ctx)
        const entity = ctx.store.list<any>('entity', O).find((e) => e.data.kind === 'parent') || ctx.store.list<any>('entity', O)[0]
        const dept = sa.departmentId ? ctx.store.get<any>(sa.departmentId) : null
        const special = (sa.dataCategories || []).some((k: string) => ctx.catalog.dataCategories.find((d: any) => d.key === k)?.special)
        const a = ctx.store.create('activity', O, {
          ref,
          name: String(body.activityName || sa.name || c.data.name),
          departmentId: sa.departmentId || null,
          entityId: entity?.id || null,
          recordType: 'unknown',
          roleConfirmed: false,
          purpose: sa.purpose || '',
          description: `Drafted from the discovery scan of ${scan.data.sourceLabel}: ${c.data.locations} locations with ${(c.data.dataTypes || []).slice(0, 4).map((t: string) => ID_TYPES[t]?.label || t).join(', ')}. The process owner must confirm the purpose, lawful basis and retention.`,
          lawfulBasisGdpr: '',
          lawfulBasisDpdp: '',
          subjectCategories: sa.subjectCategories || [],
          dataCategories: sa.dataCategories || [],
          specialCategories: special,
          children: false,
          volumeBand: volumeBand(c.data.totalCount || 0),
          sources: ['generated_by_us'],
          automatedDecisions: false,
          profiling: false,
          retentionPeriod: '',
          retentionDays: null,
          retentionTrigger: '',
          deletionMethod: '',
          securityMeasures: '',
          status: 'draft',
          processOwnerPersonId: body.system?.ownerPersonId ?? sug.ownerPersonId ?? dept?.data?.headPersonId ?? null,
          signingAuthorityPersonId: dept?.data?.headPersonId || null,
          systemIds: [systemId],
          vendorIds: [],
          answers: {},
          inferredFields: ['dataCategories', 'subjectCategories', 'systemIds', 'purpose'],
          version: 1,
          origin: 'discovery',
          discoveredFrom: { scanId: scan.id, clusterId: c.id },
        })
        activityId = a.id
        activityRef = ref
      }
      const updated = ctx.store.update(c.id, { status: 'accepted', acceptedSystemId: systemId, acceptedSystemName: systemName, acceptedActivityId: activityId, acceptedActivityRef: activityRef, decidedBy: ctx.actor, decidedAt: ctx.now.toISOString() })
      for (const fid of c.data.findingIds || []) {
        const f = ctx.store.get(fid)
        if (f) ctx.store.update(fid, { status: 'reviewed', knownSystemId: systemId, knownAs: systemName }, { silent: true })
      }
      const ownerId = body.system?.ownerPersonId ?? sug.ownerPersonId
      const owner = ownerId ? ctx.store.get<any>(ownerId) : null
      if (owner) {
        ctx.task({
          title: `Confirm what "${systemName}" is used for`,
          detail: `Discovery found ${c.data.totalCount?.toLocaleString('en-IN')} identifiers in ${c.data.locations} locations (${scan.data.sourceLabel}). Please confirm the purpose, who needs access and how long the data is kept.`,
          module: 'discovery',
          refType: 'system',
          refId: systemId,
          assigneePersonId: owner.id,
          assigneeUserId: owner.data.userId,
          priority: c.data.falsePositiveRisk === 'low' ? 'high' : 'normal',
          dueAt: new Date(ctx.now.getTime() + 14 * 86400000).toISOString(),
        })
      }
      return { cluster: updated, systemId, activityId, activityRef }
    },

    rejectCluster(ctx, body) {
      const c = ctx.store.get<any>(body.clusterId)
      if (!c || c.orgId !== ctx.org!.id || c.type !== TC) throw new ApiError(404, 'Cluster not found')
      const updated = ctx.store.update(c.id, { status: 'rejected', rejectReason: String(body.reason || 'Not personal data'), decidedBy: ctx.actor, decidedAt: ctx.now.toISOString() })
      for (const fid of c.data.findingIds || []) if (ctx.store.get(fid)) ctx.store.update(fid, { status: 'dismissed' }, { silent: true })
      return updated
    },

    reopenCluster(ctx, body) {
      const c = ctx.store.get<any>(body.clusterId)
      if (!c || c.orgId !== ctx.org!.id || c.type !== TC) throw new ApiError(404, 'Cluster not found')
      if (c.data.status !== 'rejected') throw new ApiError(400, 'Only rejected clusters can be reopened.')
      for (const fid of c.data.findingIds || []) if (ctx.store.get(fid)) ctx.store.update(fid, { status: 'clustered' }, { silent: true })
      return ctx.store.update(c.id, { status: 'proposed', rejectReason: null })
    },

    previewImport(ctx, body) {
      const r = parseInventory(ctx, body.text)
      return { ...r, added: r.added.map((a) => ({ line: a.line, name: a.data.name, kind: a.data.kind, country: a.data.country, ownerPersonId: a.data.ownerPersonId })) }
    },

    importSystems(ctx, body) {
      const r = parseInventory(ctx, body.text)
      const created = r.added.map((a) => ctx.store.create('system', ctx.org!.id, a.data))
      const rec = ctx.store.create(TI, ctx.org!.id, {
        at: ctx.now.toISOString(),
        by: ctx.actor,
        hasHeader: r.hasHeader,
        separator: r.separator,
        added: created.map((c) => ({ id: c.id, name: c.data.name })),
        duplicates: r.duplicates,
        unreadable: r.unreadable,
        warnings: r.warnings,
      })
      return { import: rec, added: created.length, duplicates: r.duplicates, unreadable: r.unreadable, warnings: r.warnings, hasHeader: r.hasHeader }
    },

    async suggestFromStack(ctx, body) {
      const text = String(body.text || '')
      if (!text.trim()) throw new ApiError(400, 'List the software the organisation uses, one per line or separated by commas.')
      const existing = ctx.store.list<any>('system', ctx.org!.id).map((s) => String(s.data.name).toLowerCase())
      const items = text.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean)
      const proposals = await ctx.ai.json<any[]>({
        task: 'discovery.suggestFromStack',
        prompt: `Turn this software list into inventory systems (name, provider, country, hosting, dataCategories): ${items.join(', ')}`,
        fallback: () =>
          items.map((it) => {
            const k = KNOWN_TOOLS.find(([re]) => re.test(it))
            return k
              ? { name: k[1], provider: k[2], country: k[3], hosting: k[4], kind: 'saas', dataCategories: k[5], reason: `“${it}” is ${k[2]}'s product; it usually holds ${k[5].join(', ')} data.` }
              : { name: it, provider: '', country: '', hosting: 'saas', kind: 'saas', dataCategories: ['identity', 'contact'], reason: `Not a tool I recognise — check the provider and where it is hosted.` }
          }),
      })
      return { proposals: (proposals || []).map((p) => ({ ...p, duplicate: existing.includes(String(p.name).toLowerCase()) })) }
    },

    addProposedSystems(ctx, body) {
      const list = Array.isArray(body.systems) ? body.systems : []
      const created = list.filter((p: any) => p?.name).map((p: any) => ctx.store.create('system', ctx.org!.id, { name: p.name, kind: p.kind || 'saas', provider: p.provider || '', country: p.country || '', region: '', ownerPersonId: null, hosting: p.hosting || 'saas', description: p.reason || '', dataCategories: p.dataCategories || [], source: 'ai_proposed', confirmed: false, origin: 'ai' }))
      return { created: created.length }
    },

    confirmSystem(ctx, body) {
      const s = ctx.store.get<any>(body.id)
      if (!s || s.orgId !== ctx.org!.id || s.type !== 'system') throw new ApiError(404, 'System not found')
      return ctx.store.update(s.id, { confirmed: true, confirmedBy: ctx.actor, confirmedAt: ctx.now.toISOString() })
    },
  },

  gates(ctx) {
    const O = ctx.org!.id
    const scans = ctx.store.count(TSCAN, O)
    const systems = ctx.store.list<any>('system', O)
    const noOwner = systems.filter((s) => !s.data.ownerPersonId)
    return [
      { phase: 2, label: 'Personal data discovered (scan or confirmed inventory)', ok: scans > 0 || systems.length > 0, detail: scans ? `${scans} scan${scans === 1 ? '' : 's'} imported · ${systems.length} systems` : `${systems.length} systems, no scans yet`, href: `/o/${O}/discovery` },
      { phase: 2, label: 'Every system has an owner', ok: systems.length > 0 && noOwner.length === 0, detail: noOwner.length ? `${noOwner.length} without an owner: ${noOwner.slice(0, 3).map((s) => s.data.name).join(', ')}` : `${systems.length} systems, all owned`, href: `/o/${O}/inventory?filter=no_owner` },
    ]
  },

  workItems(ctx) {
    const O = ctx.org!.id
    const items: any[] = []
    const proposed = ctx.store.list<any>(TC, O, { status: 'proposed' })
    const byScan = new Map<string, number>()
    for (const c of proposed) byScan.set(c.data.scanId, (byScan.get(c.data.scanId) || 0) + 1)
    for (const [scanId, n] of byScan) {
      const s = ctx.store.get<any>(scanId)
      items.push({ title: `${n} discovery cluster${n === 1 ? '' : 's'} to review — ${s?.data?.sourceLabel || 'scan'}`, severity: 'medium', href: `/o/${O}/discovery/${scanId}`, module: 'discovery' })
    }
    const systems = ctx.store.list<any>('system', O)
    const noOwner = systems.filter((s) => !s.data.ownerPersonId)
    if (noOwner.length) items.push({ title: `${noOwner.length} system${noOwner.length === 1 ? ' has' : 's have'} no owner`, severity: 'medium', href: `/o/${O}/inventory?filter=no_owner`, module: 'discovery' })
    const noCountry = systems.filter((s) => !s.data.country)
    if (noCountry.length) items.push({ title: `${noCountry.length} system${noCountry.length === 1 ? ' has' : 's have'} no hosting country`, severity: 'low', href: `/o/${O}/inventory?filter=no_country`, module: 'discovery' })
    const unconfirmed = systems.filter((s) => s.data.source === 'ai_proposed' && !s.data.confirmed)
    if (unconfirmed.length) items.push({ title: `${unconfirmed.length} AI-proposed system${unconfirmed.length === 1 ? '' : 's'} to confirm`, severity: 'low', href: `/o/${O}/inventory?filter=ai_proposed`, module: 'discovery' })
    const unclustered = ctx.store.count(TF, O, { status: 'new' })
    if (unclustered) items.push({ title: `${unclustered} scan findings not grouped yet — run “Cluster with AI”`, severity: 'low', href: `/o/${O}/discovery`, module: 'discovery' })
    return items
  },

  metrics(ctx) {
    const O = ctx.org!.id
    return [
      { key: 'discovery.systems', label: 'Systems in inventory', value: ctx.store.count('system', O), good: 'up' },
      { key: 'discovery.unreviewed', label: 'Unreviewed scan findings', value: ctx.store.count(TF, O, (d: any) => d.status === 'new' || d.status === 'clustered'), good: 'down' },
      { key: 'discovery.scans', label: 'Discovery scans', value: ctx.store.count(TSCAN, O), good: 'up' },
    ]
  },

  seed(ctx) {
    if (ctx.org!.id === 'org_nirvaya') seedNirvaya(ctx)
    else if (ctx.org!.id === 'org_kaveri') seedKaveri(ctx)
    else if (ctx.org!.id === 'org_peridot') seedPeridot(ctx)
  },
})

// ------------------------------------------------------------------ demo data
// [location, format, KB, modified days ago, owner, readable by, readers, parsed, identifiers, extra]
type FRow = [string, string, number, number, string, string, number, boolean, Record<string, number>, { files?: number; columns?: string[]; hint?: string; reason?: string; samples?: Record<string, string[]> }?]

const NV_FS: FRow[] = [
  ['HR/payroll/2026-07-salary-register.csv', 'csv', 214, 82, 'sunita.pawar', 'HR team', 6, true, { pan: 182, aadhaar: 179, ifsc: 182, email: 182, indian_mobile: 181, salary: 182, name: 182 }, { columns: ['employee_name', 'pan', 'aadhaar_no', 'bank_ifsc', 'net_salary'] }],
  ['HR/payroll/2026-08-salary-register.csv', 'csv', 216, 51, 'sunita.pawar', 'HR team', 6, true, { pan: 183, aadhaar: 180, ifsc: 183, email: 183, indian_mobile: 182, salary: 183, name: 183 }, { columns: ['employee_name', 'pan', 'aadhaar_no', 'bank_ifsc', 'net_salary'] }],
  ['HR/payroll/2026-09-salary-register.csv', 'csv', 219, 21, 'sunita.pawar', 'HR team', 6, true, { pan: 185, aadhaar: 182, ifsc: 185, email: 185, indian_mobile: 184, salary: 185, name: 185 }, { columns: ['employee_name', 'pan', 'aadhaar_no', 'bank_ifsc', 'net_salary'] }],
  ['HR/payroll/form16-2025-26/', 'pdf', 41800, 140, 'sunita.pawar', 'HR team', 6, false, { pan: 176 }, { files: 176, reason: 'PDF files are listed by name only', hint: 'File names contain employee PANs' }],
  ['HR/onboarding/id-proofs/', 'pdf, jpg', 96200, 12, 'shreya.bose', 'HR team', 6, false, { aadhaar: 64 }, { files: 64, reason: 'Scanned images and PDFs are listed by name only', hint: 'File names mention “aadhaar” and “pan-card”' }],
  ['HR/onboarding/joining-forms-2026.xlsx', 'xlsx', 880, 9, 'shreya.bose', 'HR team', 6, false, {}, { reason: 'Spreadsheets are listed by name only', hint: 'Joining form template with personal details' }],
  ['HR/leave/medical-certificates/', 'pdf', 18400, 6, 'shreya.bose', 'HR team', 6, false, { health: 41 }, { files: 41, reason: 'PDF files are listed by name only', hint: 'Folder name suggests health information' }],
  ['HR/benefits/insurance-enrolment-2026.csv', 'csv', 96, 160, 'sunita.pawar', 'HR team', 6, true, { email: 176, dob: 176, indian_mobile: 170, name: 412 }, { columns: ['employee', 'dependant_name', 'relationship', 'date_of_birth'] }],
  ['Finance/vendor-payouts/2026-Q2-payouts.csv', 'csv', 44, 110, 'finance.ops', 'Finance', 4, true, { gstin: 38, pan: 41, ifsc: 44, email: 40 }],
  ['Finance/vendor-payouts/2026-Q3-payouts.csv', 'csv', 47, 20, 'finance.ops', 'Finance', 4, true, { gstin: 41, pan: 45, ifsc: 47, email: 43 }],
  ['Finance/reimbursements/2026-staff-claims.csv', 'csv', 61, 15, 'finance.ops', 'Finance and all managers', 26, true, { upi: 133, card: 6, email: 151, name: 151 }, { hint: 'Six claims include full corporate card numbers' }],
  ['CX/support-exports/tickets-export-2026-08.csv', 'csv', 3100, 50, 'pooja.shetty', 'Customer Experience', 14, true, { email: 6120, indian_mobile: 2380, aadhaar: 9, health: 1180 }, { columns: ['ticket_id', 'requester_email', 'phone', 'subject', 'body'] }],
  ['CX/support-exports/tickets-export-2026-09.csv', 'csv', 3260, 19, 'pooja.shetty', 'Customer Experience', 14, true, { email: 6480, indian_mobile: 2510, aadhaar: 12, upi: 22, health: 1240 }, { columns: ['ticket_id', 'requester_email', 'phone', 'subject', 'body'] }],
  ['CX/escalations/legal-escalations-2026.docx', 'docx', 310, 33, 'pooja.shetty', 'Customer Experience', 14, false, {}, { reason: 'Word documents are listed by name only' }],
  ['Growth/campaigns/clinic-webinar-signups-2026-06.csv', 'csv', 88, 120, 'tanvi.kulkarni', 'Growth & Analytics', 11, true, { email: 940, indian_mobile: 902, name: 940 }],
  ['Growth/campaigns/employer-pilot-leads.xlsx', 'xlsx', 140, 70, 'arjun.deshpande', 'Growth & Analytics', 11, false, {}, { reason: 'Spreadsheets are listed by name only' }],
  ['Growth/surveys/period-pain-survey-raw.csv', 'csv', 520, 64, 'sahil.mehra', 'Everyone at Nirvaya', 180, true, { email: 1410, health: 1410 }, { columns: ['email', 'age_band', 'cycle_length', 'pain_score', 'symptoms'] }],
  ['Partnerships/clinics/clinic-referrals-2026.csv', 'csv', 72, 28, 'farah.siddiqui', 'Everyone at Nirvaya', 180, true, { email: 318, indian_mobile: 318, health: 318, name: 318 }, { columns: ['patient_name', 'email', 'mobile', 'clinic', 'reason_for_referral'] }],
  ['Partnerships/employers/employer-rosters/', 'csv', 2900, 40, 'karan.bhatia', 'Partnerships', 9, true, { email: 3820, name: 3820 }, { files: 7 }],
  ['Data-science/exports/cycle-sample-2026-07.json', 'json', 48000, 92, 'neelam.chawla', 'Data Science', 6, true, { device_id: 25000, health: 25000, location: 25000 }, { columns: ['install_id', 'city', 'cycle_length', 'symptoms', 'flow'] }],
  ['Data-science/exports/insights-training-extract-2026-05.parquet', 'parquet', 212000, 150, 'nandini.rao', 'Data Science', 6, false, {}, { reason: 'Parquet files are listed by name only', hint: 'Training extract for the Insights model' }],
  ['Engineering/logs/crash-dumps-2026-09.zip', 'zip', 640000, 30, 'harsh.patil', 'Engineering', 31, false, {}, { reason: 'Archives are listed by name only' }],
  ['Engineering/configs/staging-db-dump-2026-03.sql', 'sql', 88000, 205, 'aakash.verma', 'Engineering', 31, true, { email: 12040, indian_mobile: 11980, dob: 11800, credential: 12040 }, { hint: 'Old staging database copy with password hashes' }],
  ['Legal/dsr/2026-requests-log.csv', 'csv', 12, 4, 'rhea.dsouza', 'Legal & Privacy', 3, true, { email: 64, indian_mobile: 22, name: 64 }],
  ['Legal/contracts/', 'pdf', 61000, 60, 'ananya.iyer', 'Legal & Privacy', 3, false, {}, { files: 120, reason: 'PDF files are listed by name only' }],
]

const NV_DB: FRow[] = [
  ['tickets.requester_email', 'sqlite', 0, 20, 'helphub_app', 'HelpHub app account and 3 database admins', 4, true, { email: 48210 }],
  ['tickets.requester_phone', 'sqlite', 0, 20, 'helphub_app', 'HelpHub app account and 3 database admins', 4, true, { indian_mobile: 21460 }],
  ['tickets.subject', 'sqlite', 0, 20, 'helphub_app', 'HelpHub app account and 3 database admins', 4, true, { health: 3920 }, { hint: 'Words such as pregnancy, PCOS and miscarriage' }],
  ['tickets.body', 'sqlite', 0, 20, 'helphub_app', 'HelpHub app account and 3 database admins', 4, true, { email: 2310, indian_mobile: 1622, aadhaar: 41, pan: 18, upi: 77, card: 11, health: 9870 }, { hint: 'Users paste ID numbers and card numbers into tickets' }],
  ['tickets.attachments', 'sqlite', 0, 20, 'helphub_app', 'HelpHub app account and 3 database admins', 4, false, {}, { reason: 'Binary attachments (2,140) are not parsed' }],
  ['tickets.ip_address', 'sqlite', 0, 20, 'helphub_app', 'HelpHub app account and 3 database admins', 4, true, { ip: 48210 }],
  ['users.full_name', 'sqlite', 0, 20, 'helphub_app', 'HelpHub app account and 3 database admins', 4, true, { name: 48210 }],
  ['users.date_of_birth', 'sqlite', 0, 20, 'helphub_app', 'HelpHub app account and 3 database admins', 4, true, { dob: 47930 }],
  ['users.city', 'sqlite', 0, 20, 'helphub_app', 'HelpHub app account and 3 database admins', 4, true, { location: 48210 }],
  ['users.app_user_id', 'sqlite', 0, 20, 'helphub_app', 'HelpHub app account and 3 database admins', 4, true, { device_id: 48210 }],
  ['csat_responses.comment', 'sqlite', 0, 20, 'helphub_app', 'HelpHub app account and 3 database admins', 4, true, { email: 120, health: 640 }],
  ['agents.email', 'sqlite', 0, 20, 'helphub_app', 'HelpHub app account and 3 database admins', 4, true, { email: 18 }],
  ['agents.password_hash', 'sqlite', 0, 20, 'helphub_app', 'HelpHub app account and 3 database admins', 4, true, { credential: 18 }],
  ['refunds.upi_id', 'sqlite', 0, 20, 'helphub_app', 'HelpHub app account and 3 database admins', 4, true, { upi: 312 }],
  ['refunds.bank_ifsc', 'sqlite', 0, 20, 'helphub_app', 'HelpHub app account and 3 database admins', 4, true, { ifsc: 96 }],
]

function toReportFindings(rows: FRow[], sourceKind: string, now: Date): ReportFinding[] {
  return rows.map(([location, format, kb, ago, owner, readableBy, readers, parsed, identifiers, extra]) => ({
    location,
    kind: sourceKind === 'database' ? 'column' : location.endsWith('/') ? 'folder' : 'file',
    format,
    size: kb ? kb * 1024 : undefined,
    files: extra?.files,
    modifiedAt: daysAgo(ago, now),
    owner,
    readableBy: `${readableBy} (${readers} ${readers === 1 ? 'person' : 'people'})`,
    readers,
    parsed,
    reason: extra?.reason,
    identifiers,
    columns: extra?.columns,
    hint: extra?.hint,
  }))
}

function nvFileShareReport(now: Date, ago: number): Report {
  return {
    schema: SCHEMA,
    scanner: { name: 'secomp-scanner', version: '0.9.2' },
    source: { kind: 'file_share', label: 'Pune office file server', root: '\\\\nv-nas01\\shared', host: 'nv-nas01 (Pune office)', country: 'IN', hosting: 'on_premise' },
    startedAt: daysAgo(ago, now),
    finishedAt: daysAgo(ago, now),
    stats: { filesSeen: 18432, bytes: 48_200_000_000 },
    findings: toReportFindings(NV_FS, 'file_share', new Date(now.getTime() - ago * 86400000)),
  }
}

/** The bundled demo report: a re-scan of the same file share today — two files gone, three new stores. */
function demoReportFor(ctx: Ctx): Report {
  const now = ctx.now
  if (ctx.org?.id !== 'org_nirvaya') {
    return {
      schema: SCHEMA,
      scanner: { name: 'secomp-scanner', version: '0.9.2' },
      source: { kind: 'file_share', label: 'Head office shared drive', root: '\\\\fs01\\shared', host: 'fs01', country: ctx.org?.data?.country || 'IN', hosting: 'on_premise' },
      startedAt: now.toISOString(),
      finishedAt: now.toISOString(),
      stats: { filesSeen: 6120 },
      findings: toReportFindings(
        [
          ['HR/payroll/2026-09-salary-register.csv', 'csv', 120, 20, 'hr.ops', 'HR team', 5, true, { pan: 84, aadhaar: 80, ifsc: 84, salary: 84, name: 84 }],
          ['HR/onboarding/id-proofs/', 'pdf', 40200, 10, 'hr.ops', 'HR team', 5, false, { aadhaar: 31 }, { files: 31, reason: 'PDF files are listed by name only' }],
          ['Finance/vendor-payouts/2026-Q3.csv', 'csv', 30, 15, 'finance', 'Finance', 3, true, { gstin: 22, ifsc: 25, email: 20 }],
          ['Support/exports/2026-10-tickets.csv', 'csv', 900, 3, 'support', 'Support team', 9, true, { email: 2100, indian_mobile: 1400, aadhaar: 4 }],
        ],
        'file_share',
        now,
      ),
    }
  }
  const rows = NV_FS.filter((r) => !['CX/support-exports/tickets-export-2026-08.csv', 'Engineering/configs/staging-db-dump-2026-03.sql'].includes(r[0])).map((r) => {
    if (r[0] === 'HR/onboarding/id-proofs/') return [r[0], r[1], 104900, 1, r[4], r[5], r[6], r[7], { aadhaar: 71 }, { ...r[9], files: 71 }] as FRow
    if (r[0] === 'Legal/dsr/2026-requests-log.csv') return [r[0], r[1], 14, 1, r[4], r[5], r[6], r[7], { email: 71, indian_mobile: 25, name: 71 }, r[9]] as FRow
    return [r[0], r[1], r[2], r[3] + 14, r[4], r[5], r[6], r[7], r[8], r[9]] as FRow
  })
  rows.push(['HR/payroll/2026-10-salary-register.csv', 'csv', 221, 1, 'sunita.pawar', 'HR team', 6, true, { pan: 186, aadhaar: 183, ifsc: 186, email: 186, indian_mobile: 185, salary: 186, name: 186 }, { columns: ['employee_name', 'pan', 'aadhaar_no', 'bank_ifsc', 'net_salary'] }])
  rows.push(['Growth/contests/diwali-contest-entries-2026.csv', 'csv', 310, 2, 'tanvi.kulkarni', 'Everyone at Nirvaya', 180, true, { email: 2210, indian_mobile: 2190, upi: 1960, name: 2210 }, { columns: ['name', 'email', 'mobile', 'upi_id_for_prize'], hint: 'Contest entries with UPI IDs for prize payouts' }])
  rows.push(['Data-science/exports/cycle-sample-2026-10.json', 'json', 51000, 3, 'neelam.chawla', 'Data Science', 6, true, { device_id: 26500, health: 26500, location: 26500 }, { columns: ['install_id', 'city', 'cycle_length', 'symptoms', 'flow'] }])
  return {
    schema: SCHEMA,
    scanner: { name: 'secomp-scanner', version: '0.9.3' },
    source: { kind: 'file_share', label: 'Pune office file server', root: '\\\\nv-nas01\\shared', host: 'nv-nas01 (Pune office)', country: 'IN', hosting: 'on_premise' },
    startedAt: new Date(now.getTime() - 2 * 3600000).toISOString(),
    finishedAt: new Date(now.getTime() - 3600000).toISOString(),
    stats: { filesSeen: 18977, bytes: 49_900_000_000 },
    findings: toReportFindings(rows, 'file_share', now),
  }
}

function seedClusters(ctx: Ctx, scanId: string, list: Array<{ id: string; name: string; locations: string[]; status: 'proposed' | 'accepted'; conf: number; fp: 'low' | 'medium' | 'high'; fpNote: string; reason: string; system: any; activity: any; accepted?: { systemId: string; systemName: string; activityId?: string | null; activityRef?: string | null; by: string; ago: number } }>) {
  const O = ctx.org!.id
  const findings = ctx.store.list<any>(TF, O, { scanId })
  for (const c of list) {
    const fs = findings.filter((f) => c.locations.some((l) => f.data.location === l || f.data.location.startsWith(l)))
    const totals: Record<string, number> = {}
    for (const f of fs) for (const [t, n] of Object.entries(f.data.counts || {})) totals[t] = (totals[t] || 0) + (n as number)
    const types = Object.keys(totals).sort((a, b) => totals[b] - totals[a])
    const at = daysAgo((c.accepted?.ago ?? 6) + 1)
    ctx.store.create(TC, O, {
      scanId,
      name: c.name,
      groupKey: c.locations[0].split('/')[0],
      findingIds: fs.map((f) => f.id),
      locations: fs.length,
      dataTypes: types,
      totals,
      totalCount: Object.values(totals).reduce((a, b) => a + b, 0),
      confidence: c.conf,
      falsePositiveRisk: c.fp,
      falsePositiveNote: c.fpNote,
      reason: c.reason,
      suggestedSystem: { ...c.system, dataCategories: categoriesFor(types) },
      suggestedActivity: { ...c.activity, dataCategories: categoriesFor(types) },
      status: c.status,
      origin: 'ai',
      acceptedSystemId: c.accepted?.systemId || null,
      acceptedSystemName: c.accepted?.systemName || null,
      acceptedActivityId: c.accepted?.activityId || null,
      acceptedActivityRef: c.accepted?.activityRef || null,
      decidedBy: c.accepted?.by || null,
      decidedAt: c.accepted ? daysAgo(c.accepted.ago) : null,
    }, { id: c.id, at })
    for (const f of fs) ctx.store.update(f.id, { clusterId: c.id, status: c.status === 'accepted' ? 'reviewed' : 'clustered', knownSystemId: c.accepted?.systemId || null, knownAs: c.accepted?.systemName || null }, { silent: true })
  }
}

function seedNirvaya(ctx: Ctx) {
  const O = ctx.org!.id
  const now = ctx.now
  // Systems created from accepted clusters, one CSV import, and AI proposals.
  const sys = (id: string, data: any, ago: number) => ctx.store.create('system', O, data, { id, at: daysAgo(ago) })
  sys('sys_nv_hr_share', { name: 'HR folder (Pune office file server)', kind: 'file_share', provider: 'In-house', country: 'IN', region: 'Pune office (nv-nas01)', ownerPersonId: 'per_sunita', hosting: 'on_premise', source: 'discovery', dataCategories: ['identity', 'contact', 'employment', 'financial', 'government_id', 'health'], description: 'Payroll registers, Form 16s, ID proofs and medical certificates on the office file server. Found by the discovery scan.', discoveredFrom: { scanId: 'scan_nv_fs', clusterId: 'clu_nv_hr' } }, 12)
  sys('sys_nv_support_exports', { name: 'Support exports folder (Pune office file server)', kind: 'file_share', provider: 'In-house', country: 'IN', region: 'Pune office (nv-nas01)', ownerPersonId: 'per_pooja', hosting: 'on_premise', source: 'discovery', dataCategories: ['identity', 'contact', 'communications', 'health', 'government_id'], description: 'Monthly CSV exports of HelpHub tickets kept on the file server for reporting. Found by the discovery scan.', discoveredFrom: { scanId: 'scan_nv_fs', clusterId: 'clu_nv_support' } }, 11)
  sys('sys_nv_zoho', { name: 'Zoho Books', kind: 'saas', provider: 'Zoho Corporation', country: 'IN', region: 'India', ownerPersonId: null, hosting: 'saas', source: 'import', dataCategories: ['financial', 'identity', 'contact'], description: 'Accounting, vendor bills and staff reimbursements.' }, 30)
  sys('sys_nv_freshteam', { name: 'Freshteam (hiring)', kind: 'saas', provider: 'Freshworks', country: 'IN', region: 'India', ownerPersonId: 'per_shreya', hosting: 'saas', source: 'import', dataCategories: ['identity', 'contact', 'employment', 'education'], description: 'Job applications, CVs and interview notes.' }, 30)
  sys('sys_nv_slack', { name: 'Slack workspace', kind: 'saas', provider: 'Slack Technologies', country: 'US', region: 'US', ownerPersonId: null, hosting: 'saas', source: 'ai_proposed', confirmed: false, origin: 'ai', dataCategories: ['identity', 'contact', 'communications'], description: 'Proposed by AI from the software list in the onboarding questionnaire: staff chat and file sharing. Support agents sometimes paste ticket details into channels.' }, 25)
  sys('sys_nv_calendly', { name: 'Calendly', kind: 'saas', provider: 'Calendly LLC', country: 'US', region: '', ownerPersonId: 'per_lavanya', hosting: 'saas', source: 'ai_proposed', confirmed: false, origin: 'ai', dataCategories: ['identity', 'contact'], description: 'Proposed by AI from the software list: clinic partner managers book calls with clinics.' }, 25)
  ctx.store.create(TI, O, {
    at: daysAgo(30),
    by: 'Rhea Dsouza',
    hasHeader: true,
    separator: ',',
    added: [{ id: 'sys_nv_zoho', name: 'Zoho Books' }, { id: 'sys_nv_freshteam', name: 'Freshteam (hiring)' }],
    duplicates: [{ line: 3, name: 'Google Workspace', reason: 'Already in the inventory' }],
    unreadable: [{ line: 5, text: ',SaaS,Canva,US', reason: 'No system name' }],
    warnings: [{ line: 2, text: 'Zoho Books: owner “accounts@nirvaya.demo” is not in People — left blank' }],
  }, { at: daysAgo(30) })

  // Scan 1: the office file server.
  importReport(ctx, nvFileShareReport(now, 14), { id: 'scan_nv_fs', at: daysAgo(14), name: 'Pune office file server — first scan', importedBy: 'Rhea Dsouza' })
  ctx.store.update('scan_nv_fs', { ranBy: 'Vivek Joshi', notes: 'Run by Vivek on the office NAS with the default detectors; samples off.' }, { silent: true })
  // Scan 2: the HelpHub support database export.
  importReport(ctx, {
    schema: SCHEMA,
    scanner: { name: 'secomp-scanner', version: '0.9.2' },
    source: { kind: 'database', label: 'HelpHub support DB export', root: 'helphub_export_2026-10-01.sqlite', host: 'Export from HelpHub (Dublin)', country: 'IE', hosting: 'saas' },
    startedAt: daysAgo(9),
    finishedAt: daysAgo(9),
    stats: { filesSeen: 1, bytes: 2_300_000_000 },
    findings: toReportFindings(NV_DB, 'database', new Date(now.getTime() - 9 * 86400000)),
  }, { id: 'scan_nv_helphub', at: daysAgo(9), name: 'HelpHub support DB export — 1 Oct 2026', importedBy: 'Rhea Dsouza' })
  ctx.store.update('scan_nv_helphub', { ranBy: 'Pooja Shetty', notes: 'Scanned a SQLite export that HelpHub provided for the data-mapping exercise.' }, { silent: true })

  seedClusters(ctx, 'scan_nv_fs', [
    { id: 'clu_nv_hr', name: 'HR records', locations: ['HR/payroll/', 'HR/onboarding/', 'HR/benefits/', 'HR/leave/'], status: 'accepted', conf: 0.93, fp: 'low', fpNote: 'PAN, Aadhaar and bank codes appear together with salary columns — the pattern of payroll registers.', reason: 'Grouped 8 locations under HR/ that share PAN, Aadhaar numbers, IFSC codes and salary columns, plus scanned ID proofs and medical certificates that could not be read.', system: { name: 'HR folder (Pune office file server)', kind: 'file_share', provider: 'In-house', country: 'IN', region: 'Pune office (nv-nas01)', hosting: 'on_premise', ownerPersonId: 'per_sunita', description: 'Payroll registers, Form 16s, ID proofs and medical certificates.', matchSystemId: null }, activity: { name: 'Payroll and employee records', purpose: 'Pay staff, meet tax and labour-law duties and keep employment records.', departmentId: 'dep_people_ops', subjectCategories: ['employees', 'dependants'], matchActivityId: null, matchActivityRef: null }, accepted: { systemId: 'sys_nv_hr_share', systemName: 'HR folder (Pune office file server)', activityId: null, activityRef: null, by: 'Rhea Dsouza', ago: 12 } },
    { id: 'clu_nv_support', name: 'Support ticket exports', locations: ['CX/'], status: 'accepted', conf: 0.88, fp: 'low', fpNote: 'Emails, phone numbers and health words in ticket text — real customer conversations.', reason: 'Grouped 3 locations under CX/ with 12,600 email addresses, 4,890 mobile numbers, 21 Aadhaar numbers and health words in ticket text.', system: { name: 'Support exports folder (Pune office file server)', kind: 'file_share', provider: 'In-house', country: 'IN', region: 'Pune office (nv-nas01)', hosting: 'on_premise', ownerPersonId: 'per_pooja', description: 'Monthly HelpHub ticket exports kept for reporting.', matchSystemId: null }, activity: { name: 'Customer support desk', purpose: 'Answer questions and complaints from users.', departmentId: 'dep_support', subjectCategories: ['app_users', 'customers'], matchActivityId: 'act_nv07', matchActivityRef: 'NV-07' }, accepted: { systemId: 'sys_nv_support_exports', systemName: 'Support exports folder (Pune office file server)', activityId: 'act_nv07', activityRef: 'NV-07', by: 'Rhea Dsouza', ago: 11 } },
    { id: 'clu_nv_open_health', name: 'Clinic referrals and survey answers open to everyone', locations: ['Growth/surveys/', 'Partnerships/clinics/'], status: 'proposed', conf: 0.84, fp: 'low', fpNote: 'Column names (symptoms, reason_for_referral) and emails together — real health information.', reason: 'Two files with health details and contact data can be read by everyone at Nirvaya (180 people): a raw period-pain survey and the clinic referral list.', system: { name: 'Shared survey and referral files (Pune office file server)', kind: 'file_share', provider: 'In-house', country: 'IN', region: 'Pune office (nv-nas01)', hosting: 'on_premise', ownerPersonId: 'per_farah', description: 'Survey answers and clinic referrals with health details, readable by all staff.', matchSystemId: null }, activity: { name: 'Clinic report sharing', purpose: 'Refer users to partner clinics and run user research.', departmentId: 'dep_clinic', subjectCategories: ['app_users'], matchActivityId: 'act_nv06', matchActivityRef: 'NV-06' } },
    { id: 'clu_nv_ds_exports', name: 'Data-science exports and an old staging dump', locations: ['Data-science/', 'Engineering/configs/'], status: 'proposed', conf: 0.72, fp: 'medium', fpNote: 'The staging dump may hold test accounts — check before acting. The cycle sample is real app data.', reason: 'Cycle data with install IDs and city, a training extract that could not be read, and a March 2026 staging database copy with 12,040 emails and password hashes.', system: { name: 'Data-science exports folder (Pune office file server)', kind: 'file_share', provider: 'In-house', country: 'IN', region: 'Pune office (nv-nas01)', hosting: 'on_premise', ownerPersonId: 'per_nandini', description: 'Ad-hoc exports of app data for analysis, outside BigQuery.', matchSystemId: null }, activity: { name: 'Ad-hoc data analysis', purpose: 'Analyse app data to improve features and models.', departmentId: 'dep_insights', subjectCategories: ['app_users'], matchActivityId: 'act_nv03', matchActivityRef: 'NV-03' } },
  ])
  seedClusters(ctx, 'scan_nv_helphub', [
    { id: 'clu_nv_helphub', name: 'HelpHub ticket database', locations: ['tickets.', 'users.', 'csat_responses.', 'agents.', 'refunds.'], status: 'proposed', conf: 0.9, fp: 'low', fpNote: 'Structured columns (email, phone, date of birth) — clearly personal data.', reason: 'One database with 48,210 support users: emails, phones, dates of birth and city, plus 41 Aadhaar numbers and 11 card numbers that users pasted into tickets, and health words in 9,870 ticket bodies.', system: { name: 'HelpHub support desk', kind: 'saas', provider: 'HelpHub Ltd', country: 'IE', region: 'Dublin, Ireland', hosting: 'saas', ownerPersonId: 'per_pooja', description: 'Matches the existing HelpHub system in the inventory.', matchSystemId: 'sys_support' }, activity: { name: 'Customer support desk', purpose: 'Answer questions and complaints from users.', departmentId: 'dep_support', subjectCategories: ['app_users', 'customers'], matchActivityId: 'act_nv07', matchActivityRef: 'NV-07' } },
  ])
  ctx.store.create('audit', O, { action: 'create', recType: TSCAN, recId: 'scan_nv_fs', actor: 'Rhea Dsouza', summary: 'Imported the scan report of the Pune office file server (25 locations, no values)' }, { at: daysAgo(14), silent: true })
  ctx.store.create('audit', O, { action: 'update', recType: TC, recId: 'clu_nv_hr', actor: 'Rhea Dsouza', summary: 'Accepted the discovery cluster "HR records" → new system "HR folder (Pune office file server)"' }, { at: daysAgo(12), silent: true })
  ctx.store.create('audit', O, { action: 'create', recType: TSCAN, recId: 'scan_nv_helphub', actor: 'Rhea Dsouza', summary: 'Imported the scan report of the HelpHub support DB export (15 columns)' }, { at: daysAgo(9), silent: true })
}

function seedKaveri(ctx: Ctx) {
  const now = ctx.now
  importReport(ctx, {
    schema: SCHEMA,
    scanner: { name: 'secomp-scanner', version: '0.9.2' },
    source: { kind: 'file_share', label: 'Bengaluru hospital file server', root: '\\\\kv-fs02\\depts', host: 'kv-fs02 (Bengaluru data centre)', country: 'IN', hosting: 'on_premise' },
    startedAt: daysAgo(8),
    finishedAt: daysAgo(8),
    stats: { filesSeen: 64210 },
    findings: toReportFindings(
      [
        ['Billing/tpa-exports/2026-09-claims.csv', 'csv', 2200, 22, 'billing.ops', 'Billing & Payments', 12, true, { abha: 3120, indian_mobile: 3300, name: 3300, health: 3300 }, { columns: ['patient_name', 'abha_number', 'mobile', 'diagnosis_code', 'claim_amount'] }],
        ['Billing/insurance-claims/', 'pdf', 820000, 5, 'billing.ops', 'Billing & Payments', 12, false, { health: 5400 }, { files: 5400, reason: 'PDF files are listed by name only' }],
        ['Radiology/reports/', 'pdf', 4100000, 1, 'radiology', 'All clinicians', 640, false, { health: 18200 }, { files: 18200, reason: 'PDF files are listed by name only' }],
        ['HR/nursing-rosters-2026.xlsx', 'xlsx', 410, 3, 'hr.kv', 'HR and ward managers', 40, false, {}, { reason: 'Spreadsheets are listed by name only' }],
        ['Frankfurt/patient-enquiries/', 'eml', 900, 2, 'thomas.becker', 'Frankfurt office', 3, true, { email: 860, health: 410, iban: 37 }, { files: 860 }],
        ['Pharmacy/controlled-drugs-register.csv', 'csv', 300, 1, 'pharmacy', 'Pharmacy', 8, true, { name: 4100, health: 4100 }],
        ['Security/cctv-exports/', 'mp4', 9800000, 4, 'ramesh.gowda', 'Security control room', 6, false, {}, { files: 62, reason: 'Video files are listed by name only' }],
      ],
      'file_share',
      new Date(now.getTime() - 8 * 86400000),
    ),
  }, { id: 'scan_kv_fs', at: daysAgo(8), name: 'Bengaluru hospital file server — first scan', importedBy: 'Meghana Bhat' })
  seedClusters(ctx, 'scan_kv_fs', [
    { id: 'clu_kv_billing', name: 'Billing and insurance claims', locations: ['Billing/'], status: 'proposed', conf: 0.86, fp: 'low', fpNote: 'ABHA numbers next to diagnosis codes — real patient claims.', reason: 'TPA claim exports with 3,120 ABHA health IDs and diagnosis codes, plus 5,400 claim PDFs that could not be read.', system: { name: 'Billing folder (Bengaluru hospital file server)', kind: 'file_share', provider: 'In-house', country: 'IN', region: 'Bengaluru data centre', hosting: 'on_premise', ownerPersonId: 'per_kv_naveen', description: 'Insurance claim exports and PDFs.', matchSystemId: null }, activity: { name: 'Billing and insurance claims', purpose: 'Bill patients and process insurance claims.', departmentId: 'dep_kv_billing', subjectCategories: ['patients'], matchActivityId: null, matchActivityRef: null } },
  ])
}

function seedPeridot(ctx: Ctx) {
  const now = ctx.now
  importReport(ctx, {
    schema: SCHEMA,
    scanner: { name: 'secomp-scanner', version: '0.9.2' },
    source: { kind: 'cloud_storage', label: 'KYC documents bucket (S3 export)', root: 's3://peridot-kyc-prod', host: 'AWS Mumbai (ap-south-1)', country: 'IN', hosting: 'cloud' },
    startedAt: daysAgo(5),
    finishedAt: daysAgo(5),
    stats: { filesSeen: 41800 },
    findings: toReportFindings(
      [
        ['kyc/aadhaar-masked/', 'jpg', 3600000, 1, 'kyc-service', 'KYC service and 2 admins', 3, false, { aadhaar: 18000 }, { files: 18000, reason: 'Images are listed by name only — OCR is planned', hint: 'Masked Aadhaar copies from video KYC' }],
        ['kyc/pan-cards/', 'jpg', 2100000, 1, 'kyc-service', 'KYC service and 2 admins', 3, false, { pan: 17600 }, { files: 17600, reason: 'Images are listed by name only — OCR is planned' }],
        ['statements/bank-statements/', 'pdf', 5200000, 2, 'lms', 'Underwriting team', 9, false, {}, { files: 6200, reason: 'PDF files are listed by name only' }],
        ['exports/collections-call-list.csv', 'csv', 380, 3, 'sonal.desai', 'Collections team', 14, true, { indian_mobile: 4100, name: 4100, email: 2900 }, { columns: ['borrower', 'mobile', 'email', 'overdue_days'] }],
      ],
      'cloud_storage',
      new Date(now.getTime() - 5 * 86400000),
    ),
  }, { id: 'scan_pc_kyc', at: daysAgo(5), name: 'KYC documents bucket — first scan', importedBy: 'Neha Sharma' })
}
