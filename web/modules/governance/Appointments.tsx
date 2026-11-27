// Appointments — what the law requires and why (DPO, EU/UK representative, India DPO for an SDF, grievance officer,
// published DPDP contact), who holds each role, and the DPO conflict-of-interest check (GDPR Art. 38(6)).
import { AlertTriangle, BadgeCheck, CheckCircle2, Mail, Phone, ShieldCheck, UserCheck, UserPlus, UserX } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useAction, useOrgPath, useRecords } from '../../api'
import { Badge, Button, Callout, Card, Checkbox, ConfirmButton, DateInput, EmptyState, Field, FormRow, fmtDate, Grid, LoadingBlock, Modal, Page, PersonChip, PersonSelect, Stat, Tag, TextArea, TextInput, toast, usePeopleMap } from '../../ui'
import { APPT_ORDER, CONFLICT_CHECKS } from './shared'

const REQ_BADGE: Record<string, { label: string; tone: any }> = {
  yes: { label: 'Required by law', tone: 'danger' },
  recommended: { label: 'Recommended', tone: 'info' },
  no: { label: 'Not required', tone: 'neutral' },
}

export function AppointmentsPage() {
  const { items, loading } = useRecords('governance.appointment')
  const p = useOrgPath()
  const [edit, setEdit] = useState<any>(null)
  const recs = APPT_ORDER.map((k) => items.find((a) => a.data.kind === k)).filter(Boolean) as any[]
  const required = recs.filter((a) => a.data.required === 'yes')
  const missing = required.filter((a) => a.data.status !== 'appointed')
  const main = recs.filter((a) => a.data.required !== 'no' || a.data.status === 'appointed')
  const notNeeded = recs.filter((a) => a.data.required === 'no' && a.data.status !== 'appointed')

  return (
    <Page title="Appointments" subtitle="Which privacy roles the law requires, why, and who holds each one. Saved contacts flow into your privacy notices and replies to requests.">
      {loading && !items.length ? (
        <LoadingBlock />
      ) : !items.length ? (
        <EmptyState icon={UserCheck} title="Nothing worked out yet" text="Answer the applicability questions first — the rules use them to decide which appointments you need." action={<Button variant="primary" to={p('applicability')}>Go to the questions</Button>} />
      ) : (
        <>
          <Grid cols={3} gap={12}>
            <Stat label="Required by law" value={required.length} hint={required.map((a) => a.data.title).join(', ') || 'None'} icon={ShieldCheck} />
            <Stat label="Recorded" value={required.length - missing.length} hint="Required roles with a person" icon={BadgeCheck} tone="success" />
            <Stat label="Missing" value={missing.length} hint={missing.length ? missing.map((a) => a.data.title).join(', ') : 'Nothing missing'} icon={UserX} tone={missing.length ? 'danger' : 'success'} />
          </Grid>
          {missing.length > 0 && (
            <Callout tone="danger" title={`${missing.length} required appointment${missing.length === 1 ? ' is' : 's are'} missing`} icon={AlertTriangle}>
              {missing.map((a) => a.data.title).join(', ')}. Until {missing.length === 1 ? 'it is' : 'they are'} recorded, the Phase 1 checklist stays open — and a regulator can act on this alone.
            </Callout>
          )}
          <Grid cols={2} gap={16}>
            {main.map((a) => (
              <ApptCard key={a.id} a={a} onEdit={() => setEdit(a)} />
            ))}
          </Grid>
          {notNeeded.length > 0 && (
            <Card title="Not required for you" subtitle="Worked out from your applicability answers — this changes if the answers change" compact>
              <div className="stack-sm">
                {notNeeded.map((a) => (
                  <div key={a.id} className="row-between small" style={{ padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
                    <span>
                      <strong>{a.data.title}</strong> <span className="muted">— {a.data.why}</span>
                    </span>
                    <span className="row" style={{ gap: 6, flex: 'none' }}>
                      {(a.data.basis || []).slice(0, 1).map((b: string) => (
                        <Tag key={b}>{b}</Tag>
                      ))}
                      <Button size="sm" variant="ghost" onClick={() => setEdit(a)}>
                        Appoint anyway
                      </Button>
                    </span>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </>
      )}
      <AppointModal a={edit} onClose={() => setEdit(null)} />
    </Page>
  )
}

function ApptCard({ a, onEdit }: { a: any; onEdit: () => void }) {
  const d = a.data
  const remove = useAction('governance', 'removeAppointment')
  const req = REQ_BADGE[d.required] || REQ_BADGE.no
  const appointed = d.status === 'appointed'
  return (
    <Card
      title={d.title}
      icon={appointed ? UserCheck : UserX}
      tone={appointed ? 'success' : d.required === 'yes' ? 'danger' : undefined}
      actions={<Badge tone={req.tone}>{req.label}</Badge>}
      footer={
        <div className="row-between" style={{ width: '100%' }}>
          <div className="row-wrap" style={{ gap: 4 }}>
            {(d.basis || []).map((b: string) => (
              <Tag key={b}>{b}</Tag>
            ))}
          </div>
          <div className="row" style={{ gap: 6 }}>
            {appointed && (
              <ConfirmButton size="sm" variant="ghost" confirm={`End ${d.name}'s appointment as ${d.title}?`} confirmLabel="End appointment" onConfirm={async () => {
                await remove({ kind: d.kind })
                toast('Appointment ended')
              }}>
                End
              </ConfirmButton>
            )}
            <Button size="sm" variant={appointed ? 'secondary' : 'primary'} icon={UserPlus} onClick={onEdit}>
              {appointed ? 'Change' : 'Appoint'}
            </Button>
          </div>
        </div>
      }
    >
      <div className="stack">
        <div className="small" style={{ color: 'var(--text-2)' }}>
          <strong>Why: </strong>
          {d.why}
        </div>
        {appointed ? (
          <div style={{ background: 'var(--surface-2)', border: '1px solid var(--border)', borderRadius: 8, padding: '10px 12px' }}>
            <PersonChip name={d.company ? `${d.name} · ${d.company}` : d.name} sub={d.reportingLine || undefined} size={30} />
            <div className="row-wrap small muted" style={{ marginTop: 8, gap: 14 }}>
              {d.email && (
                <span className="row" style={{ gap: 4 }}>
                  <Mail size={13} /> {d.email}
                </span>
              )}
              {d.phone && (
                <span className="row" style={{ gap: 4 }}>
                  <Phone size={13} /> {d.phone}
                </span>
              )}
              {d.startDate && <span>Since {fmtDate(d.startDate)}</span>}
            </div>
          </div>
        ) : (
          <div className="row" style={{ gap: 8 }}>
            <Badge tone={d.required === 'yes' ? 'danger' : 'neutral'} icon={UserX}>
              Not yet appointed
            </Badge>
          </div>
        )}
        {d.candidate && (
          <div className="small" style={{ background: 'var(--warning-bg)', border: '1px solid var(--warning-border)', borderRadius: 8, padding: '8px 10px' }}>
            {d.candidate}
          </div>
        )}
        {d.notes && <div className="small muted">{d.notes}</div>}
        {d.kind === 'dpo' && appointed && <ConflictCheck a={a} />}
      </div>
    </Card>
  )
}

function ConflictCheck({ a }: { a: any }) {
  const save = useAction('governance', 'saveConflictCheck')
  const [open, setOpen] = useState(false)
  const [checks, setChecks] = useState<Record<string, boolean>>(a.data.conflictCheck || {})
  const [notes, setNotes] = useState(a.data.conflictNotes || '')
  useEffect(() => {
    setChecks(a.data.conflictCheck || {})
    setNotes(a.data.conflictNotes || '')
  }, [a.id, a.updatedAt])
  const n = CONFLICT_CHECKS.filter((c) => a.data.conflictCheck?.[c.key]).length
  return (
    <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
      <div className="row-between">
        <span className="small strong">Conflict-of-interest check (GDPR Art. 38(6))</span>
        <span className="row" style={{ gap: 6 }}>
          <Badge tone={n === CONFLICT_CHECKS.length ? 'success' : 'warning'} icon={n === CONFLICT_CHECKS.length ? CheckCircle2 : AlertTriangle}>
            {n} of {CONFLICT_CHECKS.length} confirmed
          </Badge>
          <Button size="sm" variant="ghost" onClick={() => setOpen(!open)}>
            {open ? 'Hide' : 'Open'}
          </Button>
        </span>
      </div>
      {open && (
        <div className="stack-sm" style={{ marginTop: 10 }}>
          {CONFLICT_CHECKS.map((c) => (
            <Checkbox key={c.key} checked={!!checks[c.key]} onChange={(v) => setChecks({ ...checks, [c.key]: v })} label={<span className="small">{c.text}</span>} />
          ))}
          <TextArea value={notes} onChange={setNotes} rows={2} placeholder="Notes, e.g. what is being done about a gap" />
          <div>
            <Button size="sm" variant="primary" onClick={async () => {
              await save({ kind: 'dpo', checks, notes })
              toast('Conflict-of-interest check saved', 'success')
            }}>
              Save check
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

function AppointModal({ a, onClose }: { a: any; onClose: () => void }) {
  const save = useAction('governance', 'saveAppointment')
  const { map } = usePeopleMap()
  const [f, setF] = useState<any>({})
  useEffect(() => {
    if (a) setF({ personId: a.data.personId || '', name: a.data.name || '', email: a.data.email || '', phone: a.data.phone || '', company: a.data.company || '', startDate: a.data.startDate || new Date().toISOString().slice(0, 10), reportingLine: a.data.reportingLine || '', notes: a.data.notes || '' })
  }, [a?.id])
  const isRep = a && ['eu_representative', 'uk_representative'].includes(a.data.kind)
  const pick = (id: string) => {
    const pr = map.get(id)
    setF({ ...f, personId: id, name: pr?.data?.name || f.name, email: pr?.data?.email || f.email, phone: pr?.data?.phone || f.phone, company: pr?.data?.company || f.company })
  }
  return (
    <Modal
      open={!!a}
      onClose={onClose}
      title={a ? `Appoint the ${a.data.title}` : ''}
      subtitle="The contact is saved to the client profile and used in notices and replies to requests."
      icon={UserPlus}
      width={620}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" icon={UserCheck} disabled={!String(f.name || '').trim()} onClick={async () => {
            await save({ kind: a.data.kind, ...f, personId: f.personId || undefined })
            toast('Saved — the contact now appears in your notices', 'success')
            onClose()
          }}>
            Save appointment
          </Button>
        </>
      }
    >
      {a && (
        <div className="stack">
          <Field label="Choose a person" hint={isRep ? 'Outside contacts such as a representative firm are in the list too.' : 'Or type the details below.'}>
            <PersonSelect value={f.personId} onChange={pick} />
          </Field>
          {isRep && (
            <Field label="Company" hint="The representative is usually a firm in the EU or UK country where most of your users are.">
              <TextInput value={f.company} onChange={(v) => setF({ ...f, company: v })} placeholder="e.g. EuroRep Privacy GmbH" />
            </Field>
          )}
          <FormRow cols={2}>
            <Field label="Name" required>
              <TextInput value={f.name} onChange={(v) => setF({ ...f, name: v })} />
            </Field>
            <Field label="Start date">
              <DateInput value={f.startDate} onChange={(v) => setF({ ...f, startDate: v })} />
            </Field>
          </FormRow>
          <FormRow cols={2}>
            <Field label="Email" hint="Use a role address like dpo@… if you have one">
              <TextInput value={f.email} onChange={(v) => setF({ ...f, email: v })} />
            </Field>
            <Field label="Phone">
              <TextInput value={f.phone} onChange={(v) => setF({ ...f, phone: v })} />
            </Field>
          </FormRow>
          {a.data.kind === 'dpo' && (
            <Field label="Reporting line" hint="GDPR Art. 38(3): the DPO reports to the highest level of management.">
              <TextInput value={f.reportingLine} onChange={(v) => setF({ ...f, reportingLine: v })} placeholder="Reports to the CEO and the board" />
            </Field>
          )}
          <Field label="Notes">
            <TextArea value={f.notes} onChange={(v) => setF({ ...f, notes: v })} rows={2} />
          </Field>
        </div>
      )}
    </Modal>
  )
}
