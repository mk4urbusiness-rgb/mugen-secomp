// training — assignments by department/role, completion per department, reminders and escalations.
import { BellRing, GraduationCap, Megaphone, UserPlus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useAction, useOrgPath, useRecords } from '../../api'
import { BarChart, Button, Callout, Card, ConfirmButton, Countdown, Field, fmtDate, Grid, Modal, MultiSelect, NumberInput, Page, PersonChip, RadioCards, Ring, Select, Stat, StatusPill, Table, Tabs, TextInput, timeAgo, toast } from '../../ui'
import { AUDIENCE_LABEL, daysOverdue, effStatus, GRACE_DAYS, STATUS_LABEL, TARGET } from './rules'
import { TrainingTabs, useTraining } from './shared'

const pctTone = (pct: number) => (pct >= TARGET ? 'success' : pct >= 60 ? 'warning' : 'danger')

export function AssignmentsPage() {
  const t = useTraining()
  const { items: rules } = useRecords('training.rule')
  const remind = useAction('training', 'remind')
  const escalate = useAction('training', 'escalate')
  const p = useOrgPath()
  const [tab, setTab] = useState('open')
  const [open, setOpen] = useState(false)
  const [dept, setDept] = useState('')
  const now = Date.now()

  const tops = t.departments.filter((d) => !d.data.parentId).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const byDept = useMemo(() => {
    const rows = tops.map((d) => {
      const list = t.assignments.filter((a) => t.top(a.data.departmentId) === d.id)
      const done = list.filter((a) => a.data.status === 'completed').length
      return { id: d.id, label: d.data.name, total: list.length, done, pct: list.length ? Math.round((done / list.length) * 100) : 0 }
    })
    const none = t.assignments.filter((a) => !a.data.departmentId)
    if (none.length) {
      const done = none.filter((a) => a.data.status === 'completed').length
      rows.push({ id: '', label: 'No department (leadership)', total: none.length, done, pct: Math.round((done / none.length) * 100) })
    }
    return rows.filter((r) => r.total > 0)
  }, [t.assignments, tops])

  const done = t.assignments.filter((a) => a.data.status === 'completed').length
  const pct = t.assignments.length ? Math.round((done / t.assignments.length) * 100) : 0
  const overdue = t.assignments.filter((a) => effStatus(a.data, now) === 'overdue')
  const escalatable = overdue.filter((a) => daysOverdue(a.data, now) >= GRACE_DAYS && (!a.data.escalatedAt || now - new Date(a.data.escalatedAt).getTime() > 7 * 86400000))
  const openList = t.assignments.filter((a) => a.data.status !== 'completed')
  const filtered = (tab === 'overdue' ? overdue : tab === 'open' ? openList : tab === 'done' ? t.assignments.filter((a) => a.data.status === 'completed') : t.assignments).filter((a) => !dept || t.top(a.data.departmentId) === dept || (dept === '__none' && !a.data.departmentId))
  const rows = [...filtered].sort((a, b) => String(a.data.dueAt).localeCompare(String(b.data.dueAt)))
  const name = (id: string) => t.personById.get(id)?.data?.name || '—'
  const moduleTitle = (ref: string) => t.modules.find((m) => m.ref === ref)?.title || ref

  return (
    <Page
      title="Training & awareness"
      subtitle="Who has to do which module, by when. Assignments follow rules by department or job title, reminders go by email, and anything more than a week overdue goes to the person's manager."
      actions={
        <Button variant="primary" icon={UserPlus} onClick={() => setOpen(true)}>
          Assign training
        </Button>
      }
    >
      <TrainingTabs active="assignments" />
      <div className="grid" style={{ gridTemplateColumns: 'minmax(220px, 0.8fr) minmax(0, 2fr)', gap: 16, alignItems: 'stretch' }}>
        <Card title="Overall completion">
          <div className="stack" style={{ alignItems: 'center', textAlign: 'center' }}>
            <Ring value={pct} size={120} stroke={12} tone={pctTone(pct)} label={`${pct}%`} />
            <div className="small muted">
              {done} of {t.assignments.length} assignments · target {TARGET}%
            </div>
            <div className="row-wrap" style={{ justifyContent: 'center' }}>
              <ConfirmButton variant="secondary" icon={BellRing} confirmVariant="primary" disabled={!openList.length} title="Send reminders" confirm={`Email ${new Set(openList.map((a) => a.data.personId)).size} people a reminder listing their open training?`} confirmLabel="Send reminders" onConfirm={async () => { const r = await remind({}); toast(`Reminders sent to ${r.people} people`, 'success') }}>
                Remind {new Set(openList.map((a) => a.data.personId)).size} people
              </ConfirmButton>
              <ConfirmButton variant="secondary" icon={Megaphone} confirmVariant="primary" disabled={!escalatable.length} title="Escalate to managers" confirm={`${escalatable.length} assignments are more than ${GRACE_DAYS} days overdue. Email each person's manager?`} confirmLabel="Escalate" onConfirm={async () => { const r = await escalate({}); toast(`Escalated ${r.assignments} assignments to ${r.managers} managers`, 'success') }}>
                Escalate {escalatable.length}
              </ConfirmButton>
            </div>
          </div>
        </Card>
        <Card title="Completion by department" subtitle={`Teams count under their top-level department. Green is at the ${TARGET}% target.`}>
          <BarChart horizontal unit="%" max={100} data={byDept.map((r) => ({ label: r.label, value: r.pct, tone: pctTone(r.pct), hint: `${r.done} of ${r.total}` }))} onBarClick={(d) => setDept(byDept.find((r) => r.label === d.label)?.id || '__none')} />
        </Card>
      </div>
      <Grid cols={3}>
        <Stat label="Overdue" value={overdue.length} tone={overdue.length ? 'danger' : 'success'} onClick={() => setTab('overdue')} />
        <Stat label="Escalated to managers" value={t.assignments.filter((a) => a.data.escalatedAt && a.data.status !== 'completed').length} tone="warning" hint={`After ${GRACE_DAYS} days overdue`} />
        <Stat label="Certificates issued" value={t.assignments.filter((a) => a.data.certificateId).length} tone="success" />
      </Grid>

      <Card padded={false}>
        <div className="row-between" style={{ padding: '4px 16px 0', flexWrap: 'wrap' }}>
          <Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { key: 'open', label: 'Still to do', count: openList.length },
              { key: 'overdue', label: 'Overdue', count: overdue.length },
              { key: 'done', label: 'Completed', count: done },
              { key: 'all', label: 'All', count: t.assignments.length },
            ]}
          />
          <div style={{ minWidth: 220 }}>
            <Select value={dept} onChange={setDept} placeholder="All departments" options={[...tops.map((d) => ({ value: d.id, label: d.data.name })), { value: '__none', label: 'No department' }]} />
          </div>
        </div>
        <Table
          loading={t.loading}
          rows={rows}
          maxHeight={560}
          empty="Nothing here."
          columns={[
            { key: 'personId', label: 'Person', render: (a) => <PersonChip name={name(a.data.personId)} sub={t.depById.get(a.data.departmentId)?.data?.name || t.personById.get(a.data.personId)?.data?.title} />, sort: (a) => name(a.data.personId) },
            { key: 'moduleRef', label: 'Module', render: (a) => <span className="small">{a.data.moduleTitle || moduleTitle(a.data.moduleRef)}</span>, sort: (a) => a.data.moduleTitle || '' },
            {
              key: 'status',
              label: 'Status',
              render: (a) => {
                const st = effStatus(a.data, now)
                return <StatusPill status={st} label={STATUS_LABEL[st]} tone={st === 'completed' ? 'success' : st === 'overdue' ? 'danger' : 'info'} size="sm" />
              },
              sort: (a) => effStatus(a.data, now),
            },
            { key: 'dueAt', label: 'Due', render: (a) => (a.data.status === 'completed' ? <span className="small muted">Done {fmtDate(a.data.completedAt)} · {a.data.score}%</span> : <Countdown deadline={a.data.dueAt} compact />), sort: (a) => a.data.dueAt },
            { key: 'remindersSent', label: 'Reminders', render: (a) => (a.data.status === 'completed' ? '' : <span className="small">{a.data.remindersSent || 0}{a.data.lastReminderAt ? <span className="muted"> · {timeAgo(a.data.lastReminderAt)}</span> : ''}</span>) },
            { key: 'escalatedTo', label: 'Escalated to', render: (a) => (a.data.escalatedTo && a.data.status !== 'completed' ? <span className="small">{name(a.data.escalatedTo)} <span className="muted">· {timeAgo(a.data.escalatedAt)}</span></span> : <span className="muted">—</span>) },
          ]}
        />
      </Card>

      <Card title="Assignment rules" icon={GraduationCap} subtitle="New starters who match a rule get the module automatically." padded={false}>
        <Table
          rows={[...rules].sort((a, b) => b.createdAt.localeCompare(a.createdAt))}
          dense
          empty="No rules yet — use “Assign training”."
          columns={[
            { key: 'moduleRef', label: 'Module', render: (r) => <span className="small strong">{r.data.moduleTitle || moduleTitle(r.data.moduleRef)}</span> },
            { key: 'scope', label: 'Who', render: (r) => <span className="small">{r.data.scope === 'departments' ? (r.data.departmentIds || []).map((id: string) => t.depById.get(id)?.data?.name || id).join(', ') : r.data.scope === 'titles' ? `Job titles containing “${r.data.titleKeywords}”` : 'Everyone'}</span> },
            { key: 'assignedCount', label: 'People', align: 'right', render: (r) => r.data.assignedCount ?? '—' },
            { key: 'dueDays', label: 'Time to complete', render: (r) => `${r.data.dueDays} days` },
            { key: 'createdAt', label: 'Created', render: (r) => <span className="small muted">{fmtDate(r.createdAt)} · {r.data.createdBy}</span> },
          ]}
        />
      </Card>
      <AssignModal open={open} onClose={() => setOpen(false)} />
      {!t.loading && !t.assignments.length && <Callout tone="info">No training assigned yet. Start with “Privacy basics for everyone”.</Callout>}
    </Page>
  )
}

export function AssignModal({ open, onClose, initialRef }: { open: boolean; onClose: () => void; initialRef?: string }) {
  const t = useTraining()
  const assign = useAction('training', 'assign')
  const [f, setF] = useState({ moduleRef: initialRef || '', scope: 'all', departmentIds: [] as string[], titleKeywords: '', dueDays: 30 as number | null })
  const ref = f.moduleRef || initialRef || ''
  const live = t.modules.filter((m) => m.status === 'approved')
  const m = live.find((x) => x.ref === ref)
  const wanted = new Set<string>()
  for (const id of f.departmentIds) {
    wanted.add(id)
    for (const d of t.departments) if (d.data.parentId === id) wanted.add(d.id)
  }
  const kws = f.titleKeywords.toLowerCase().split(/[,;]+/).map((s) => s.trim()).filter(Boolean)
  const staff = t.people.filter((p) => p.data.isEmployee)
  const matched = staff.filter((p) => (f.scope === 'departments' ? wanted.has(p.data.departmentId) : f.scope === 'titles' ? kws.some((k) => String(p.data.title || '').toLowerCase().includes(k)) : true))
  const already = new Set(t.assignments.filter((a) => a.data.moduleRef === ref).map((a) => a.data.personId))
  const fresh = matched.filter((p) => !already.has(p.id))

  const submit = async () => {
    if (!ref) return toast('Choose a module', 'warning')
    const r = await assign({ ...f, moduleRef: ref })
    toast(`Assigned to ${r.created} ${r.created === 1 ? 'person' : 'people'}${r.skipped ? ` (${r.skipped} already had it)` : ''} — they got an email`, 'success')
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      width={640}
      icon={UserPlus}
      title="Assign training"
      subtitle="Pick a module and who should take it. Each person gets an email with a link to the employee portal."
      footer={
        <>
          <span className="small muted grow">{ref ? `${fresh.length} ${fresh.length === 1 ? 'person' : 'people'} will get it${matched.length - fresh.length ? ` · ${matched.length - fresh.length} already have it` : ''}` : ''}</span>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={submit} disabled={!ref || !fresh.length}>
            Assign
          </Button>
        </>
      }
    >
      <div className="stack">
        <Field label="Module">
          <Select value={ref} onChange={(v) => setF({ ...f, moduleRef: v })} options={live.map((x) => ({ value: x.ref, label: `${x.title}${x.origin === 'ai' ? ' (AI, approved)' : ''}` }))} placeholder="Choose a module…" />
        </Field>
        {m && <div className="tiny muted">Suggested for: {m.audience.map((a) => AUDIENCE_LABEL[a] || a).join(', ')} · {m.minutes} min</div>}
        <Field label="Who">
          <RadioCards
            value={f.scope}
            onChange={(v) => setF({ ...f, scope: v })}
            cols={3}
            options={[
              { value: 'all', label: 'Everyone', hint: `${staff.length} employees` },
              { value: 'departments', label: 'Departments', hint: 'Includes their teams' },
              { value: 'titles', label: 'Job titles', hint: 'e.g. engineer, manager' },
            ]}
          />
        </Field>
        {f.scope === 'departments' && (
          <Field label="Departments">
            <MultiSelect value={f.departmentIds} onChange={(v) => setF({ ...f, departmentIds: v })} options={t.departments.filter((d) => !d.data.parentId).map((d) => ({ value: d.id, label: d.data.name }))} />
          </Field>
        )}
        {f.scope === 'titles' && (
          <Field label="Job title contains" hint="Separate several words with commas.">
            <TextInput value={f.titleKeywords} onChange={(v) => setF({ ...f, titleKeywords: v })} placeholder="engineer, analyst" />
          </Field>
        )}
        <Field label="Days to complete">
          <NumberInput value={f.dueDays} onChange={(v) => setF({ ...f, dueDays: v })} min={1} max={180} suffix="days" />
        </Field>
      </div>
    </Modal>
  )
}
