// training — privacy champions per department, the monthly digest (AI) and the workshops log.
import { AlertTriangle, CalendarPlus, Mail, Sparkles, UserCheck } from 'lucide-react'
import { useState } from 'react'
import { useAction, useRecords } from '../../api'
import type { Rec } from '../../shell/types'
import { AiCard, Badge, Button, Card, DateInput, Field, fmtDate, Grid, Modal, MultiSelect, Page, PersonChip, PersonSelect, Select, Stat, StatusPill, Table, TextArea, TextInput, timeAgo, toast } from '../../ui'
import { TrainingTabs, useTraining } from './shared'

export function ChampionsPage() {
  const t = useTraining()
  const { items: champs } = useRecords('training.champion')
  const { items: digests } = useRecords('training.digest')
  const { items: workshops } = useRecords('training.workshop')
  const appoint = useAction('training', 'appointChampion')
  const digest = useAction('training', 'digest')
  const sendDigest = useAction('training', 'sendDigest')
  const logWorkshop = useAction('training', 'logWorkshop')
  const [pick, setPick] = useState<{ dep: Rec<any>; personId: string } | null>(null)
  const [preview, setPreview] = useState<{ champ: Rec<any>; digest: Rec<any> | null; loading: boolean } | null>(null)
  const [wsOpen, setWsOpen] = useState(false)
  const [ws, setWs] = useState({ title: '', date: '', facilitatorPersonId: '', attendeeIds: [] as string[], notes: '', status: 'planned' })

  const tops = t.departments.filter((d) => !d.data.parentId).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const champFor = (depId: string) => champs.find((c) => c.data.departmentId === depId)
  const covered = tops.filter((d) => champFor(d.id)).length
  const name = (id?: string | null) => (id ? t.personById.get(id)?.data?.name || '—' : '—')
  const staffIn = (depId: string) => t.people.filter((p) => p.data.isEmployee && t.top(p.data.departmentId) === depId)
  const subTeams = (depId: string) => t.departments.filter((d) => d.data.parentId === depId).map((d) => d.data.name)

  const runDigest = async (champ: Rec<any>) => {
    setPreview({ champ, digest: null, loading: true })
    const d = await digest({ championId: champ.id }).catch(() => null)
    setPreview(d ? { champ, digest: d, loading: false } : null)
  }

  return (
    <Page title="Training & awareness" subtitle="Each department has a privacy champion — a colleague who nudges the team. Once a month they get a short digest of what is due in their area. Workshops are logged here with who attended.">
      <TrainingTabs active="champions" />
      <Grid cols={3}>
        <Stat label="Departments with a champion" value={`${covered} of ${tops.length}`} tone={covered === tops.length ? 'success' : 'warning'} />
        <Stat label="Digests sent" value={digests.filter((d) => d.data.status === 'sent').length} />
        <Stat label="Workshops held" value={workshops.filter((w) => w.data.status === 'held').length} hint={`${workshops.filter((w) => w.data.status === 'planned').length} planned`} />
      </Grid>

      <Card title="Champions by department" icon={UserCheck} padded={false}>
        <Table
          rows={tops}
          columns={[
            { key: 'name', label: 'Department', render: (d) => <div><div className="cell-title">{d.data.name}</div>{subTeams(d.id).length > 0 && <div className="cell-sub">Covers {subTeams(d.id).join(', ')}</div>}</div> },
            {
              key: 'champion',
              label: 'Champion',
              render: (d) => {
                const c = champFor(d.id)
                return c ? <PersonChip name={name(c.data.personId)} sub={t.personById.get(c.data.personId)?.data?.title} /> : <Badge tone="warning" icon={AlertTriangle}>No champion yet</Badge>
              },
              sort: (d) => name(champFor(d.id)?.data?.personId),
            },
            { key: 'since', label: 'Since', render: (d) => (champFor(d.id) ? <span className="small muted">{fmtDate(champFor(d.id)!.data.since)}</span> : '') },
            { key: 'staff', label: 'People', align: 'right', render: (d) => staffIn(d.id).length },
            {
              key: 'act',
              label: '',
              sort: false,
              align: 'right',
              render: (d) => {
                const c = champFor(d.id)
                return (
                  <span className="row" style={{ justifyContent: 'flex-end' }}>
                    {c && (
                      <Button size="sm" variant="secondary" icon={Sparkles} onClick={() => runDigest(c)}>
                        Preview digest
                      </Button>
                    )}
                    <Button size="sm" variant={c ? 'ghost' : 'primary'} onClick={() => setPick({ dep: d, personId: c?.data?.personId || '' })}>
                      {c ? 'Change' : 'Appoint'}
                    </Button>
                  </span>
                )
              },
            },
          ]}
        />
      </Card>

      {preview && (
        <AiCard
          title={`Monthly digest for ${name(preview.champ.data.personId)}`}
          body={preview.digest?.data?.body}
          loading={preview.loading}
          confidence={0.86}
          reason="Built from this department's training, policy acceptance, register entries, open screenings and tasks."
          acceptLabel="Send to the champion"
          onAccept={async () => {
            await sendDigest({ id: preview.digest!.id })
            toast(`Digest emailed to ${name(preview.champ.data.personId)}`, 'success')
            setPreview(null)
          }}
          onDismiss={() => setPreview(null)}
          onRegenerate={() => runDigest(preview.champ)}
        />
      )}

      <Card title="Digests sent" icon={Mail} padded={false}>
        <Table
          rows={[...digests].filter((d) => d.data.status === 'sent').sort((a, b) => String(b.data.sentAt).localeCompare(String(a.data.sentAt)))}
          dense
          empty="No digest sent yet — preview one above."
          columns={[
            { key: 'month', label: 'Month', render: (d) => <span className="small strong">{d.data.month}</span> },
            { key: 'personId', label: 'Champion', render: (d) => <span className="small">{name(d.data.personId)}</span> },
            { key: 'departmentId', label: 'Department', render: (d) => <span className="small">{t.depById.get(d.data.departmentId)?.data?.name || '—'}</span> },
            { key: 'sentAt', label: 'Sent', render: (d) => <span className="small muted">{timeAgo(d.data.sentAt)}</span> },
          ]}
        />
      </Card>

      <Card
        title="Workshops"
        icon={CalendarPlus}
        subtitle="Awareness sessions and design clinics, with attendance — useful evidence for auditors."
        actions={
          <Button size="sm" variant="primary" icon={CalendarPlus} onClick={() => setWsOpen(true)}>
            Log a workshop
          </Button>
        }
        padded={false}
      >
        <Table
          rows={[...workshops].sort((a, b) => String(b.data.scheduledFor).localeCompare(String(a.data.scheduledFor)))}
          empty="No workshops logged yet."
          columns={[
            { key: 'title', label: 'Workshop', render: (w) => <div style={{ minWidth: 240 }}><div className="cell-title">{w.data.title}</div>{w.data.notes && <div className="cell-sub">{w.data.notes}</div>}</div> },
            { key: 'scheduledFor', label: 'Date', render: (w) => <span className="small nowrap">{fmtDate(w.data.scheduledFor)}</span> },
            { key: 'facilitatorPersonId', label: 'Run by', render: (w) => <span className="small">{name(w.data.facilitatorPersonId)}</span> },
            { key: 'attendeeIds', label: 'People', render: (w) => <span className="small" title={(w.data.attendeeIds || []).map((id: string) => name(id)).join(', ')}>{(w.data.attendeeIds || []).length} people</span> },
            { key: 'status', label: 'Status', render: (w) => <StatusPill status={w.data.status === 'held' ? 'closed' : 'planned'} label={w.data.status === 'held' ? 'Held' : 'Planned'} tone={w.data.status === 'held' ? 'success' : 'info'} size="sm" /> },
          ]}
        />
      </Card>

      <Modal
        open={!!pick}
        onClose={() => setPick(null)}
        title={`Privacy champion for ${pick?.dep?.data?.name || ''}`}
        subtitle="Pick someone respected in the team. They get a welcome email and a monthly digest."
        footer={
          <>
            <Button variant="ghost" onClick={() => setPick(null)}>
              Cancel
            </Button>
            <Button variant="primary" disabled={!pick?.personId} onClick={async () => { await appoint({ departmentId: pick!.dep.id, personId: pick!.personId }); toast(`${name(pick!.personId)} is now the champion for ${pick!.dep.data.name}`, 'success'); setPick(null) }}>
              Appoint
            </Button>
          </>
        }
      >
        {pick && (
          <Field label="Champion" hint="People in this department and its teams.">
            <Select value={pick.personId} onChange={(v) => setPick({ ...pick, personId: v })} options={staffIn(pick.dep.id).map((p) => ({ value: p.id, label: `${p.data.name} — ${p.data.title || ''}` }))} placeholder="Choose a person…" />
          </Field>
        )}
      </Modal>

      <Modal
        open={wsOpen}
        onClose={() => setWsOpen(false)}
        title="Log a workshop"
        footer={
          <>
            <Button variant="ghost" onClick={() => setWsOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={async () => { await logWorkshop(ws); toast('Workshop logged', 'success'); setWsOpen(false); setWs({ title: '', date: '', facilitatorPersonId: '', attendeeIds: [], notes: '', status: 'planned' }) }}>
              Save
            </Button>
          </>
        }
      >
        <div className="stack">
          <Field label="Title" required>
            <TextInput value={ws.title} onChange={(v) => setWs({ ...ws, title: v })} placeholder="e.g. Handling privacy requests — Support team" autoFocus />
          </Field>
          <div className="form-row" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Field label="Date">
              <DateInput value={ws.date} onChange={(v) => setWs({ ...ws, date: v })} />
            </Field>
            <Field label="Run by">
              <PersonSelect value={ws.facilitatorPersonId} onChange={(v) => setWs({ ...ws, facilitatorPersonId: v })} employeesOnly />
            </Field>
          </div>
          <Field label="Status">
            <Select value={ws.status} onChange={(v) => setWs({ ...ws, status: v || 'planned' })} allowEmpty={false} options={[{ value: 'planned', label: 'Planned' }, { value: 'held', label: 'Held' }]} />
          </Field>
          <Field label={ws.status === 'held' ? 'Who attended' : 'Who is invited'}>
            <MultiSelect value={ws.attendeeIds} onChange={(v) => setWs({ ...ws, attendeeIds: v })} options={t.people.filter((p) => p.data.isEmployee).map((p) => ({ value: p.id, label: p.data.name }))} />
          </Field>
          <Field label="Notes">
            <TextArea value={ws.notes} onChange={(v) => setWs({ ...ws, notes: v })} rows={3} />
          </Field>
        </div>
      </Modal>
    </Page>
  )
}
