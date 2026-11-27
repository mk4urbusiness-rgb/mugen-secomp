// Settings › Departments: two-level tree with heads; "Create HOD link" asks a head to list their activities.
import { FolderTree, Link2, Pencil, Plus, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { createLink, records, useOrg, useRecords } from '../api'
import type { Rec } from '../shell/types'
import { Badge, Button, Card, ConfirmButton, DepartmentSelect, EmptyState, Field, Modal, Page, PersonChip, PersonSelect, Stat, Grid, TextInput, toast } from '../ui'

export function Departments() {
  const { org } = useOrg()
  const { items: deps, loading } = useRecords('department')
  const { items: people } = useRecords('person')
  const { items: acts } = useRecords('activity')
  const [edit, setEdit] = useState<{ id?: string; name: string; parentId: string; headPersonId: string } | null>(null)

  const peopleById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people])
  const sorted = [...deps].sort((a, b) => String(a.data.name).localeCompare(String(b.data.name)))
  const top = sorted.filter((d) => !d.data.parentId)
  const childrenOf = (id: string) => sorted.filter((d) => d.data.parentId === id)
  const countPeople = (id: string) => people.filter((p) => p.data.departmentId === id || childrenOf(id).some((c) => c.id === p.data.departmentId)).length
  const countActs = (id: string) => acts.filter((a) => a.data.departmentId === id || childrenOf(id).some((c) => c.id === a.data.departmentId)).length

  const hodLink = async (d: Rec<any>) => {
    const head = peopleById.get(d.data.headPersonId)
    if (!head) {
      toast('Set a head for this department first', 'warning')
      return
    }
    if (!head.data.email) {
      toast(`${head.data.name} has no email address`, 'warning')
      return
    }
    await createLink({ kind: 'hod', subjectType: 'department', subjectId: d.id, personId: head.id, email: head.data.email, name: head.data.name, label: `List the processing activities of ${d.data.name}` })
    toast(`Private link sent to ${head.data.name} — open the demo mailbox to follow it`, 'success')
  }

  const save = async () => {
    if (!edit?.name.trim()) {
      toast('Give the department a name', 'warning')
      return
    }
    const data = { name: edit.name.trim(), parentId: edit.parentId || null, headPersonId: edit.headPersonId || null }
    if (edit.id) await records.update('department', edit.id, data)
    else await records.create('department', data)
    toast(edit.id ? 'Department updated' : 'Department added', 'success')
    setEdit(null)
  }

  const row = (d: Rec<any>, child: boolean) => {
    const head = peopleById.get(d.data.headPersonId)
    return (
      <div key={d.id} className={`tree-row ${child ? 'is-child' : ''}`}>
        <div className="tree-name">
          {d.data.name}
          {child ? null : (
            <span className="muted small" style={{ fontWeight: 400, marginLeft: 8 }}>
              {countPeople(d.id)} {countPeople(d.id) === 1 ? 'person' : 'people'} · {countActs(d.id)} {countActs(d.id) === 1 ? 'activity' : 'activities'}
            </span>
          )}
        </div>
        <div className="tree-head">{head ? <PersonChip name={head.data.name} sub={head.data.title} /> : <Badge tone="warning">No head yet</Badge>}</div>
        <div className="tree-actions">
          <Button size="sm" icon={Link2} onClick={() => hodLink(d)} title="Email the head a private link to list their department's activities">
            Create HOD link
          </Button>
          <Button size="sm" variant="ghost" icon={Pencil} title="Edit" onClick={() => setEdit({ id: d.id, name: d.data.name, parentId: d.data.parentId || '', headPersonId: d.data.headPersonId || '' })} />
          {!childrenOf(d.id).length && (
            <ConfirmButton
              variant="ghost"
              size="sm"
              icon={Trash2}
              title={`Delete ${d.data.name}?`}
              confirm="People and activities in this department keep their records but lose the department link."
              confirmLabel="Delete"
              onConfirm={async () => {
                await records.remove('department', d.id)
                toast('Department deleted', 'success')
              }}
            />
          )}
        </div>
      </div>
    )
  }

  return (
    <Page
      title="Departments"
      subtitle={`How ${org?.data?.name || 'the client'} is organised. Each head of department (HOD) gets a private link to list what their team does with personal data.`}
      actions={
        <Button variant="primary" icon={Plus} onClick={() => setEdit({ name: '', parentId: '', headPersonId: '' })}>
          Add department
        </Button>
      }
    >
      <Grid cols={3}>
        <Stat label="Departments" value={top.length} hint={`${deps.length - top.length} sub-departments`} tone="primary" />
        <Stat label="With a head" value={deps.filter((d) => d.data.headPersonId).length} hint={`of ${deps.length}`} />
        <Stat label="People" value={people.length} />
      </Grid>
      {!loading && !deps.length ? (
        <Card>
          <EmptyState icon={FolderTree} title="No departments yet" text="Add your departments, or import them with your people list." action={<Button onClick={() => setEdit({ name: '', parentId: '', headPersonId: '' })}>Add department</Button>} />
        </Card>
      ) : (
        <div className="stack">
          {top.map((d) => (
            <Card key={d.id} padded={false}>
              <div>
                {row(d, false)}
                {childrenOf(d.id).map((c) => row(c, true))}
              </div>
            </Card>
          ))}
        </div>
      )}
      <Modal
        open={!!edit}
        onClose={() => setEdit(null)}
        title={edit?.id ? 'Edit department' : 'Add department'}
        footer={
          <>
            <Button variant="ghost" onClick={() => setEdit(null)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={save}>
              Save
            </Button>
          </>
        }
      >
        {edit && (
          <>
            <Field label="Name" required>
              <TextInput value={edit.name} onChange={(v) => setEdit({ ...edit, name: v })} autoFocus />
            </Field>
            <Field label="Part of" hint="Leave empty for a top-level department.">
              <DepartmentSelect value={edit.parentId} onChange={(v) => setEdit({ ...edit, parentId: v })} topLevelOnly placeholder="— top level —" />
            </Field>
            <Field label="Head of department">
              <PersonSelect value={edit.headPersonId} onChange={(v) => setEdit({ ...edit, headPersonId: v })} employeesOnly />
            </Field>
          </>
        )}
      </Modal>
    </Page>
  )
}
