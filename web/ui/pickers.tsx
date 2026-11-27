// Data-aware pickers for the current org: PersonSelect, DepartmentSelect, PersonName, usePeopleMap.
import { useMemo } from 'react'
import { useRecords } from '../api'
import type { Rec } from '../shell/types'
import { PersonChip } from './base'
import { Select } from './forms'

export function usePeopleMap() {
  const { items, loading } = useRecords('person')
  const map = useMemo(() => {
    const m = new Map<string, Rec<any>>()
    for (const p of items) m.set(p.id, p)
    return m
  }, [items])
  return { people: items, map, loading, name: (id?: string | null) => (id ? map.get(id)?.data?.name || '' : '') }
}

export function useDepartmentsMap() {
  const { items, loading } = useRecords('department')
  const map = useMemo(() => {
    const m = new Map<string, Rec<any>>()
    for (const d of items) m.set(d.id, d)
    return m
  }, [items])
  return { departments: items, map, loading, name: (id?: string | null) => (id ? map.get(id)?.data?.name || '' : '') }
}

export function PersonSelect({ value, onChange, placeholder = 'Choose a person…', employeesOnly, disabled }: { value: string | null | undefined; onChange: (personId: string) => void; placeholder?: string; employeesOnly?: boolean; disabled?: boolean }) {
  const { people } = usePeopleMap()
  const options = people
    .filter((p) => !employeesOnly || p.data.isEmployee)
    .sort((a, b) => String(a.data.name).localeCompare(String(b.data.name)))
    .map((p) => ({ value: p.id, label: `${p.data.name}${p.data.title ? ' — ' + p.data.title : ''}` }))
  return <Select value={value || ''} onChange={onChange} options={options} placeholder={placeholder} disabled={disabled} />
}

export function DepartmentSelect({ value, onChange, placeholder = 'Choose a department…', topLevelOnly, disabled }: { value: string | null | undefined; onChange: (departmentId: string) => void; placeholder?: string; topLevelOnly?: boolean; disabled?: boolean }) {
  const { departments, map } = useDepartmentsMap()
  const options = departments
    .filter((d) => !topLevelOnly || !d.data.parentId)
    .map((d) => ({ value: d.id, label: d.data.parentId ? `${map.get(d.data.parentId)?.data?.name || ''} › ${d.data.name}` : d.data.name }))
    .sort((a, b) => a.label.localeCompare(b.label))
  return <Select value={value || ''} onChange={onChange} options={options} placeholder={placeholder} disabled={disabled} />
}

/** Avatar + name of a person record id (current org). */
export function PersonName({ id, sub, fallback = '—' }: { id: string | null | undefined; sub?: boolean; fallback?: string }) {
  const { map } = usePeopleMap()
  const p = id ? map.get(id) : null
  if (!p) return <span className="muted">{id ? '…' : fallback}</span>
  return <PersonChip name={p.data.name} sub={sub ? p.data.title : undefined} />
}
