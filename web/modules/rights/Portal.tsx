// Public pages: request portal (/p/:slug/request), request status (/p/:slug/request-status?ref=)
// and the one-time secure download (/p/:slug/download?ref=&t=).
import { CheckCircle2, Download, FileDown, KeyRound, Lock, Mail, Search, ShieldCheck } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { publicApi, useCatalog } from '../../api'
import type { PublicOrg } from '../../shell/types'
import { Badge, Button, Callout, Card, Countdown, EmptyState, Field, FormRow, KeyValue, LoadingBlock, Markdown, RadioCards, Select, Stepper, TextArea, TextInput, Timeline, Wizard, fmtDate, fmtDateTime } from '../../ui'
import { LAW_LABEL, PORTAL_LABEL, categoryOptions, countryOptions, regimeFor, rightsFor } from './shared'

const wrap = { maxWidth: 720, margin: '0 auto', width: '100%' } as const

function CodeStep({ sentTo, demoCode, onVerify, onResend, label = 'Confirm it is you' }: { sentTo: string; demoCode: string; onVerify: (code: string) => Promise<any>; onResend?: () => Promise<any>; label?: string }) {
  const [code, setCode] = useState('')
  return (
    <Card>
      <div className="stack" style={{ alignItems: 'center', textAlign: 'center', padding: '12px 0' }}>
        <KeyRound size={28} color="var(--primary, #4f46e5)" />
        <h2 style={{ margin: 0 }}>{label}</h2>
        <div className="muted">We sent a 6-digit code to {sentTo}. Enter it below.</div>
        <Callout tone="warning" icon={KeyRound}>
          Demo code:{' '}
          <span className="demo-code" onClick={() => setCode(demoCode)} title="Click to fill in">
            {demoCode}
          </span>{' '}
          (any 6 digits work)
        </Callout>
        <div style={{ width: '100%', maxWidth: 300 }}>
          <TextInput value={code} onChange={(v) => setCode(v.replace(/[^\d]/g, '').slice(0, 6))} placeholder="••••••" className="code-input" autoFocus onEnter={() => code.length === 6 && onVerify(code)} />
        </div>
        <Button variant="primary" size="lg" disabled={code.length !== 6} onClick={() => onVerify(code)} style={{ minWidth: 200 }}>
          Continue
        </Button>
        {onResend && (
          <Button variant="link" size="sm" onClick={onResend}>
            Send the code again
          </Button>
        )}
        <div className="muted tiny">
          <Lock size={11} style={{ verticalAlign: '-1px' }} /> We check who you are with details you already gave us. We never ask for Aadhaar or a passport just to verify you.
        </div>
      </div>
    </Card>
  )
}

// ------------------------------------------------------------------ request portal
export function RequestPortal({ org }: { org: PublicOrg }) {
  const catalog = useCatalog()
  const api = publicApi(org.slug)
  const [f, setF] = useState<any>({ country: org.country || 'IN', relationship: 'self', subjectCategory: categoryOptions(org.sector)[0]?.value })
  const [started, setStarted] = useState<any>(null)
  const [done, setDone] = useState<any>(null)
  const set = (k: string) => (v: any) => setF((s: any) => ({ ...s, [k]: v }))
  const regime = regimeFor(f.country, org.region)
  const rights = rightsFor(catalog, regime)
  const rule = catalog.dsrRules?.find((r: any) => r.regime === regime)
  const days = regime === 'dpdp' ? org.dsrPublishedDays || 30 : null

  if (done)
    return (
      <div style={wrap} className="stack">
        <Card>
          <div className="stack" style={{ alignItems: 'center', textAlign: 'center', padding: '16px 0' }}>
            <CheckCircle2 size={36} color="#059669" />
            <h2 style={{ margin: 0 }}>{done.complaint ? 'We have your complaint' : 'We have your request'}</h2>
            <div className="muted">Your reference number</div>
            <div className="mono" style={{ fontSize: 26, fontWeight: 700, letterSpacing: 1 }}>
              {done.ref}
            </div>
            {done.complaint ? (
              <div>We will acknowledge it by <strong>{fmtDate(done.ackBy)}</strong> and then tell you the outcome.</div>
            ) : (
              <>
                <div>
                  We will answer by <strong>{fmtDate(done.dueAt)}</strong> ({LAW_LABEL[done.regime] || done.regime}).
                </div>
                <Button variant="primary" to={`/p/${org.slug}/request-status?ref=${encodeURIComponent(done.ref)}`} icon={Search}>
                  Check the status
                </Button>
              </>
            )}
            <div className="muted small">We also emailed this to you. Keep the reference number — you need it to check the status.</div>
          </div>
        </Card>
        {!done.complaint && (
          <Card title="What happens next">
            <Timeline
              items={[
                { title: 'We look up where your data is', detail: 'Our record of processing tells us which systems hold data about people like you.', tone: 'success' },
                { title: 'Each system is searched', detail: 'Some systems answer automatically; the owners of the others get a task with a deadline.' },
                { title: 'A person checks the answer', detail: "Our privacy team reviews it and removes other people's details." },
                { title: 'You get a secure link', detail: 'It works once, expires after 7 days and asks for a one-time code.' },
              ]}
            />
          </Card>
        )}
      </div>
    )

  if (started)
    return (
      <div style={wrap}>
        <CodeStep
          sentTo={started.sentTo}
          demoCode={started.demoCode}
          onVerify={async (code) => setDone(await api.action('rights', 'verify', { ref: started.ref, code }))}
          onResend={async () => {
            const r = await api.action('rights', 'resendCode', { ref: started.ref })
            setStarted({ ...started, sentTo: r.sentTo })
          }}
        />
      </div>
    )

  const typeOptions = rights.map((r) => ({ value: r.code, label: PORTAL_LABEL[r.code]?.label || r.label, hint: `${PORTAL_LABEL[r.code]?.hint || r.label} · ${r.ref}` }))
  const contact = org.contacts.find((c) => c.kind === 'dpo') || org.contacts[0]
  return (
    <div style={wrap} className="stack">
      <div>
        <h1 style={{ margin: '0 0 4px' }}>Make a privacy request</h1>
        <div className="muted">
          Ask {org.name} to show you your data, correct it, delete it, stop using it, or raise a grievance. It is free and takes about two minutes. No account needed.
        </div>
      </div>
      <Card>
        <Wizard
          finishLabel={f.requestType === 'complaint' ? 'Send my complaint' : 'Send me a code'}
          onFinish={async () => {
            const r = await api.action('rights', 'start', { ...f, regime })
            if (r.complaint) setDone(r)
            else setStarted(r)
          }}
          steps={[
            {
              key: 'where',
              title: 'Where do you live?',
              help: 'This decides which law protects you and how fast we must answer.',
              valid: !!f.country,
              render: () => (
                <div className="stack">
                  <Select value={f.country} onChange={(v) => setF((s: any) => ({ ...s, country: v, requestType: undefined }))} options={countryOptions(catalog)} allowEmpty={false} />
                  <Callout tone="info" title={LAW_LABEL[regime] || regime}>
                    {regime === 'dpdp' ? `We answer within ${days} days (the law allows at most 90).` : 'We answer within one month. For complex requests we may need up to two more months — we would tell you within the first month.'}
                  </Callout>
                </div>
              ),
            },
            {
              key: 'what',
              title: 'What would you like to do?',
              help: rule?.note ? `Your rights under ${LAW_LABEL[regime]}.` : undefined,
              valid: !!f.requestType,
              render: () => <RadioCards value={f.requestType} onChange={set('requestType')} options={typeOptions} cols={2} />,
            },
            {
              key: 'who',
              title: 'About you',
              help: `Use the email address or mobile number you use with ${org.name}, so we can find your data and confirm it is you.`,
              valid: !!f.name && (!!f.email || !!f.phone),
              render: () => (
                <div className="stack">
                  <Field label="Your full name" required>
                    <TextInput value={f.name} onChange={set('name')} autoFocus />
                  </Field>
                  <FormRow cols={2}>
                    <Field label="Email address">
                      <TextInput value={f.email} onChange={set('email')} type="email" placeholder="you@example.com" />
                    </Field>
                    <Field label="Mobile number">
                      <TextInput value={f.phone} onChange={set('phone')} placeholder="+91 98…" />
                    </Field>
                  </FormRow>
                  <Field label={`How do you know ${org.name}?`} hint="So we know where to look">
                    <RadioCards value={f.subjectCategory} onChange={set('subjectCategory')} options={categoryOptions(org.sector)} cols={2} />
                  </Field>
                  <div style={{ display: 'none' }}>
                    <TextInput value={f.website} onChange={set('website')} name="website" />
                  </div>
                </div>
              ),
            },
            {
              key: 'details',
              title: 'Anything else we should know?',
              optional: true,
              render: () => (
                <div className="stack">
                  <Field label="Are you asking for yourself?">
                    <Select
                      value={f.relationship}
                      onChange={set('relationship')}
                      allowEmpty={false}
                      options={[
                        { value: 'self', label: 'Yes, for myself' },
                        { value: 'parent_guardian', label: 'For my child (I am a parent or legal guardian)' },
                        ...(regime === 'dpdp' ? [{ value: 'nominee', label: 'As a nominee for someone who cannot act' }] : []),
                        { value: 'agent', label: 'As someone authorised to act for them' },
                      ]}
                    />
                  </Field>
                  {f.relationship !== 'self' && (
                    <Field label="Tell us who you are acting for and why" hint="Our team checks this by hand before sharing any data.">
                      <TextArea value={f.guardianStatement} onChange={set('guardianStatement')} rows={2} />
                    </Field>
                  )}
                  <Field label="Details (optional)">
                    <TextArea value={f.details} onChange={set('details')} rows={4} placeholder="For example: which data is wrong, or what you would like us to stop doing." />
                  </Field>
                  <div className="muted small">
                    Next we send a one-time code to {f.email || f.phone || 'your contact details'} to confirm it is you.
                  </div>
                </div>
              ),
            },
          ]}
        />
      </Card>
      <div className="row-between small muted">
        <span>
          Already made a request? <Link to={`/p/${org.slug}/request-status`}>Check its status</Link>
        </span>
        {contact && (
          <span>
            <Mail size={12} style={{ verticalAlign: '-1px' }} /> {contact.name} · {contact.email}
          </span>
        )}
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ status page
export function RequestStatusPage({ org }: { org: PublicOrg }) {
  const [params] = useSearchParams()
  const api = publicApi(org.slug)
  const [ref, setRef] = useState(params.get('ref') || '')
  const [sent, setSent] = useState<any>(null)
  const [view, setView] = useState<any>(null)

  if (view) {
    const stepIdx = view.steps.filter((s: any) => s.done).length
    return (
      <div style={wrap} className="stack">
        <Card>
          <div className="row-between row-wrap" style={{ gap: 12 }}>
            <div>
              <div className="muted small">Request {view.ref}</div>
              <h2 style={{ margin: '2px 0' }}>
                {view.typeLabel} request · {view.statusLabel}
              </h2>
              <div className="muted small">
                {view.lawLabel} · received {fmtDate(view.receivedAt)}
              </div>
            </div>
            {view.closedAt ? <Badge tone="success">Closed {fmtDate(view.closedAt)}</Badge> : view.paused ? <Badge tone="info">Waiting for information from you</Badge> : <Countdown deadline={view.dueAt} startedAt={view.receivedAt} label="Answer due" />}
          </div>
        </Card>
        <Card title="Progress">
          <Stepper steps={view.steps.map((s: any, i: number) => ({ key: String(i), label: s.label }))} current={Math.min(stepIdx, view.steps.length - 1)} />
          <div className="mt-16">
            <Timeline items={view.steps.filter((s: any) => s.done).map((s: any) => ({ title: s.label, at: s.at || undefined, tone: 'success' }))} />
          </div>
        </Card>
        {view.extension && <Callout tone="warning" title={`We extended the deadline by ${view.extension.months} month(s)`}>{view.extension.reason}</Callout>}
        {view.refusalReason && <Callout tone="danger" title="We could not act on this request">{view.refusalReason}</Callout>}
        <div className="muted small">
          Questions? Write to {org.contacts.find((c) => c.kind === 'dpo')?.email || org.contacts[0]?.email}. You can also complain to the data protection authority.
        </div>
      </div>
    )
  }

  if (sent)
    return (
      <div style={wrap}>
        <CodeStep label="Check your request" sentTo={sent.sentTo} demoCode={sent.demoCode} onVerify={async (code) => setView(await api.action('rights', 'status', { ref, code }))} />
      </div>
    )

  return (
    <div style={wrap} className="stack">
      <div>
        <h1 style={{ margin: '0 0 4px' }}>Check a privacy request</h1>
        <div className="muted">Enter the reference number from your confirmation email. We send a one-time code to confirm it is you.</div>
      </div>
      <Card>
        <div className="stack">
          <Field label="Reference number">
            <TextInput value={ref} onChange={(v) => setRef(v.toUpperCase())} placeholder="NV-DSR-0146" className="mono" onEnter={async () => ref && setSent(await api.action('rights', 'statusCode', { ref }))} />
          </Field>
          <div>
            <Button variant="primary" icon={ShieldCheck} disabled={!ref.trim()} onClick={async () => setSent(await api.action('rights', 'statusCode', { ref }))}>
              Send me a code
            </Button>
          </div>
        </div>
      </Card>
      <div className="small muted">
        New request? <Link to={`/p/${org.slug}/request`}>Make a privacy request</Link>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ secure download
export function DownloadPage({ org }: { org: PublicOrg }) {
  const [params] = useSearchParams()
  const ref = params.get('ref') || ''
  const t = params.get('t') || ''
  const api = publicApi(org.slug)
  const [info, setInfo] = useState<any>(null)
  const [error, setError] = useState<string | null>(null)
  const [pkg, setPkg] = useState<any>(null)

  useEffect(() => {
    if (!ref || !t) {
      setError('This link is incomplete. Open the link from your email again.')
      return
    }
    api
      .action('rights', 'downloadInfo', { ref, t })
      .then(setInfo)
      .catch((e: any) => setError(e?.message || 'This link is not valid.'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref, t])

  if (error)
    return (
      <div style={wrap}>
        <Card>
          <EmptyState icon={Lock} title="We can't open this download" text={error} />
        </Card>
      </div>
    )
  if (!info) return <LoadingBlock />
  if (!pkg && (info.usedAt || info.expired))
    return (
      <div style={wrap}>
        <Card>
          <EmptyState
            icon={Lock}
            title={info.usedAt ? 'This link has already been used' : 'This link has expired'}
            text={info.usedAt ? `It was opened on ${fmtDateTime(info.usedAt)}. For your security it works only once. Ask ${org.name} for a new link.` : `Links expire after 7 days. Ask ${org.name} for a new one.`}
          />
        </Card>
      </div>
    )
  if (!pkg)
    return (
      <div style={wrap} className="stack">
        <div>
          <h1 style={{ margin: '0 0 4px' }}>Your answer from {org.name}</h1>
          <div className="muted">
            Hi {info.firstName} — this is the answer to your {String(info.typeLabel).toLowerCase()} request {info.ref}. The link works once and expires on {fmtDate(info.expiresAt)}.
          </div>
        </div>
        <CodeStep label="Open your secure download" sentTo={info.sentTo} demoCode={info.demoCode} onVerify={async (code) => setPkg(await api.action('rights', 'download', { ref, t, code }))} />
      </div>
    )

  const save = () => {
    const blob = new Blob([JSON.stringify({ organisation: org.legalName, reference: pkg.ref, request: pkg.typeLabel, law: pkg.lawLabel, generated: new Date().toISOString(), data: pkg.package }, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${pkg.ref}-your-data.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  return (
    <div style={wrap} className="stack">
      <Callout tone="success" title="Opened securely" icon={ShieldCheck}>
        This link has now been used. Save the file if you want to keep a copy.
      </Callout>
      <Card title={`${pkg.typeLabel} request ${pkg.ref}`} subtitle={`${pkg.lawLabel} · sent ${fmtDate(pkg.sentAt)}${pkg.approvedBy ? ` · approved by ${pkg.approvedBy}` : ''}`}>
        <Markdown text={pkg.responseMd} />
      </Card>
      {pkg.package?.length > 0 && (
        <Card
          title="Your data"
          icon={FileDown}
          actions={
            <Button variant="primary" icon={Download} onClick={save}>
              Save as a file (JSON)
            </Button>
          }
        >
          <div className="stack">
            {pkg.package.map((p: any, i: number) => (
              <div key={i}>
                <strong>{p.system}</strong>
                <div className="muted small">{p.summary}</div>
                {p.items?.length > 0 && <KeyValue cols={2} items={p.items.map((it: any) => ({ label: it.label, value: it.value }))} />}
              </div>
            ))}
          </div>
        </Card>
      )}
      {pkg.contact && (
        <div className="muted small">
          Questions about this answer? {pkg.contact.name} · {pkg.contact.email}
          {pkg.contact.phone ? ` · ${pkg.contact.phone}` : ''}
        </div>
      )}
    </div>
  )
}
