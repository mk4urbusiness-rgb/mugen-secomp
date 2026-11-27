// Pure helpers for the notices pages: audiences (mirrors server/modules/notices.ts), the GDPR Arts 13/14 +
// DPDP Rule 3 checklist, and a simple readability score.

export interface Audience {
  key: string
  label: string
  title: string
  subjects: string[]
  exclude?: string[]
}

export const AUDIENCES: Audience[] = [
  { key: 'app_users', label: 'App users and customers', title: 'Privacy notice for app users', subjects: ['app_users', 'customers'] },
  { key: 'website_visitors', label: 'Website visitors and subscribers', title: 'Privacy notice for website visitors', subjects: ['website_visitors', 'prospects'] },
  { key: 'patients', label: 'Patients and families', title: 'Privacy notice for patients', subjects: ['patients', 'dependants'], exclude: ['app_users'] },
  { key: 'employees', label: 'Employees', title: 'Privacy notice for employees', subjects: ['employees', 'contractors'], exclude: ['app_users', 'customers'] },
  { key: 'job_applicants', label: 'Job applicants', title: 'Privacy notice for job applicants', subjects: ['job_applicants'] },
  { key: 'clinics', label: 'Partner clinics and clinicians', title: 'Privacy notice for partner clinics', subjects: ['clinicians'] },
  { key: 'research_participants', label: 'Research participants', title: 'Privacy notice for research participants', subjects: ['research_participants'], exclude: ['app_users', 'patients'] },
  { key: 'borrowers', label: 'Borrowers and applicants', title: 'Privacy notice for borrowers', subjects: ['borrowers', 'guarantors'] },
  { key: 'vendors', label: 'Vendor and partner contacts', title: 'Privacy notice for vendor contacts', subjects: ['vendor_contacts'] },
]

export const audienceOf = (key: string): Audience => AUDIENCES.find((a) => a.key === key) || { key, label: String(key).replace(/_/g, ' '), title: 'Privacy notice', subjects: [key] }

export function inScope(aud: Audience, a: any) {
  if (a.data.recordType === 'processor') return false
  const s: string[] = a.data.subjectCategories || []
  if (!s.some((x) => aud.subjects.includes(x))) return false
  if (aud.exclude && s.some((x) => aud.exclude!.includes(x))) return false
  return true
}

export function scopeOf(notice: any, acts: any[]) {
  if (Array.isArray(notice?.data?.activityIds)) return acts.filter((a) => notice.data.activityIds.includes(a.id))
  const aud = audienceOf(notice?.data?.audience)
  return acts.filter((a) => inScope(aud, a))
}

// ------------------------------------------------------------------ checklist
export interface NoticeSection {
  key: string
  title: string
  gdpr: boolean
  dpdp: boolean
  help: string
}
export interface CheckResult {
  key: string
  title: string
  help: string
  laws: string[]
  state: 'pass' | 'warn' | 'fail'
  note: string
}

const KEYWORDS: Record<string, RegExp> = {
  identity: /who we are|about us|controller/i,
  contact_dpo: /contact|data protection officer|\bdpo\b/i,
  representative: /representative/i,
  data_collected: /what (personal )?data|data we collect|information we collect/i,
  purposes: /why we use|purposes?/i,
  lawful_basis: /legal basis|lawful basis/i,
  sources: /where we get|sources? of/i,
  recipients: /share|recipients/i,
  transfers: /transfer/i,
  retention: /how long|retention|keep it/i,
  rights: /your rights/i,
  withdraw_consent: /withdraw/i,
  complaints: /complain/i,
  grievance_officer: /grievance/i,
  statutory_requirement: /have to give|required to provide|obliged/i,
  automated_decisions: /automated|profiling/i,
  children: /child/i,
  languages: /language/i,
  changes: /changes? to this/i,
}

function splitSections(md: string) {
  const out: Array<{ heading: string; text: string }> = []
  let cur: { heading: string; text: string } | null = null
  for (const line of String(md || '').split('\n')) {
    const m = /^#{2,3}\s+(.*)$/.exec(line)
    if (m) {
      cur = { heading: m[1].trim(), text: '' }
      out.push(cur)
    } else if (cur) cur.text += line + '\n'
  }
  return out
}

export function runChecklist(body: string, sections: NoticeSection[], opts: { gdpr: boolean; dpdp: boolean; children: boolean; needsRep: boolean }): CheckResult[] {
  const parts = splitSections(body)
  const res: CheckResult[] = []
  for (const s of sections || []) {
    if (!((s.gdpr && opts.gdpr) || (s.dpdp && opts.dpdp))) continue
    if (s.key === 'representative' && !opts.needsRep) continue
    if (s.key === 'children' && !opts.children) continue
    const laws = [s.gdpr && opts.gdpr ? 'GDPR Arts 13–14' : '', s.dpdp && opts.dpdp ? 'DPDP Rule 3' : ''].filter(Boolean)
    const base = { key: s.key, title: s.title, help: s.help, laws }
    const part = parts.find((p) => p.heading.toLowerCase() === s.title.toLowerCase()) || parts.find((p) => KEYWORDS[s.key]?.test(p.heading))
    if (!part) {
      if (KEYWORDS[s.key]?.test(body)) res.push({ ...base, state: 'warn', note: 'Mentioned, but it has no section of its own.' })
      else res.push({ ...base, state: 'fail', note: 'Missing from the notice.' })
      continue
    }
    const clean = part.text
      .split('\n')
      .filter((l) => !l.includes('⚠'))
      .join('\n')
      .trim()
    if (clean.length < 15) {
      res.push({ ...base, state: 'fail', note: part.text.includes('⚠') ? 'Nothing here yet — the register has no facts for it.' : 'The section is empty.' })
      continue
    }
    if (part.text.includes('⚠')) {
      res.push({ ...base, state: 'warn', note: 'Has items marked ⚠ to fill in.' })
      continue
    }
    let note = ''
    let state: CheckResult['state'] = 'pass'
    if (s.key === 'contact_dpo' && !/@/.test(part.text)) [state, note] = ['fail', 'No email address to contact.']
    if (s.key === 'complaints') {
      if (opts.dpdp && !/data protection board/i.test(part.text)) [state, note] = ['warn', 'Say how to complain to the Data Protection Board of India.']
      else if (opts.gdpr && !/authority/i.test(part.text)) [state, note] = ['warn', 'Name the right to complain to a supervisory authority.']
    }
    if (s.key === 'rights' && opts.dpdp && !/nominat/i.test(part.text)) [state, note] = ['warn', 'DPDP: mention the right to nominate someone.']
    if (s.key === 'rights' && !/request|@|\]\(/i.test(part.text)) [state, note] = ['warn', 'Add a link or address to exercise rights.']
    if (s.key === 'withdraw_consent' && !/\]\(|@|settings/i.test(part.text)) [state, note] = ['warn', 'DPDP Rule 3: give a link or simple way to withdraw.']
    res.push({ ...base, state, note: note || 'Covered.' })
  }
  return res
}

// ------------------------------------------------------------------ readability (Flesch reading ease)
function syllables(word: string) {
  let w = word.toLowerCase().replace(/[^a-z]/g, '')
  if (!w) return 0
  if (w.length <= 3) return 1
  w = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '')
  const m = w.match(/[aeiouy]{1,2}/g)
  return Math.max(1, m ? m.length : 1)
}

export interface Readability {
  score: number
  label: string
  tone: string
  words: number
  sentences: number
  avgWords: number
  long: string[]
}

export function readability(md: string): Readability {
  const text = String(md || '')
    .split('\n')
    .filter((l) => !/^\s*(#|\||>)/.test(l))
    .join('\n')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+|\S+@\S+/g, 'link')
    .replace(/[*_`•●]/g, ' ')
  const sentences = text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.replace(/^\s*[-\d.)]+\s*/, '').trim())
    .filter((s) => s.split(/\s+/).length >= 3)
  const words = text.match(/[A-Za-z][A-Za-z'’-]*/g) || []
  const syl = words.reduce((n, w) => n + syllables(w), 0)
  const W = Math.max(1, words.length)
  const S = Math.max(1, sentences.length)
  const raw = 206.835 - 1.015 * (W / S) - 84.6 * (syl / W)
  const score = Math.max(0, Math.min(100, Math.round(raw)))
  const label = score >= 70 ? 'Easy to read' : score >= 60 ? 'Plain English' : score >= 50 ? 'Fairly difficult' : score >= 30 ? 'Difficult' : 'Very difficult'
  const tone = score >= 60 ? 'success' : score >= 50 ? 'warning' : 'danger'
  const long = sentences.filter((s) => s.split(/\s+/).length > 25).sort((a, b) => b.length - a.length)
  return { score, label, tone, words: words.length, sentences: sentences.length, avgWords: Math.round((W / S) * 10) / 10, long }
}
