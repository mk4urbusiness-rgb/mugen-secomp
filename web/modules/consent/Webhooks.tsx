// Webhooks: tell downstream systems when consent is recorded or withdrawn (signed with HMAC-SHA256).
import { Plus, Send, Webhook } from 'lucide-react'
import { useState } from 'react'
import { useAction, useRecords } from '../../api'
import { Badge, Button, Callout, Card, EmptyState, Field, fmtDateTime, Grid, Modal, MultiSelect, Page, StatusPill, Tag, TextInput, timeAgo, Toggle, toast } from '../../ui'
import { ConsentTabs, shortHash } from './shared'

const EVENTS = [
  { value: 'consent.withdrawn', label: 'consent.withdrawn' },
  { value: 'consent.recorded', label: 'consent.recorded' },
]

export function WebhooksPage() {
  const { items: hooks, loading } = useRecords('consent.webhook')
  const { items: systems } = useRecords('system')
  const test = useAction('consent', 'testWebhook')
  const toggle = useAction('consent', 'toggleWebhook')
  const [adding, setAdding] = useState(false)
  const sysName = (id: string) => systems.find((s) => s.id === id)?.data?.name
  const sorted = [...hooks].sort((a, b) => Number(b.data.active) - Number(a.data.active) || String(a.data.name).localeCompare(String(b.data.name)))

  return (
    <Page
      title="Webhooks"
      subtitle="When someone withdraws consent, the systems that use their data are told straight away, so they stop. Each call is signed with HMAC-SHA256 so the receiver can check it really came from Secomp."
      actions={
        <Button variant="primary" icon={Plus} onClick={() => setAdding(true)}>
          Add webhook
        </Button>
      }
    >
      <ConsentTabs active="webhooks" />
      <Callout tone="info" title="Demo deliveries">
        In this demo the calls are simulated: each delivery is stored with its signature and a 200 response, so you can see what would be sent. Record a withdrawal on the ledger or on the demo website and watch it appear here.
      </Callout>
      {!loading && !hooks.length && (
        <Card>
          <EmptyState icon={Webhook} title="No webhooks yet" text="Add the systems that must act on a withdrawal — your email platform, analytics, the app backend." action={<Button icon={Plus} onClick={() => setAdding(true)}>Add webhook</Button>} />
        </Card>
      )}
      <Grid cols={2}>
        {sorted.map((h) => (
          <Card
            key={h.id}
            icon={Webhook}
            title={h.data.name}
            subtitle={<span className="mono tiny">{h.data.url}</span>}
            actions={<Toggle checked={!!h.data.active} onChange={async (v) => { await toggle({ id: h.id, active: v }); toast(v ? `${h.data.name} switched on` : `${h.data.name} paused`, v ? 'success' : 'info') }} label={h.data.active ? 'On' : 'Paused'} />}
            footer={
              <div className="row-between" style={{ width: '100%' }}>
                <span className="small muted">
                  {h.data.deliveries || 0} deliveries{h.data.lastDeliveryAt ? ` · last ${timeAgo(h.data.lastDeliveryAt)}` : ''}
                </span>
                <Button size="sm" icon={Send} disabled={!h.data.active} onClick={async () => { const d = await test({ id: h.id }); toast(`Test event delivered in ${d.ms} ms (200 OK)`, 'success') }}>
                  Send test event
                </Button>
              </div>
            }
          >
            <div className="stack-sm">
              <div className="small">{h.data.description}</div>
              <div className="row-wrap gap-4">
                {(h.data.events || []).map((e: string) => (
                  <Tag key={e} tone="info">{e}</Tag>
                ))}
                {h.data.systemId && sysName(h.data.systemId) && <Tag>{sysName(h.data.systemId)}</Tag>}
                <Tag>Secret {String(h.data.secret || '').slice(0, 6)}••••{String(h.data.secret || '').slice(-4)}</Tag>
              </div>
              {(h.data.recent || []).length > 0 ? (
                <div className="stack-sm" style={{ gap: 0, border: '1px solid var(--border)', borderRadius: 8 }}>
                  {(h.data.recent || []).slice(0, 5).map((r: any, i: number) => (
                    <div key={r.id} style={{ padding: '7px 10px', borderTop: i ? '1px solid var(--border)' : undefined }}>
                      <div className="row-between" style={{ gap: 8 }}>
                        <span className="small">
                          <span className="mono">{r.event}</span> {r.seq ? <span className="muted">· entry #{r.seq}</span> : <span className="muted">· test</span>}
                        </span>
                        <span className="row" style={{ gap: 6 }}>
                          <StatusPill status="pass" label={`${r.status} · ${r.ms} ms`} size="sm" />
                          <span className="tiny muted" title={fmtDateTime(r.at)}>{timeAgo(r.at)}</span>
                        </span>
                      </div>
                      <div className="tiny muted mono truncate" title={r.signature}>X-Secomp-Signature: {shortHash(r.signature, 40)}</div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="small muted">No deliveries yet.</div>
              )}
              {!h.data.active && <Badge tone="neutral">Paused — events are not sent</Badge>}
            </div>
          </Card>
        ))}
      </Grid>
      {adding && <AddWebhook onClose={() => setAdding(false)} />}
    </Page>
  )
}

function AddWebhook({ onClose }: { onClose: () => void }) {
  const add = useAction('consent', 'addWebhook')
  const [name, setName] = useState('')
  const [url, setUrl] = useState('https://')
  const [events, setEvents] = useState<string[]>(['consent.withdrawn'])
  return (
    <Modal
      open
      onClose={onClose}
      title="Add a webhook"
      subtitle="Secomp will POST a signed JSON event to this address."
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            onClick={async () => {
              await add({ name, url, events })
              toast('Webhook added — use “Send test event” to try it', 'success')
              onClose()
            }}
          >
            Add webhook
          </Button>
        </>
      }
    >
      <div className="stack">
        <Field label="Name" hint="Which system receives it, e.g. “CRM unsubscribe sync”">
          <TextInput value={name} onChange={setName} autoFocus />
        </Field>
        <Field label="Address" required>
          <TextInput value={url} onChange={setUrl} placeholder="https://…" />
        </Field>
        <Field label="Events">
          <MultiSelect value={events} onChange={setEvents} options={EVENTS} />
        </Field>
      </div>
    </Modal>
  )
}
