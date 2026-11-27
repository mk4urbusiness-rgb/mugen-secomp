// Legitimate-interests assessment (GDPR Art. 6(1)(f)): purpose, necessity and balancing tests per activity.
import { BadgeCheck, Plus, Save, ShieldQuestion, Sparkles } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { records, useAction, useRecords } from '../../api'
import { Badge, Button, Callout, Card, Checkbox, EmptyState, Field, fmtDate, Grid, Page, RadioCards, Select, StatusPill, TextArea, toast } from '../../ui'
import { PolicyTabs } from './shared'

const OUTCOMES = [
  { value: 'passes', label: 'Passes', hint: 'Our interest is not overridden by the person’s interests or rights.' },
  { value: 'passes_with_safeguards', label: 'Passes with safeguards', hint: 'Only if the safeguards listed are in place.' },
  { value: 'fails', label: 'Does not pass', hint: 'People’s interests win — use another basis, usually consent.' },
]
const OUTCOME_TONE: Record<string, string> = { passes: 'success', passes_with_safeguards: 'info', fails: 'danger' }
const outcomeLabel = (v: string) => OUTCOMES.find((o) => o.value === v)?.label || 'Not decided'

const FIELDS: Array<{ section: string; help: string; fields: Array<{ key: string; label: string; hint?: string }> }> = [
  {
    section: '1. Purpose test',
    help: 'Is there a legitimate interest behind the processing?',
    fields: [
      { key: 'purposeInterest', label: 'What is the interest?' },
      { key: 'purposeBenefit', label: 'Who benefits, and how?' },
      { key: 'purposeLawful', label: 'Is the interest lawful and ethical?' },
    ],
  },
  {
    section: '2. Necessity test',
    help: 'Is the processing necessary for that purpose?',
    fields: [
      { key: 'necessity', label: 'Why is this data needed?' },
      { key: 'alternatives', label: 'Is there a less intrusive way?' },
    ],
  },
  {
    section: '3. Balancing test',
    help: 'Do the person’s interests override ours?',
    fields: [
      { key: 'expectations', label: 'Would people reasonably expect it?' },
      { key: 'impact', label: 'What is the impact on them?' },
      { key: 'safeguards', label: 'Which safeguards reduce the impact?' },
    ],
  },
]

export function Lia() {
  const { items: lias } = useRecords('policies.lia')
  const { items: acts } = useRecords('activity')
  const [params, setParams] = useSearchParams()
  const draft = useAction('policies', 'draftLia')
  const conclude = useAction('policies', 'concludeLia')
  const [newAct, setNewAct] = useState('')
  const sorted = useMemo(() => [...lias].sort((a, b) => String(a.data.ref).localeCompare(String(b.data.ref))), [lias])
  const selId = params.get('id') || sorted[0]?.id
  const sel = lias.find((l) => l.id === selId)
  const [form, setForm] = useState<any>(null)
  const [applyBasis, setApplyBasis] = useState(true)

  useEffect(() => {
    setForm(sel ? { ...sel.data } : null)
  }, [sel?.id, sel?.updatedAt])

  const set = (k: string, v: any) => setForm((f: any) => ({ ...f, [k]: v }))
  const act = sel ? acts.find((a) => a.id === sel.data.activityId) : null
  const used = new Set(lias.map((l) => l.data.activityId))
  const actOptions = acts
    .filter((a) => !used.has(a.id))
    .sort((a, b) => String(a.data.ref).localeCompare(String(b.data.ref)))
    .map((a) => ({ value: a.id, label: `${a.data.ref} ${a.data.name}` }))

  const saveForm = async () => {
    const { activityId, ref, name, status, origin, ...rest } = form
    await records.update('policies.lia', sel!.id, rest)
    toast('Assessment saved', 'success')
  }

  return (
    <Page
      title="Legitimate-interests assessments"
      subtitle="Before relying on legitimate interests under the GDPR, write down three tests: is the interest real, is the processing necessary, and do people's rights outweigh it? The AI drafts each test from the register; you decide the outcome."
    >
      <PolicyTabs />
      <Grid cols={3} gap={16}>
        <div className="stack">
          <Card title="Assessments" icon={ShieldQuestion} padded={false}>
            {sorted.length ? (
              <div>
                {sorted.map((l) => (
                  <div key={l.id} className={`tree-row clickable`} style={{ padding: '10px 14px', borderBottom: '1px solid var(--border)', background: l.id === selId ? 'var(--accent-50)' : undefined }} onClick={() => setParams({ id: l.id })}>
                    <div className="strong small">
                      {l.data.ref} {l.data.name}
                    </div>
                    <div className="row gap-4 mt-8">
                      <StatusPill status={l.data.status === 'concluded' ? 'completed' : 'draft'} label={l.data.status === 'concluded' ? 'Concluded' : 'Draft'} size="sm" />
                      {l.data.outcome && <Badge tone={OUTCOME_TONE[l.data.outcome]} size="sm">{outcomeLabel(l.data.outcome)}</Badge>}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState compact icon={ShieldQuestion} title="No assessments yet" />
            )}
          </Card>
          <Card title="New assessment">
            <div className="stack-sm">
              <Select value={newAct} onChange={setNewAct} options={actOptions} placeholder="Choose an activity…" />
              <Button
                variant="ai"
                icon={Sparkles}
                disabled={!newAct}
                onClick={async () => {
                  const r = await draft({ activityId: newAct })
                  setNewAct('')
                  setParams({ id: r.id })
                  toast('The AI drafted the three tests from the register', 'ai')
                }}
              >
                Start with an AI draft
              </Button>
            </div>
          </Card>
          <Callout tone="info" title="Good to know">
            UK GDPR: the DUAA lists "recognised legitimate interests" (crime prevention, safeguarding, emergencies, national security) that need no balancing test. India: the DPDP Act has no legitimate interests — only consent or the s.7 legitimate uses.
          </Callout>
        </div>

        <div style={{ gridColumn: 'span 2' }}>
          {!sel || !form ? (
            <Card>
              <EmptyState icon={ShieldQuestion} title="Choose or start an assessment" text="Pick an activity on the left to draft its legitimate-interests assessment." />
            </Card>
          ) : (
            <div className="stack">
              <Card
                title={`${sel.data.ref} ${sel.data.name}`}
                subtitle={act ? `Current GDPR basis: ${String(act.data.lawfulBasisGdpr || 'not recorded').replace(/_/g, ' ')}` : undefined}
                actions={
                  <>
                    {sel.data.origin === 'ai' && <Badge tone="ai" size="sm" icon={Sparkles}>AI draft</Badge>}
                    {sel.data.status === 'concluded' && <Badge tone={OUTCOME_TONE[sel.data.outcome]} size="sm">{outcomeLabel(sel.data.outcome)} · {sel.data.decidedBy} · {fmtDate(sel.data.decidedAt)}</Badge>}
                  </>
                }
              >
                {form.suggestion && (
                  <Callout tone="ai" title="AI view">
                    {form.suggestion}
                  </Callout>
                )}
              </Card>
              {FIELDS.map((sec) => (
                <Card key={sec.section} title={sec.section} subtitle={sec.help}>
                  <div className="stack">
                    {sec.fields.map((f) => (
                      <Field key={f.key} label={f.label}>
                        <TextArea value={form[f.key] || ''} onChange={(v) => set(f.key, v)} rows={3} disabled={sel.data.status === 'concluded'} />
                      </Field>
                    ))}
                  </div>
                </Card>
              ))}
              <Card title="4. Outcome">
                <div className="stack">
                  <RadioCards value={form.outcome} onChange={(v) => set('outcome', v)} options={OUTCOMES.map((o) => ({ value: o.value, label: o.label, hint: o.hint })) as any} cols={3} />
                  {sel.data.status !== 'concluded' && form.outcome && form.outcome !== 'fails' && act?.data.lawfulBasisGdpr !== 'legitimate_interests' && (
                    <Checkbox checked={applyBasis} onChange={setApplyBasis} label={`Use legitimate interests as the GDPR basis for ${sel.data.ref}`} hint="Updates the activity in the register when you conclude." />
                  )}
                  <div className="row">
                    {sel.data.status !== 'concluded' && (
                      <>
                        <Button icon={Save} onClick={saveForm}>
                          Save
                        </Button>
                        <Button variant="ai" icon={Sparkles} onClick={async () => { await draft({ activityId: sel.data.activityId }); toast('Redrafted from the register', 'ai') }}>
                          Redraft with AI
                        </Button>
                        <div className="grow" />
                        <Button
                          variant="primary"
                          icon={BadgeCheck}
                          disabled={!form.outcome}
                          onClick={async () => {
                            await saveForm()
                            await conclude({ id: sel.id, outcome: form.outcome, applyBasis: applyBasis && form.outcome !== 'fails' })
                            toast(`Assessment concluded: ${outcomeLabel(form.outcome)}`, 'success')
                          }}
                        >
                          Conclude
                        </Button>
                      </>
                    )}
                    {sel.data.status === 'concluded' && (
                      <Button icon={Plus} onClick={async () => { await records.update('policies.lia', sel.id, { status: 'draft' }); toast('Reopened for changes') }}>
                        Reopen
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            </div>
          )}
        </div>
      </Grid>
    </Page>
  )
}
