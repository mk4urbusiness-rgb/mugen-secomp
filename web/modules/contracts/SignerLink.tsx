// The signer's side: /l/:token for links of kind 'contract_signer'. Read a summary, confirm, type your name, sign.
import { CircleCheck, FileText, PenLine, Signature } from 'lucide-react'
import { useMemo, useState } from 'react'
import { linkApi } from '../../api'
import type { LinkInfo } from '../../shell/types'
import { Button, Callout, Card, Checkbox, Field, FormRow, KeyValue, LoadingBlock, Markdown, Modal, TextArea, TextInput, fmtDate, fmtDateTime, toast } from '../../ui'
import { VxStyles } from '../vendors/shared'
import { KIND_LONG } from './rules'
import { ContractStatus, ModuleBadge } from './shared'

export function SignerLink({ link }: { link: LinkInfo }) {
  const api = useMemo(() => linkApi(link.token), [link.token])
  const { rec: c } = api.useRecord('contracts.contract', link.subjectId)
  const sign = api.useAction('contracts', 'sign')
  const decline = api.useAction('contracts', 'decline')
  const [agree, setAgree] = useState(false)
  const [name, setName] = useState(link.name || '')
  const [title, setTitle] = useState('')
  const [asking, setAsking] = useState(false)
  const [reason, setReason] = useState('')
  if (!c) return <LoadingBlock text="Opening the agreement…" />
  const d = c.data
  const orgName = link.org?.name || 'Our client'
  const me = (d.signers || []).find((s: any) => s.linkId === link.id)
  const others = (d.signers || []).filter((s: any) => s.linkId !== link.id)
  const party = me?.party === 'us' ? link.orgRec?.data?.legalName || orgName : d.counterpartyName || 'your organisation'
  const signed = !!me?.signedAt
  return (
    <div className="stack">
      <VxStyles />
      {signed ? (
        <Callout tone="success" icon={CircleCheck} title="You signed this agreement">
          Signed on {fmtDateTime(me.signedAt)} as “{me.signedName}”. Signature reference <span className="mono">{String(me.hash || '').slice(0, 16)}</span>. A copy was emailed to {link.email}.
          {d.status === 'signed' ? ' All parties have signed — the agreement is in force.' : ` Waiting for: ${others.filter((s: any) => !s.signedAt).map((s: any) => s.name || s.email).join(', ') || 'nobody'}.`}
        </Callout>
      ) : (
        <Callout tone="info" icon={PenLine} title={`${orgName} asks you to sign`}>
          Please read the summary and the document below. Signing takes a minute: tick the statement, type your name and press Sign.
        </Callout>
      )}

      <Card title={d.title} icon={FileText} subtitle={d.kind === 'other' ? 'Agreement' : KIND_LONG[d.kind] || 'Agreement'} actions={<ContractStatus status={d.status} />}>
        <KeyValue
          items={[
            { label: 'Between', value: `${link.orgRec?.data?.legalName || orgName} and ${d.counterpartyName || '—'}`, full: true },
            { label: 'You sign for', value: party },
            { label: 'Effective', value: d.effectiveDate ? fmtDate(d.effectiveDate) : 'On the date of the last signature' },
            d.expiryDate ? { label: 'Ends', value: fmtDate(d.expiryDate) } : null,
            d.sccModule ? { label: 'SCC module', value: <ModuleBadge module={d.sccModule} /> } : null,
            { label: 'Other signers', value: others.length ? others.map((s: any) => `${s.name || s.email}${s.signedAt ? ' ✓' : ''}`).join(', ') : 'None' },
          ]}
        />
        {d.text ? (
          <div className="vx-scroll mt-16" style={{ border: '1px solid var(--border)', borderRadius: 8, padding: 14, background: 'var(--surface-2, #f9fafb)' }}>
            {d.documentId ? <Markdown text={d.text} /> : <pre className="small" style={{ whiteSpace: 'pre-wrap', margin: 0, fontFamily: 'var(--font)' }}>{d.text}</pre>}
          </div>
        ) : (
          <div className="muted small mt-16">The full text was shared with you separately.</div>
        )}
      </Card>

      {!signed && d.status !== 'signed' && (
        <Card title="Sign" icon={Signature}>
          <div className="stack">
            <Checkbox checked={agree} onChange={setAgree} label={`I have read “${d.title}” and I am authorised to sign it on behalf of ${party}.`} />
            <FormRow cols={2}>
              <Field label="Your full name" required>
                <TextInput value={name} onChange={setName} placeholder="Type your name" />
              </Field>
              <Field label="Your job title">
                <TextInput value={title} onChange={setTitle} placeholder="e.g. Privacy Counsel" />
              </Field>
            </FormRow>
            <div className="row row-between row-wrap" style={{ gap: 8 }}>
              <Button variant="ghost" onClick={() => setAsking(true)}>
                Ask for changes instead
              </Button>
              <Button
                variant="primary"
                size="lg"
                icon={Signature}
                disabled={!agree || name.trim().length < 3}
                onClick={async () => {
                  await sign({ name, title, agree })
                  toast('Signed — thank you', 'success')
                }}
              >
                Sign
              </Button>
            </div>
            <div className="muted tiny">Your name, the time and a fingerprint of the document are recorded as your electronic signature.</div>
          </div>
        </Card>
      )}

      <Modal
        open={asking}
        onClose={() => setAsking(false)}
        title="Ask for changes"
        footer={
          <>
            <Button variant="ghost" onClick={() => setAsking(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={reason.trim().length < 3}
              onClick={async () => {
                await decline({ reason })
                toast(`${orgName} has been told what you want to change`, 'success')
                setAsking(false)
              }}
            >
              Send
            </Button>
          </>
        }
      >
        <Field label="What needs to change?">
          <TextArea value={reason} onChange={setReason} rows={4} placeholder="e.g. We can offer 48-hour breach notice, not 24." />
        </Field>
      </Modal>
    </div>
  )
}
