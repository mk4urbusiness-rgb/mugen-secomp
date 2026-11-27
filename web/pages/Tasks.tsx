// Tasks: "My tasks", all open tasks and done tasks for this client. Complete / reopen / add.
import { CheckCircle2, ExternalLink, ListChecks, Plus, RotateCcw } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { records, useMe, useOrg, useRecords } from '../api'
import { hrefFor } from '../shell/registry'
import type { Rec } from '../shell/types'
import { Badge, Button, Card, Countdown, DateInput, Field, FormRow, Grid, humanize, Modal, Page, PersonChip, PersonSelect, Select, Stat, Table, Tabs, TextArea, TextInput, timeAgo, toast } from '../ui'

type T = { title: string; detail?: string; module: string; refType?: string; refId?: string; assigneeUserId?: string; assigneePersonId?: string; dueAt?: string; priority?: string; status: 'open' | 'done'; completedAt?: string; completedBy?: string }

const PRIORITY_TONE: Record<string, string> = { urgent: 'danger', high: 'warning', normal: 'neutral', low: 'info' }

export function TasksPage() {
  const { orgId } = useOrg()
  const { me } = useMe()
  const { items, loading } = useRecords<T>('task')
  const { items: people } = useRecords('person')
  const [tabSel, setTab] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [f, setF] = useState({ title: '', detail: '', assigneePersonId: '', dueAt: '', priority: 'normal' })

  const myPerson = people.find((p) => p.data.userId === me?.user?.id || (me?.user?.email && p.data.email === me.user.email))
  const personName = useMemo(() => new Map(people.map((p) => [p.id, p.data.name])), [people])
  const isMine = (t: Rec<T>) => t.data.assigneeUserId === me?.user?.id || (!!myPerson && t.data.assigneePersonId === myPerson.id)
  const byDue = (a: Rec<T>, b: Rec<T>) => String(a.data.dueAt || '9').localeCompare(String(b.data.dueAt || '9'))
  const openTasks = items.filter((t) => t.data.status !== 'done').sort(byDue)
  const mine = openTasks.filter(isMine)
  const done = items.filter((t) => t.data.status === 'done').sort((a, b) => String(b.data.completedAt || '').localeCompare(String(a.data.completedAt || '')))
  const overdue = openTasks.filter((t) => t.data.dueAt && new Date(t.data.dueAt).getTime() < Date.now())
  // Default to "My tasks" when there are some, otherwise show everything that is open.
  const tab = tabSel ?? (loading || mine.length ? 'mine' : 'open')
  const rows = tab === 'mine' ? mine : tab === 'open' ? openTasks : done

  const complete = async (t: Rec<T>) => {
    await records.update('task', t.id, { status: 'done', completedAt: new Date().toISOString(), completedBy: me?.user?.name || '' })
    toast(`Done: ${t.data.title}`, 'success')
  }
  const reopen = async (t: Rec<T>) => {
    await records.update('task', t.id, { status: 'open', completedAt: null, completedBy: null })
    toast('Task reopened', 'info')
  }
  const add = async () => {
    if (!f.title.trim()) {
      toast('Give the task a title', 'warning')
      return
    }
    await records.create('task', { ...f, module: 'core', status: 'open', dueAt: f.dueAt ? new Date(f.dueAt + 'T17:00:00').toISOString() : null, assigneeUserId: f.assigneePersonId ? people.find((p) => p.id === f.assigneePersonId)?.data.userId || null : null })
    toast('Task added', 'success')
    setOpen(false)
    setF({ title: '', detail: '', assigneePersonId: '', dueAt: '', priority: 'normal' })
  }

  return (
    <Page
      title="Tasks"
      subtitle="Everything someone has to do for this client — from the modules and added by hand."
      actions={
        <Button variant="primary" icon={Plus} onClick={() => setOpen(true)}>
          New task
        </Button>
      }
    >
      <Grid cols={4}>
        <Stat label="My open tasks" value={mine.length} tone="primary" onClick={() => setTab('mine')} />
        <Stat label="All open" value={openTasks.length} onClick={() => setTab('open')} />
        <Stat label="Overdue" value={overdue.length} tone={overdue.length ? 'danger' : undefined} />
        <Stat label="Done" value={done.length} tone="success" onClick={() => setTab('done')} />
      </Grid>
      <Card padded={false}>
        <div style={{ padding: '4px 16px 0' }}>
          <Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { key: 'mine', label: 'My tasks', count: mine.length },
              { key: 'open', label: 'All open', count: openTasks.length },
              { key: 'done', label: 'Done', count: done.length },
            ]}
          />
        </div>
        <Table
          loading={loading}
          rows={rows}
          empty={tab === 'mine' ? 'Nothing assigned to you — nice.' : 'No tasks here.'}
          columns={[
            {
              key: 'title',
              label: 'Task',
              render: (t) => {
                const href = hrefFor(orgId, t.data.refType, t.data.refId)
                return (
                  <div style={{ minWidth: 260 }}>
                    <div className="cell-title">
                      {t.data.title}
                      {href && (
                        <Link to={href} onClick={(e) => e.stopPropagation()} style={{ marginLeft: 6 }} title="Open the related record">
                          <ExternalLink size={13} />
                        </Link>
                      )}
                    </div>
                    {t.data.detail && <div className="cell-sub">{t.data.detail}</div>}
                  </div>
                )
              },
            },
            { key: 'module', label: 'Area', render: (t) => <Badge size="sm">{humanize(t.data.module || 'core')}</Badge> },
            { key: 'assigneePersonId', label: 'Assigned to', render: (t) => (t.data.assigneePersonId ? <PersonChip name={personName.get(t.data.assigneePersonId) || '—'} /> : <span className="muted">—</span>), sort: (t) => personName.get(t.data.assigneePersonId || '') || '' },
            { key: 'priority', label: 'Priority', render: (t) => <Badge tone={PRIORITY_TONE[t.data.priority || 'normal']} size="sm">{humanize(t.data.priority || 'normal')}</Badge> },
            {
              key: 'dueAt',
              label: tab === 'done' ? 'Completed' : 'Due',
              render: (t) => (tab === 'done' ? <span className="muted small">{timeAgo(t.data.completedAt)}{t.data.completedBy ? ` · ${t.data.completedBy}` : ''}</span> : t.data.dueAt ? <Countdown deadline={t.data.dueAt} compact /> : <span className="muted">—</span>),
            },
            {
              key: 'actions',
              label: '',
              sort: false,
              align: 'right',
              render: (t) =>
                t.data.status === 'done' ? (
                  <Button size="sm" variant="ghost" icon={RotateCcw} onClick={() => reopen(t)}>
                    Reopen
                  </Button>
                ) : (
                  <Button size="sm" icon={CheckCircle2} onClick={() => complete(t)}>
                    Complete
                  </Button>
                ),
            },
          ]}
        />
      </Card>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="New task"
        icon={ListChecks}
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={add}>
              Add task
            </Button>
          </>
        }
      >
        <Field label="What needs doing?" required>
          <TextInput value={f.title} onChange={(v) => setF({ ...f, title: v })} autoFocus />
        </Field>
        <Field label="Details">
          <TextArea value={f.detail} onChange={(v) => setF({ ...f, detail: v })} rows={3} />
        </Field>
        <Field label="Assign to">
          <PersonSelect value={f.assigneePersonId} onChange={(v) => setF({ ...f, assigneePersonId: v })} />
        </Field>
        <FormRow>
          <Field label="Due date">
            <DateInput value={f.dueAt} onChange={(v) => setF({ ...f, dueAt: v })} />
          </Field>
          <Field label="Priority">
            <Select value={f.priority} onChange={(v) => setF({ ...f, priority: v })} options={['low', 'normal', 'high', 'urgent']} allowEmpty={false} />
          </Field>
        </FormRow>
      </Modal>
    </Page>
  )
}
