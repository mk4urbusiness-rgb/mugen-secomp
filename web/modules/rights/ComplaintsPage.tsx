// UK complaints (rights/complaints): the DUAA complaints duty — acknowledge within 30 days.
import { CheckCircle2, MessageSquareWarning, Plus, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { runAction, useRecords } from '../../api'
import { Badge, Button, Callout, Card, Countdown, DateInput, Field, FormRow, Grid, Modal, Page, Stat, StatusPill, Table, TextArea, TextInput, Timeline, fmtDate, toast } from '../../ui'
import { RightsTabs } from './shared'

export function ComplaintsPage() {
  const { items, loading } = useRecords('rights.complaint')
  const [logOpen, setLogOpen] = useState(false)
  const [resolve, setResolve] = useState<any>(null)
  const [open, setOpen] = useState<any>(null)
  const now = Date.now()
  const toAck = items.filter((c) => !c.data.acknowledgedAt)
  const late = toAck.filter((c) => new Date(c.data.dueAckAt).getTime() < now)
  const onTime = items.filter((c) => c.data.acknowledgedAt && new Date(c.data.acknowledgedAt).getTime() <= new Date(c.data.dueAckAt).getTime()).length
  const acked = items.filter((c) => c.data.acknowledgedAt).length
  return (
    <Page
      title="UK complaints"
      subtitle="Since 19 June 2026 UK law requires an easy way to complain about how personal data is handled, and an acknowledgement within 30 days. Complaints run next to privacy requests."
      actions={
        <Button variant="primary" icon={Plus} onClick={() => setLogOpen(true)}>
          Log a complaint
        </Button>
      }
    >
      <RightsTabs active="complaints" />
      <Grid cols={4}>
        <Stat label="Complaints" value={items.length} icon={MessageSquareWarning} />
        <Stat label="To acknowledge" value={toAck.length} tone={toAck.length ? 'warning' : 'success'} />
        <Stat label="Acknowledgement overdue" value={late.length} icon={TriangleAlert} tone={late.length ? 'danger' : 'success'} />
        <Stat label="Acknowledged on time" value={acked ? `${Math.round((onTime / acked) * 100)}%` : '—'} icon={CheckCircle2} />
      </Grid>
      <Callout tone="info" title="How it works">
        People can complain through the privacy portal (UK residents see a "Make a complaint" option) or by email. Acknowledge each one within 30 days, then tell them the outcome. They can also go to the Information Commission.
      </Callout>
      <Card padded={false}>
        <Table
          loading={loading}
          rows={items}
          onRowClick={(c: any) => setOpen(c)}
          empty="No complaints yet."
          columns={[
            { key: 'ref', label: 'Ref', width: 120, render: (c: any) => <span className="mono small">{c.data.ref}</span> },
            {
              key: 'name',
              label: 'From',
              render: (c: any) => (
                <div>
                  <div>{c.data.name}</div>
                  <div className="muted tiny">{c.data.email}</div>
                </div>
              ),
            },
            { key: 'summary', label: 'Complaint', render: (c: any) => <span className="small">{String(c.data.summary || '').slice(0, 110)}{String(c.data.summary || '').length > 110 ? '…' : ''}</span> },
            { key: 'receivedAt', label: 'Received', render: (c: any) => fmtDate(c.data.receivedAt) },
            {
              key: 'dueAckAt',
              label: 'Acknowledge by',
              render: (c: any) => (c.data.acknowledgedAt ? <Countdown deadline={c.data.dueAckAt} doneAt={c.data.acknowledgedAt} compact /> : <Countdown deadline={c.data.dueAckAt} startedAt={c.data.receivedAt} compact />),
            },
            { key: 'status', label: 'Status', render: (c: any) => <StatusPill status={c.data.status} tone={c.data.status === 'received' ? 'warning' : c.data.status === 'acknowledged' ? 'info' : 'success'} /> },
            {
              key: 'act',
              label: '',
              sort: false,
              render: (c: any) => (
                <div className="row" style={{ justifyContent: 'flex-end' }} onClick={(e) => e.stopPropagation()}>
                  {!c.data.acknowledgedAt && (
                    <Button size="sm" variant="primary" onClick={async () => { await runAction('rights', 'acknowledgeComplaint', { id: c.id }); toast('Acknowledgement sent') }}>
                      Acknowledge
                    </Button>
                  )}
                  {c.data.status !== 'resolved' && (
                    <Button size="sm" onClick={() => setResolve(c)}>
                      Resolve
                    </Button>
                  )}
                </div>
              ),
            },
          ]}
        />
      </Card>
      <LogComplaintModal open={logOpen} onClose={() => setLogOpen(false)} />
      <ResolveModal c={resolve} onClose={() => setResolve(null)} />
      <Modal open={!!open} onClose={() => setOpen(null)} title={open ? `${open.data.ref} · ${open.data.name}` : ''} subtitle={open ? `Received ${fmtDate(open.data.receivedAt)} by ${open.data.channel}` : ''}>
        {open && (
          <div className="stack">
            <div>{open.data.summary}</div>
            {open.data.outcome && <Callout tone="success" title="Outcome">{open.data.outcome}</Callout>}
            <Timeline items={[...(open.data.history || [])].reverse().map((h: any) => ({ title: h.text, at: h.at, actor: h.by, tone: h.tone || undefined }))} />
            <div>
              <Badge tone="primary">UK GDPR · DPA 2018 s.164A</Badge>
            </div>
          </div>
        )}
      </Modal>
    </Page>
  )
}

function LogComplaintModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [f, setF] = useState<any>({ receivedAt: new Date().toISOString().slice(0, 10) })
  const set = (k: string) => (v: any) => setF((s: any) => ({ ...s, [k]: v }))
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Log a complaint"
      subtitle="The 30-day acknowledgement clock starts on the day it was received."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!f.name} onClick={async () => { const c = await runAction('rights', 'logComplaint', { ...f, receivedAt: f.receivedAt ? new Date(f.receivedAt + 'T10:00:00').toISOString() : undefined }); toast(`Complaint ${c.data.ref} logged`); setF({ receivedAt: new Date().toISOString().slice(0, 10) }); onClose() }}>
            Log complaint
          </Button>
        </>
      }
    >
      <div className="stack">
        <FormRow cols={2}>
          <Field label="Name" required>
            <TextInput value={f.name} onChange={set('name')} />
          </Field>
          <Field label="Email">
            <TextInput value={f.email} onChange={set('email')} />
          </Field>
        </FormRow>
        <Field label="Received on">
          <DateInput value={f.receivedAt} onChange={set('receivedAt')} />
        </Field>
        <Field label="What is the complaint about?">
          <TextArea value={f.summary} onChange={set('summary')} rows={4} />
        </Field>
      </div>
    </Modal>
  )
}

function ResolveModal({ c, onClose }: { c: any; onClose: () => void }) {
  const [outcome, setOutcome] = useState('')
  return (
    <Modal
      open={!!c}
      onClose={onClose}
      title="Resolve the complaint"
      subtitle="Describe what you found and what you did. Write it so you can send it to the person."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!outcome.trim()} onClick={async () => { await runAction('rights', 'resolveComplaint', { id: c.id, outcome }); toast('Complaint resolved'); setOutcome(''); onClose() }}>
            Resolve
          </Button>
        </>
      }
    >
      <Field label="Outcome">
        <TextArea value={outcome} onChange={setOutcome} rows={4} placeholder="e.g. The symptom notes were missed because they sit in a separate table. We sent the full copy on 22 Oct and fixed the export." />
      </Field>
    </Modal>
  )
}
