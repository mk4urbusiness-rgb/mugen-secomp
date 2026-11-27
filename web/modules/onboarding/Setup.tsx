// Setup wizard — one question per screen, resumable, then the animated "Setting up your workspace" checklist.
import { ArrowRight, Building2, CheckCircle2, Circle, Plus, Rocket, Scale, Sparkles, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useCatalog, useOrg, useOrgPath, useRecords, runAction } from '../../api'
import { Badge, Button, Callout, Card, Field, FormRow, IconButton, KeyValue, MultiSelect, Page, RadioCards, Select, Spinner, Tag, TextArea, TextInput, Toggle, Wizard, toast } from '../../ui'
import type { WizardStep } from '../../ui'
import { REGIONS } from './shared'

const SECTORS = [
  { value: 'healthcare', label: 'Hospitals and clinics' },
  { value: 'digital_health', label: 'Digital health and wellness apps' },
  { value: 'banking', label: 'Banking' },
  { value: 'nbfc', label: 'NBFC / lending' },
  { value: 'payments', label: 'Payments' },
  { value: 'insurance', label: 'Insurance' },
  { value: 'saas', label: 'Software / SaaS' },
  { value: 'ecommerce', label: 'E-commerce and retail' },
  { value: 'other', label: 'Something else' },
]
const REGULATORS = [
  { value: 'rbi', label: 'Reserve Bank of India (RBI)' },
  { value: 'sebi', label: 'SEBI' },
  { value: 'irdai', label: 'IRDAI' },
  { value: 'cdsco', label: 'CDSCO (medical devices)' },
]
const EMPLOYEES = [
  { value: 'lt_50', label: 'Fewer than 50', hint: 'A small team' },
  { value: '50_250', label: '50 – 250', hint: 'Most start-ups and scale-ups' },
  { value: '250_1000', label: '250 – 1,000' },
  { value: 'gt_1000', label: 'More than 1,000' },
]
const SIGN_IN = [
  { value: 'google', label: 'Google Workspace', hint: 'Staff sign in with Google accounts' },
  { value: 'microsoft', label: 'Microsoft 365 / Entra ID' },
  { value: 'okta', label: 'Okta' },
  { value: 'zoho', label: 'Zoho' },
  { value: 'other', label: 'Something else, or no single sign-on' },
]
const DATA_TYPES = [
  { value: 'health', label: 'Health or medical data' },
  { value: 'financial', label: 'Bank account or financial data' },
  { value: 'card', label: 'Payment card numbers' },
  { value: 'biometric', label: 'Biometrics' },
  { value: 'gov_id', label: 'Government IDs (Aadhaar, PAN, passport)' },
  { value: 'location', label: 'Precise location' },
  { value: 'customer_personal', label: 'Other customer or user data' },
  { value: 'employee_only', label: 'Employee data only' },
]
const COMMON_SOFTWARE = ['Google Workspace', 'Microsoft 365', 'Slack', 'AWS', 'Google Cloud', 'Azure', 'Google Analytics', 'Firebase', 'Mixpanel', 'CleverTap', 'HubSpot', 'Salesforce', 'Zoho CRM', 'Freshdesk', 'Zendesk', 'Intercom', 'Razorpay', 'Stripe', 'Keka', 'Darwinbox', 'Mailchimp', 'Sentry', 'Jira and Confluence', 'WhatsApp Business']
const ENTITY_KINDS = [
  { value: 'parent', label: 'Parent company' },
  { value: 'subsidiary', label: 'Subsidiary' },
  { value: 'branch', label: 'Branch' },
  { value: 'liaison_office', label: 'Liaison office' },
]

interface Progress {
  label: string
  detail?: string
}

export function SetupPage() {
  const { org, orgId, reload: reloadOrg } = useOrg()
  const p = useOrgPath()
  const catalog = useCatalog()
  const { items: setups, loading } = useRecords('onboarding.setup')
  const { items: entities } = useRecords('entity')
  const setup = setups[0]
  const [values, setValues] = useState<any>({})
  const [step, setStep] = useState(0)
  const [ready, setReady] = useState(false)
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<any>(null)
  const [shown, setShown] = useState(0)
  const [restart, setRestart] = useState(false)
  const timer = useRef<any>(null)

  // load saved progress once
  useEffect(() => {
    if (ready || loading || !org) return
    const o = org.data || {}
    const saved = setup?.data?.values || {}
    setValues({
      companyName: o.name,
      legalName: o.legalName,
      website: o.website,
      description: o.description,
      sector: o.sector,
      entities: entities.length ? entities.map((e) => ({ id: e.id, name: e.data.name, country: e.data.country, kind: e.data.kind })) : [{ name: o.legalName || o.name, country: o.country || 'IN', kind: 'parent' }],
      ...saved,
      ...(saved.entities ? {} : entities.length ? { entities: entities.map((e) => ({ id: e.id, name: e.data.name, country: e.data.country, kind: e.data.kind })) } : {}),
    })
    if (!setup?.data?.completedAt) setStep(Math.min(Number(setup?.data?.step || 0), 11))
    setReady(true)
  }, [ready, loading, org, setup, entities])

  useEffect(() => () => clearTimeout(timer.current), [])

  const set = (k: string, v: any) => setValues((s: any) => ({ ...s, [k]: v }))
  const save = (i: number) => {
    setStep(i)
    runAction('onboarding', 'saveSetup', { step: i, values }).catch(() => {})
  }

  const countries = (catalog.countries || []).map((c: any) => ({ value: c.code, label: c.name })).sort((a: any, b: any) => a.label.localeCompare(b.label))
  const ents: any[] = values.entities || []
  const setEnt = (i: number, patch: any) => set('entities', ents.map((e, j) => (j === i ? { ...e, ...patch } : e)))
  const softwareList = String(values.software || '')
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
  const addSoftware = (name: string) => {
    if (softwareList.some((s) => s.toLowerCase() === name.toLowerCase())) return
    set('software', [...softwareList, name].join('\n'))
  }

  const steps: WizardStep[] = [
    {
      key: 'company',
      title: 'What is your company called?',
      help: 'The name people know you by, and the legal name on your registration.',
      valid: !!String(values.companyName || '').trim(),
      render: () => (
        <div className="stack">
          <Field label="Company name" required>
            <TextInput value={values.companyName} onChange={(v) => set('companyName', v)} placeholder="e.g. Nirvaya Health" autoFocus />
          </Field>
          <Field label="Legal name" hint="As registered, e.g. ‘… Private Limited’">
            <TextInput value={values.legalName} onChange={(v) => set('legalName', v)} placeholder="e.g. Nirvaya Health Technologies Private Limited" />
          </Field>
        </div>
      ),
    },
    {
      key: 'website',
      title: 'What is your website?',
      help: 'We use it to understand what you offer and to whom.',
      optional: true,
      render: () => <TextInput value={values.website} onChange={(v) => set('website', v)} placeholder="https://example.com" autoFocus />,
    },
    {
      key: 'description',
      title: 'In two or three sentences, what does the company do?',
      help: 'Mention who your users are and where they live. The AI uses this to suggest answers later — you will check every suggestion.',
      render: () => (
        <div className="stack-sm">
          <TextArea value={values.description} onChange={(v) => set('description', v)} rows={5} placeholder="e.g. We run a period-tracking app used by about 780,000 people in India and Europe…" autoFocus />
          <span className="tiny muted">{String(values.description || '').length} characters{String(values.description || '').length < 40 ? ' — at least 40 helps the AI' : ''}</span>
        </div>
      ),
    },
    {
      key: 'sector',
      title: 'Which industry are you in?',
      help: 'Some sectors bring extra rules — banking and lending (RBI), insurance (IRDAI), medical devices (CDSCO).',
      valid: !!values.sector,
      render: () => (
        <div className="stack">
          <RadioCards value={values.sector} onChange={(v) => set('sector', v)} options={SECTORS} cols={2} />
          <Field label="Are you licensed by any of these regulators?" hint="Leave empty if none.">
            <MultiSelect value={values.regulators} onChange={(v) => set('regulators', v)} options={REGULATORS} />
          </Field>
        </div>
      ),
    },
    {
      key: 'employees',
      title: 'How many people work for you, including contractors?',
      valid: !!values.employees,
      render: () => <RadioCards value={values.employees} onChange={(v) => set('employees', v)} options={EMPLOYEES} cols={2} />,
    },
    {
      key: 'users',
      title: 'Where do your users or customers live?',
      help: 'Choose every region. Users in the EU or the UK can bring in GDPR, even without an office there.',
      valid: (values.userCountries || []).length > 0,
      render: () => <MultiSelect value={values.userCountries} onChange={(v) => set('userCountries', v)} options={REGIONS} />,
    },
    {
      key: 'entities',
      title: 'Which legal entities are in your group?',
      help: 'Each company, branch or liaison office can have different duties, so we assess them one by one.',
      valid: ents.some((e) => String(e.name || '').trim()),
      render: () => (
        <div className="stack">
          {ents.map((e, i) => (
            <div key={i} className="card" style={{ padding: 12, boxShadow: 'none' }}>
              <FormRow cols={3}>
                <Field label="Name">
                  <TextInput value={e.name} onChange={(v) => setEnt(i, { name: v })} placeholder="Legal entity name" />
                </Field>
                <Field label="Country">
                  <Select value={e.country} onChange={(v) => setEnt(i, { country: v })} options={countries} />
                </Field>
                <Field label="Kind">
                  <div className="row">
                    <Select value={e.kind} onChange={(v) => setEnt(i, { kind: v })} options={ENTITY_KINDS} />
                    {ents.length > 1 && !e.id && <IconButton icon={Trash2} label="Remove" onClick={() => set('entities', ents.filter((_, j) => j !== i))} />}
                  </div>
                </Field>
              </FormRow>
            </div>
          ))}
          <div>
            <Button icon={Plus} size="sm" onClick={() => set('entities', [...ents, { name: '', country: 'IN', kind: 'subsidiary' }])}>
              Add an entity
            </Button>
          </div>
        </div>
      ),
    },
    {
      key: 'hosting',
      title: 'Where is your data hosted?',
      help: 'The regions of your cloud accounts and main software. Data hosted outside the country it comes from may need transfer safeguards.',
      valid: (values.hosting || []).length > 0,
      render: () => <MultiSelect value={values.hosting} onChange={(v) => set('hosting', v)} options={REGIONS} />,
    },
    {
      key: 'signin',
      title: 'How do your staff sign in to work tools?',
      help: 'Your sign-in tool usually holds the most complete list of staff — useful later for training and access reviews.',
      render: () => <RadioCards value={values.signIn} onChange={(v) => set('signIn', v)} options={SIGN_IN} cols={2} />,
    },
    {
      key: 'software',
      title: 'Which software does the company use?',
      help: 'One per line, or click the common ones below. We will suggest them as systems and vendors — marked “suggested” until you confirm.',
      optional: true,
      render: () => (
        <div className="stack">
          <TextArea value={values.software} onChange={(v) => set('software', v)} rows={5} placeholder={'Google Workspace\nRazorpay\nFreshdesk'} />
          <div className="row-wrap" style={{ gap: 6 }}>
            {COMMON_SOFTWARE.map((s) => {
              const on = softwareList.some((x) => x.toLowerCase() === s.toLowerCase())
              return (
                <Tag key={s} tone={on ? 'primary' : undefined} icon={on ? CheckCircle2 : Plus} onClick={() => addSoftware(s)}>
                  {s}
                </Tag>
              )
            })}
          </div>
        </div>
      ),
    },
    {
      key: 'data',
      title: 'Which kinds of personal data do you handle?',
      help: 'Choose every kind. Sensitive data such as health, financial or biometric data brings stricter rules.',
      valid: (values.dataTypes || []).length > 0 || !!values.health || !!values.payments,
      render: () => <MultiSelect value={values.dataTypes} onChange={(v) => set('dataTypes', v)} options={DATA_TYPES} />,
    },
    {
      key: 'flags',
      title: 'Three quick checks',
      help: 'These change a lot about what the law asks of you.',
      render: () => (
        <div className="stack-lg">
          <Toggle checked={values.children} onChange={(v) => set('children', v)} label="We knowingly handle children's data" hint="Under 18 in India. In the EU, 13–16 depending on the country." />
          <Toggle checked={values.health} onChange={(v) => set('health', v)} label="We handle health or medical data" hint="Including fitness, cycle, pregnancy or symptom data." />
          <Toggle checked={values.payments} onChange={(v) => set('payments', v)} label="We take payments or handle financial data" hint="Cards, bank accounts, UPI or loans." />
        </div>
      ),
    },
  ]

  const PROGRESS: Progress[] = result
    ? [
        { label: 'Saving your company profile', detail: `${values.companyName}${ents.length > 1 ? ` and ${ents.length - 1} more ${ents.length === 2 ? 'entity' : 'entities'}` : ''}` },
        { label: 'Working out which laws apply', detail: result.inScope?.length ? `${result.inScope.join(', ')} ${result.inScope.length === 1 ? 'applies' : 'apply'}` : 'Nothing applies yet — answer more questions' },
        { label: 'Building your requirements checklist', detail: `${result.requirements} requirements from ${result.inScope?.length || 0} laws and standards` },
        { label: 'Listing likely systems and vendors', detail: result.systems?.length ? `${result.systems.length} systems and ${result.vendors.length} vendors suggested: ${result.systems.slice(0, 4).join(', ')}${result.systems.length > 4 ? '…' : ''}` : 'No software listed — you can add systems later' },
        { label: 'Planning your first steps', detail: `${result.tasks?.length || 0} tasks added: ${(result.tasks || []).join('; ')}` },
      ]
    : [{ label: 'Saving your company profile' }, { label: 'Working out which laws apply' }, { label: 'Building your requirements checklist' }, { label: 'Listing likely systems and vendors' }, { label: 'Planning your first steps' }]

  const finish = async () => {
    setRunning(true)
    setShown(0)
    try {
      const r = await runAction('onboarding', 'completeSetup', { values })
      setResult(r)
      const tick = (i: number) => {
        setShown(i)
        if (i < 5) timer.current = setTimeout(() => tick(i + 1), 650)
        else {
          toast('Your workspace is ready', 'success')
          reloadOrg()
        }
      }
      timer.current = setTimeout(() => tick(1), 500)
    } catch {
      setRunning(false)
    }
  }

  if (running) {
    const doneAll = shown >= 5
    return (
      <Page title="Setting up your workspace" subtitle="Everything we create is marked “suggested” until a person confirms it.">
        <Card style={{ maxWidth: 720, margin: '0 auto', width: '100%' }} title={doneAll ? 'Your workspace is ready' : 'Working on it…'} icon={doneAll ? CheckCircle2 : Sparkles}>
          <div className="stack" style={{ gap: 14 }}>
            {PROGRESS.map((s, i) => {
              const state = i < shown ? 'done' : i === shown && !doneAll ? 'current' : 'todo'
              return (
                <div key={i} className="row" style={{ alignItems: 'flex-start', gap: 12, opacity: state === 'todo' ? 0.5 : 1, transition: 'opacity .3s' }}>
                  <span style={{ marginTop: 1, color: state === 'done' ? 'var(--success)' : 'var(--accent)' }}>{state === 'done' ? <CheckCircle2 size={18} /> : state === 'current' ? <Spinner size={18} /> : <Circle size={18} />}</span>
                  <div>
                    <div className="strong">{s.label}</div>
                    {state === 'done' && s.detail && <div className="small muted">{s.detail}</div>}
                  </div>
                </div>
              )
            })}
            {doneAll && (
              <Callout tone="success" title="Done — here is what happens next">
                Check which laws apply and ask legal to sign them off, then look over the suggested systems and vendors.
              </Callout>
            )}
            {doneAll && (
              <div className="row-wrap">
                <Button variant="primary" iconRight={ArrowRight} to={p('')}>
                  Go to the home page
                </Button>
                <Button icon={Scale} to={p('applicability')}>
                  See which laws apply
                </Button>
              </div>
            )}
          </div>
        </Card>
      </Page>
    )
  }

  const completed = !!setup?.data?.completedAt && !restart
  return (
    <Page title="Setup" subtitle={`A few questions about ${org?.data?.name || 'the company'} — one per screen. Your progress is saved as you go.`} badge={setup?.data?.completedAt ? <Badge tone="success">Finished</Badge> : <Badge tone="warning">In progress</Badge>}>
      {completed ? (
        <Card style={{ maxWidth: 720, margin: '0 auto', width: '100%' }} title="Setup is finished" subtitle={`Finished by ${setup.data.completedBy || 'the team'}${setup.data.completedAt ? ` on ${new Date(setup.data.completedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}`} icon={Building2}>
          <div className="stack">
            <div className="muted">The answers were turned into the applicability results, and the software list into suggested systems and vendors. You can go through the questions again — nothing you confirmed since will be overwritten.</div>
            <SetupSummary v={setup.data.values || {}} />
            <div className="row-wrap">
              <Button variant="primary" icon={Scale} to={p('applicability')}>
                See which laws apply
              </Button>
              <Button
                icon={Rocket}
                onClick={() => {
                  setRestart(true)
                  setStep(0)
                }}
              >
                Go through the questions again
              </Button>
            </div>
          </div>
        </Card>
      ) : !ready ? (
        <Card style={{ maxWidth: 720, margin: '0 auto', width: '100%' }}>
          <div className="row muted">
            <Spinner /> Loading your answers…
          </div>
        </Card>
      ) : (
        <Card style={{ maxWidth: 760, margin: '0 auto', width: '100%' }}>
          <div style={{ padding: '8px 6px' }}>
            <Wizard steps={steps} step={step} onStep={save} onFinish={finish} finishLabel="Set up my workspace" />
          </div>
        </Card>
      )}
    </Page>
  )
}

const label = (list: Array<{ value: string; label: string }>, v: any) => (Array.isArray(v) ? v : v ? [v] : []).map((x: string) => list.find((o) => o.value === x)?.label || x).join(', ')

/** What was answered in the wizard, shown once setup is finished. */
function SetupSummary({ v }: { v: any }) {
  const yn = (b: any) => (b === true ? 'Yes' : b === false ? 'No' : '')
  const sw = String(v.software || '')
    .split(/[\n,;]+/)
    .map((x) => x.trim())
    .filter(Boolean)
  return (
    <div style={{ border: '1px solid var(--border)', borderRadius: 10, padding: '14px 16px', background: 'var(--surface-2)' }}>
      <KeyValue
        cols={2}
        items={[
          { label: 'Company', value: v.legalName && v.legalName !== v.companyName ? `${v.companyName} (${v.legalName})` : v.companyName },
          { label: 'Website', value: v.website },
          { label: 'Industry', value: label(SECTORS, v.sector) },
          { label: 'Regulators', value: label(REGULATORS, v.regulators) || 'None' },
          { label: 'People', value: label(EMPLOYEES as any, v.employees) },
          { label: 'Users live in', value: label(REGIONS, v.userCountries) },
          { label: 'Data hosted in', value: label(REGIONS, v.hosting) },
          { label: 'Staff sign in with', value: label(SIGN_IN as any, v.signIn) },
          { label: 'Kinds of data', value: label(DATA_TYPES, v.dataTypes) },
          { label: "Children's data · health · payments", value: [yn(v.children), yn(v.health), yn(v.payments)].join(' · ') },
          { label: 'Software', value: sw.length ? <div className="row-wrap" style={{ gap: 4 }}>{sw.map((x) => <Tag key={x}>{x}</Tag>)}</div> : 'None listed', full: true },
          { label: 'Description', value: v.description, full: true },
        ]}
      />
    </div>
  )
}
