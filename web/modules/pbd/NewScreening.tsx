// pbd — the five-question feature screen, with a live preview of what the rules will do.
import { ArrowRight, CheckCircle2, Info } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAction, useCatalog, useOrgPath, useRecords } from '../../api'
import { Button, Callout, Card, Checkbox, DepartmentSelect, Field, FormRow, MultiSelect, Page, PersonSelect, Select, TextArea, TextInput, toast } from '../../ui'
import { EMPTY_ANSWERS, FOLLOW_UP_LABEL, OUTCOME_HELP, QUESTIONS, ruleOutcome } from './rules'
import type { Answers } from './rules'
import { OutcomeBadge, YesNo } from './shared'

export function NewScreeningPage() {
  const catalog = useCatalog()
  const p = useOrgPath()
  const nav = useNavigate()
  const create = useAction('pbd', 'createScreening')
  const { items: systems } = useRecords('system')
  const { items: activities } = useRecords('activity')
  const [f, setF] = useState({ title: '', description: '', requestedByPersonId: '', departmentId: '' })
  const [a, setA] = useState<Answers>({ ...EMPTY_ANSWERS })
  const [d, setD] = useState({ dataCategories: [] as string[], purpose: '', vendorName: '', vendorCountry: '', vendorServices: '', aiDetail: '', children: false, systemIds: [] as string[] })

  const related = useMemo(() => (d.systemIds.length ? activities.filter((act) => (act.data.systemIds || []).some((s: string) => d.systemIds.includes(s))) : []), [activities, d.systemIds])
  const rule = ruleOutcome(a, { systemsTouched: related.length ? d.systemIds.length : 0 })
  const catOptions = catalog.dataCategories.map((c: any) => ({ value: c.key, label: c.special ? `${c.label} (sensitive)` : c.label }))
  const countryOptions = catalog.countries.map((c: any) => ({ value: c.code, label: c.name }))
  const showData = a.newData || a.newPurpose || a.childrenSensitive

  const submit = async () => {
    if (!f.title.trim()) {
      toast('Give the feature a short title', 'warning')
      return
    }
    if (a.newVendor && !d.vendorName.trim()) {
      toast('Name the new vendor or SDK', 'warning')
      return
    }
    const s = await create({ ...f, requestedByPersonId: f.requestedByPersonId || null, departmentId: f.departmentId || null, answers: a, details: d })
    toast(`${s.data.ref} saved — ${rule.outcome === 'no_impact' ? 'no privacy impact, closed' : 'sent to the privacy team'}`, 'success')
    nav(p(`pbd/${s.id}`))
  }

  return (
    <Page title="New feature screen" subtitle="Five yes/no questions. Takes about two minutes. The rules decide what happens next — you see it on the right as you answer." back={{ to: p('pbd'), label: 'Privacy by design' }}>
      <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 1.6fr) minmax(280px, 1fr)', alignItems: 'start', gap: 16 }}>
        <div className="stack-lg">
          <Card title="What are you building?">
            <div className="stack">
              <Field label="Title" required>
                <TextInput value={f.title} onChange={(v) => setF({ ...f, title: v })} placeholder="e.g. Symptom photo upload for clinic consultations" autoFocus />
              </Field>
              <Field label="Short description" hint="What it does for the user, in a sentence or two.">
                <TextArea value={f.description} onChange={(v) => setF({ ...f, description: v })} rows={3} />
              </Field>
              <FormRow cols={2}>
                <Field label="Raised by">
                  <PersonSelect value={f.requestedByPersonId} onChange={(v) => setF({ ...f, requestedByPersonId: v })} employeesOnly />
                </Field>
                <Field label="Team">
                  <DepartmentSelect value={f.departmentId} onChange={(v) => setF({ ...f, departmentId: v })} />
                </Field>
              </FormRow>
            </div>
          </Card>

          <Card title="The five questions" subtitle="Answer for the feature as it will ship. If you are unsure, say yes — the privacy team will check.">
            <div className="stack">
              {QUESTIONS.map((q, i) => (
                <div key={q.key} className="row-between" style={{ alignItems: 'flex-start', padding: '10px 0', borderTop: i ? '1px solid var(--border)' : undefined }}>
                  <div style={{ minWidth: 0 }}>
                    <div className="strong">
                      {i + 1}. {q.text}
                    </div>
                    <div className="small muted mt-8" style={{ marginTop: 3 }}>
                      {q.help}
                    </div>
                    {a[q.key] && (
                      <div className="tiny mt-8" style={{ color: 'var(--accent)' }}>
                        <ArrowRight size={11} /> {q.yes}
                      </div>
                    )}
                  </div>
                  <YesNo value={a[q.key]} onChange={(v) => setA({ ...a, [q.key]: v })} />
                </div>
              ))}
            </div>
          </Card>

          {(showData || a.newVendor || a.aiDecisions) && (
            <Card title="A few details" subtitle="These go into the draft register entry and the vendor record, so nobody has to type them twice.">
              <div className="stack">
                {showData && (
                  <Field label="Which personal data?" hint="Pick everything the feature collects, shows or sends.">
                    <MultiSelect value={d.dataCategories} onChange={(v) => setD({ ...d, dataCategories: v })} options={catOptions} />
                  </Field>
                )}
                {a.newPurpose && (
                  <Field label="What is the new purpose?">
                    <TextInput value={d.purpose} onChange={(v) => setD({ ...d, purpose: v })} placeholder="e.g. Let partner clinics see photos users choose to share" />
                  </Field>
                )}
                {a.newVendor && (
                  <FormRow cols={2}>
                    <Field label="Vendor or SDK" required>
                      <TextInput value={d.vendorName} onChange={(v) => setD({ ...d, vendorName: v })} placeholder="e.g. PushPilot Inc." />
                    </Field>
                    <Field label="Where is it based?">
                      <Select value={d.vendorCountry} onChange={(v) => setD({ ...d, vendorCountry: v })} options={countryOptions} placeholder="Choose a country…" />
                    </Field>
                  </FormRow>
                )}
                {a.newVendor && (
                  <Field label="What will it do?">
                    <TextInput value={d.vendorServices} onChange={(v) => setD({ ...d, vendorServices: v })} placeholder="e.g. Push notifications for re-engagement" />
                  </Field>
                )}
                {a.aiDecisions && (
                  <Field label="What does the AI decide or predict?">
                    <TextInput value={d.aiDetail} onChange={(v) => setD({ ...d, aiDetail: v })} placeholder="e.g. Flags users who may have PCOS" />
                  </Field>
                )}
                {a.childrenSensitive && <Checkbox checked={d.children} onChange={(v) => setD({ ...d, children: v })} label="Users under 18 may use it" hint="DPDP needs verifiable parental consent for children's data." />}
              </div>
            </Card>
          )}

          <Card title="Does it change an existing system?" subtitle="Optional. If it does, the DPIA review of every activity that uses that system is reopened.">
            <MultiSelect value={d.systemIds} onChange={(v) => setD({ ...d, systemIds: v })} options={systems.map((s) => ({ value: s.id, label: s.data.name }))} />
            {related.length > 0 && (
              <div className="small muted mt-8">
                Used by: {related.map((r) => `${r.data.ref} ${r.data.name}`).join(' · ')}
              </div>
            )}
          </Card>
        </div>

        <div className="stack-lg" style={{ position: 'sticky', top: 16 }}>
          <Card title="What happens next" subtitle="Decided by fixed rules — the same answers always give the same result.">
            <div className="stack">
              <div>
                <OutcomeBadge outcome={rule.outcome} />
              </div>
              <div className="small">{OUTCOME_HELP[rule.outcome]}</div>
              <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
                {rule.reasons.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
              {rule.followUps.length > 0 && (
                <div className="stack-sm">
                  <div className="tiny muted strong" style={{ textTransform: 'uppercase', letterSpacing: 0.4 }}>
                    Created automatically
                  </div>
                  {rule.followUps.map((fu) => (
                    <div key={fu} className="row small">
                      <CheckCircle2 size={14} color="var(--success)" /> {FOLLOW_UP_LABEL[fu]}
                    </div>
                  ))}
                </div>
              )}
              <Button variant="primary" size="lg" block onClick={submit} icon={ArrowRight}>
                Submit screening
              </Button>
            </div>
          </Card>
          <Callout tone="info" icon={Info}>
            Most teams never open this form: connect Jira or GitHub and every new ticket arrives with these five questions already answered.
          </Callout>
        </div>
      </div>
    </Page>
  )
}
