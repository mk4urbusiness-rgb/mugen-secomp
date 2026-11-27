// Pure ROPA rules shared by the server module (server/modules/ropa.ts) and the web pages.
// No React, no browser APIs — safe to import from both sides.

export const WORKFLOW_STEPS = [
  { key: 'draft', label: 'Draft' },
  { key: 'assigned', label: 'Assigned' },
  { key: 'in_progress', label: 'Being filled in' },
  { key: 'submitted', label: 'Submitted' },
  { key: 'flow_mapping', label: 'Flow mapping' },
  { key: 'evaluation', label: 'Evaluation' },
  { key: 'approved', label: 'Approved' },
  { key: 'signed', label: 'Signed' },
]

export const STATUS_LABEL: Record<string, string> = {
  draft: 'Draft',
  assigned: 'Assigned',
  in_progress: 'Being filled in',
  submitted: 'Submitted',
  flow_mapping: 'Flow mapping',
  evaluation: 'Evaluation',
  approved: 'Approved',
  signed: 'Signed',
  needs_update: 'Needs update',
}

export const SECTION_LABEL: Record<string, string> = {
  identification: 'Identity and role',
  purpose: 'Purpose and lawful basis',
  data: 'People and data',
  recipients: 'Recipients',
  transfers: 'Transfers abroad',
  retention: 'Retention and deletion',
  security: 'Security and systems',
}
export const SECTION_ORDER = ['identification', 'purpose', 'data', 'recipients', 'transfers', 'retention', 'security']

export interface Question {
  key: string
  section: string
  text: string
  type: 'text' | 'textarea' | 'single' | 'multi' | 'boolean'
  options?: Array<{ value: string; label: string }>
  field?: string
  required?: boolean
  help?: string
}

export function questionValue(act: any, q: Question): any {
  if (!act) return undefined
  if (q.field) return act[q.field]
  return act.answers ? act.answers[q.key] : undefined
}

export function hasValue(v: any, q?: Question): boolean {
  if (v === undefined || v === null) return false
  if (q?.type === 'boolean') return typeof v === 'boolean'
  if (Array.isArray(v)) return v.length > 0
  if (typeof v === 'string') return v.trim().length > 0
  return true
}

export interface Progress {
  total: number
  answered: number
  unknown: string[]
  requiredMissing: string[]
  requiredUnknown: string[]
  complete: boolean
}

/** "X of Y answered". A question counts as answered when it has a value or was marked "I don't know". */
export function progressOf(act: any, questions: Question[]): Progress {
  const unknownKeys: string[] = Array.isArray(act?.unknownKeys) ? act.unknownKeys : []
  let answered = 0
  const requiredMissing: string[] = []
  const requiredUnknown: string[] = []
  for (const q of questions) {
    const v = questionValue(act, q)
    const isUnknown = unknownKeys.includes(q.key) || (q.key === 'record_type' && v === 'unknown')
    const ok = hasValue(v, q) && !(q.key === 'record_type' && v === 'unknown')
    if (ok || isUnknown) answered++
    if (q.required) {
      if (!ok && !isUnknown) requiredMissing.push(q.key)
      else if (isUnknown && !ok) requiredUnknown.push(q.key)
      else if (q.key === 'record_type' && v === 'unknown') requiredUnknown.push(q.key)
    }
  }
  return { total: questions.length, answered, unknown: unknownKeys, requiredMissing, requiredUnknown, complete: requiredMissing.length === 0 }
}

/** Turn questionnaire values into an activity patch (fields + answers + unknownKeys). */
export function answersPatch(act: any, questions: Question[], values: Record<string, any>, unknown: string[]): Record<string, any> {
  const patch: Record<string, any> = {}
  const answers = { ...(act?.answers || {}) }
  for (const q of questions) {
    if (!(q.key in values)) continue
    const v = values[q.key]
    if (q.field) patch[q.field] = v
    else answers[q.key] = v
  }
  patch.answers = answers
  patch.unknownKeys = Array.from(new Set(unknown || []))
  return patch
}

// ------------------------------------------------------------------ signing
/** The fields a signature covers: the record's answers, systems and vendors. */
export const SIGNED_FIELDS: Array<[string, string]> = [
  ['name', 'Name'],
  ['description', 'Description'],
  ['departmentId', 'Department'],
  ['entityId', 'Legal entity'],
  ['recordType', 'Role (controller / processor)'],
  ['purpose', 'Purpose'],
  ['lawfulBasisGdpr', 'Lawful basis (GDPR)'],
  ['lawfulBasisDpdp', 'Lawful basis (DPDP)'],
  ['subjectCategories', 'People concerned'],
  ['dataCategories', 'Kinds of data'],
  ['specialCategories', 'Sensitive data'],
  ['children', "Children's data"],
  ['volumeBand', 'Number of people'],
  ['sources', 'Sources'],
  ['automatedDecisions', 'Automated decisions'],
  ['profiling', 'Profiling'],
  ['retentionPeriod', 'Retention period'],
  ['retentionTrigger', 'Retention starts'],
  ['deletionMethod', 'Deletion method'],
  ['securityMeasures', 'Security measures'],
  ['systemIds', 'Systems'],
  ['vendorIds', 'Vendors'],
  ['answers', 'Other answers'],
]

export function contentOf(act: any): Record<string, any> {
  const out: Record<string, any> = {}
  for (const [k] of SIGNED_FIELDS) {
    const v = act?.[k]
    out[k] = v === undefined ? null : v
  }
  return out
}

function sortDeep(v: any): any {
  if (Array.isArray(v)) return v.map(sortDeep)
  if (v && typeof v === 'object') {
    const out: any = {}
    for (const k of Object.keys(v).sort()) {
      if (v[k] === undefined) continue
      out[k] = sortDeep(v[k])
    }
    return out
  }
  return v
}
export function canonical(v: any): string {
  return JSON.stringify(sortDeep(v))
}

/** Field labels that differ between the signed snapshot and the record now. */
export function changedSince(snapshot: any, act: any): string[] {
  if (!snapshot) return []
  const now = contentOf(act)
  const out: string[] = []
  for (const [k, label] of SIGNED_FIELDS) {
    if (k === 'answers') {
      const a = snapshot.answers || {}
      const b = now.answers || {}
      const keys = Array.from(new Set([...Object.keys(a), ...Object.keys(b)]))
      for (const key of keys) if (canonical(a[key] ?? null) !== canonical(b[key] ?? null)) out.push(humanKey(key))
      continue
    }
    if (canonical(snapshot[k] ?? null) !== canonical(now[k] ?? null)) out.push(label)
  }
  return out
}

function humanKey(k: string) {
  const t = k.replace(/_/g, ' ')
  return t.charAt(0).toUpperCase() + t.slice(1)
}

/** 'signed' | 'signed_then_edited' | null */
export function signatureState(act: any): 'signed' | 'signed_then_edited' | null {
  if (!act || act.status !== 'signed') return null
  if (!act.signedSnapshot) return 'signed'
  return canonical(contentOf(act)) === canonical(act.signedSnapshot) ? 'signed' : 'signed_then_edited'
}

export function csvCell(v: any): string {
  const s = v === null || v === undefined ? '' : Array.isArray(v) ? v.join('; ') : String(v)
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
