// DPDP Rule 8 (Third Schedule): erase accounts after 3 years of inactivity, with a 48-hour notice first.
// Nirvaya is not in scope — the page can simulate it.
import { BellRing, Eraser, LogIn, Users } from 'lucide-react'
import { useOrg, useAction, useRecords } from '../../api'
import { Badge, Button, Callout, Card, ConfirmButton, Countdown, fmtDate, fmtDateTime, Grid, Page, Select, Stat, StatusPill, Table, timeAgo, Toggle, toast } from '../../ui'
import { RetentionTabs } from './shared'

const CLASSES = [
  { value: 'ecommerce', label: 'E-commerce entity', threshold: 'at least 2 crore registered users in India' },
  { value: 'gaming', label: 'Online gaming intermediary', threshold: 'at least 50 lakh registered users in India' },
  { value: 'social_media', label: 'Social media intermediary', threshold: 'at least 2 crore registered users in India' },
]

function statusOf(d: any) {
  const now = Date.now()
  if (d.erasedAt) return 'erased'
  if (d.noticeSentAt && now >= Date.parse(d.eraseDueAt)) return 'erase_due'
  if (d.noticeSentAt) return 'notice_sent'
  if (now >= Date.parse(d.noticeDueAt)) return 'notice_due'
  return 'active'
}
const STATUS: Record<string, { label: string; status: string }> = {
  active: { label: 'Active', status: 'active' },
  notice_due: { label: '48-hour notice due', status: 'overdue' },
  notice_sent: { label: 'Notice sent', status: 'sent' },
  erase_due: { label: 'Erase now', status: 'fail' },
  erased: { label: 'Erased', status: 'closed' },
}

export function InactivityPage() {
  const { org } = useOrg()
  const { items: settings } = useRecords('retention.settings')
  const { items: accounts, loading } = useRecords('retention.account')
  const setSched = useAction('retention', 'setThirdSchedule')
  const send = useAction('retention', 'sendNotices')
  const erase = useAction('retention', 'eraseNow')
  const login = useAction('retention', 'recordActivity')
  const s = settings[0]?.data || { simulate: false, simulateClass: 'ecommerce' }
  const rows = [...accounts].sort((a, b) => Date.parse(a.data.eraseDueAt) - Date.parse(b.data.eraseDueAt))
  const count = (k: string) => accounts.filter((a) => statusOf(a.data) === k).length
  const cls = CLASSES.find((c) => c.value === s.simulateClass) || CLASSES[0]

  return (
    <Page title="Rule 8: erasure after inactivity" subtitle="Large e-commerce, gaming and social media platforms must erase a person's data after three years without contact — and warn them 48 hours before.">
      <RetentionTabs active="inactivity" />
      <Grid cols={2}>
        <Card title="Who it applies to" subtitle="DPDP Rules 2025, Rule 8 and the Third Schedule">
          <div className="stack-sm small">
            {CLASSES.map((c) => (
              <div key={c.value} className="row-between" style={{ padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
                <strong>{c.label}</strong>
                <span className="muted">{c.threshold}</span>
              </div>
            ))}
            <div className="stack-sm mt-8">
              <span>
                <strong>The clock:</strong> three years from the person's last contact — logging in, using the service or exercising a right — or from the start of the DPDP Rules, whichever is later. So no real erasure falls due for a few years yet; the duty itself applies from 13 May 2027.
              </span>
              <span>
                <strong>The notice:</strong> at least 48 hours before erasure, tell the person their data will be erased unless they log in or get in touch.
              </span>
              <span className="muted">Everyone else erases when the purpose is done or consent is withdrawn (DPDP s.8(7)) — that is what the retention rules handle.</span>
            </div>
          </div>
        </Card>
        <Card title={`Is ${org?.data?.name || 'this client'} in scope?`}>
          <div className="stack">
            <Callout tone={s.simulate ? 'warning' : 'success'} title={s.simulate ? 'Simulation is on' : 'Not in scope'}>
              {org?.id === 'org_nirvaya' ? 'Nirvaya is a health app — not an e-commerce, online gaming or social media platform at that scale — so Rule 8 does not apply.' : `${org?.data?.name || 'This client'} is not in a Third Schedule class.`} {s.simulate ? `The tracker below pretends it is a ${cls.label.toLowerCase()} with ${cls.threshold}.` : 'Turn on the simulation to see how the tracker works.'}
            </Callout>
            <Toggle
              checked={!!s.simulate}
              onChange={async (v) => {
                await setSched({ simulate: v, simulateClass: s.simulateClass })
                toast(v ? 'Simulation on — 11 demo accounts are now tracked' : 'Simulation off — demo accounts removed', 'info')
              }}
              label="Simulate as a Third Schedule platform"
              hint="Adds demo accounts at different points of the three-year clock. The scheduler sends due notices and erases expired accounts every minute."
            />
            {s.simulate && (
              <div style={{ maxWidth: 320 }}>
                <Select value={s.simulateClass} onChange={(v) => setSched({ simulate: true, simulateClass: v })} options={CLASSES.map((c) => ({ value: c.value, label: c.label }))} allowEmpty={false} />
              </div>
            )}
          </div>
        </Card>
      </Grid>

      {s.simulate && (
        <>
          <Grid cols={4}>
            <Stat label="Accounts tracked" value={accounts.length} icon={Users} />
            <Stat label="Notices due" value={count('notice_due')} tone={count('notice_due') ? 'danger' : undefined} icon={BellRing} />
            <Stat label="Notice sent, waiting" value={count('notice_sent')} tone={count('notice_sent') ? 'warning' : undefined} />
            <Stat label="Erased" value={count('erased')} />
          </Grid>
          <Card
            title="Inactive accounts"
            subtitle="Sorted by erasure date. Countdowns are live."
            padded={false}
            actions={
              <>
                <Button size="sm" icon={BellRing} disabled={!count('notice_due')} onClick={async () => { const r = await send(); toast(`${r.sent} notice${r.sent === 1 ? '' : 's'} sent — see the demo mailbox`, 'success') }}>
                  Send due notices
                </Button>
                <ConfirmButton size="sm" variant="danger" icon={Eraser} disabled={!count('erase_due')} title="Erase expired accounts?" confirm="These people were warned at least 48 hours ago and did not come back. Their personal data will be erased." confirmLabel="Erase" onConfirm={async () => { const r = await erase(); toast(`${r.erased} account${r.erased === 1 ? '' : 's'} erased`, 'success') }}>
                  Erase expired
                </ConfirmButton>
              </>
            }
          >
            <Table
              loading={loading}
              rows={rows}
              columns={[
                { key: 'ref', label: 'Account', width: 170, render: (r) => <span className="stack-sm" style={{ gap: 0 }}><span className="mono small">{r.data.ref}</span><span className="tiny muted">{r.data.name}</span></span> },
                { key: 'lastActivityAt', label: 'Last contact', width: 130, render: (r) => <span className="small" title={fmtDateTime(r.data.lastActivityAt)}>{fmtDate(r.data.lastActivityAt)}</span> },
                { key: 'eraseDueAt', label: 'Erasure', width: 170, render: (r) => (r.data.erasedAt ? <span className="small muted">Erased {timeAgo(r.data.erasedAt)}</span> : <Countdown deadline={r.data.eraseDueAt} startedAt={r.data.lastActivityAt} compact />) },
                { key: 'notice', label: '48-hour notice', width: 170, render: (r) => (r.data.noticeSentAt ? <span className="small">Sent {timeAgo(r.data.noticeSentAt)}</span> : r.data.erasedAt ? <span className="muted">—</span> : <span className="small muted">Due {timeAgo(r.data.noticeDueAt)}</span>) },
                { key: 'status', label: 'Status', width: 150, render: (r) => { const st = STATUS[statusOf(r.data)]; return <span className="stack-sm" style={{ gap: 2 }}><StatusPill status={st.status} label={st.label} />{r.data.note && <span className="tiny muted">{r.data.note}</span>}</span> } },
                { key: 'act', label: '', width: 140, sort: false, render: (r) => (!r.data.erasedAt ? <Button size="sm" variant="ghost" icon={LogIn} onClick={async () => { await login({ id: r.id }); toast(r.data.noticeSentAt ? 'Logged in — erasure cancelled, the clock restarts' : 'Logged in — the clock restarts', 'success') }}>Simulate login</Button> : <Badge>Done</Badge>) },
              ]}
            />
          </Card>
        </>
      )}
    </Page>
  )
}
