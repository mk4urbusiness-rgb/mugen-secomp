// Settings › People: everyone the privacy team works with (employees and outside contacts). Add, edit, CSV paste import.
import { FileUp, Plus, Trash2, UserRound } from 'lucide-react'
import { useMemo, useState } from 'react'
import { api, records, useOrg, useRecords } from '../api'
import type { Rec } from '../shell/types'
import { Badge, Button, Callout, Card, ConfirmButton, DepartmentSelect, Drawer, Field, FormRow, Modal, Page, PersonChip, PersonSelect, SearchInput, Select, Table, TextArea, TextInput, Toggle, toast, Toolbar } from '../ui'

type P = { name: string; email: string; phone?: string; departmentId?: string | null; title?: string; isEmployee?: boolean; managerId?: string | null }

const SAMPLE = `name,email,title,department
Kavya Menon,kavya.menon@example.com,Marketing Executive,Growth & Analytics
Rohit Sinha,rohit.sinha@example.com,QA Engineer,Platform & Security`

function parseCsv(text: string, deps: Rec<any>[]): P[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
  if (!lines.length) return []
  const split = (l: string) => (l.includes('\t') ? l.split('\t') : l.split(',')).map((c) => c.trim().replace(/^"|"$/g, ''))
  let header = split(lines[0]).map((h) => h.toLowerCase())
  let rows = lines.slice(1)
  if (!header.includes('name') && !header.includes('email')) {
    header = ['name', 'email', 'title', 'department']
    rows = lines
  }
  const idx = (k: string) => header.findIndex((h) => h === k || h.startsWith(k))
  return rows
    .map(split)
    .map((c) => {
      const depName = (c[idx('department')] || c[idx('dept')] || '').toLowerCase()
      const dep = deps.find((d) => String(d.data.name).toLowerCase() === depName)
      return { name: c[idx('name')] || '', email: c[idx('email')] || '', title: c[idx('title')] || '', departmentId: dep?.id || null, isEmployee: true, phone: c[idx('phone')] || '' }
    })
    .filter((p) => p.name || p.email)
}

export function PeoplePage() {
  const { orgId } = useOrg()
  const { items, loading } = useRecords<P>('person')
  const { items: deps } = useRecords('department')
  const [q, setQ] = useState('')
  const [dep, setDep] = useState('')
  const [kind, setKind] = useState('')
  const [edit, setEdit] = useState<(P & { id?: string }) | null>(null)
  const [importOpen, setImportOpen] = useState(false)
  const [csv, setCsv] = useState('')

  const depName = useMemo(() => new Map(deps.map((d) => [d.id, d.data.name])), [deps])
  const byId = useMemo(() => new Map(items.map((p) => [p.id, p])), [items])
  const rows = items
    .filter((p) => !q || `${p.data.name} ${p.data.email} ${p.data.title}`.toLowerCase().includes(q.toLowerCase()))
    .filter((p) => !dep || p.data.departmentId === dep || deps.find((d) => d.id === p.data.departmentId)?.data.parentId === dep)
    .filter((p) => !kind || (kind === 'employee' ? p.data.isEmployee : !p.data.isEmployee))
    .sort((a, b) => a.data.name.localeCompare(b.data.name))
  const preview = parseCsv(csv, deps)

  const save = async () => {
    if (!edit) return
    if (!edit.name?.trim()) {
      toast('Enter a name', 'warning')
      return
    }
    const { id, ...data } = edit
    if (id) await records.update('person', id, data)
    else await records.create('person', { ...data, isEmployee: data.isEmployee ?? true })
    toast(id ? `${edit.name} updated` : `${edit.name} added`, 'success')
    setEdit(null)
  }

  const doImport = async () => {
    if (!preview.length) {
      toast('Paste at least one row', 'warning')
      return
    }
    await api.post(`/api/orgs/${orgId}/import/person`, { items: preview })
    toast(`Imported ${preview.length} people`, 'success')
    setCsv('')
    setImportOpen(false)
  }

  return (
    <Page
      title="People"
      subtitle="Employees and outside contacts — process owners, heads of department, signers. They get private links; they never need an account."
      actions={
        <>
          <Button icon={FileUp} onClick={() => setImportOpen(true)}>
            Import CSV
          </Button>
          <Button variant="primary" icon={Plus} onClick={() => setEdit({ name: '', email: '', title: '', departmentId: '', isEmployee: true })}>
            Add person
          </Button>
        </>
      }
    >
      <Toolbar right={<span className="muted small">{rows.length} of {items.length} people</span>}>
        <SearchInput value={q} onChange={setQ} placeholder="Search by name, email or title…" />
        <DepartmentSelect value={dep} onChange={setDep} placeholder="All departments" topLevelOnly />
        <Select value={kind} onChange={setKind} placeholder="Everyone" options={[{ value: 'employee', label: 'Employees' }, { value: 'external', label: 'Outside contacts' }]} />
      </Toolbar>
      <Table
        loading={loading}
        rows={rows}
        onRowClick={(p) => setEdit({ id: p.id, ...p.data })}
        empty="No people match these filters."
        columns={[
          { key: 'name', label: 'Name', render: (p) => <PersonChip name={p.data.name} sub={p.data.email} size={30} /> },
          { key: 'title', label: 'Job title' },
          { key: 'departmentId', label: 'Department', render: (p) => depName.get(p.data.departmentId || '') || <span className="muted">—</span>, sort: (p) => depName.get(p.data.departmentId || '') || '' },
          { key: 'managerId', label: 'Manager', render: (p) => byId.get(p.data.managerId || '')?.data.name || <span className="muted">—</span> },
          { key: 'isEmployee', label: 'Type', render: (p) => (p.data.isEmployee ? <Badge size="sm">Employee</Badge> : <Badge tone="info" size="sm">Outside contact</Badge>) },
        ]}
      />

      <Drawer
        open={!!edit}
        onClose={() => setEdit(null)}
        title={edit?.id ? edit.name : 'Add a person'}
        subtitle={edit?.id ? edit.title : 'Employees can use the employee portal with their work email.'}
        footer={
          <>
            {edit?.id && (
              <ConfirmButton
                variant="danger"
                icon={Trash2}
                title={`Delete ${edit.name}?`}
                confirm="Records that name this person keep their history."
                confirmLabel="Delete"
                onConfirm={async () => {
                  await records.remove('person', edit.id!)
                  toast('Person deleted', 'success')
                  setEdit(null)
                }}
              >
                Delete
              </ConfirmButton>
            )}
            <div className="grow" />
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
          <div>
            <Field label="Full name" required>
              <TextInput value={edit.name} onChange={(v) => setEdit({ ...edit, name: v })} autoFocus={!edit.id} />
            </Field>
            <FormRow>
              <Field label="Email">
                <TextInput value={edit.email} onChange={(v) => setEdit({ ...edit, email: v })} type="email" />
              </Field>
              <Field label="Phone">
                <TextInput value={edit.phone || ''} onChange={(v) => setEdit({ ...edit, phone: v })} />
              </Field>
            </FormRow>
            <Field label="Job title">
              <TextInput value={edit.title || ''} onChange={(v) => setEdit({ ...edit, title: v })} />
            </Field>
            <Field label="Department">
              <DepartmentSelect value={edit.departmentId || ''} onChange={(v) => setEdit({ ...edit, departmentId: v || null })} placeholder="— none —" />
            </Field>
            <Field label="Manager">
              <PersonSelect value={edit.managerId || ''} onChange={(v) => setEdit({ ...edit, managerId: v || null })} placeholder="— none —" employeesOnly />
            </Field>
            <div className="mt-16">
              <Toggle checked={edit.isEmployee ?? true} onChange={(v) => setEdit({ ...edit, isEmployee: v })} label="Employee" hint="Off for outside contacts such as partners, agencies or representatives." />
            </div>
          </div>
        )}
      </Drawer>

      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Import people from a spreadsheet"
        subtitle="Paste rows copied from Excel or a CSV file: name, email, title, department."
        width={680}
        footer={
          <>
            <Button variant="ghost" onClick={() => setCsv(SAMPLE)}>
              Paste an example
            </Button>
            <div className="grow" />
            <Button variant="ghost" onClick={() => setImportOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={doImport} disabled={!preview.length}>
              Import {preview.length || ''} {preview.length === 1 ? 'person' : 'people'}
            </Button>
          </>
        }
      >
        <TextArea value={csv} onChange={setCsv} rows={7} mono placeholder={SAMPLE} />
        {preview.length > 0 && (
          <div className="mt-16">
            <Table
              dense
              rows={preview.map((p, i) => ({ ...p, id: String(i) }))}
              columns={[
                { key: 'name', label: 'Name' },
                { key: 'email', label: 'Email' },
                { key: 'title', label: 'Title' },
                { key: 'departmentId', label: 'Department', render: (p: any) => (p.departmentId ? depName.get(p.departmentId) : <span className="muted">not matched</span>) },
              ]}
            />
          </div>
        )}
        <Callout tone="info" className="mt-16" icon={UserRound}>
          Departments are matched by name. Unmatched rows are imported without a department — you can set it later.
        </Callout>
      </Modal>
    </Page>
  )
}
