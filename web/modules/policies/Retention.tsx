// Retention schedule: AI suggestion from the statutory library + the register → people approve → activities updated.
import { ArrowRight, BadgeCheck, Clock3, Gavel, Pencil, Sparkles } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useAction, useRecords } from '../../api'
import { Badge, Button, Callout, Card, ConfirmButton, Drawer, EmptyState, Field, fmtDate, Grid, NumberInput, Page, Select, Stat, Table, Tag, TextArea, TextInput, timeAgo, toast } from '../../ui'
import { PolicyTabs, TRIGGERS, triggerLabel } from './shared'

const SOURCE: Record<string, { label: string; tone: string }> = {
  register: { label: 'In the register', tone: 'success' },
  ai: { label: 'Change to the register', tone: 'warning' },
  law: { label: 'Legal minimum', tone: 'info' },
}

export function Retention() {
  const { items, loading } = useRecords('policies.retention')
  const { items: acts } = useRecords('activity')
  const sch = items[0]
  const suggest = useAction('policies', 'suggestRetention')
  const approve = useAction('policies', 'approveRetention')
  const saveRow = useAction('policies', 'saveRetentionRow')
  const [edit, setEdit] = useState<any | null>(null)
  const rows: any[] = sch?.data.rows || []
  const changes = useMemo(() => rows.filter((r) => r.activityId && r.source === 'ai'), [rows])
  const approved = sch?.data.status === 'approved'
  const missing = acts.filter((a) => !rows.some((r) => r.activityId === a.id)).sort((a, b) => String(a.data.ref).localeCompare(String(b.data.ref)))

  return (
    <Page
      title="Retention schedule"
      subtitle="How long each kind of personal data is kept, and why. The AI proposes periods from the statutory library (Companies Act, GST, PMLA, CERT-In, DPDP Rules, HGB …) and from your register. Nothing changes in the register until a person approves."
      actions={
        <>
          <Button variant="ai" icon={Sparkles} onClick={async () => { await suggest(); toast('The AI drafted a fresh retention schedule from the register', 'ai') }}>
            {sch ? 'Suggest again' : 'Suggest with AI'}
          </Button>
          {sch && !approved && (
            <ConfirmButton
              variant="primary"
              icon={BadgeCheck}
              title="Approve the retention schedule?"
              confirmLabel="Approve and update the register"
              confirmVariant="primary"
              confirm={
                <div className="stack-sm">
                  <div>
                    {changes.length
                      ? `${changes.length} activit${changes.length === 1 ? 'y' : 'ies'} in the register will get the approved retention period:`
                      : 'The register already matches this schedule. Approving records your sign-off.'}
                  </div>
                  {changes.map((r) => (
                    <div key={r.key} className="small">
                      <strong>{r.ref}</strong> {r.current?.period ? <span className="muted">{r.current.period}</span> : <span className="muted">not set</span>} <ArrowRight size={12} /> {r.period}
                    </div>
                  ))}
                </div>
              }
              onConfirm={async () => {
                const r = await approve()
                toast(`Schedule approved — ${r.updated} activit${r.updated === 1 ? 'y' : 'ies'} updated in the register`, 'success')
              }}
            >
              Approve schedule
            </ConfirmButton>
          )}
        </>
      }
    >
      <PolicyTabs />
      {!sch && !loading ? (
        <Card>
          <EmptyState icon={Clock3} title="No retention schedule yet" text="Ask the AI to propose one from your register and the statutory library." action={<Button variant="ai" icon={Sparkles} onClick={() => suggest()}>Suggest with AI</Button>} />
        </Card>
      ) : sch ? (
        <>
          <Grid cols={4} gap={12}>
            <Stat label="Rows" value={rows.length} icon={Clock3} hint="activities and legal records" />
            <Stat label="Changes to the register" value={changes.length} tone={changes.length ? 'warning' : 'success'} hint={approved ? 'all applied' : 'applied when approved'} />
            <Stat label="Legal minimums" value={rows.filter((r) => r.source === 'law').length} icon={Gavel} tone="info" hint="from the statutory library" />
            <Stat label="Status" value={approved ? 'Approved' : 'Draft'} tone={approved ? 'success' : 'ai'} hint={approved ? `${sch.data.approvedBy} · ${fmtDate(sch.data.approvedAt)}` : `AI suggestion · ${timeAgo(sch.data.suggestedAt)}`} />
          </Grid>
          {approved ? (
            <Callout tone="success" title="Approved" className="mt-16">
              Approved by {sch.data.approvedBy} on {fmtDate(sch.data.approvedAt)}. The register now uses these periods, and the Retention module turns them into deletion rules.
            </Callout>
          ) : (
            <Callout tone="ai" title="AI suggestion — waiting for approval" className="mt-16">
              Rows marked <Badge tone="warning" size="sm">Change to the register</Badge> fill gaps in the register. Click a row to adjust it. When you approve, those periods are written to the activities.
            </Callout>
          )}
          {missing.length > 0 && (
            <Callout tone="warning" className="mt-16" title={`${missing.length} activit${missing.length === 1 ? 'y was' : 'ies were'} added to the register after this suggestion`} action={<Button size="sm" variant="ai" icon={Sparkles} onClick={async () => { await suggest(); toast('Suggestion refreshed with the whole register', 'ai') }}>Suggest again</Button>}>
              {missing.map((a) => `${a.data.ref} ${a.data.name}`).join(', ')} — ask the AI again to include {missing.length === 1 ? 'it' : 'them'}.
            </Callout>
          )}
          <Card padded={false} className="mt-16">
            <Table
              rows={rows}
              rowKey={(r) => r.key}
              onRowClick={(r) => setEdit({ ...r })}
              columns={[
                { key: 'ref', label: 'Ref', width: 70, render: (r) => <span className="strong">{r.ref}</span> },
                {
                  key: 'data',
                  label: 'Data or record',
                  render: (r) => {
                    const [name, cats] = String(r.data).split(': ')
                    const list = cats ? cats.split(', ') : []
                    return (
                      <div style={{ maxWidth: 260 }}>
                        <div className="small strong">{name}</div>
                        {list.length > 0 && <div className="tiny muted" title={cats}>{list.slice(0, 2).join(', ')}{list.length > 2 ? ` +${list.length - 2} more` : ''}</div>}
                      </div>
                    )
                  },
                },
                { key: 'period', label: 'Keep for', render: (r) => <div style={{ maxWidth: 220 }}><div className="strong small">{r.period}</div>{r.current?.period && r.current.period !== r.period && <div className="tiny muted">now: {r.current.period}</div>}{r.activityId && !r.current?.period && r.source === 'ai' && <div className="tiny muted">now: not set</div>}</div> },
                { key: 'trigger', label: 'Counted from', width: 150, render: (r) => <span className="small">{triggerLabel(r.trigger)}</span> },
                { key: 'legalBasis', label: 'Why (legal basis)', render: (r) => <div className="small" style={{ maxWidth: 240 }} title={r.note || undefined}>{r.legalBasis}</div> },
                { key: 'systems', label: 'Systems', render: (r) => <div className="row-wrap gap-4" style={{ maxWidth: 220 }}>{(r.systems || []).slice(0, 2).map((s: string) => <Tag key={s}>{s}</Tag>)}{(r.systems || []).length > 2 && <span className="tiny muted">+{r.systems.length - 2}</span>}{!r.systems?.length && <span className="muted">—</span>}</div> },
                { key: 'source', label: '', width: 150, render: (r) => <Badge tone={SOURCE[r.source]?.tone || 'neutral'} size="sm">{SOURCE[r.source]?.label || r.source}</Badge> },
              ]}
            />
          </Card>
        </>
      ) : null}

      <Drawer
        open={!!edit}
        onClose={() => setEdit(null)}
        title={edit ? `${edit.ref !== '—' ? edit.ref + ' · ' : ''}${String(edit.data).split(':')[0]}` : ''}
        subtitle="Adjust the suggested period. It is written to the register only when the schedule is approved."
        footer={
          <>
            <Button variant="ghost" onClick={() => setEdit(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              icon={Pencil}
              onClick={async () => {
                await saveRow({ key: edit.key, patch: { period: edit.period, periodDays: edit.periodDays, trigger: edit.trigger, legalBasis: edit.legalBasis, note: edit.note } })
                setEdit(null)
                toast('Row updated — approve the schedule to apply it', 'success')
              }}
            >
              Save row
            </Button>
          </>
        }
      >
        {edit && (
          <div className="stack">
            <Field label="Keep for" hint="Plain words, as people will read it in notices and policies.">
              <TextInput value={edit.period} onChange={(v) => setEdit({ ...edit, period: v })} />
            </Field>
            <Field label="In days" hint="Used by the deletion rules.">
              <NumberInput value={edit.periodDays} onChange={(v) => setEdit({ ...edit, periodDays: v })} suffix="days" />
            </Field>
            <Field label="Counted from">
              <Select value={edit.trigger} onChange={(v) => setEdit({ ...edit, trigger: v })} options={TRIGGERS} />
            </Field>
            <Field label="Legal basis or reason">
              <TextArea value={edit.legalBasis} onChange={(v) => setEdit({ ...edit, legalBasis: v })} rows={3} />
            </Field>
            <Field label="Note">
              <TextArea value={edit.note} onChange={(v) => setEdit({ ...edit, note: v })} rows={3} />
            </Field>
            {(edit.systems || []).length > 0 && (
              <Field label="Systems holding this data">
                <div className="row-wrap gap-4">
                  {edit.systems.map((s: string) => (
                    <Tag key={s}>{s}</Tag>
                  ))}
                </div>
              </Field>
            )}
          </div>
        )}
      </Drawer>
    </Page>
  )
}
