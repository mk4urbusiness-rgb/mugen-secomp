// Firm → Client settings: service level, primary consultant, retainer and service-level targets for one client.
import { ArrowRight, Save } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api, useApi } from '../../api'
import { Button, Callout, Card, Field, FormRow, Grid, KeyValue, LoadingBlock, NumberInput, Page, RadioCards, Select, Table, toast, fmtDate } from '../../ui'

export function ClientSettingsPage() {
  const { orgId } = useParams()
  const navigate = useNavigate()
  const { data: org, loading } = useApi<any>(orgId ? `/api/orgs/${orgId}` : null)
  const { data: sum } = useApi<any>('/api/firm/summary')
  const { data: time } = useApi<any>(orgId ? `/api/firm/time?orgId=${orgId}` : null)
  const { data: members } = useApi<any>(orgId ? `/api/orgs/${orgId}/members` : null)
  const [f, setF] = useState<any>(null)
  useEffect(() => {
    if (org && !f)
      setF({
        serviceLevel: org.data.serviceLevel || 'managed',
        primaryConsultantId: org.data.primaryConsultantId || '',
        retainerHours: org.data.retainerHours ?? 0,
        billingRate: org.data.billingRate ?? 6500,
        dsrDays: org.data.sla?.dsrDays ?? 25,
        responseHours: org.data.sla?.responseHours ?? 48,
        reviewCadence: org.data.sla?.reviewCadence || 'Monthly',
      })
  }, [org])
  if ((loading && !org) || !f) return <LoadingBlock text="Loading the client…" height={300} />
  if (!org) return <Page title="Client not found" back="/firm" />
  const set = (k: string) => (v: any) => setF((s: any) => ({ ...s, [k]: v }))
  const save = async () => {
    await api.patch(`/api/orgs/${org.id}`, {
      serviceLevel: f.serviceLevel,
      primaryConsultantId: f.serviceLevel === 'managed' ? f.primaryConsultantId || null : null,
      retainerHours: f.serviceLevel === 'managed' ? Number(f.retainerHours) || 0 : 0,
      billingRate: Number(f.billingRate) || 0,
      sla: { dsrDays: Number(f.dsrDays) || 30, responseHours: Number(f.responseHours) || 48, reviewCadence: f.reviewCadence },
    })
    toast(`Settings saved for ${org.data.name}`, 'success')
  }
  const team = sum?.team || []
  const entries = (time?.items || []).slice(0, 6)
  const client = (members?.items || []).filter((m: any) => m.kind === 'client')

  return (
    <Page
      title={`${org.data.name} — service settings`}
      back={{ to: '/firm', label: 'Client overview' }}
      subtitle="How Secomp Advisory serves this client. The service level shows on the client card and in the work queue."
      actions={
        <>
          <Button iconRight={ArrowRight} onClick={() => navigate(`/o/${org.id}`)}>
            Open client
          </Button>
          <Button variant="primary" icon={Save} onClick={save}>
            Save settings
          </Button>
        </>
      }
    >
      <Grid cols={2}>
        <Card title="Service level">
          <RadioCards
            value={f.serviceLevel}
            onChange={set('serviceLevel')}
            options={[
              { value: 'managed', label: 'Managed by the firm', hint: 'Your consultants do the work; the client reviews and approves.' },
              { value: 'self_serve', label: 'Self-serve', hint: 'The client’s own team runs the workspace; the firm reviews, audits and advises.' },
            ]}
          />
          <Field label="Primary consultant" hint="Their name shows on the client card; the work queue can be filtered by consultant.">
            <Select value={f.primaryConsultantId} onChange={set('primaryConsultantId')} disabled={f.serviceLevel !== 'managed'} placeholder="No consultant" options={team.map((u: any) => ({ value: u.id, label: `${u.name} — ${u.title}` }))} />
          </Field>
        </Card>
        <Card title="Retainer and targets">
          <FormRow>
            <Field label="Retainer hours per month">
              <NumberInput value={f.retainerHours} onChange={set('retainerHours')} min={0} step={4} suffix="h" disabled={f.serviceLevel !== 'managed'} />
            </Field>
            <Field label="Hourly rate">
              <NumberInput value={f.billingRate} onChange={set('billingRate')} min={0} step={500} suffix="₹" />
            </Field>
          </FormRow>
          <FormRow>
            <Field label="Answer privacy requests within" hint="Internal target — the legal deadline is longer.">
              <NumberInput value={f.dsrDays} onChange={set('dsrDays')} min={1} max={90} suffix="days" />
            </Field>
            <Field label="Reply to the client within">
              <NumberInput value={f.responseHours} onChange={set('responseHours')} min={1} max={168} suffix="hours" />
            </Field>
          </FormRow>
          <Field label="Service review">
            <Select value={f.reviewCadence} onChange={set('reviewCadence')} allowEmpty={false} options={['Monthly', 'Quarterly', 'Twice a year']} />
          </Field>
        </Card>
      </Grid>
      <Grid cols={2}>
        <Card title="Client team" subtitle="People at the client with an account. Firm staff can open every client.">
          {client.length ? (
            <KeyValue cols={1} items={client.map((m: any) => ({ label: String(m.role).replace(/_/g, ' '), value: `${m.name} · ${m.email}` }))} />
          ) : (
            <Callout tone="info">No client accounts yet — invite them from the client's Members page.</Callout>
          )}
        </Card>
        <Card title="Recent time" subtitle={`${((time?.totalMinutes || 0) / 60).toFixed(1)} hours logged in total`} actions={<Button size="sm" variant="ghost" onClick={() => navigate('/firm/time')}>All time</Button>}>
          <Table
            dense
            rows={entries}
            empty="No time logged yet."
            columns={[
              { key: 'date', label: 'Date', render: (t: any) => fmtDate(t.date) },
              { key: 'userName', label: 'Who' },
              { key: 'activity', label: 'Activity' },
              { key: 'minutes', label: 'Hours', align: 'right', render: (t: any) => (t.minutes / 60).toFixed(1) },
            ]}
          />
        </Card>
      </Grid>
    </Page>
  )
}
