import { Ban, CircleCheck, CircleMinus, ClipboardList, Clock, ExternalLink, FileText, Link2, Mail, Plus, RefreshCw, Scale, Send, ShieldCheck, Sparkles, Trash, Upload, Users } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { runAction, useAction, useCatalog, useOrgPath, useRecord, useRecords } from '../../api'
import {
  AiCard,
  Badge,
  Button,
  Callout,
  Card,
  ConfirmButton,
  CopyButton,
  Countdown,
  DateInput,
  EmptyState,
  Field,
  FormRow,
  Grid,
  IconButton,
  KeyValue,
  LoadingBlock,
  Modal,
  MultiSelect,
  Page,
  ProgressBar,
  RadioCards,
  Select,
  Stat,
  StatusPill,
  Stepper,
  Table,
  Tabs,
  Tag,
  TextArea,
  TextInput,
  Timeline,
  Toggle,
  fmtDate,
  timeAgo,
  toast,
} from '../../ui'
import type { TimelineItem } from '../../ui'
import { KIND_LABEL, STATUS_INFO } from '../contracts/rules'
import { answerText, BAND_LABEL, catLabel, computeTier, countryName, DOC_KIND_LABEL, isAnswered, isRisk, isSpecialCat, nextReassessment, questionnaireKey, ROLE_LABEL, scoreAnswers, TIER_CADENCE_LABEL } from './rules'
import type { TierResult } from './rules'
import { AssessmentPill, DECISION_INFO, DecisionPill, DpaPill, dueTone, relDays, RiskPill, Split, TierBadge, useSpine } from './shared'

const STEP_OF: Record<string, number> = { draft: 0, sent: 0, in_progress: 1, submitted: 2, reviewed: 3 }
const DOC_ORDER: Record<string, number> = { soc2: 0, iso_cert: 1, dpa: 2, pen_test: 3, subprocessor_list: 4, privacy_policy: 5, other: 6 }

export function VendorPage() {
  const { vendorId } = useParams()
  const id = vendorId || ''
  const p = useOrgPath()
  const catalog = useCatalog()
  const { rec: v, loading } = useRecord('vendor', id)
  const { items: assessments } = useRecords('vendors.assessment', { vendorId: id })
  const { items: docs } = useRecords('vendors.document', { vendorId: id })
  const { items: subs } = useRecords('vendors.subprocessor', { vendorId: id })
  const { items: decisions } = useRecords('vendors.decision', { vendorId: id })
  const { items: contracts } = useRecords('contracts.contract', { counterpartyVendorId: id })
  const { spine } = useSpine()
  const [sp] = useSearchParams()
  const [tab, setTab] = useState(() => (['overview', 'questionnaire', 'documents', 'subs', 'history'].includes(sp.get('tab') || '') ? (sp.get('tab') as string) : 'overview'))
  const [sending, setSending] = useState(false)
  const [deciding, setDeciding] = useState<string | null>(null)
  const propose = useAction('vendors', 'proposeResidualRisk')

  const t: TierResult | null = useMemo(() => (v ? computeTier(v, spine, catalog) : null), [v, spine, catalog])
  if (loading && !v) return <LoadingBlock />
  if (!v || !t) return <EmptyState title="Vendor not found" action={<Button to={p('vendors')}>Back to vendors</Button>} />

  const d = v.data
  const tier = d.tier || t.tier
  const latest = assessments[0] || null
  const open = assessments.find((a) => ['draft', 'sent', 'in_progress'].includes(a.data.status)) || null
  const reviewed = assessments.filter((a) => a.data.status === 'reviewed' && a.data.reviewedAt).sort((a, b) => String(b.data.reviewedAt).localeCompare(String(a.data.reviewedAt)))[0]
  const lastAt = reviewed?.data.reviewedAt || d.lastAssessedAt || null
  const next = nextReassessment(tier, lastAt)
  const activeSubs = subs.filter((s) => !s.data.removedAt)

  return (
    <Page
      title={d.name}
      subtitle={`${d.services || 'Services not recorded'} · ${countryName(catalog, d.country)} · ${ROLE_LABEL[d.role] || d.role || 'Vendor'}`}
      back={{ to: p('vendors'), label: 'Vendors' }}
      badge={<TierBadge tier={tier} />}
      actions={
        <>
          <Button
            variant="ai"
            icon={Sparkles}
            onClick={async () => {
              await propose({ vendorId: id })
              setTab('overview')
              toast('Residual risk proposed — check it and decide', 'success')
            }}
          >
            Propose residual risk
          </Button>
          <Button icon={Scale} onClick={() => setDeciding('approve')}>
            Decide
          </Button>
          <Button variant="primary" icon={Send} onClick={() => setSending(true)}>
            {open ? 'Resend questionnaire' : 'Send questionnaire'}
          </Button>
        </>
      }
    >
      <Grid cols={4}>
        <Stat label="Tier" value={`Tier ${tier}`} tone={tier === '1' ? 'danger' : tier === '2' ? 'warning' : 'info'} hint={`Reassessed ${TIER_CADENCE_LABEL[tier] || ''}`} />
        <Stat label="Data processing agreement" value={<DpaPill status={d.dpaStatus} />} hint={contracts.length ? `${contracts.length} contract${contracts.length === 1 ? '' : 's'} on file` : 'No contracts on file'} />
        <Stat label="Last assessment" value={lastAt ? fmtDate(lastAt) : open ? 'In progress' : 'Never'} hint={latest ? <AssessmentPill status={latest.data.status} /> : 'Send the questionnaire to start'} />
        <Stat label="Next reassessment" value={next ? fmtDate(next) : '—'} tone={next ? (dueTone(next) === 'danger' ? 'danger' : dueTone(next) === 'warning' ? 'warning' : undefined) : undefined} hint={next ? relDays(next) : 'Set after the first review'} />
      </Grid>

      <Tabs
        className="mt-16"
        value={tab}
        onChange={setTab}
        tabs={[
          { key: 'overview', label: 'Overview', icon: Scale },
          { key: 'questionnaire', label: 'Questionnaire', icon: ClipboardList, badge: latest ? <AssessmentPill status={latest.data.status} /> : undefined },
          { key: 'documents', label: 'Documents', icon: FileText, count: docs.length },
          { key: 'subs', label: 'Sub-processors', icon: Users, count: activeSubs.length },
          { key: 'history', label: 'History', icon: Clock },
        ]}
      />
      <div className="mt-16">
        {tab === 'overview' && <Overview v={v} t={t} tier={tier} contracts={contracts} decisions={decisions} onDecide={setDeciding} />}
        {tab === 'questionnaire' && <QuestionnaireTab v={v} assessments={assessments} onSend={() => setSending(true)} />}
        {tab === 'documents' && <DocumentsTab v={v} docs={docs} />}
        {tab === 'subs' && <SubprocessorsTab v={v} subs={subs} />}
        {tab === 'history' && <HistoryTab v={v} assessments={assessments} docs={docs} decisions={decisions} subs={subs} />}
      </div>

      <SendModal open={sending} onClose={() => setSending(false)} v={v} tier={tier} openAssessment={open} />
      <DecisionModal open={!!deciding} initial={deciding || 'approve'} onClose={() => setDeciding(null)} v={v} />
    </Page>
  )
}

// ------------------------------------------------------------------ overview
function Overview({ v, t, tier, contracts, decisions, onDecide }: { v: any; t: TierResult; tier: string; contracts: any[]; decisions: any[]; onDecide: (d: string) => void }) {
  const catalog = useCatalog()
  const p = useOrgPath()
  const nav = useNavigate()
  const retier = useAction('vendors', 'retier')
  const decideRisk = useAction('vendors', 'residualRiskDecision')
  const propose = useAction('vendors', 'proposeResidualRisk')
  const [facts, setFacts] = useState(false)
  const d = v.data
  const f = t.facts
  const rp = d.riskProposal
  const isProcessor = ['processor', 'sub_processor'].includes(d.role)
  const lastDecision = decisions[0]
  return (
    <Split>
      <div className="stack">
        <Card
          title={`Why Tier ${tier}`}
          subtitle={t.summary}
          icon={Scale}
          actions={
            <>
              <Button size="sm" variant="ghost" onClick={() => setFacts(true)}>
                Edit facts
              </Button>
              <Button
                size="sm"
                icon={RefreshCw}
                onClick={async () => {
                  const r = await retier({ vendorId: v.id })
                  const c = r?.changed?.[0]
                  toast(c ? `Tier changed from ${c.before || 'none'} to ${c.tier}` : 'The tier already matches the rules', c ? 'success' : 'info')
                }}
              >
                Recalculate
              </Button>
            </>
          }
          footer={<span className="muted small">Tier 1 if any trigger applies · Tier 3 if no personal data · otherwise Tier 2. Tier {tier} vendors are reassessed {TIER_CADENCE_LABEL[tier]}.</span>}
        >
          {d.tier && d.tier !== t.tier && (
            <Callout tone="warning" className="mb-8">
              The stored tier is {d.tier}, but the rules now give Tier {t.tier}. Press Recalculate to update it.
            </Callout>
          )}
          <div>
            {t.rules.map((r) => (
              <div key={r.key} className="vx-rule">
                <span className="vx-rule-icon" style={{ color: r.met ? 'var(--danger)' : 'var(--muted-2, #9ca3af)' }}>
                  {r.met ? <CircleCheck size={18} /> : <CircleMinus size={18} />}
                </span>
                <div className="grow">
                  <div className="strong">
                    {r.label} {r.met && <Badge size="sm" tone="danger">Tier 1 trigger</Badge>}
                  </div>
                  <div className="muted small">{r.detail}</div>
                </div>
              </div>
            ))}
            <div className="vx-rule">
              <span className="vx-rule-icon" style={{ color: f.personalData ? 'var(--warning)' : 'var(--success)' }}>
                {f.personalData ? <CircleCheck size={18} /> : <CircleMinus size={18} />}
              </span>
              <div className="grow">
                <div className="strong">Handles personal data</div>
                <div className="muted small">{f.personalData ? 'Yes — so it is at least Tier 2.' : 'No — Tier 3, no DPA needed.'}</div>
              </div>
            </div>
          </div>
        </Card>

        <Card title="What data it touches" subtitle="From the register of processing, data flows and systems." icon={ShieldCheck}>
          <div className="stack">
            <div className="row row-wrap gap-4">
              {f.dataCategories.length ? (
                f.dataCategories.map((c) => (
                  <Tag key={c} tone={isSpecialCat(catalog, c) ? 'danger' : undefined}>
                    {catLabel(catalog, c)}
                  </Tag>
                ))
              ) : (
                <span className="muted small">No data categories mapped to this vendor.</span>
              )}
            </div>
            {f.activities.length > 0 && (
              <Table
                dense
                rows={f.activities}
                onRowClick={(a: any) => nav(p(`ropa/${a.id}`))}
                columns={[
                  { key: 'ref', label: 'Ref', width: 70, render: (a: any) => <span className="mono small">{a.data.ref}</span> },
                  { key: 'name', label: 'Activity', render: (a: any) => a.data.name },
                  { key: 'volume', label: 'People', width: 170, render: (a: any) => <span className="small">{BAND_LABEL[a.data.volumeBand] || '—'}</span> },
                  { key: 'status', label: 'Status', width: 130, render: (a: any) => <StatusPill status={a.data.status} /> },
                ]}
              />
            )}
            {f.flows.length > 0 && (
              <div className="stack-sm">
                <div className="small strong">Data flows</div>
                {f.flows.map((fl: any) => {
                  const gap = f.transfers.find((x) => x.flowId === fl.id)
                  return (
                    <div key={fl.id} className="row row-between row-wrap" style={{ gap: 8 }}>
                      <div>
                        <div className="small">
                          {fl.data.sourceLabel} → {fl.data.destLabel}
                        </div>
                        <div className="muted tiny">
                          {countryName(catalog, fl.data.sourceCountry)} → {countryName(catalog, fl.data.destCountry)} · {(fl.data.dataCategories || []).map((c: string) => catLabel(catalog, c)).join(', ')}
                        </div>
                      </div>
                      <div className="row gap-4">
                        <Badge size="sm">{String(fl.data.mechanism || 'none').replace(/_/g, ' ')}</Badge>
                        {gap ? <Badge size="sm" tone="danger">No adequacy</Badge> : fl.data.transferStatus ? <StatusPill size="sm" status={fl.data.transferStatus} /> : null}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
            {f.systems.length > 0 && (
              <div className="row row-wrap gap-4">
                <span className="small strong">Systems:</span>
                {f.systems.map((s: any) => (
                  <Tag key={s.id}>{s.data.name}</Tag>
                ))}
              </div>
            )}
          </div>
        </Card>

        {rp && (
          <AiCard
            title={`Residual risk: ${String(rp.level || '').replace(/^./, (c: string) => c.toUpperCase())}`}
            body={rp.body}
            confidence={rp.confidence}
            reason="Built from the tier triggers, the questionnaire flags, SOC 2 exceptions, the DPA status and the transfers on record."
            status={rp.status === 'accepted' ? 'accepted' : rp.status === 'dismissed' ? 'dismissed' : null}
            acceptLabel="Accept risk level"
            onAccept={async () => {
              await decideRisk({ vendorId: v.id, accept: true })
              toast(rp.level === 'low' ? 'Residual risk set to low' : `Residual risk set to ${rp.level} and added to the risk register`, 'success')
            }}
            onDismiss={async () => {
              await decideRisk({ vendorId: v.id, accept: false })
              toast('Proposal dismissed')
            }}
            onRegenerate={async () => {
              await propose({ vendorId: v.id })
              toast('New proposal ready')
            }}
          />
        )}
      </div>

      <div className="stack">
        <Card title="Decision" icon={Scale} subtitle="A person decides — always with a reason.">
          <div className="stack-sm">
            <div className="row row-between">
              <DecisionPill decision={d.decision} />
              <span className="muted small">{d.decidedAt ? `${d.decidedBy} · ${timeAgo(d.decidedAt)}` : ''}</span>
            </div>
            {d.decisionReason && <div className="small">{d.decisionReason}</div>}
            <div className="row row-wrap gap-4 mt-8">
              <Button size="sm" icon={CircleCheck} onClick={() => onDecide('approve')}>
                Approve
              </Button>
              <Button size="sm" icon={RefreshCw} onClick={() => onDecide('remediate')}>
                Remediate
              </Button>
              <Button size="sm" icon={Ban} variant="danger" onClick={() => onDecide('offboard')}>
                Offboard
              </Button>
            </div>
            {lastDecision && decisions.length > 1 && <div className="muted tiny">{decisions.length} decisions on file — see History.</div>}
          </div>
        </Card>

        <Card title="Residual risk" icon={ShieldCheck}>
          <div className="row row-between">
            <RiskPill level={d.residualRisk} />
            {!rp && (
              <Button size="sm" variant="ai" icon={Sparkles} onClick={async () => (await propose({ vendorId: v.id }), toast('Residual risk proposed'))}>
                Propose with AI
              </Button>
            )}
          </div>
        </Card>

        <Card
          title="Contracts"
          icon={FileText}
          actions={
            isProcessor && !contracts.some((c) => c.data.kind === 'dpa') ? (
              <Button
                size="sm"
                variant="primary"
                icon={Plus}
                onClick={async () => {
                  const c = await runAction('contracts', 'startDpa', { vendorId: v.id })
                  toast('Draft DPA started from your template', 'success')
                  nav(p(`contracts/${c.id}`))
                }}
              >
                Start a DPA
              </Button>
            ) : undefined
          }
        >
          {contracts.length ? (
            <div className="stack-sm">
              {contracts.map((c) => {
                const st = STATUS_INFO[c.data.status] || { label: c.data.status, tone: 'neutral' }
                return (
                  <div key={c.id} className="row row-between clickable" onClick={() => nav(p(`contracts/${c.id}`))} style={{ gap: 8 }}>
                    <div className="row gap-4" style={{ minWidth: 0 }}>
                      <Badge size="sm" tone="primary">
                        {KIND_LABEL[c.data.kind] || c.data.kind}
                      </Badge>
                      <span className="small" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {c.data.title}
                      </span>
                    </div>
                    <StatusPill size="sm" status={c.data.status} label={st.label} tone={st.tone as any} />
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="muted small">{isProcessor && d.dpaStatus !== 'not_required' ? 'No DPA yet. A processor needs one before it gets personal data (GDPR Art. 28, DPDP s.8(2)).' : 'No contracts on file.'}</div>
          )}
        </Card>

        <Card title="Facts" icon={Link2}>
          <KeyValue
            cols={1}
            items={[
              { label: 'Website', value: d.website ? <a href={d.website} target="_blank" rel="noreferrer">{d.website.replace(/^https?:\/\//, '')}</a> : '—' },
              { label: 'Contact', value: d.contactName ? `${d.contactName} · ${d.contactEmail || ''}` : d.contactEmail || '—' },
              { label: 'Production access', value: d.productionAccess ? <Badge tone="danger">Yes</Badge> : 'No' },
              { label: 'Countries', value: f.countries.map((c) => countryName(catalog, c)).join(', ') || '—' },
              { label: 'Source', value: d.source === 'pbd' ? 'Purchase request intake' : d.source === 'discovery' ? 'Found by discovery' : d.source === 'ai_proposed' ? 'Proposed by AI at setup' : 'Added by the team' },
            ]}
          />
        </Card>
      </div>
      <FactsModal open={facts} onClose={() => setFacts(false)} v={v} />
    </Split>
  )
}

function FactsModal({ open, onClose, v }: { open: boolean; onClose: () => void; v: any }) {
  const catalog = useCatalog()
  const save = useAction('vendors', 'updateVendorFacts')
  const d = v.data
  const [f, setF] = useState<any>(null)
  const cur = f || { productionAccess: !!d.productionAccess, personalData: d.personalData !== false, dpfCertified: !!d.dpfCertified, peopleBand: d.peopleBand || '', dataCategories: d.dataCategories || [] }
  const set = (k: string) => (val: any) => setF({ ...cur, [k]: val })
  return (
    <Modal
      open={open}
      onClose={() => (setF(null), onClose())}
      title="Vendor facts used by the tier rules"
      subtitle="Change a fact and the tier is recalculated."
      footer={
        <>
          <Button variant="ghost" onClick={() => (setF(null), onClose())}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={async () => {
              const r = await save({ vendorId: v.id, ...cur })
              toast(`Saved — ${r.data.name} is Tier ${r.data.tier}`, 'success')
              setF(null)
              onClose()
            }}
          >
            Save and recalculate
          </Button>
        </>
      }
    >
      <div className="stack">
        <Toggle checked={cur.personalData} onChange={set('personalData')} label="Handles personal data" />
        <Toggle checked={cur.productionAccess} onChange={set('productionAccess')} label="Has access to our production systems" />
        <Toggle checked={cur.dpfCertified} onChange={set('dpfCertified')} label="Certified under the EU–US Data Privacy Framework" hint="Then US transfers count as adequate." />
        <Field label="How many people (if not covered by an activity)">
          <Select value={cur.peopleBand} onChange={set('peopleBand')} options={Object.entries(BAND_LABEL).map(([value, label]) => ({ value, label }))} placeholder="Not set" />
        </Field>
        <Field label="Extra data categories (not in any system or flow)">
          <MultiSelect value={cur.dataCategories} onChange={set('dataCategories')} options={(catalog.dataCategories || []).map((c: any) => ({ value: c.key, label: catLabel(catalog, c.key) }))} />
        </Field>
      </div>
    </Modal>
  )
}

// ------------------------------------------------------------------ questionnaire
function QuestionnaireTab({ v, assessments, onSend }: { v: any; assessments: any[]; onSend: () => void }) {
  const catalog = useCatalog()
  const remind = useAction('vendors', 'remind')
  const resend = useAction('vendors', 'resendLink')
  const [reviewing, setReviewing] = useState(false)
  const a = assessments[0]
  if (!a)
    return (
      <Card>
        <EmptyState
          icon={ClipboardList}
          title="No questionnaire sent yet"
          text={`${v.data.name} gets the Tier ${v.data.tier || '2'} questionnaire through a private link. They answer, upload their certificates, and you review.`}
          action={
            <Button variant="primary" icon={Send} onClick={onSend}>
              Send questionnaire
            </Button>
          }
        />
      </Card>
    )
  const qs: any[] = catalog.vendorQuestionnaires?.[a.data.questionnaireKey] || []
  const sc = scoreAnswers(qs, a.data.answers || {})
  const isOpen = ['draft', 'sent', 'in_progress'].includes(a.data.status)
  const full = a.data.linkUrl ? `${location.origin}${a.data.linkUrl}` : ''
  const currentKey = questionnaireKey(v.data.tier)
  return (
    <div className="stack">
      <Card
        title={`Tier ${a.data.tier || a.data.questionnaireKey.replace('tier', '')} questionnaire`}
        subtitle={`Sent to ${a.data.contactName || a.data.contactEmail} (${a.data.contactEmail}) by ${a.data.sentBy || 'the privacy team'} on ${fmtDate(a.data.sentAt)}`}
        icon={ClipboardList}
        actions={<AssessmentPill status={a.data.status} />}
      >
        <div className="stack">
          <Stepper steps={['Sent', 'Vendor answering', 'Answered', 'Reviewed']} current={STEP_OF[a.data.status] ?? 0} />
          <Grid cols={3}>
            <div>
              <ProgressBar value={sc.answered} max={sc.total} label="Answered" />
              <div className="muted tiny mt-8">
                {sc.answered} of {sc.total} questions
              </div>
            </div>
            <div>
              <div className="muted small">Flags</div>
              <div className="strong" style={{ fontSize: 20, color: sc.flags.length ? 'var(--danger)' : 'var(--success)' }}>
                {sc.flags.length}
              </div>
            </div>
            <div>
              <div className="muted small">{isOpen ? 'Due' : a.data.status === 'reviewed' ? 'Reviewed' : 'Answered'}</div>
              {isOpen ? <Countdown deadline={a.data.dueAt} startedAt={a.data.sentAt} /> : <div className="strong">{fmtDate(a.data.reviewedAt || a.data.submittedAt)}</div>}
            </div>
          </Grid>
          {a.data.questionnaireKey !== currentKey && (
            <Callout tone="warning">
              This vendor was assessed with the {a.data.questionnaireKey.replace('tier', 'Tier ')} questionnaire, but it is Tier {v.data.tier} now. The next questionnaire will be the Tier {v.data.tier} one.
            </Callout>
          )}
          {isOpen && full && (
            <Callout tone="info" icon={Link2} title="Private link for the vendor">
              <div className="stack-sm">
                <div className="mono tiny" style={{ wordBreak: 'break-all' }}>
                  {full}
                </div>
                <div className="row row-wrap gap-4">
                  <CopyButton text={full} label="Copy link" />
                  <Button size="sm" icon={ExternalLink} onClick={() => window.open(`${a.data.linkUrl}?code=246810`, '_blank')}>
                    Open as the vendor
                  </Button>
                  <Button size="sm" icon={Mail} onClick={async () => (await remind({ assessmentId: a.id }), toast(`Reminder sent to ${a.data.contactEmail}`, 'success'))}>
                    Send reminder
                  </Button>
                  <Button size="sm" variant="ghost" onClick={async () => (await resend({ assessmentId: a.id }), toast('New link emailed', 'success'))}>
                    New link
                  </Button>
                </div>
                <div className="muted tiny">
                  {a.data.reminders ? `${a.data.reminders} reminder${a.data.reminders === 1 ? '' : 's'} sent, last ${timeAgo(a.data.lastReminderAt)}. ` : ''}Reminders go out automatically every 5 days until the vendor submits.
                </div>
              </div>
            </Callout>
          )}
          {a.data.status === 'submitted' && (
            <Callout
              tone="ai"
              title={`${v.data.name} answered on ${fmtDate(a.data.submittedAt)}`}
              action={
                <Button variant="primary" size="sm" icon={CircleCheck} onClick={() => setReviewing(true)}>
                  Mark as reviewed
                </Button>
              }
            >
              Check the flagged answers and the documents, then mark the assessment as reviewed. The next reassessment date is set from that day.
            </Callout>
          )}
          {a.data.status === 'reviewed' && (
            <Callout tone="success" title={`Reviewed by ${a.data.reviewedBy} on ${fmtDate(a.data.reviewedAt)}`}>
              {a.data.reviewNote || 'No notes.'} Next reassessment: {fmtDate(nextReassessment(v.data.tier, a.data.reviewedAt))}.
            </Callout>
          )}
        </div>
      </Card>

      <Card title="Answers" subtitle={sc.flags.length ? `${sc.flags.length} answer${sc.flags.length === 1 ? ' needs' : 's need'} a closer look` : 'No flags so far'} padded={false}>
        <Table
          rows={qs.map((q, i) => ({ q, i, ans: (a.data.answers || {})[q.key] }))}
          rowKey={(r) => r.q.key}
          columns={[
            { key: 'n', label: '#', width: 40, render: (r) => <span className="muted small">{r.i + 1}</span> },
            { key: 'q', label: 'Question', render: (r) => <span className="small">{r.q.text}</span> },
            {
              key: 'a',
              label: 'Answer',
              width: 260,
              render: (r) => (isAnswered(r.ans) ? <span className="small">{answerText(r.q, r.ans)}</span> : <span className="muted small">Not answered yet</span>),
            },
            { key: 'f', label: '', width: 90, render: (r) => (isRisk(r.q, r.ans) ? <Badge tone="danger" size="sm">Check</Badge> : isAnswered(r.ans) ? <Badge tone="success" size="sm">OK</Badge> : null) },
          ]}
        />
      </Card>

      {assessments.length > 1 && (
        <Card title="Earlier assessments" padded={false}>
          <Table
            dense
            rows={assessments.slice(1)}
            columns={[
              { key: 'sent', label: 'Sent', render: (x: any) => fmtDate(x.data.sentAt) },
              { key: 'key', label: 'Questionnaire', render: (x: any) => String(x.data.questionnaireKey).replace('tier', 'Tier ') },
              { key: 'status', label: 'Status', render: (x: any) => <AssessmentPill status={x.data.status} /> },
              { key: 'rev', label: 'Reviewed', render: (x: any) => (x.data.reviewedAt ? `${fmtDate(x.data.reviewedAt)} · ${x.data.reviewedBy}` : '—') },
            ]}
          />
        </Card>
      )}
      <ReviewModal open={reviewing} onClose={() => setReviewing(false)} a={a} v={v} />
    </div>
  )
}

function ReviewModal({ open, onClose, a, v }: { open: boolean; onClose: () => void; a: any; v: any }) {
  const mark = useAction('vendors', 'markReviewed')
  const [note, setNote] = useState('')
  const [risk, setRisk] = useState(v.data.riskProposal?.level || v.data.residualRisk || '')
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Mark ${v.data.name}'s assessment as reviewed`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={async () => {
              await mark({ assessmentId: a.id, note, residualRisk: risk || undefined })
              toast('Assessment reviewed — next reassessment date set', 'success')
              onClose()
            }}
          >
            Mark as reviewed
          </Button>
        </>
      }
    >
      <div className="stack">
        <Field label="What did you conclude?">
          <TextArea value={note} onChange={setNote} rows={3} placeholder="e.g. Flags followed up; SOC 2 exceptions fixed per the bridge letter." />
        </Field>
        <Field label="Residual risk">
          <RadioCards value={risk} onChange={setRisk} cols={3} options={[{ value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' }, { value: 'high', label: 'High' }]} />
        </Field>
      </div>
    </Modal>
  )
}

// ------------------------------------------------------------------ documents
function DocumentsTab({ v, docs }: { v: any; docs: any[] }) {
  const [adding, setAdding] = useState(false)
  return (
    <div className="stack">
      <div className="row row-between">
        <div className="muted small">Certificates, audit reports and agreements from {String(v.data.name).replace(/\.$/, '')}. The AI reads them and a person accepts or dismisses each review.</div>
        <Button icon={Upload} onClick={() => setAdding(true)}>
          Add document
        </Button>
      </div>
      {docs.length === 0 && (
        <Card>
          <EmptyState icon={FileText} title="No documents yet" text="Documents the vendor uploads through the questionnaire link appear here too." />
        </Card>
      )}
      {[...docs]
        .sort((a, b) => (DOC_ORDER[a.data.kind] ?? 9) - (DOC_ORDER[b.data.kind] ?? 9))
        .map((doc) => (
          <DocCard key={doc.id} doc={doc} v={v} />
        ))}
      <AddDocModal open={adding} onClose={() => setAdding(false)} v={v} />
    </div>
  )
}

function DocCard({ doc, v }: { doc: any; v: any }) {
  const review = useAction('vendors', 'reviewDocument')
  const decide = useAction('vendors', 'documentDecision')
  const remove = useAction('vendors', 'removeDocument')
  const [busy, setBusy] = useState(false)
  const d = doc.data
  const r = d.aiReview
  const left = d.validUntil ? Math.ceil((new Date(d.validUntil).getTime() - Date.now()) / 86400000) : null
  async function runReview() {
    setBusy(true)
    try {
      await review({ documentId: doc.id })
      toast('AI review ready — check it below', 'success')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card
      title={d.name}
      icon={FileText}
      subtitle={`${DOC_KIND_LABEL[d.kind] || 'Document'} · ${d.source === 'vendor' ? `uploaded by ${d.uploadedBy} (vendor)` : `added by ${d.uploadedBy}`} · ${timeAgo(d.uploadedAt)}`}
      actions={
        <>
          {left !== null && (
            <Badge tone={left < 0 ? 'danger' : left <= 60 ? 'warning' : 'neutral'} size="sm">
              {left < 0 ? 'Expired' : `Valid until ${fmtDate(d.validUntil)}`}
            </Badge>
          )}
          <Button size="sm" variant={r ? 'ghost' : 'ai'} icon={Sparkles} onClick={runReview} loading={busy}>
            {r ? 'Review again' : 'Review with AI'}
          </Button>
          <ConfirmButton size="sm" variant="ghost" icon={Trash} title="Remove document" confirmLabel="Remove" confirm={`Remove "${d.name}" from ${v.data.name}'s documents?`} onConfirm={async () => (await remove({ documentId: doc.id }), toast('Document removed'))} />
        </>
      }
    >
      {busy && <AiCard title="Reading the document…" loading />}
      {!busy && r && (
        <AiCard
          title={`AI review — ${DOC_KIND_LABEL[r.kind] || 'document'}`}
          body={r.summary}
          confidence={r.confidence}
          reason={
            r.kind === 'soc2'
              ? 'Read from the auditor’s opinion, the testing results (section 4) and the list of controls customers must run.'
              : r.kind === 'dpa'
                ? 'Each GDPR Art. 28(3) and DPDP s.8 item was looked for in the text.'
                : r.kind === 'iso_cert'
                  ? 'Read from the certificate: standard, scope, certification body and dates.'
                  : 'Summary of the document.'
          }
          status={d.reviewState === 'accepted' ? 'accepted' : d.reviewState === 'dismissed' ? 'dismissed' : null}
          acceptLabel={r.kind === 'soc2' && r.exceptions?.length ? 'Accept and follow up exceptions' : r.kind === 'dpa' && r.counts && r.counts.missing + r.counts.weak > 0 ? 'Accept and plan negotiation' : 'Accept'}
          onAccept={async () => {
            await decide({ documentId: doc.id, decision: 'accepted' })
            toast(r.kind === 'soc2' && r.exceptions?.length ? 'Accepted — a follow-up task was created for the exceptions' : r.kind === 'dpa' && r.counts?.missing + r.counts?.weak ? 'Accepted — a negotiation task was created' : 'Review accepted', 'success')
          }}
          onDismiss={async () => (await decide({ documentId: doc.id, decision: 'dismissed' }), toast('Review dismissed'))}
        >
          <ReviewDetail r={r} />
        </AiCard>
      )}
      {!busy && !r && <div className="muted small">Not reviewed yet. {d.kind === 'soc2' || d.kind === 'dpa' || d.kind === 'iso_cert' ? 'Press “Review with AI” to get the key points.' : ''}</div>}
    </Card>
  )
}

function ReviewDetail({ r }: { r: any }) {
  if (r.kind === 'soc2')
    return (
      <div className="stack mt-8">
        <KeyValue
          items={[
            { label: 'Scope', value: r.scope, full: true },
            { label: 'Period', value: r.period },
            { label: 'Auditor', value: r.auditor },
            { label: 'Opinion', value: r.opinion, full: true },
          ]}
        />
        <div>
          <div className="small strong mb-8">Exceptions ({(r.exceptions || []).length})</div>
          {(r.exceptions || []).length === 0 && <div className="muted small">None noted by the auditor.</div>}
          {(r.exceptions || []).map((e: any, i: number) => (
            <div key={i} className="vx-doc mb-8">
              <div className="row gap-4">
                <Badge tone="warning" size="sm">
                  {e.control}
                </Badge>
              </div>
              <div className="small mt-8">{e.text}</div>
              {e.response && <div className="muted tiny mt-8">Management response: {e.response}</div>}
            </div>
          ))}
        </div>
        <div>
          <div className="small strong mb-8">Controls you must run yourself (user-entity controls)</div>
          <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
            {(r.userEntityControls || []).map((c: string, i: number) => (
              <li key={i}>{c}</li>
            ))}
          </ul>
        </div>
      </div>
    )
  if (r.kind === 'iso_cert')
    return (
      <KeyValue
        className="mt-8"
        items={[
          { label: 'Standard', value: r.standard },
          { label: 'Certification body', value: r.certBody },
          { label: 'Scope', value: r.scope, full: true },
          { label: 'Valid until', value: `${fmtDate(r.validUntil)} (${relDays(r.validUntil)})` },
        ]}
      />
    )
  if (r.kind === 'dpa')
    return (
      <div className="mt-8">
        <Table
          dense
          rows={r.checklist || []}
          rowKey={(c: any) => c.key}
          columns={[
            {
              key: 'title',
              label: 'Art. 28(3) / DPDP item',
              render: (c: any) => (
                <div>
                  <div className="small strong">{c.title}</div>
                  <div className="muted tiny">{c.ref}</div>
                </div>
              ),
            },
            { key: 'verdict', label: 'Result', width: 100, render: (c: any) => <StatusPill size="sm" status={c.verdict} label={c.verdict === 'present' ? 'Present' : c.verdict === 'weak' ? 'Weak' : 'Missing'} tone={c.verdict === 'present' ? 'success' : c.verdict === 'weak' ? 'warning' : 'danger'} /> },
            { key: 'comment', label: 'Note', render: (c: any) => <span className="small">{c.comment}</span> },
          ]}
        />
      </div>
    )
  return null
}

function AddDocModal({ open, onClose, v }: { open: boolean; onClose: () => void; v: any }) {
  const add = useAction('vendors', 'addDocument')
  const [f, setF] = useState<any>({ name: '', kind: 'soc2', validUntil: '', text: '' })
  const set = (k: string) => (val: any) => setF((x: any) => ({ ...x, [k]: val }))
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Add a document from ${v.data.name}`}
      width={620}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={!f.name.trim()}
            onClick={async () => {
              await add({ vendorId: v.id, ...f })
              toast('Document added — run the AI review when you are ready', 'success')
              setF({ name: '', kind: 'soc2', validUntil: '', text: '' })
              onClose()
            }}
          >
            Add document
          </Button>
        </>
      }
    >
      <div className="stack">
        <FormRow cols={2}>
          <Field label="Kind">
            <Select value={f.kind} onChange={set('kind')} options={Object.entries(DOC_KIND_LABEL).map(([value, label]) => ({ value, label }))} allowEmpty={false} />
          </Field>
          <Field label="Valid until" hint="Certificates and reports expire.">
            <DateInput value={f.validUntil} onChange={set('validUntil')} />
          </Field>
        </FormRow>
        <Field label="File" hint="In this demo only the file name is kept.">
          <div className="row gap-4">
            <TextInput value={f.name} onChange={set('name')} placeholder="e.g. Amplio SOC 2 Type II report 2026.pdf" />
            <FilePick onPick={(file) => set('name')(file.name)} />
          </div>
        </Field>
        <Field label="Text of the document (optional)" hint="Paste the text so the AI can check it clause by clause (useful for DPAs).">
          <TextArea value={f.text} onChange={set('text')} rows={5} mono />
        </Field>
      </div>
    </Modal>
  )
}

export function FilePick({ onPick, label = 'Choose file' }: { onPick: (f: File) => void; label?: string }) {
  const [inputId] = useState(() => `fp_${Math.random().toString(36).slice(2)}`)
  return (
    <>
      <input
        id={inputId}
        type="file"
        style={{ display: 'none' }}
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) onPick(file)
          e.target.value = ''
        }}
      />
      <Button icon={Upload} onClick={() => document.getElementById(inputId)?.click()}>
        {label}
      </Button>
    </>
  )
}

// ------------------------------------------------------------------ sub-processors
function SubprocessorsTab({ v, subs }: { v: any; subs: any[] }) {
  const catalog = useCatalog()
  const add = useAction('vendors', 'addSubprocessor')
  const remove = useAction('vendors', 'removeSubprocessor')
  const [f, setF] = useState<any>({ name: '', country: 'US', purpose: '' })
  const set = (k: string) => (val: any) => setF((x: any) => ({ ...x, [k]: val }))
  const recent = (iso: string) => Date.now() - new Date(iso).getTime() < 30 * 86400000
  return (
    <div className="stack">
      <Callout tone="info">Sub-processors are the companies {v.data.name} uses to handle your data. Under your DPA it must tell you before adding one, so you can object. New ones from the last 30 days are marked.</Callout>
      <Card padded={false} title={`${subs.filter((s) => !s.data.removedAt).length} sub-processors`}>
        <Table
          rows={subs}
          empty="No sub-processors recorded."
          columns={[
            {
              key: 'name',
              label: 'Sub-processor',
              render: (s: any) => (
                <span className="row gap-4">
                  <span className={s.data.removedAt ? 'muted' : 'strong'} style={s.data.removedAt ? { textDecoration: 'line-through' } : undefined}>
                    {s.data.name}
                  </span>
                  {!s.data.removedAt && recent(s.data.firstSeen) && (
                    <Badge tone="warning" size="sm">
                      New
                    </Badge>
                  )}
                </span>
              ),
            },
            { key: 'country', label: 'Country', width: 150, render: (s: any) => countryName(catalog, s.data.country) },
            { key: 'purpose', label: 'What it does', render: (s: any) => <span className="small">{s.data.purpose}</span> },
            { key: 'first', label: 'First seen', width: 120, render: (s: any) => <span className="small">{s.data.removedAt ? `Removed ${fmtDate(s.data.removedAt)}` : fmtDate(s.data.firstSeen)}</span> },
            {
              key: 'x',
              label: '',
              width: 50,
              sort: false,
              render: (s: any) => (!s.data.removedAt ? <IconButton icon={Trash} label="Mark as removed" onClick={async () => (await remove({ id: s.id }), toast(`${s.data.name} marked as removed`))} /> : null),
            },
          ]}
        />
      </Card>
      <Card title="Add a sub-processor">
        <FormRow cols={3}>
          <Field label="Name">
            <TextInput value={f.name} onChange={set('name')} placeholder="e.g. Snowflake Inc." />
          </Field>
          <Field label="Country">
            <Select value={f.country} onChange={set('country')} options={(catalog.countries || []).map((c: any) => ({ value: c.code, label: c.name }))} allowEmpty={false} />
          </Field>
          <Field label="What it does">
            <TextInput value={f.purpose} onChange={set('purpose')} placeholder="e.g. Hosting" />
          </Field>
        </FormRow>
        <div className="row mt-8">
          <Button
            icon={Plus}
            disabled={!f.name.trim()}
            onClick={async () => {
              await add({ vendorId: v.id, ...f })
              toast(`${f.name} added`, 'success')
              setF({ name: '', country: f.country, purpose: '' })
            }}
          >
            Add sub-processor
          </Button>
        </div>
      </Card>
    </div>
  )
}

// ------------------------------------------------------------------ history
function HistoryTab({ v, assessments, docs, decisions, subs }: { v: any; assessments: any[]; docs: any[]; decisions: any[]; subs: any[] }) {
  const items: TimelineItem[] = []
  for (const a of assessments) {
    const tierLabel = String(a.data.questionnaireKey || '').replace('tier', 'Tier ')
    if (a.data.sentAt) items.push({ title: `${tierLabel} questionnaire sent to ${a.data.contactName || a.data.contactEmail}`, time: a.data.sentAt, actor: a.data.sentBy, icon: Send, tone: 'info' })
    if (a.data.submittedAt) items.push({ title: `${v.data.name} answered the questionnaire`, detail: a.data.flags?.length ? `${a.data.flags.length} flag(s): ${a.data.flags.map((f: any) => f.text).join('; ')}` : 'No flags', time: a.data.submittedAt, actor: a.data.submittedBy, icon: ClipboardList })
    if (a.data.reviewedAt) items.push({ title: 'Assessment reviewed', detail: a.data.reviewNote, time: a.data.reviewedAt, actor: a.data.reviewedBy, icon: CircleCheck, tone: 'success' })
  }
  for (const d of docs) {
    items.push({ title: `${d.data.name} added`, time: d.data.uploadedAt, actor: d.data.uploadedBy, icon: FileText })
    if (d.data.aiReview?.at) items.push({ title: `AI reviewed ${d.data.name}`, detail: d.data.aiReview.summary, time: d.data.aiReview.at, actor: 'Secomp AI', icon: Sparkles, tone: 'ai' })
    if (d.data.reviewedAt) items.push({ title: `AI review of ${d.data.name} ${d.data.reviewState}`, time: d.data.reviewedAt, actor: d.data.reviewedBy, icon: CircleCheck })
  }
  for (const d of decisions) items.push({ title: `Decision: ${(DECISION_INFO[d.data.decision] || [d.data.decision])[0]}`, detail: d.data.reason, time: d.data.decidedAt, actor: d.data.decidedBy, icon: Scale, tone: d.data.decision === 'approved' ? 'success' : d.data.decision === 'offboarding' ? 'danger' : 'warning' })
  for (const s of subs) {
    items.push({ title: `Sub-processor listed: ${s.data.name}`, time: s.data.firstSeen, actor: s.data.addedBy, icon: Users })
    if (s.data.removedAt) items.push({ title: `Sub-processor removed: ${s.data.name}`, time: s.data.removedAt, actor: s.data.removedBy, icon: Users })
  }
  const rp = v.data.riskProposal
  if (rp?.at) items.push({ title: `AI proposed residual risk: ${rp.level}`, time: rp.at, actor: 'Secomp AI', icon: Sparkles, tone: 'ai' })
  if (rp?.decidedAt) items.push({ title: `Residual risk proposal ${rp.status}`, time: rp.decidedAt, actor: rp.decidedBy, icon: ShieldCheck })
  items.sort((a, b) => String(b.time).localeCompare(String(a.time)))
  return (
    <Card title="History">
      <Timeline items={items} empty="Nothing has happened with this vendor yet." />
    </Card>
  )
}

// ------------------------------------------------------------------ send + decide
function SendModal({ open, onClose, v, tier, openAssessment }: { open: boolean; onClose: () => void; v: any; tier: string; openAssessment: any }) {
  const catalog = useCatalog()
  const send = useAction('vendors', 'sendQuestionnaire')
  const [name, setName] = useState<string | null>(null)
  const [email, setEmail] = useState<string | null>(null)
  const [due, setDue] = useState('14')
  const [result, setResult] = useState<{ url: string; questions: number } | null>(null)
  const qs = catalog.vendorQuestionnaires?.[questionnaireKey(tier)] || []
  const nm = name ?? v.data.contactName ?? ''
  const em = email ?? v.data.contactEmail ?? ''
  const close = () => {
    setResult(null)
    setName(null)
    setEmail(null)
    onClose()
  }
  return (
    <Modal
      open={open}
      onClose={close}
      title={result ? 'Questionnaire sent' : `Send the Tier ${tier} questionnaire`}
      subtitle={result ? undefined : `${qs.length} questions, picked by the tier. ${v.data.name} answers through a private link — no account needed.`}
      icon={Send}
      footer={
        result ? (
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
              icon={Send}
              disabled={!em.includes('@')}
              onClick={async () => {
                const r = await send({ vendorId: v.id, contactName: nm, contactEmail: em, dueDays: Number(due) })
                setResult({ url: r.url, questions: r.questions })
                toast(`Questionnaire emailed to ${em}`, 'success')
              }}
            >
              Send link
            </Button>
          </>
        )
      }
    >
      {result ? (
        <div className="stack">
          <Callout tone="success" title={`Emailed to ${em}`}>
            The email is in the demo mailbox. {nm.split(' ')[0] || 'The vendor'} opens the link, enters the code and answers {result.questions} questions.
          </Callout>
          <div className="mono tiny" style={{ wordBreak: 'break-all' }}>
            {location.origin}
            {result.url}
          </div>
          <div className="row gap-4">
            <CopyButton text={`${location.origin}${result.url}`} label="Copy link" />
            <Button size="sm" icon={ExternalLink} onClick={() => window.open(`${result.url}?code=246810`, '_blank')}>
              Open as the vendor
            </Button>
          </div>
        </div>
      ) : (
        <div className="stack">
          {openAssessment && <Callout tone="warning">A questionnaire is already open ({(openAssessment.data.status || '').replace('_', ' ')}). Sending again keeps the answers so far and emails a fresh link.</Callout>}
          <FormRow cols={2}>
            <Field label="Contact name">
              <TextInput value={nm} onChange={setName} />
            </Field>
            <Field label="Contact email" required>
              <TextInput value={em} onChange={setEmail} type="email" />
            </Field>
          </FormRow>
          <Field label="Answer within">
            <Select value={due} onChange={setDue} options={[{ value: '7', label: '7 days' }, { value: '14', label: '14 days' }, { value: '21', label: '21 days' }, { value: '30', label: '30 days' }]} allowEmpty={false} />
          </Field>
          <div className="muted small">
            Includes: {qs.slice(0, 4).map((q: any) => q.text.replace(/\?$/, '').toLowerCase()).join('; ')}
            {qs.length > 4 ? ` and ${qs.length - 4} more.` : '.'}
          </div>
        </div>
      )}
    </Modal>
  )
}

const DECISIONS = [
  { value: 'approve', label: 'Approve', hint: 'Keep using the vendor. It is reassessed on schedule.' },
  { value: 'remediate', label: 'Remediate', hint: 'Keep using it, but fix the gaps first. A task is created.' },
  { value: 'offboard', label: 'Offboard', hint: 'Stop using it and get the data deleted or returned. A task is created.' },
]

function DecisionModal({ open, initial, onClose, v }: { open: boolean; initial: string; onClose: () => void; v: any }) {
  const decide = useAction('vendors', 'decide')
  const [choice, setChoice] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const cur = choice ?? initial
  const close = () => {
    setChoice(null)
    setReason('')
    onClose()
  }
  return (
    <Modal
      open={open}
      onClose={close}
      title={`Decision on ${v.data.name}`}
      subtitle="Write down why — auditors will ask."
      icon={Scale}
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button
            variant={cur === 'offboard' ? 'danger' : 'primary'}
            disabled={reason.trim().length < 5}
            onClick={async () => {
              await decide({ vendorId: v.id, decision: cur, reason })
              toast(cur === 'approve' ? `${v.data.name} approved` : cur === 'remediate' ? `${v.data.name} put into remediation — task created` : `Offboarding ${v.data.name} — task created`, 'success')
              close()
            }}
          >
            Record decision
          </Button>
        </>
      }
    >
      <div className="stack">
        <RadioCards value={cur} onChange={setChoice} options={DECISIONS} />
        <Field label="Reason" required>
          <TextArea value={reason} onChange={setReason} rows={3} placeholder="e.g. SOC 2 clean, DPA signed, data stays in India." />
        </Field>
      </div>
    </Modal>
  )
}
