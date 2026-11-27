// The vendor's side: /l/:token for links of kind 'vendor'. Answers save as you go; read-only after submission.
import { CircleCheck, ClipboardList, FileText, Save, Send, Sparkles, Trash, Upload } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { linkApi, useCatalog } from '../../api'
import type { LinkInfo } from '../../shell/types'
import { AiCard, Badge, Button, Callout, Card, ConfirmButton, Countdown, EmptyState, Field, IconButton, LoadingBlock, ProgressBar, RadioCards, Select, TextArea, fmtDate, fmtDateTime, toast } from '../../ui'
import { answerText, DOC_KIND_LABEL, isAnswered, scoreAnswers } from './rules'
import type { Question } from './rules'
import { FilePick } from './VendorPage'
import { VxStyles } from './shared'

const UPLOAD_KINDS = ['soc2', 'iso_cert', 'dpa', 'subprocessor_list', 'pen_test', 'privacy_policy', 'other']

/** "Product analytics SDK" → "product analytics SDK", but "SDK for apps" stays as it is. */
function lcFirst(s: string) {
  return s.length > 1 && /[a-z]/.test(s[1]) ? s.charAt(0).toLowerCase() + s.slice(1) : s
}

function sampleTrustText(vendor: string, services: string) {
  return `${vendor} Trust Center — Security and privacy overview.
${vendor} provides ${services || 'its service'} to business customers. Customer data is hosted in the United States (AWS us-east-1, Virginia).
We hold a SOC 2 Type II report, renewed every year, and the report is available to customers under NDA.
All customer data is encrypted at rest with AES-256 and in transit with TLS 1.2 or higher.
Multi-factor authentication is enforced for all employees with access to production.
We publish our sub-processor list and notify customers 30 days before adding a new sub-processor.
We notify affected customers of a personal data breach within 72 hours.
An independent penetration test is carried out every year.
We never use customer data to train AI models.
For transfers from the EU we rely on the EU–US Data Privacy Framework and the standard contractual clauses.
On termination, customer data is deleted within 30 days of the end of the contract.`
}

export function VendorQuestionnaireLink({ link }: { link: LinkInfo }) {
  const api = useMemo(() => linkApi(link.token), [link.token])
  const catalog = useCatalog()
  const [aid, setAid] = useState<string | null>(link.subjectType === 'vendors.assessment' ? link.subjectId : null)
  const [vendor, setVendor] = useState<any>(null)
  const [openError, setOpenError] = useState<string | null>(null)
  useEffect(() => {
    api
      .action('vendors', 'open')
      .then((r: any) => {
        setAid(r.assessment.id)
        setVendor(r.vendor)
      })
      .catch((e: any) => setOpenError(e?.message || 'This link cannot be opened'))
  }, [api])
  const { rec: a } = api.useRecord('vendors.assessment', aid)
  const { items: allDocs } = api.useRecords(aid ? 'vendors.document' : '', { assessmentId: aid })
  const docs = aid ? allDocs.filter((d) => d.data.assessmentId === aid) : []
  const [answers, setAnswers] = useState<Record<string, any>>({})
  const [dirty, setDirty] = useState(false)
  const [loadedFor, setLoadedFor] = useState<string | null>(null)
  useEffect(() => {
    if (a && loadedFor !== a.id) {
      setAnswers(a.data.answers || {})
      setLoadedFor(a.id)
    }
  }, [a, loadedFor])

  const save = api.useAction('vendors', 'save')
  const submit = api.useAction('vendors', 'submit')
  const addDoc = api.useAction('vendors', 'addDocument')
  const removeDoc = api.useAction('vendors', 'removeDocument')
  const prefill = api.useAction('vendors', 'prefill')
  const [kind, setKind] = useState('soc2')
  const [trust, setTrust] = useState('')
  const [suggest, setSuggest] = useState<any>(null)
  const [thinking, setThinking] = useState(false)

  if (openError) return <Callout tone="danger" title="This link cannot be used">{openError}</Callout>
  if (!a) return <LoadingBlock text="Opening your questionnaire…" />
  const qs: Question[] = catalog.vendorQuestionnaires?.[a.data.questionnaireKey] || []
  const orgName = link.org?.name || 'Our client'
  const vName = vendor?.data?.name || link.subject?.data?.name || 'your company'
  const services = vendor?.data?.services || ''
  const readOnly = ['submitted', 'reviewed'].includes(a.data.status)
  const sc = scoreAnswers(qs, readOnly ? a.data.answers || {} : answers)
  const set = (k: string, v: any) => {
    setAnswers((x) => ({ ...x, [k]: v }))
    setDirty(true)
  }

  if (!qs.length) return <LoadingBlock text="Loading the questions…" />

  if (readOnly)
    return (
      <div className="stack">
        <VxStyles />
        <Callout tone="success" icon={CircleCheck} title="Thank you — your answers were submitted">
          {a.data.submittedBy || 'You'} submitted the questionnaire on {fmtDateTime(a.data.submittedAt)}. {orgName}&apos;s privacy team will review it and contact you if anything is unclear. This page is now read-only.
        </Callout>
        <Card title={`Privacy questionnaire — ${vName}`} subtitle={`${sc.answered} of ${sc.total} questions answered · for ${orgName}`} icon={ClipboardList}>
          {qs.map((q, i) => (
            <div key={q.key} className="vx-q row" style={{ alignItems: 'flex-start' }}>
              <span className="vx-q-num">{i + 1}</span>
              <div className="grow">
                <div className="small">{q.text}</div>
                <div className="strong mt-8">{isAnswered(a.data.answers?.[q.key]) ? answerText(q, a.data.answers[q.key]) : <span className="muted">Not answered</span>}</div>
              </div>
            </div>
          ))}
        </Card>
        <Card title="Documents you uploaded" icon={FileText}>
          {docs.length ? docs.map((d) => <DocRow key={d.id} d={d} />) : <div className="muted small">No documents were uploaded.</div>}
        </Card>
      </div>
    )

  async function doSave(quiet = false) {
    await save({ answers })
    setDirty(false)
    if (!quiet) toast('Progress saved — you can come back to this link any time', 'success')
  }

  async function doSubmit() {
    await submit({ answers })
    setDirty(false)
    toast('Submitted — thank you!', 'success')
  }

  async function runPrefill() {
    setThinking(true)
    try {
      const r = await prefill({ text: trust })
      setSuggest(r)
    } finally {
      setThinking(false)
    }
  }

  return (
    <div className="stack">
      <VxStyles />
      <Card title={`Privacy questionnaire — ${vName}`} icon={ClipboardList} subtitle={`${orgName} uses ${vName}${services ? ` for ${lcFirst(services)}` : ''}.`}>
        <div className="stack">
          <div className="small">
            Because of the kind of data you handle for {orgName}, you are a <strong>Tier {a.data.tier || a.data.questionnaireKey.replace('tier', '')}</strong> supplier: please answer {qs.length} questions and upload your security documents. Your answers are saved when you press
            “Save progress”, and you can come back to this link until you submit.
          </div>
          <div className="row row-wrap" style={{ gap: 24 }}>
            <div style={{ minWidth: 220, flex: 1 }}>
              <ProgressBar value={sc.answered} max={sc.total} label={`${sc.answered} of ${sc.total} answered`} />
            </div>
            {a.data.dueAt && (
              <div>
                <div className="muted tiny">Please answer by {fmtDate(a.data.dueAt)}</div>
                <Countdown deadline={a.data.dueAt} startedAt={a.data.sentAt} compact />
              </div>
            )}
          </div>
        </div>
      </Card>

      <Card title="Save time with your trust centre" icon={Sparkles} subtitle="Paste text from your public security or trust page and we will suggest answers. You check each one.">
        <div className="stack-sm">
          <TextArea value={trust} onChange={setTrust} rows={4} placeholder="Paste text from your trust centre, security whitepaper or privacy page…" />
          <div className="row gap-4">
            <Button variant="ai" icon={Sparkles} onClick={runPrefill} disabled={trust.trim().length < 20} loading={thinking}>
              Suggest answers
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setTrust(sampleTrustText(vName, services))}>
              Use sample text
            </Button>
          </div>
          {thinking && <AiCard title="Reading your text…" loading />}
          {!thinking && suggest && (
            <AiCard
              title={`Suggested answers (${suggest.suggestions.length})`}
              body={suggest.summary}
              confidence={0.7}
              reason="Matched sentences in the text you pasted to the questions. Nothing is saved until you accept and press Save."
              acceptLabel="Fill in these answers"
              onAccept={() => {
                const next = { ...answers }
                for (const s of suggest.suggestions) next[s.key] = s.answer
                setAnswers(next)
                setDirty(true)
                setSuggest(null)
                toast(`${suggest.suggestions.length} answers filled in — please check them, then save`, 'success')
              }}
              onDismiss={() => setSuggest(null)}
            >
              <ul className="small" style={{ margin: '8px 0 0', paddingLeft: 18 }}>
                {suggest.suggestions.map((s: any) => {
                  const q = qs.find((x) => x.key === s.key)
                  return (
                    <li key={s.key} style={{ marginBottom: 6 }}>
                      <strong>{q?.text}</strong> → {q ? answerText(q, s.answer) : String(s.answer)}
                      {s.evidence && <div className="vx-quote tiny">“{s.evidence}”</div>}
                    </li>
                  )
                })}
              </ul>
            </AiCard>
          )}
        </div>
      </Card>

      <Card title="Questions" subtitle="Answer as many as you can. If something does not apply, say so in the text answers.">
        {qs.map((q, i) => (
          <div key={q.key} className="vx-q">
            <div className="row" style={{ alignItems: 'flex-start' }}>
              <span className="vx-q-num">{i + 1}</span>
              <div className="grow stack-sm">
                <div className="strong small">{q.text}</div>
                <QuestionInput q={q} value={answers[q.key]} onChange={(v) => set(q.key, v)} />
              </div>
            </div>
          </div>
        ))}
      </Card>

      <Card title="Documents" icon={Upload} subtitle={a.data.questionnaireKey === 'tier1' ? 'Please upload your SOC 2 Type II report or ISO 27001 certificate, your DPA and your sub-processor list.' : 'Please upload your security certificate and your DPA, if you have them.'}>
        <div className="stack-sm">
          {docs.length === 0 && <EmptyState compact icon={FileText} title="No documents yet" />}
          {docs.map((d) => (
            <DocRow key={d.id} d={d} onRemove={async () => (await removeDoc({ id: d.id }), toast('Removed'))} />
          ))}
          <div className="row row-wrap gap-4 mt-8">
            <div style={{ minWidth: 220 }}>
              <Select value={kind} onChange={setKind} options={UPLOAD_KINDS.map((k) => ({ value: k, label: DOC_KIND_LABEL[k] }))} allowEmpty={false} />
            </div>
            <FilePick
              label="Upload a file"
              onPick={async (file) => {
                await addDoc({ name: file.name, kind, size: file.size })
                toast(`${file.name} uploaded`, 'success')
              }}
            />
          </div>
          <div className="muted tiny">Demo: only the file name is stored.</div>
        </div>
      </Card>

      <div className="row row-between row-wrap" style={{ gap: 8 }}>
        <div className="muted small">{dirty ? 'You have unsaved changes.' : a.data.savedAt ? `Last saved ${fmtDateTime(a.data.savedAt)}` : 'Nothing saved yet.'}</div>
        <div className="row gap-4">
          <Button icon={Save} onClick={() => doSave()} disabled={!dirty}>
            Save progress
          </Button>
          <ConfirmButton
            variant="primary"
            confirmVariant="primary"
            icon={Send}
            title="Submit your answers?"
            confirmLabel="Submit"
            confirm={sc.answered < sc.total ? `${sc.total - sc.answered} question${sc.total - sc.answered === 1 ? ' is' : 's are'} still empty. You cannot change your answers after submitting.` : 'You cannot change your answers after submitting.'}
            onConfirm={doSubmit}
          >
            Submit answers
          </ConfirmButton>
        </div>
      </div>
    </div>
  )
}

function DocRow({ d, onRemove }: { d: any; onRemove?: () => any }) {
  return (
    <div className="vx-doc row row-between" style={{ gap: 8 }}>
      <div className="row gap-4" style={{ minWidth: 0 }}>
        <FileText size={16} />
        <span className="small strong" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {d.data.name}
        </span>
        <Badge size="sm">{DOC_KIND_LABEL[d.data.kind] || 'Document'}</Badge>
      </div>
      <div className="row gap-4">
        <span className="muted tiny">{fmtDateTime(d.data.uploadedAt)}</span>
        {onRemove && <IconButton icon={Trash} label="Remove" onClick={onRemove} />}
      </div>
    </div>
  )
}

function QuestionInput({ q, value, onChange }: { q: Question; value: any; onChange: (v: any) => void }) {
  if (q.type === 'boolean')
    return (
      <div style={{ maxWidth: 320 }}>
        <RadioCards cols={2} value={value === true ? 'yes' : value === false ? 'no' : null} onChange={(v) => onChange(v === 'yes')} options={[{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }]} />
      </div>
    )
  if (q.type === 'single')
    return (
      <div style={{ maxWidth: 640 }}>
        <RadioCards cols={Math.min(3, (q.options || []).length)} value={value ?? null} onChange={onChange} options={(q.options || []).map((o) => ({ value: o, label: o }))} />
      </div>
    )
  return (
    <Field>
      <TextArea value={value || ''} onChange={onChange} rows={2} />
    </Field>
  )
}
