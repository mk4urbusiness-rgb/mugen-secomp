// Shared bits for the training pages.
import { Award, BookOpen, GraduationCap, Users } from 'lucide-react'
import { useMemo } from 'react'
import { useCatalog, useOrgPath, useRecords } from '../../api'
import type { Rec } from '../../shell/types'
import { Badge, Tabs } from '../../ui'
import { allModules, AUDIENCE_LABEL, topDepartment } from './rules'
import type { TrainingModule } from './rules'

export function TrainingTabs({ active }: { active: 'library' | 'assignments' | 'portal' | 'champions' }) {
  const p = useOrgPath()
  return (
    <Tabs
      value={active}
      tabs={[
        { key: 'library', label: 'Library', icon: BookOpen, to: p('training') },
        { key: 'assignments', label: 'Assignments', icon: GraduationCap, to: p('training/assignments') },
        { key: 'portal', label: 'Employee portal', icon: Users, to: p('training/portal') },
        { key: 'champions', label: 'Champions & workshops', icon: Award, to: p('training/champions') },
      ]}
    />
  )
}

/** Catalog modules + the org's own (incl. AI drafts), assignments, people and departments. */
export function useTraining() {
  const catalog = useCatalog()
  const { items: own, loading: l1 } = useRecords('training.module')
  const { items: assignments, loading: l2 } = useRecords('training.assignment')
  const { items: people } = useRecords('person')
  const { items: departments } = useRecords('department')
  const modules = useMemo(() => allModules(catalog.trainingModules || [], own, true), [catalog, own])
  const depById = useMemo(() => new Map(departments.map((d) => [d.id, d])), [departments])
  const personById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people])
  const top = (deptId: string | null | undefined) => topDepartment(deptId, (id) => depById.get(id) || null)
  return { catalog, own, modules, assignments, people, departments, depById, personById, top, loading: l1 || l2 || !catalog.ready }
}

export function OriginBadge({ m }: { m: TrainingModule }) {
  if (m.origin === 'ai') return <Badge tone="ai" size="sm">{m.status === 'proposed' ? 'AI draft — needs approval' : 'Written by AI from your policies'}</Badge>
  if (m.origin === 'catalog') return <Badge size="sm">Secomp library</Badge>
  return <Badge size="sm">Written by your team</Badge>
}

export function AudienceTags({ audience }: { audience: string[] }) {
  return (
    <span className="row-wrap" style={{ gap: 4 }}>
      {(audience || []).map((a) => (
        <Badge key={a} size="sm" tone="info">
          {AUDIENCE_LABEL[a] || a}
        </Badge>
      ))}
    </span>
  )
}

export function moduleStats(m: TrainingModule, assignments: Rec<any>[]) {
  const mine = assignments.filter((a) => a.data.moduleRef === m.ref)
  const done = mine.filter((a) => a.data.status === 'completed')
  const avg = done.length ? Math.round(done.reduce((s, a) => s + (Number(a.data.score) || 0), 0) / done.length) : 0
  return { assigned: mine.length, done: done.length, pct: mine.length ? Math.round((done.length / mine.length) * 100) : 0, avg, list: mine }
}
