// Training rules, shared by the server module (server/modules/training.ts) and the web pages. Pure functions only.

export const PASS_MARK = 80
/** Days after the due date before an overdue assignment is escalated to the person's manager. */
export const GRACE_DAYS = 7
/** Default completion / attestation target (%). */
export const TARGET = 90

export type AssignmentStatus = 'assigned' | 'overdue' | 'completed'

export const STATUS_LABEL: Record<AssignmentStatus, string> = { assigned: 'To do', overdue: 'Overdue', completed: 'Completed' }

export const AUDIENCE_LABEL: Record<string, string> = {
  all: 'Everyone',
  support: 'Support',
  engineering: 'Engineering',
  marketing: 'Marketing',
  managers: 'Managers',
  privacy_team: 'Privacy team',
  product: 'Product',
  hr: 'HR',
  leadership: 'Leadership',
  procurement: 'Procurement',
  data: 'Data & analytics',
}

export function effStatus(a: { status?: string; dueAt?: string | null } | null | undefined, now = Date.now()): AssignmentStatus {
  if (!a) return 'assigned'
  if (a.status === 'completed') return 'completed'
  if (a.dueAt && new Date(a.dueAt).getTime() < now) return 'overdue'
  return 'assigned'
}

export function daysOverdue(a: { dueAt?: string | null }, now = Date.now()): number {
  if (!a.dueAt) return 0
  return Math.max(0, Math.floor((now - new Date(a.dueAt).getTime()) / 86400000))
}

export function gradeQuiz(quiz: Array<{ answer: number }>, answers: Array<number | null | undefined>) {
  const total = quiz.length
  const wrong: number[] = []
  quiz.forEach((q, i) => {
    if (Number(answers?.[i]) !== Number(q.answer)) wrong.push(i)
  })
  const correct = total - wrong.length
  const score = total ? Math.round((correct / total) * 100) : 0
  return { correct, total, score, passed: score >= PASS_MARK, wrong }
}

/** A training module from the catalog (ref = its key) or the org's own library (ref = record id). */
export interface TrainingModule {
  ref: string
  title: string
  audience: string[]
  minutes: number
  summary: string
  body: string
  quiz: Array<{ q: string; options: string[]; answer: number }>
  origin: 'catalog' | 'ai' | 'human'
  status: 'approved' | 'proposed' | 'rejected'
  rec?: any
}

export function catalogModule(m: any): TrainingModule {
  return { ref: m.key, title: m.title, audience: m.audience || ['all'], minutes: m.minutes || 10, summary: m.summary || '', body: m.body || '', quiz: m.quiz || [], origin: 'catalog', status: 'approved' }
}

export function orgModule(r: any): TrainingModule {
  const d = r.data || {}
  return { ref: r.id, title: d.title, audience: d.audience || ['all'], minutes: d.minutes || 10, summary: d.summary || '', body: d.body || '', quiz: d.quiz || [], origin: d.origin || 'human', status: d.status || 'approved', rec: r }
}

/** Catalog modules + the org's own modules (approved ones, plus drafts when includeDrafts). */
export function allModules(catalogModules: any[], orgRecords: any[], includeDrafts = false): TrainingModule[] {
  const own = orgRecords.map(orgModule).filter((m) => (includeDrafts ? m.status !== 'rejected' : m.status === 'approved'))
  return [...catalogModules.map(catalogModule), ...own]
}

/** Walk up to the top-level department. */
export function topDepartment(deptId: string | null | undefined, byId: (id: string) => { id: string; data: { parentId?: string | null } } | null | undefined): string | null {
  let cur = deptId ? byId(deptId) : null
  let guard = 0
  while (cur && cur.data.parentId && guard++ < 10) {
    const up = byId(cur.data.parentId)
    if (!up) break
    cur = up
  }
  return cur ? cur.id : null
}

/** Published documents that staff must accept. */
export function attestationDocs<T extends { data: any }>(docs: T[]): T[] {
  return docs.filter((d) => d.data?.status === 'published' && d.data?.requiresAttestation)
}

/** Has the person accepted the CURRENT version of this document? */
export function attestedCurrent(attestations: Array<{ data: any }>, personId: string, doc: { id: string; data: any }): { data: any } | null {
  return attestations.find((a) => a.data.personId === personId && a.data.documentId === doc.id && Number(a.data.version) === Number(doc.data.version || 1)) || null
}

/** Accepted an older version only (the policy changed since). */
export function attestedOlder(attestations: Array<{ data: any }>, personId: string, doc: { id: string; data: any }): { data: any } | null {
  return attestations.find((a) => a.data.personId === personId && a.data.documentId === doc.id && Number(a.data.version) < Number(doc.data.version || 1)) || null
}

export const CONCERN_CATEGORIES = [
  { value: 'possible_breach', label: 'Something may have leaked or gone to the wrong person' },
  { value: 'misuse', label: 'Personal data used in a way that feels wrong' },
  { value: 'tool', label: 'A tool or app we use worries me' },
  { value: 'request', label: 'A customer asked about their data' },
  { value: 'other', label: 'Something else' },
]

export function concernLabel(v: string) {
  return CONCERN_CATEGORIES.find((c) => c.value === v)?.label || v
}
