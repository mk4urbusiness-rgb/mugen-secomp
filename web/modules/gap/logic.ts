// Pure gap-assessment logic, shared by the server module (gates, metrics, snapshots) and the web pages.
// No React and no server imports here — only plain data in, plain data out.
import type { Catalog, Control, Domain, Framework, Requirement } from '../../../server/catalog/types'

export type Impl = 'not_started' | 'partial' | 'implemented' | 'not_applicable'
export type ControlStatus = 'not_assessed' | 'proposed' | 'gap' | 'partial' | 'met' | 'not_applicable'
export type ReqStatus = 'met' | 'partial' | 'gap' | 'not_assessed' | 'excluded' | 'no_control' | 'not_applicable'
export type Priority = 'high' | 'medium' | 'low'

export interface RecLike<T> {
  id: string
  data: T
  createdAt?: string
  updatedAt?: string
}

export interface GapAssessment {
  name: string
  frameworks: string[]
  status: 'in_progress' | 'complete'
  catalogVersion?: string
  ownerName?: string
  targetMaturity?: number
  startedAt?: string
  completedAt?: string | null
  description?: string
}

export interface GapAction {
  text: string
  priority: Priority
  ownerPersonId?: string | null
  dueAt?: string | null
  taskId?: string | null
  status?: 'open' | 'done'
}

export interface GapProposal {
  designScore: number
  operatingScore: number
  maturity: number
  summary: string
  gaps: string[]
  actions: GapAction[]
  evidenceToRequest: string[]
  questions: string[]
  confidence: number
  reason: string
  createdAt: string
}

export interface EvidenceFile {
  name: string
  addedAt: string
  addedBy: string
}

export interface GapResult {
  assessmentId: string
  controlId: string
  currentPractice: string
  evidenceNote: string
  evidenceFiles: EvidenceFile[]
  implementation: Impl
  designScore: number | null
  operatingScore: number | null
  maturity: number | null
  summary?: string
  gaps: string[]
  actions: GapAction[]
  evidenceToRequest: string[]
  questions: string[]
  aiState: 'none' | 'proposed' | 'accepted' | 'overridden'
  proposal?: GapProposal | null
  aiScores?: { designScore: number; operatingScore: number; maturity: number } | null
  consultantNotes?: string
  overridden?: boolean
  assessedBy?: string | null
  assessedAt?: string | null
  origin?: 'ai' | 'human'
}

export interface GapExclusion {
  assessmentId: string
  requirementId: string
  frameworkId: string
  justification: string
  approverPersonId: string
  approverName: string
  recordedBy: string
  reviewDate: string
  aiVerdict: 'acceptable' | 'weak' | 'reject'
  aiReason: string
  aiSuggestion: string
  status: 'pending' | 'approved' | 'rejected'
  decidedAt?: string | null
  decidedBy?: string | null
  decisionNote?: string
  origin?: 'ai' | 'human'
}

export interface GapSnapshot {
  assessmentId: string
  takenAt: string
  avgMaturity: number
  assessed: number
  total: number
  implemented: number
  byFramework: Record<string, number>
  takenBy?: string
}

export const MATURITY_LABELS = ['Not in place', 'Initial', 'Developing', 'Defined', 'Managed', 'Optimised']
export const IMPL_LABELS: Record<Impl, string> = {
  not_started: 'Not started',
  partial: 'Partly in place',
  implemented: 'In place',
  not_applicable: 'Not applicable',
}
export const CONTROL_STATUS_LABELS: Record<ControlStatus, string> = {
  not_assessed: 'Not assessed',
  proposed: 'AI result to review',
  gap: 'Gap',
  partial: 'Partly met',
  met: 'Met',
  not_applicable: 'Not applicable',
}
export const REQ_STATUS_LABELS: Record<ReqStatus, string> = {
  met: 'Met',
  partial: 'Partly met',
  gap: 'Gap',
  not_assessed: 'Not assessed',
  excluded: 'Excluded',
  no_control: 'Outside the control set',
  not_applicable: 'Not applicable',
}
export const STATUS_TONES: Record<string, 'success' | 'warning' | 'danger' | 'neutral' | 'ai' | 'info'> = {
  met: 'success',
  partial: 'warning',
  gap: 'danger',
  not_assessed: 'neutral',
  proposed: 'ai',
  excluded: 'info',
  no_control: 'neutral',
  not_applicable: 'neutral',
}

export function maturityLabel(m: number | null | undefined) {
  if (m === null || m === undefined || Number.isNaN(m)) return 'Not assessed'
  return MATURITY_LABELS[Math.max(0, Math.min(5, Math.round(m)))]
}

export function clampScore(n: any): number | null {
  if (n === null || n === undefined || n === '') return null
  const v = Math.round(Number(n))
  if (!Number.isFinite(v)) return null
  return Math.max(0, Math.min(5, v))
}

export function round1(n: number) {
  return Math.round(n * 10) / 10
}

export function avg(values: number[]): number | null {
  if (!values.length) return null
  return round1(values.reduce((a, b) => a + b, 0) / values.length)
}

/** requirement id → { fw, req } */
export function requirementIndex(catalog: Catalog) {
  const m = new Map<string, { fw: Framework; req: Requirement }>()
  for (const fw of catalog.frameworks || []) for (const req of fw.requirements || []) m.set(req.id, { fw, req })
  return m
}

export interface ScopedControl {
  control: Control
  reqs: Array<{ fw: Framework; req: Requirement }>
  fwIds: string[]
}

/** The controls that map to at least one requirement of the chosen frameworks (the combined checklist). */
export function controlsInScope(catalog: Catalog, fwIds: string[]): ScopedControl[] {
  const idx = requirementIndex(catalog)
  const scope = new Set(fwIds)
  const out: ScopedControl[] = []
  for (const control of catalog.controls || []) {
    const reqs = control.mappings.map((id) => idx.get(id)).filter((x): x is { fw: Framework; req: Requirement } => !!x && scope.has(x.fw.id))
    if (!reqs.length) continue
    const fwIds2 = fwIds.filter((f) => reqs.some((r) => r.fw.id === f))
    out.push({ control, reqs, fwIds: fwIds2 })
  }
  return out
}

export function controlStatus(r: GapResult | null | undefined): ControlStatus {
  if (!r) return 'not_assessed'
  if (r.maturity === null || r.maturity === undefined) {
    if (r.implementation === 'not_applicable') return 'not_applicable'
    return r.aiState === 'proposed' ? 'proposed' : 'not_assessed'
  }
  if (r.implementation === 'not_applicable') return 'not_applicable'
  if (r.maturity >= 3) return 'met'
  if (r.maturity >= 2) return 'partial'
  return 'gap'
}

export function isUpcoming(req: Requirement, now: Date) {
  return !!req.effectiveFrom && req.effectiveFrom > now.toISOString().slice(0, 10)
}

export interface ControlRow {
  control: Control
  domain: Domain
  reqs: Array<{ fw: Framework; req: Requirement }>
  fwIds: string[]
  result: RecLike<GapResult> | null
  status: ControlStatus
  maturity: number | null
  openActions: number
  highActions: number
}

export interface ReqRow {
  fw: Framework
  req: Requirement
  controls: ControlRow[]
  status: ReqStatus
  maturity: number | null
  upcoming: boolean
  exclusion: RecLike<GapExclusion> | null
}

export interface FwSummary {
  fw: Framework
  total: number
  met: number
  partial: number
  gap: number
  notAssessed: number
  excluded: number
  noControl: number
  upcoming: number
  avgMaturity: number | null
  pctMet: number
}

export interface GapView {
  frameworks: Framework[]
  controls: ControlRow[]
  domains: Array<{ domain: Domain; controls: ControlRow[]; assessed: number; total: number; avgMaturity: number | null }>
  reqRows: Record<string, ReqRow[]>
  perFramework: FwSummary[]
  heat: { domains: Domain[]; frameworks: Framework[]; values: number[][]; counts: number[][] }
  totals: {
    controls: number
    assessed: number
    pctAssessed: number
    avgMaturity: number | null
    implemented: number
    pctImplemented: number
    openActions: number
    highActions: number
    highActionsNoOwner: number
    proposals: number
    notApplicable: number
    pendingExclusions: number
    approvedExclusions: number
  }
}

const REQ_RANK: Record<string, number> = { gap: 0, partial: 1, not_assessed: 2, proposed: 2, met: 3 }

export function buildView(
  catalog: Catalog,
  assessment: GapAssessment,
  results: Array<RecLike<GapResult>>,
  exclusions: Array<RecLike<GapExclusion>>,
  now: Date = new Date(),
): GapView {
  const fwIds = (assessment.frameworks || []).filter((f) => (catalog.frameworks || []).some((x) => x.id === f))
  const frameworks = fwIds.map((f) => catalog.frameworks.find((x) => x.id === f)!) as Framework[]
  const byControl = new Map<string, RecLike<GapResult>>()
  for (const r of results) byControl.set(r.data.controlId, r)
  const domainMap = new Map((catalog.domains || []).map((d) => [d.id, d]))

  const controls: ControlRow[] = controlsInScope(catalog, fwIds).map((sc) => {
    const result = byControl.get(sc.control.id) || null
    const status = controlStatus(result?.data)
    const acts = (result?.data?.actions || []).filter((a) => a.status !== 'done')
    return {
      ...sc,
      domain: domainMap.get(sc.control.domain) || { id: sc.control.domain, title: sc.control.domain },
      result,
      status,
      maturity: status === 'not_applicable' ? null : (result?.data?.maturity ?? null),
      openActions: result?.data?.maturity != null ? acts.length : 0,
      highActions: result?.data?.maturity != null ? acts.filter((a) => a.priority === 'high').length : 0,
    }
  })

  const domains = (catalog.domains || [])
    .map((domain) => {
      const cs = controls.filter((c) => c.control.domain === domain.id)
      const assessed = cs.filter((c) => c.maturity !== null || c.status === 'not_applicable').length
      return { domain, controls: cs, assessed, total: cs.length, avgMaturity: avg(cs.filter((c) => c.maturity !== null).map((c) => c.maturity!)) }
    })
    .filter((d) => d.total > 0)

  // Requirement rows per framework.
  const excl = new Map<string, RecLike<GapExclusion>>()
  for (const e of exclusions) {
    if (e.data.status === 'rejected') continue
    const cur = excl.get(e.data.requirementId)
    if (!cur || cur.data.status !== 'approved') excl.set(e.data.requirementId, e)
  }
  const reqRows: Record<string, ReqRow[]> = {}
  const perFramework: FwSummary[] = []
  for (const fw of frameworks) {
    const rows: ReqRow[] = fw.requirements.map((req) => {
      const cs = controls.filter((c) => c.reqs.some((r) => r.req.id === req.id))
      const exclusion = excl.get(req.id) || null
      const live = cs.filter((c) => c.status !== 'not_applicable')
      let status: ReqStatus
      if (exclusion && exclusion.data.status === 'approved') status = 'excluded'
      else if (!cs.length) status = 'no_control'
      else if (!live.length) status = 'not_applicable'
      else {
        const worst = live.reduce((w, c) => (REQ_RANK[c.status] < REQ_RANK[w] ? c.status : w), 'met' as ControlStatus)
        status = worst === 'proposed' ? 'not_assessed' : (worst as ReqStatus)
      }
      const ms = live.filter((c) => c.maturity !== null).map((c) => c.maturity!)
      return { fw, req, controls: cs, status, maturity: ms.length ? Math.min(...ms) : null, upcoming: isUpcoming(req, now), exclusion }
    })
    reqRows[fw.id] = rows
    const count = (s: ReqStatus) => rows.filter((r) => r.status === s).length
    const mats = controls.filter((c) => c.fwIds.includes(fw.id) && c.maturity !== null).map((c) => c.maturity!)
    const total = rows.length
    perFramework.push({
      fw,
      total,
      met: count('met'),
      partial: count('partial'),
      gap: count('gap'),
      notAssessed: count('not_assessed'),
      excluded: count('excluded'),
      noControl: count('no_control'),
      upcoming: rows.filter((r) => r.upcoming).length,
      avgMaturity: avg(mats),
      pctMet: total ? Math.round(((count('met') + count('excluded')) / total) * 100) : 0,
    })
  }

  // Heat map: control domain × framework, average maturity of assessed controls (-1 = nothing assessed).
  const heatDomains = domains.map((d) => d.domain)
  const values: number[][] = []
  const counts: number[][] = []
  for (const d of heatDomains) {
    const vr: number[] = []
    const cr: number[] = []
    for (const fw of frameworks) {
      const cs = controls.filter((c) => c.control.domain === d.id && c.fwIds.includes(fw.id))
      const ms = cs.filter((c) => c.maturity !== null).map((c) => c.maturity!)
      vr.push(cs.length ? (ms.length ? avg(ms)! : -1) : -2)
      cr.push(ms.length)
    }
    values.push(vr)
    counts.push(cr)
  }

  const assessed = controls.filter((c) => c.maturity !== null)
  const na = controls.filter((c) => c.status === 'not_applicable').length
  const live = controls.length - na
  const allActions = assessed.flatMap((c) => (c.result?.data?.actions || []).filter((a) => a.status !== 'done'))
  const high = allActions.filter((a) => a.priority === 'high')
  return {
    frameworks,
    controls,
    domains,
    reqRows,
    perFramework,
    heat: { domains: heatDomains, frameworks, values, counts },
    totals: {
      controls: controls.length,
      assessed: assessed.length,
      pctAssessed: live ? Math.round(((assessed.length) / live) * 100) : 0,
      avgMaturity: avg(assessed.map((c) => c.maturity!)),
      implemented: assessed.filter((c) => c.maturity! >= 3).length,
      pctImplemented: live ? Math.round((assessed.filter((c) => c.maturity! >= 3).length / live) * 100) : 0,
      openActions: allActions.length,
      highActions: high.length,
      highActionsNoOwner: high.filter((a) => !a.ownerPersonId).length,
      proposals: controls.filter((c) => c.result?.data?.aiState === 'proposed' && c.result?.data?.proposal).length,
      notApplicable: na,
      pendingExclusions: exclusions.filter((e) => e.data.status === 'pending').length,
      approvedExclusions: exclusions.filter((e) => e.data.status === 'approved').length,
    },
  }
}

/** Short citation like "GDPR Art. 5, Art. 24 · DPDP s.8(1)". */
export function citeByLaw(reqs: Array<{ fw: Framework; req: Requirement }>, max = 3): string {
  const groups = new Map<string, { fw: Framework; refs: string[] }>()
  for (const r of reqs) {
    const g = groups.get(r.fw.id) || { fw: r.fw, refs: [] }
    if (!g.refs.includes(r.req.ref)) g.refs.push(r.req.ref)
    groups.set(r.fw.id, g)
  }
  return [...groups.values()]
    .map((g) => `${g.fw.shortName} ${g.refs.slice(0, max).join(', ')}${g.refs.length > max ? ` +${g.refs.length - max}` : ''}`)
    .join(' · ')
}

/** Group a control's requirements by law, in the assessment's framework order. */
export function groupByLaw(reqs: Array<{ fw: Framework; req: Requirement }>) {
  const groups: Array<{ fw: Framework; reqs: Requirement[] }> = []
  for (const r of reqs) {
    let g = groups.find((x) => x.fw.id === r.fw.id)
    if (!g) groups.push((g = { fw: r.fw, reqs: [] }))
    if (!g.reqs.some((q) => q.id === r.req.id)) g.reqs.push(r.req)
  }
  return groups
}
