// Web module: rights — privacy requests, UK complaints, the public request portal and the system owner's link page.
import { CheckCircle2, Database, Inbox } from 'lucide-react'
import { useState } from 'react'
import { linkApi } from '../../api'
import type { LinkInfo, WebModule } from '../../shell/types'
import { Badge, Button, Callout, Card, Countdown, Field, KeyValue, RadioCards, TextArea, toast } from '../../ui'
import { ComplaintsPage } from './ComplaintsPage'
import { DownloadPage, RequestPortal, RequestStatusPage } from './Portal'
import { RequestPage } from './RequestPage'
import { RequestsPage } from './RequestsPage'
import { typeLabel } from './shared'

/** /l/:token for a system owner: "what does your system hold about this person?" */
function OwnerSearchPage({ link }: { link: LinkInfo }) {
  const t = link.subject
  const [found, setFound] = useState('yes')
  const [summary, setSummary] = useState('')
  const [done, setDone] = useState(false)
  if (!t) return <Card>This search is no longer available.</Card>
  const d = t.data
  if (done || d.status === 'done')
    return (
      <Card>
        <div className="stack" style={{ alignItems: 'center', textAlign: 'center', padding: '16px 0' }}>
          <CheckCircle2 size={36} color="#059669" />
          <h2 style={{ margin: 0 }}>Thank you</h2>
          <div className="muted">Your answer for {d.systemName} is with the privacy team. You can close this page.</div>
        </div>
      </Card>
    )
  return (
    <div className="stack">
      <Card title={`Search ${d.systemName} for a privacy request`} icon={Database} subtitle={`Request ${d.ref} · ${typeLabel(d.requestType)}`}>
        <div className="stack">
          <div>
            {link.orgRec?.data?.name || 'We'} received a <strong>{typeLabel(d.requestType).toLowerCase()} request</strong>. Our register says <strong>{d.systemName}</strong> may hold this person's data ({(d.activityRefs || []).join(', ')}). Please search for them and tell us what you find.
          </div>
          <KeyValue
            items={[
              { label: 'Person', value: d.requesterName },
              { label: 'Email', value: d.requesterEmail || '—' },
              { label: 'Mobile', value: d.requesterPhone || '—' },
              { label: 'Please answer by', value: <Countdown deadline={d.dueAt} compact /> },
            ]}
          />
          {d.details && <Callout tone="neutral" title="What they asked">“{d.details}”</Callout>}
          {d.requestType === 'erasure' && <Callout tone="warning">This is an erasure request: delete what you find, unless the law makes you keep it — then say so below.</Callout>}
        </div>
      </Card>
      <Card title="Your answer">
        <div className="stack">
          <RadioCards value={found} onChange={setFound} cols={2} options={[{ value: 'yes', label: 'I found data', hint: d.requestType === 'erasure' ? 'And deleted it' : 'Describe it below' }, { value: 'no', label: 'Nothing found', hint: 'I searched by email and phone' }]} />
          <Field label={found === 'yes' ? 'What did you find (or do)?' : 'How did you search?'}>
            <TextArea value={summary} onChange={setSummary} rows={3} placeholder={found === 'yes' ? 'e.g. 2 tickets from March 2026, exported as PDF' : 'e.g. Searched by email and mobile — no match'} />
          </Field>
          <div>
            <Button
              variant="primary"
              onClick={async () => {
                await linkApi(link.token).action('rights', 'answer', { found: found === 'yes', summary })
                toast('Thank you — answer sent')
                setDone(true)
                link.reload()
              }}
            >
              Send my answer
            </Button>
          </div>
          <div className="muted tiny">
            <Badge tone="neutral" size="sm">
              Private
            </Badge>{' '}
            Only the privacy team sees your answer. It is stored with the request for the audit trail.
          </div>
        </div>
      </Card>
    </div>
  )
}

export const module: WebModule = {
  id: 'rights',
  nav: [{ label: 'Privacy requests', path: 'rights', group: 'phase4', icon: Inbox, order: 20 }],
  routes: [
    { path: 'rights', element: <RequestsPage /> },
    { path: 'rights/complaints', element: <ComplaintsPage /> },
    { path: 'rights/:id', element: <RequestPage /> },
  ],
  publicPages: { request: RequestPortal, 'request-status': RequestStatusPage, download: DownloadPage },
  publicLinks: [
    { page: 'request', label: 'Make a privacy request', description: 'See, correct or delete your data, withdraw consent or raise a grievance' },
    { page: 'request-status', label: 'Check a request', description: 'Track a request with your reference number' },
  ],
  linkPages: { rights_search: OwnerSearchPage },
}
