// Firm → Time: log consultant time per client, see totals against retainers, export CSV for billing.
import { Clock, Download, Plus, Trash2, Wallet } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api, useApi, useMe } from '../../api'
import { BarChart, Button, Card, ConfirmButton, DateInput, Field, FormRow, Grid, LoadingBlock, NumberInput, Page, Select, Stat, Table, TextInput, toast, fmtDate } from '../../ui'

const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
const monthName = (k: string) => {
  const [y, m] = k.split('-').map(Number)
  return new Date(y, m - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
}
const today = () => new Date().toISOString().slice(0, 10)
const hrs = (min: number) => (Number(min || 0) / 60).toFixed(1)

export function TimePage() {
  const { me } = useMe()
  const now = new Date()
  const months = Array.from({ length: 6 }, (_, i) => monthKey(new Date(now.getFullYear(), now.getMonth() - i, 1)))
  const [month, setMonth] = useState(months[0])
  const [orgId, setOrgId] = useState('')
  const qs = `month=${month}${orgId ? `&orgId=${orgId}` : ''}`
  const { data, loading } = useApi<any>(`/api/firm/time?${qs}`)
  const { data: sum } = useApi<any>('/api/firm/summary')
  const [f, setF] = useState({ orgId: '', date: today(), hours: 1 as number | null, activity: 'Advisory call', note: '', userId: '' })
  useEffect(() => {
    if (me?.user && !f.userId) setF((s) => ({ ...s, userId: me.user!.id }))
  }, [me])
  useEffect(() => {
    if (!f.orgId && data?.orgs?.length) setF((s) => ({ ...s, orgId: data.orgs[0].id }))
  }, [data])
  const set = (k: string) => (v: any) => setF((s) => ({ ...s, [k]: v }))
  const items: any[] = data?.items || []
  const rates = new Map<string, number>((sum?.orgs || []).map((o: any) => [o.id, o.billingRate || 0]))
  const byOrg = new Map<string, { name: string; min: number }>()
  const byActivity = new Map<string, number>()
  for (const t of items) {
    byOrg.set(t.orgId, { name: t.orgName, min: (byOrg.get(t.orgId)?.min || 0) + Number(t.minutes || 0) })
    byActivity.set(t.activity, (byActivity.get(t.activity) || 0) + Number(t.minutes || 0))
  }
  const billable = items.filter((t) => t.billable !== false)
  const value = billable.reduce((s, t) => s + (Number(t.minutes) / 60) * (rates.get(t.orgId) || 0), 0)

  const log = async () => {
    if (!f.orgId) return toast('Choose a client', 'warning')
    if (!f.hours || f.hours <= 0) return toast('Enter the hours spent', 'warning')
    await api.post('/api/firm/time', { orgId: f.orgId, date: f.date, minutes: Math.round(f.hours * 60), activity: f.activity, note: f.note, userId: f.userId })
    toast(`Logged ${f.hours} h for ${(data?.orgs || []).find((o: any) => o.id === f.orgId)?.name || 'the client'}`, 'success')
    setF((s) => ({ ...s, note: '', hours: 1 }))
    if (f.date.slice(0, 7) !== month) setMonth(f.date.slice(0, 7))
  }

  return (
    <Page
      title="Time"
      subtitle="Log time per client as you work. Totals feed the retainer bars on the client cards; export the month as CSV for billing."
      actions={
        <Button icon={Download} href={`/api/firm/time.csv?${qs}`}>
          Export CSV
        </Button>
      }
    >
      <Card title="Log time" icon={Clock}>
        <FormRow cols={4}>
          <Field label="Client">
            <Select value={f.orgId} onChange={set('orgId')} allowEmpty={false} options={(data?.orgs || []).map((o: any) => ({ value: o.id, label: o.name }))} />
          </Field>
          <Field label="Date">
            <DateInput value={f.date} onChange={set('date')} />
          </Field>
          <Field label="Hours">
            <NumberInput value={f.hours} onChange={set('hours')} min={0.25} max={16} step={0.25} suffix="h" />
          </Field>
          <Field label="Consultant">
            <Select value={f.userId} onChange={set('userId')} allowEmpty={false} options={(data?.team || []).map((u: any) => ({ value: u.id, label: u.name }))} />
          </Field>
        </FormRow>
        <FormRow cols={3}>
          <Field label="Activity">
            <Select value={f.activity} onChange={set('activity')} allowEmpty={false} options={data?.activities || []} />
          </Field>
          <div style={{ gridColumn: 'span 2' }}>
            <Field label="Note">
              <TextInput value={f.note} onChange={set('note')} placeholder="What did you do? e.g. Reviewed the Amplio DPA" onEnter={log} />
            </Field>
          </div>
        </FormRow>
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 8 }}>
          <Button variant="primary" icon={Plus} onClick={log}>
            Log time
          </Button>
        </div>
      </Card>

      <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
        <Select value={month} onChange={setMonth} allowEmpty={false} options={months.map((m) => ({ value: m, label: monthName(m) }))} style={{ width: 200 }} />
        <Select value={orgId} onChange={setOrgId} placeholder="All clients" options={(data?.orgs || []).map((o: any) => ({ value: o.id, label: o.name }))} style={{ width: 220 }} />
      </div>

      {loading && !data ? (
        <LoadingBlock />
      ) : (
        <>
          <Grid cols={4}>
            <Stat label={`Hours in ${monthName(month).split(' ')[0]}`} value={hrs(data?.totalMinutes || 0)} icon={Clock} />
            <Stat label="Billable hours" value={hrs(billable.reduce((s, t) => s + Number(t.minutes || 0), 0))} />
            <Stat label="Billable value" value={`₹${Math.round(value).toLocaleString('en-IN')}`} icon={Wallet} hint="at each client's hourly rate" />
            <Stat label="Entries" value={items.length} />
          </Grid>
          <Grid cols={2}>
            <Card title="Hours by client" subtitle={monthName(month)}>
              <BarChart horizontal unit=" h" data={[...byOrg.values()].map((v) => ({ label: v.name, value: Number(hrs(v.min)) }))} />
            </Card>
            <Card title="Hours by activity" subtitle={monthName(month)}>
              <BarChart horizontal unit=" h" data={[...byActivity.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ label: k, value: Number(hrs(v)), tone: 'info' }))} />
            </Card>
          </Grid>
          <Card title="Entries" subtitle={`${items.length} entr${items.length === 1 ? 'y' : 'ies'} in ${monthName(month)}`} padded={false}>
            <Table
              dense
              rows={items}
              rowKey={(t: any) => t.id}
              empty="No time logged for this month yet."
              columns={[
                { key: 'date', label: 'Date', width: 120, render: (t: any) => fmtDate(t.date) },
                { key: 'orgName', label: 'Client', width: 210 },
                { key: 'userName', label: 'Consultant', width: 130 },
                {
                  key: 'activity',
                  label: 'Activity',
                  render: (t: any) => (
                    <div>
                      <div>{t.activity}</div>
                      {t.note && <div className="tiny muted">{t.note}</div>}
                    </div>
                  ),
                },
                { key: 'minutes', label: 'Hours', width: 80, align: 'right', render: (t: any) => hrs(t.minutes) },
                {
                  key: 'del',
                  label: '',
                  width: 56,
                  sort: false,
                  render: (t: any) => (
                    <ConfirmButton
                      variant="ghost"
                      size="sm"
                      icon={Trash2}
                      title="Delete this entry?"
                      confirm={`${hrs(t.minutes)} h on ${fmtDate(t.date)} for ${t.orgName} will be removed.`}
                      confirmLabel="Delete"
                      onConfirm={async () => {
                        await api.del(`/api/firm/time/${t.id}`)
                        toast('Entry deleted')
                      }}
                    />
                  ),
                },
              ]}
            />
          </Card>
        </>
      )}
    </Page>
  )
}
