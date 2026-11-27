import { CalendarClock, CircleCheck, Clock, Download, ExternalLink, FileText, ListChecks, Mail, Plus, Signature, Sparkles, Trash } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useAction, useCatalog, useOrgPath, useRecord, useRecords } from '../../api'
import {
  AiCard,
  Badge,
  Button,
  Callout,
  Card,
  ConfirmButton,
  CopyButton,
  DateInput,
  EmptyState,
  Field,
  FormRow,
  IconButton,
  KeyValue,
  LoadingBlock,
  Markdown,
  Modal,
  NumberInput,
  Page,
  PersonSelect,
  ProgressBar,
  Select,
  StatusPill,
  Table,
  TextArea,
  TextInput,
  fmtDate,
  fmtDateTime,
  timeAgo,
  toast,
  usePeopleMap,
} from '../../ui'
import { downloadText, Split } from '../vendors/shared'
import { countryName } from '../vendors/rules'
import { KIND_LONG, MODULE_CODE, renewalInfo, STATUS_INFO } from './rules'
import { ContractStatus, KindBadge, ModuleBadge, RenewalBadge, VERDICT } from './shared'

const GENERATED = ['scc', 'idta', 'uk_addendum', 'intra_group']

export function ContractPage() {
  const { id = '' } = useParams()
  const p = useOrgPath()
  const nav = useNavigate()
  const catalog = useCatalog()
  const { rec: c, loading } = useRecord('contracts.contract', id)
  const { rec: vendor } = useRecord('vendor', c?.data?.counterpartyVendorId || null)
  const { items: flows } = useRecords('flow')
  const check = useAction('contracts', 'check')
  const review = useAction('contracts', 'review')
  const decide = useAction('contracts', 'reviewDecision')
  const update = useAction('contracts', 'update')
  const renew = useAction('contracts', 'renew')
  const terminate = useAction('contracts', 'terminate')
  const [text, setText] = useState('')
  const [loadedFor, setLoadedFor] = useState<string | null>(null)
  const [reviewing, setReviewing] = useState(false)
  const [signing, setSigning] = useState(false)
  const [editing, setEditing] = useState(false)
  useEffect(() => {
    if (c && loadedFor !== c.id) {
      setText(c.data.text || '')
      setLoadedFor(c.id)
    }
  }, [c, loadedFor])

  if (loading && !c) return <LoadingBlock />
  if (!c) return <EmptyState title="Contract not found" action={<Button to={p('contracts')}>Back to contracts</Button>} />
  const d = c.data
  const generated = GENERATED.includes(d.kind) && !!d.documentId
  const linkedFlows = flows.filter((f) => (d.flowIds || []).includes(f.id))
  const r = renewalInfo(d)
  const pb = d.playbook
  const rv = d.review
  const signers: any[] = d.signers || []
  const changed = text !== (d.text || '')

  async function runCheck() {
    const res = await check({ id, text })
    const pbr = res.data.playbook
    toast(`Playbook: ${pbr.present} of ${pbr.present + pbr.missing} clauses found${pbr.missing ? ` — ${pbr.missing} missing` : ''}`, pbr.missing ? 'warning' : 'success')
  }
  async function runReview() {
    setReviewing(true)
    try {
      if (changed) await check({ id, text })
      await review({ id })
      toast('AI review ready — check each suggested change', 'success')
    } finally {
      setReviewing(false)
    }
  }

  return (
    <Page
      title={d.title}
      subtitle={`${KIND_LONG[d.kind] || 'Contract'} · ${vendor?.data?.name || d.counterpartyName || 'No counterparty'}`}
      back={{ to: p('contracts'), label: 'Contracts' }}
      badge={<ContractStatus status={d.status} />}
      actions={
        <>
          {d.status !== 'signed' && (
            <ConfirmButton variant="ghost" confirmVariant="primary" title="Record as signed?" confirmLabel="Mark as signed" confirm="Use this when the contract was signed outside Secomp (on paper or in another tool)." onConfirm={async () => (await update({ id, patch: { status: 'signed' } }), toast('Marked as signed', 'success'))}>
              Signed elsewhere
            </ConfirmButton>
          )}
          {d.status !== 'signed' && d.status !== 'terminated' && (
            <Button variant="primary" icon={Signature} onClick={() => setSigning(true)}>
              Send for signature
            </Button>
          )}
          {d.status === 'signed' && (
            <Button icon={CalendarClock} onClick={async () => (await renew({ id, months: 12 }), toast('Renewed for 12 months', 'success'))}>
              Renew 12 months
            </Button>
          )}
        </>
      }
    >
      <Split>
        <div className="stack">
          {d.status === 'signed' && (
            <Callout tone="success" icon={CircleCheck} title={`Signed${d.signedAt ? ` on ${fmtDate(d.signedAt)}` : ''}`}>
              {d.signedBy ? `By ${d.signedBy}. ` : ''}
              {d.signedHash ? (
                <>
                  Signature reference <span className="mono">{String(d.signedHash).slice(0, 16)}</span>.
                </>
              ) : null}
              {vendor && d.kind === 'dpa' ? ` ${vendor.data.name}'s DPA status is now signed.` : ''}
              {linkedFlows.length && GENERATED.includes(d.kind) ? ` Covers ${linkedFlows.length} transfer${linkedFlows.length === 1 ? '' : 's'}.` : ''}
            </Callout>
          )}

          {generated ? (
            <Card
              title="Generated document"
              icon={FileText}
              subtitle="Assembled from the register: parties, Annex I facts, security measures and sub-processors."
              actions={
                <>
                  <CopyButton text={d.text || ''} label="Copy" />
                  <Button size="sm" icon={Download} onClick={() => downloadText(`${d.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.md`, d.text || '', 'text/markdown')}>
                    Download
                  </Button>
                </>
              }
            >
              <div className="vx-scroll">
                <Markdown text={d.text || ''} />
              </div>
            </Card>
          ) : (
            <Card
              title="Contract text"
              icon={FileText}
              subtitle="Paste the text, then run the playbook check (rules) or the AI clause review."
              actions={changed ? <Badge tone="warning" size="sm">Unsaved changes</Badge> : undefined}
              footer={
                <div className="row row-wrap gap-4">
                  <Button icon={ListChecks} onClick={runCheck} disabled={!text.trim()}>
                    {changed ? 'Save and run playbook check' : 'Run playbook check'}
                  </Button>
                  <Button variant="ai" icon={Sparkles} onClick={runReview} disabled={!text.trim()} loading={reviewing}>
                    Review with AI
                  </Button>
                </div>
              }
            >
              <TextArea value={text} onChange={setText} rows={12} mono placeholder="Paste the DPA or MSA text here…" />
            </Card>
          )}

          {!generated && pb && (
            <Card title="Playbook check" icon={ListChecks} subtitle={`Rules: each clause is looked for by its key phrases. Checked ${timeAgo(pb.at)}${pb.by ? ` by ${pb.by}` : ''}.`} padded={false}>
              <div style={{ padding: '12px 16px 4px' }}>
                <ProgressBar value={pb.present} max={pb.present + pb.missing} tone={pb.missing ? 'warning' : 'success'} label={`${pb.present} of ${pb.present + pb.missing} clauses found`} />
              </div>
              <Table
                dense
                rows={pb.results || []}
                rowKey={(x: any) => x.key}
                columns={[
                  {
                    key: 'title',
                    label: 'Clause',
                    render: (x: any) => (
                      <div>
                        <div className="small strong">{x.title}</div>
                        <div className="muted tiny">{x.ref}</div>
                      </div>
                    ),
                  },
                  { key: 'present', label: 'Result', width: 100, render: (x: any) => (x.present ? <StatusPill size="sm" status="present" label="Present" tone="success" /> : <StatusPill size="sm" status="missing" label="Missing" tone="danger" />) },
                  {
                    key: 'matched',
                    label: 'Found / suggested wording',
                    render: (x: any) =>
                      x.present ? (
                        <span className="muted tiny">Found: “{x.matched.join('”, “')}”</span>
                      ) : (
                        <div className="vx-redline tiny">{x.fallback}</div>
                      ),
                  },
                ]}
              />
            </Card>
          )}

          {!generated && reviewing && <AiCard title="Reviewing each clause…" loading />}
          {!generated && rv && !reviewing && (
            <AiCard
              title={`AI clause review — ${rv.counts.missing} missing, ${rv.counts.weak} weak, ${rv.counts.present} fine`}
              body={rv.summary}
              confidence={rv.confidence}
              reason="Each playbook clause (GDPR Art. 28(3), breach notice, sub-processors, audits, deletion, DPDP s.8) compared with the text. A person checks every redline before it is sent."
              status={rv.status === 'accepted' ? 'accepted' : rv.status === 'dismissed' ? 'dismissed' : null}
              acceptLabel={vendor?.data?.contactEmail && rv.counts.missing + rv.counts.weak > 0 ? `Accept and send redlines to ${vendor.data.contactName || vendor.data.contactEmail}` : 'Accept'}
              onAccept={async () => {
                const res = await decide({ id, accept: true })
                toast(res.data.redlinesSentTo ? `Redlines emailed to ${res.data.redlinesSentTo} — status: negotiating` : 'Review accepted', 'success')
              }}
              onDismiss={async () => (await decide({ id, accept: false }), toast('Review dismissed'))}
              onRegenerate={runReview}
            >
              <div className="stack-sm mt-8">
                {(rv.items || [])
                  .filter((i: any) => i.verdict !== 'present')
                  .map((i: any) => (
                    <div key={i.key} className="vx-doc">
                      <div className="row row-between" style={{ gap: 8 }}>
                        <div>
                          <span className="small strong">{i.title}</span> <span className="muted tiny">{i.ref}</span>
                        </div>
                        <StatusPill size="sm" status={i.verdict} label={VERDICT[i.verdict]?.label} tone={VERDICT[i.verdict]?.tone as any} />
                      </div>
                      {i.quote && <div className="vx-quote small mt-8">“{i.quote}”</div>}
                      <div className="small mt-8">{i.comment}</div>
                      {i.redline && (
                        <div className="mt-8">
                          <div className="muted tiny">Suggested wording</div>
                          <div className="vx-redline small">{i.redline}</div>
                        </div>
                      )}
                    </div>
                  ))}
                <div className="muted tiny">
                  Covered: {(rv.items || []).filter((i: any) => i.verdict === 'present').map((i: any) => i.title).join(' · ') || 'none'}
                </div>
              </div>
            </AiCard>
          )}

          {d.redlineMd && (
            <Card title={d.redlinesSentTo ? `Redlines sent to ${d.redlinesSentTo}` : 'Accepted redlines'} icon={Mail} subtitle={d.redlinesSentAt ? fmtDateTime(d.redlinesSentAt) : undefined}>
              <Markdown text={d.redlineMd} compact />
            </Card>
          )}
        </div>

        <div className="stack">
          <Card title="Details" actions={<Button size="sm" variant="ghost" onClick={() => setEditing(true)}>Edit</Button>}>
            <KeyValue
              cols={1}
              items={[
                { label: 'Kind', value: <KindBadge kind={d.kind} module={d.sccModule} /> },
                { label: 'Counterparty', value: vendor ? <span className="clickable strong" onClick={() => nav(p(`vendors/${vendor.id}`))}>{vendor.data.name}</span> : d.counterpartyName || '—' },
                { label: 'Status', value: <ContractStatus status={d.status} /> },
                { label: 'Effective', value: d.effectiveDate ? fmtDate(d.effectiveDate) : '—' },
                {
                  label: 'Ends',
                  value: (
                    <div>
                      <div>{d.expiryDate ? fmtDate(d.expiryDate) : 'No end date'}</div>
                      <RenewalBadge c={d} />
                    </div>
                  ),
                },
                { label: 'Notice period', value: `${d.renewalNoticeDays ?? 0} days${r.noticeDate && d.status === 'signed' ? ` · give notice by ${fmtDate(r.noticeDate)}` : ''}` },
                d.sccModule ? { label: 'SCC module', value: <ModuleBadge module={d.sccModule} /> } : null,
                d.roles ? { label: 'Roles', value: `Exporter ${d.roles.exporter} → importer ${d.roles.importer} (${MODULE_CODE[d.sccModule] || ''})` } : null,
                d.notes ? { label: 'Notes', value: <span className="small">{d.notes}</span> } : null,
              ]}
            />
          </Card>

          {linkedFlows.length > 0 && (
            <Card title="Transfers it covers">
              <div className="stack-sm">
                {linkedFlows.map((f) => (
                  <div key={f.id}>
                    <div className="small strong">
                      {f.data.sourceLabel} → {f.data.destLabel}
                    </div>
                    <div className="muted tiny">
                      {countryName(catalog, f.data.sourceCountry)} → {countryName(catalog, f.data.destCountry)} · mechanism {String(f.data.mechanism || 'none').replace(/_/g, ' ')}
                      {f.data.mechanismRef === c.id ? ' (this contract)' : ''}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}

          <Card title="Signatures" icon={Signature} actions={d.status !== 'signed' && d.status !== 'terminated' ? <Button size="sm" icon={Plus} onClick={() => setSigning(true)}>Add signer</Button> : undefined}>
            {signers.length === 0 ? (
              <div className="muted small">{d.status === 'signed' ? 'Signed outside Secomp — the signed copy is on file.' : 'Nobody has been asked to sign yet.'}</div>
            ) : (
              <div className="stack-sm">
                {signers.map((s) => (
                  <div key={s.id} className="vx-doc">
                    <div className="row row-between" style={{ gap: 8 }}>
                      <div>
                        <div className="small strong">{s.name || s.email}</div>
                        <div className="muted tiny">
                          {s.email} · {s.party === 'us' ? 'our side' : 'counterparty'}
                          {s.title ? ` · ${s.title}` : ''}
                        </div>
                      </div>
                      {s.signedAt ? <StatusPill size="sm" status="signed" label="Signed" tone="success" /> : s.declinedAt ? <StatusPill size="sm" status="declined" label="Asked for changes" tone="warning" /> : <StatusPill size="sm" status="pending" label="Waiting" tone="info" />}
                    </div>
                    {s.signedAt && <div className="muted tiny mt-8">Signed {fmtDateTime(s.signedAt)} as “{s.signedName}” · ref {String(s.hash || '').slice(0, 12)}</div>}
                    {s.declinedAt && <div className="small mt-8">“{s.declineReason}”</div>}
                    {!s.signedAt && s.url && (
                      <div className="row gap-4 mt-8">
                        <CopyButton text={`${location.origin}${s.url}`} label="Copy link" />
                        <Button size="sm" icon={ExternalLink} onClick={() => window.open(`${s.url}?code=246810`, '_blank')}>
                          Open as signer
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>

          {(d.renewals || []).length > 0 && (
            <Card title="Renewals" icon={Clock}>
              {(d.renewals || []).map((x: any, i: number) => (
                <div key={i} className="small">
                  {fmtDate(x.at)} — extended to {fmtDate(x.to)} by {x.by}
                </div>
              ))}
            </Card>
          )}

          {d.status !== 'terminated' && (
            <div className="row">
              <ConfirmButton variant="ghost" icon={Trash} size="sm" title="Terminate this contract?" confirmLabel="Terminate" confirm="The contract is kept for the record but no longer counts as in force." onConfirm={async () => (await terminate({ id }), toast('Contract terminated'))}>
                Terminate
              </ConfirmButton>
            </div>
          )}
        </div>
      </Split>
      <SignModal open={signing} onClose={() => setSigning(false)} c={c} vendor={vendor} />
      <EditModal open={editing} onClose={() => setEditing(false)} c={c} />
    </Page>
  )
}

function SignModal({ open, onClose, c, vendor }: { open: boolean; onClose: () => void; c: any; vendor: any }) {
  const send = useAction('contracts', 'sendForSignature')
  const { map } = usePeopleMap()
  const [rows, setRows] = useState<any[] | null>(null)
  const [pick, setPick] = useState('')
  const [sent, setSent] = useState<any[] | null>(null)
  const pending = (c.data.signers || []).filter((s: any) => !s.signedAt)
  const initial = vendor?.data?.contactEmail && !pending.some((s: any) => s.email === vendor.data.contactEmail) ? [{ name: vendor.data.contactName || '', email: vendor.data.contactEmail, party: 'counterparty', title: '' }] : []
  const list = rows ?? initial
  const setRow = (i: number, k: string, v: any) => setRows(list.map((r, j) => (j === i ? { ...r, [k]: v } : r)))
  const close = () => {
    setRows(null)
    setSent(null)
    setPick('')
    onClose()
  }
  return (
    <Modal
      open={open}
      onClose={close}
      title={sent ? 'Sent for signature' : 'Send for signature'}
      subtitle={sent ? undefined : 'Each signer gets a private link: they read a summary, confirm they can sign, and type their name.'}
      icon={Signature}
      width={680}
      footer={
        sent ? (
          <Button variant="primary" onClick={close}>
            Done
          </Button>
        ) : (
          <>
            <Button variant="ghost" onClick={close}>
              Cancel
            </Button>
            <Button
              variant="primary"
              icon={Signature}
              disabled={!list.some((r) => String(r.email || '').includes('@'))}
              onClick={async () => {
                const res = await send({ id: c.id, signers: list })
                const fresh = (res.data.signers || []).filter((s: any) => !s.signedAt && list.some((r) => r.email === s.email))
                setSent(fresh)
                toast(`Signature links emailed to ${fresh.map((s: any) => s.email).join(', ')}`, 'success')
              }}
            >
              Send links
            </Button>
          </>
        )
      }
    >
      {sent ? (
        <div className="stack-sm">
          <Callout tone="success">The emails are in the demo mailbox. You can also open each link here.</Callout>
          {sent.map((s) => (
            <div key={s.id} className="row row-between vx-doc">
              <div>
                <div className="small strong">{s.name || s.email}</div>
                <div className="muted tiny">{s.email}</div>
              </div>
              <div className="row gap-4">
                <CopyButton text={`${location.origin}${s.url}`} label="Copy" />
                <Button size="sm" icon={ExternalLink} onClick={() => window.open(`${s.url}?code=246810`, '_blank')}>
                  Open
                </Button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="stack">
          {pending.length > 0 && <Callout tone="info">Already waiting for: {pending.map((s: any) => s.name || s.email).join(', ')}.</Callout>}
          {list.map((r, i) => (
            <FormRow key={i} cols={4}>
              <Field label="Name">
                <TextInput value={r.name} onChange={(v) => setRow(i, 'name', v)} />
              </Field>
              <Field label="Email">
                <TextInput value={r.email} onChange={(v) => setRow(i, 'email', v)} type="email" />
              </Field>
              <Field label="Signs for">
                <Select value={r.party} onChange={(v) => setRow(i, 'party', v)} options={[{ value: 'counterparty', label: 'Counterparty' }, { value: 'us', label: 'Our side' }]} allowEmpty={false} />
              </Field>
              <Field label=" ">
                <IconButton icon={Trash} label="Remove signer" onClick={() => setRows(list.filter((_, j) => j !== i))} />
              </Field>
            </FormRow>
          ))}
          <FormRow cols={2}>
            <Field label="Add someone from our side">
              <PersonSelect
                value={pick}
                onChange={(pid) => {
                  const per = map.get(pid)
                  if (per) setRows([...list, { name: per.data.name, email: per.data.email, personId: per.id, party: 'us', title: per.data.title || '' }])
                  setPick('')
                }}
                placeholder="Choose a person…"
              />
            </Field>
            <Field label="Or someone else">
              <Button icon={Plus} onClick={() => setRows([...list, { name: '', email: '', party: 'counterparty', title: '' }])}>
                Add a signer
              </Button>
            </Field>
          </FormRow>
        </div>
      )}
    </Modal>
  )
}

function EditModal({ open, onClose, c }: { open: boolean; onClose: () => void; c: any }) {
  const update = useAction('contracts', 'update')
  const [f, setF] = useState<any>(null)
  const d = c.data
  const cur = f || { title: d.title, status: d.status, effectiveDate: d.effectiveDate ? d.effectiveDate.slice(0, 10) : '', expiryDate: d.expiryDate ? d.expiryDate.slice(0, 10) : '', renewalNoticeDays: d.renewalNoticeDays ?? 60, notes: d.notes || '' }
  const set = (k: string) => (v: any) => setF({ ...cur, [k]: v })
  const close = () => {
    setF(null)
    onClose()
  }
  return (
    <Modal
      open={open}
      onClose={close}
      title="Edit contract details"
      width={620}
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={async () => {
              await update({ id: c.id, patch: cur })
              toast('Contract updated', 'success')
              close()
            }}
          >
            Save
          </Button>
        </>
      }
    >
      <div className="stack">
        <Field label="Title">
          <TextInput value={cur.title} onChange={set('title')} />
        </Field>
        <FormRow cols={2}>
          <Field label="Status">
            <Select value={cur.status} onChange={set('status')} options={Object.entries(STATUS_INFO).map(([value, s]) => ({ value, label: s.label }))} allowEmpty={false} />
          </Field>
          <Field label="Notice period">
            <NumberInput value={cur.renewalNoticeDays} onChange={set('renewalNoticeDays')} min={0} suffix="days" />
          </Field>
        </FormRow>
        <FormRow cols={2}>
          <Field label="Effective">
            <DateInput value={cur.effectiveDate} onChange={set('effectiveDate')} />
          </Field>
          <Field label="Ends">
            <DateInput value={cur.expiryDate} onChange={set('expiryDate')} />
          </Field>
        </FormRow>
        <Field label="Notes">
          <TextArea value={cur.notes} onChange={set('notes')} rows={3} />
        </Field>
      </div>
    </Modal>
  )
}
