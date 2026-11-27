// training — the module library: Secomp's catalog modules + modules the AI wrote from the client's own policies.
import { BookOpen, Clock, Sparkles } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAction, useOrgPath, useRecords } from '../../api'
import { AiCard, Button, Card, Field, FormRow, Grid, MultiSelect, Page, ProgressBar, Select, Stat, TextInput, toast } from '../../ui'
import { AUDIENCE_LABEL, effStatus } from './rules'
import { AudienceTags, moduleStats, OriginBadge, TrainingTabs, useTraining } from './shared'

export function LibraryPage() {
  const { modules, assignments, loading } = useTraining()
  const { items: docs } = useRecords('document', { status: 'published' })
  const generate = useAction('training', 'generateModule')
  const approve = useAction('training', 'approveModule')
  const dismiss = useAction('training', 'dismissModule')
  const nav = useNavigate()
  const p = useOrgPath()
  const [g, setG] = useState({ documentIds: [] as string[], audience: 'all', title: '' })
  const [busy, setBusy] = useState(false)

  const policyDocs = useMemo(() => docs.filter((d) => ['policy', 'standard', 'procedure'].includes(d.data.kind)), [docs])
  const live = modules.filter((m) => m.status === 'approved')
  const drafts = modules.filter((m) => m.status === 'proposed')
  const done = assignments.filter((a) => a.data.status === 'completed').length
  const overdue = assignments.filter((a) => effStatus(a.data) === 'overdue').length
  const pct = assignments.length ? Math.round((done / assignments.length) * 100) : 0

  const run = async () => {
    setBusy(true)
    try {
      await generate({ ...g, documentIds: g.documentIds.length ? g.documentIds : undefined })
      toast('AI draft ready — review it below', 'ai')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Page title="Training & awareness" subtitle="Short training modules assigned by role, with a quiz and a certificate for each person. Write your own from your published policies with AI — a person always approves before anyone sees it.">
      <TrainingTabs active="library" />
      <Grid cols={4}>
        <Stat label="Modules in the library" value={live.length} tone="primary" />
        <Stat label="Completion" value={pct} unit="%" tone={pct >= 90 ? 'success' : pct >= 60 ? 'warning' : 'danger'} hint={`${done} of ${assignments.length} assignments`} to={p('training/assignments')} />
        <Stat label="Overdue" value={overdue} tone={overdue ? 'danger' : 'success'} to={p('training/assignments')} />
        <Stat label="AI drafts to review" value={drafts.length} tone={drafts.length ? 'ai' : undefined} />
      </Grid>

      <Card title="Generate a module from our policies" icon={Sparkles} subtitle="The AI reads your published policies and writes a 10-minute module with a 5-question quiz, in plain words. It stays a draft until someone approves it.">
        <div className="stack">
          <Field label="Policies to use" hint={policyDocs.length ? 'Leave empty to use every published policy.' : 'No policy is published yet — the AI will use the register and your contacts instead.'}>
            <MultiSelect value={g.documentIds} onChange={(v) => setG({ ...g, documentIds: v })} options={policyDocs.map((d) => ({ value: d.id, label: `${d.data.title} v${d.data.version || 1}` }))} />
          </Field>
          <FormRow cols={2}>
            <Field label="Written for">
              <Select value={g.audience} onChange={(v) => setG({ ...g, audience: v || 'all' })} allowEmpty={false} options={['all', 'engineering', 'product', 'marketing', 'support', 'data', 'hr', 'leadership'].map((k) => ({ value: k, label: AUDIENCE_LABEL[k] }))} />
            </Field>
            <Field label="Title (optional)">
              <TextInput value={g.title} onChange={(v) => setG({ ...g, title: v })} placeholder="e.g. How our marketing team handles consent" />
            </Field>
          </FormRow>
          <div>
            <Button variant="ai" icon={Sparkles} onClick={run} loading={busy}>
              Generate with AI
            </Button>
          </div>
        </div>
      </Card>

      {busy && <AiCard title="Writing a module from your policies" loading />}
      {drafts.map((m) => (
        <AiCard
          key={m.ref}
          title={m.title}
          body={`${m.summary}\n\n${m.body.split('\n').slice(0, 14).join('\n')}\n\n_…plus a ${m.quiz.length}-question quiz. Open the draft to read all of it._`}
          confidence={0.8}
          reason={`Written from ${(m.rec?.data?.sourceTitles || []).join(', ') || 'your register'}. Check the facts before staff see it.`}
          acceptLabel="Approve for staff"
          onAccept={async () => {
            await approve({ id: m.ref })
            toast('Module approved — you can assign it now', 'success')
          }}
          onDismiss={async () => {
            await dismiss({ id: m.ref })
            toast('Draft dismissed', 'info')
          }}
          footer={
            <Button size="sm" variant="ghost" onClick={() => nav(p(`training/${m.ref}`))}>
              Open the full draft
            </Button>
          }
        />
      ))}

      <Grid min={300}>
        {(loading ? [] : live).map((m) => {
          const s = moduleStats(m, assignments)
          return (
            <Card key={m.ref} to={p(`training/${m.ref}`)} icon={m.origin === 'ai' ? Sparkles : BookOpen} title={m.title} subtitle={m.summary}>
              <div className="stack-sm">
                <div className="row-wrap">
                  <OriginBadge m={m} />
                  <AudienceTags audience={m.audience} />
                </div>
                <div className="row small muted">
                  <Clock size={13} /> {m.minutes} min · {m.quiz.length}-question quiz
                </div>
                {s.assigned > 0 ? <ProgressBar value={s.pct} label={`${s.done} of ${s.assigned} completed`} tone={s.pct >= 90 ? 'success' : s.pct >= 60 ? 'warning' : 'danger'} size="sm" /> : <div className="tiny muted">Not assigned yet</div>}
              </div>
            </Card>
          )
        })}
      </Grid>
    </Page>
  )
}
