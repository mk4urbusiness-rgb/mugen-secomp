// One incident: clock board, GDPR risk decisions, scope, drafts per recipient and language, filing log, timeline.
import { AlarmClock, CheckCircle2, ClipboardList, FileText, Globe2, Languages, ListChecks, Pencil, Plus, RefreshCw, ShieldAlert, ShieldCheck, Sparkles, StickyNote } from 'lucide-react'
import { useState } from 'react'
import { Navigate, useParams } from 'react-router-dom'
import { runAction, useOrgPath, useRecord, useRecords } from '../../api'
import { AiCard, Badge, Button, Callout, Card, Countdown, EmptyState, Field, FormRow, Grid, KeyValue, LoadingBlock, Markdown, Modal, MultiSelect, NumberInput, Page, ProgressBar, RadioCards, Select, StatusPill, Table, Tabs, Tag, TextArea, TextInput, Timeline, fmtDateTime, timeAgo, toast } from '../../ui'
import { CLOCK_LABEL, CLOCK_TONE, HOUR, INC_STATUS_TONE, JURIS_LABEL, LANG_NAME, REGIME_LABEL, SEVERITY_TONE, langsFor, toLocalInput } from './shared'

export function IncidentPage() {
  const { id = '' } = useParams()
  const p = useOrgPath()
  if (id.startsWith('ttx_')) return <Navigate to={p(`incidents/tabletop?id=${id}`)} replace />
  return <IncidentView id={id} />
}

function IncidentView({ id }: { id: string }) {
  const p = useOrgPath()
  const { rec, loading } = useRecord('incidents.incident', id)
  const { items: clocks } = useRecords('incidents.clock', { incidentId: id })
  const { items: drafts } = useRecords('incidents.draft', { incidentId: id })
  const [fileFor, setFileFor] = useState<{ clock: any; followUp?: boolean } | null>(null)
  const [skipFor, setSkipFor] = useState<any>(null)
  const [decideFor, setDecideFor] = useState<{ regime: string; q: 'risk' | 'highRisk'; value: boolean } | null>(null)
  const [modal, setModal] = useState<string | null>(null)
  const [draftTab, setDraftTab] = useState<string>('')
  const [lang, setLang] = useState<Record<string, string>>({})

  if (!rec) return loading ? <LoadingBlock /> : <Page title="Incident not found" back={p('incidents')}><EmptyState title="This incident does not exist" /></Page>
  const d = rec.data
  const isOpen = d.status !== 'closed'
  const order: Record<string, number> = { pending: 0, decision: 1, filed: 2, not_required: 3, not_in_force: 4 }
  const sorted = [...clocks].sort((a, b) => (order[a.data.status] ?? 9) - (order[b.data.status] ?? 9) || String(a.data.dueAt || 'z').localeCompare(String(b.data.dueAt || 'z')))
  const draftable = sorted.filter((c) => c.data.status !== 'not_required')
  const activeTab = draftTab && draftable.some((c) => c.id === draftTab) ? draftTab : draftable[0]?.id
  const filedRows = clocks.filter((c) => c.data.status === 'filed' || c.data.followUpFiledAt)
  const eu = (d.jurisdictions || []).includes('EU')
  const uk = (d.jurisdictions || []).includes('UK')

  return (
    <Page
      title={d.title}
      badge={<StatusPill status={d.status} tone={INC_STATUS_TONE[d.status]} />}
      subtitle={
        <span className="row row-wrap">
          <span className="mono">{d.ref}</span>·<Badge tone={SEVERITY_TONE[d.severity]}>{d.severity} severity</Badge>
          {d.isCyber && <Badge tone="danger">Cyber incident</Badge>}·<span>reported by {d.reportedBy} · {d.source}</span>
        </span>
      }
      back={{ to: p('incidents'), label: 'Incidents' }}
      actions={
        <>
          <Button icon={StickyNote} onClick={() => setModal('note')}>
            Add to timeline
          </Button>
          {d.status === 'open' && (
            <Button icon={ShieldCheck} onClick={async () => { await runAction('incidents', 'setStatus', { id, status: 'contained' }); toast('Marked as contained') }}>
              Mark contained
            </Button>
          )}
          {isOpen ? (
            <Button variant="primary" icon={CheckCircle2} onClick={() => setModal('close')}>
              Close incident
            </Button>
          ) : (
            !d.followUpsCreated && (
              <Button variant="primary" icon={ListChecks} onClick={async () => { const r = await runAction('incidents', 'followUps', { id }); toast(`${r.created} follow-up task(s) created`) }}>
                Create follow-up tasks
              </Button>
            )
          )}
        </>
      }
    >
      {isOpen ? (
        <Callout tone="danger" icon={AlarmClock} title={`Aware since ${fmtDateTime(d.awareAt)} — ${timeAgo(d.awareAt)}`}>
          Every deadline below runs from this moment. The app sends urgent reminders at 50% and 80% of each clock and when one is overdue.
        </Callout>
      ) : (
        <Callout tone="success" title={`Closed ${fmtDateTime(d.closedAt)}`}>
          {d.lessons ? `Lessons: ${d.lessons}` : 'The incident is closed and stays in the breach register.'}
        </Callout>
      )}

      {/* ---------------- clock board */}
      <div className="section-head" style={{ marginTop: 4 }}>
        <div>
          <h2 className="section-title">Clock board</h2>
          <div className="section-subtitle">Who must be told, by when — from the notification rules in the law library and the scope below.</div>
        </div>
        {isOpen && (
          <Button size="sm" icon={Plus} onClick={() => setModal('clock')}>
            Add a notification
          </Button>
        )}
      </div>
      <Grid min={290}>
        {sorted.map((c) => (
          <ClockCard key={c.id} c={c} inc={rec} isOpen={isOpen} onFile={(followUp) => setFileFor({ clock: c, followUp })} onSkip={() => setSkipFor(c)} onDecide={(value) => setDecideFor({ regime: c.data.regime === 'uk_gdpr' ? 'uk_gdpr' : 'gdpr', q: 'highRisk', value })} onDraft={() => { setDraftTab(c.id); document.getElementById('inc-drafts')?.scrollIntoView({ behavior: 'smooth' }) }} />
        ))}
        {!sorted.length && (
          <Card>
            <EmptyState compact icon={AlarmClock} title="No notification applies yet" text="Check the scope: add the affected systems, or mark it as a cyber incident." />
          </Card>
        )}
      </Grid>

      {(eu || uk) && (
        <Card title="Risk decisions (GDPR)" icon={ShieldAlert} subtitle="GDPR has thresholds; DPDP does not — every breach is reported there. A person decides and the reason is recorded.">
          <div className="stack">
            {(eu ? ['gdpr'] : []).concat(uk ? ['uk_gdpr'] : []).map((regime) => {
              const dec = d.decisions?.[regime] || {}
              const Q = ({ q, text, yes, no }: { q: 'risk' | 'highRisk'; text: string; yes: string; no: string }) => {
                const v = dec[q]
                const reason = q === 'risk' ? dec.riskReason : dec.highRiskReason
                return (
                  <div className="row-between row-wrap" style={{ gap: 12, alignItems: 'flex-start', borderBottom: '1px solid var(--border, #eee)', paddingBottom: 10 }}>
                    <div style={{ flex: 1, minWidth: 260 }}>
                      <div className="strong">{text}</div>
                      {v === true || v === false ? (
                        <div className="small">
                          <Badge tone={v ? 'warning' : 'neutral'}>{v ? yes : no}</Badge> <span className="muted">{reason} — {dec.by}, {fmtDateTime(dec.at)}</span>
                        </div>
                      ) : (
                        <div className="muted small">Not decided yet.</div>
                      )}
                    </div>
                    {isOpen && !(q === 'highRisk' && dec.risk === false) && (
                      <div className="row">
                        <Button size="sm" variant={v === true ? 'primary' : 'secondary'} onClick={() => setDecideFor({ regime, q, value: true })}>
                          Yes
                        </Button>
                        <Button size="sm" variant={v === false ? 'primary' : 'secondary'} onClick={() => setDecideFor({ regime, q, value: false })}>
                          No
                        </Button>
                      </div>
                    )}
                  </div>
                )
              }
              return (
                <div key={regime} className="stack-sm">
                  {uk && eu && <div className="muted tiny">{regime === 'uk_gdpr' ? 'UK GDPR' : 'EU GDPR'}</div>}
                  <Q q="risk" text="Is the breach likely to result in a risk to people's rights and freedoms?" yes="Risk — notify the authority within 72 hours" no="Unlikely to result in a risk — no notice" />
                  <Q q="highRisk" text="Is it likely to result in a HIGH risk? (then the people affected must be told)" yes="High risk — tell the people affected" no="Not high risk — no letters required" />
                </div>
              )
            })}
          </div>
        </Card>
      )}

      <Grid cols={2}>
        <Card title="Scope from the inventory" icon={Globe2} subtitle="Affected systems → activities → data, people and countries." actions={isOpen ? <Button size="sm" icon={RefreshCw} onClick={() => setModal('scope')}>Change systems</Button> : null}>
          <ScopeView d={d} />
        </Card>
        <Card title="What happened" icon={FileText} actions={isOpen ? <Button size="sm" icon={Pencil} onClick={() => setModal('edit')}>Edit</Button> : null}>
          <div className="stack">
            <div className="small">{d.description || <span className="muted">No description yet.</span>}</div>
            <KeyValue
              cols={2}
              items={[
                { label: 'Discovered', value: fmtDateTime(d.discoveredAt) },
                { label: 'Aware since', value: fmtDateTime(d.awareAt) },
                { label: 'When it happened', value: d.occurredText || '—' },
                { label: 'People affected', value: d.approxSubjects ? `about ${Number(d.approxSubjects).toLocaleString('en-IN')}${d.approxEu ? ` (${Number(d.approxEu).toLocaleString('en-IN')} in the EU)` : ''}` : d.volumeBand ? `register says ${String(d.volumeBand).replace(/_/g, '–')}` : '—' },
                { label: 'Done so far', value: d.measures || '—', full: true },
              ]}
            />
          </div>
        </Card>
      </Grid>

      {/* ---------------- drafts */}
      <div id="inc-drafts" />
      <Card title="Drafts per recipient and language" icon={Languages} subtitle="AI writes each notice from the incident facts and the content the rule requires. A person edits and approves every message.">
        {draftable.length ? (
          <div className="stack">
            <div className="row row-wrap" style={{ gap: 6 }}>
              {draftable.map((c) => {
                const n = drafts.filter((x) => x.data.clockId === c.id).length
                return (
                  <Button key={c.id} size="sm" variant={c.id === activeTab ? 'primary' : 'secondary'} onClick={() => setDraftTab(c.id)}>
                    {c.data.recipient}
                    {n ? ` · ${n}` : ''}
                  </Button>
                )
              })}
            </div>
            {draftable
              .filter((c) => c.id === activeTab)
              .map((c) => {
                const langs = langsFor(c.data.ruleKey)
                const curLang = lang[c.id] && langs.includes(lang[c.id]) ? lang[c.id] : drafts.find((x) => x.data.clockId === c.id)?.data.language || langs[0]
                const dr = drafts.find((x) => x.data.clockId === c.id && x.data.language === curLang)
                return <DraftPanel key={c.id} clock={c} draft={dr} langs={langs} curLang={curLang} setLang={(l) => setLang({ ...lang, [c.id]: l })} drafts={drafts.filter((x) => x.data.clockId === c.id)} isOpen={isOpen} />
              })}
          </div>
        ) : (
          <div className="muted small">No recipients need a notice.</div>
        )}
      </Card>

      <Card title="Filing log" icon={ClipboardList} subtitle="Who filed what, when, with which reference." padded={false}>
        <Table
          rows={filedRows.flatMap((c) => [
            ...(c.data.status === 'filed' ? [{ id: c.id, recipient: c.data.recipient, reference: c.data.reference, by: c.data.filedBy, at: c.data.filedAt, due: c.data.dueAt, channel: c.data.channel, kind: 'Notification' }] : []),
            ...(c.data.followUpFiledAt ? [{ id: c.id + '_f', recipient: c.data.recipient, reference: c.data.followUpReference, by: c.data.followUpFiledBy, at: c.data.followUpFiledAt, due: c.data.followUpDueAt, kind: 'Detailed report' }] : []),
          ])}
          empty="Nothing filed yet."
          columns={[
            { key: 'recipient', label: 'Recipient', render: (r: any) => <strong>{r.recipient}</strong> },
            { key: 'kind', label: 'What' },
            { key: 'reference', label: 'Reference', render: (r: any) => <span className="mono small">{r.reference}</span> },
            { key: 'by', label: 'Filed by' },
            { key: 'at', label: 'When', render: (r: any) => fmtDateTime(r.at) },
            { key: 'due', label: 'On time?', render: (r: any) => (r.due ? <Countdown deadline={r.due} doneAt={r.at} compact /> : <span className="muted small">No fixed deadline</span>) },
          ]}
        />
      </Card>

      <Card title="Timeline" icon={StickyNote}>
        <Timeline items={[...(d.history || [])].reverse().map((h: any) => ({ title: h.text, at: h.at, actor: h.by, tone: h.tone || undefined }))} />
      </Card>

      <FileModal target={fileFor} onClose={() => setFileFor(null)} />
      <ReasonModal open={!!skipFor} onClose={() => setSkipFor(null)} title={skipFor ? `${skipFor.data.recipient}: not required` : ''} subtitle="Write down why. The decision, the person and the time go into the record." onSave={(reason) => runAction('incidents', 'notRequired', { clockId: skipFor.id, reason }).then(() => toast('Recorded as not required'))} />
      <ReasonModal
        open={!!decideFor}
        onClose={() => setDecideFor(null)}
        title={decideFor ? (decideFor.q === 'risk' ? (decideFor.value ? 'Likely to result in a risk' : 'Unlikely to result in a risk') : decideFor.value ? 'High risk — tell the people affected' : 'Not high risk') : ''}
        subtitle="Give the reason. It is recorded with your name and the time."
        initial={decideFor?.q === 'highRisk' && decideFor.value ? 'The data can reveal health-related information about identifiable people.' : ''}
        onSave={(reason) => runAction('incidents', 'decide', { id, regime: decideFor!.regime, [decideFor!.q]: decideFor!.value, reason }).then(() => toast('Decision recorded — clocks updated'))}
      />
      <ReasonModal open={modal === 'note'} onClose={() => setModal(null)} title="Add to the timeline" subtitle="What happened, or what was decided?" onSave={(text) => runAction('incidents', 'addNote', { id, text }).then(() => toast('Added to the timeline'))} />
      <ReasonModal open={modal === 'close'} onClose={() => setModal(null)} title="Close the incident" subtitle="What did you learn? Lessons can become tasks next." initial={d.lessons || ''} onSave={(lessons) => runAction('incidents', 'setStatus', { id, status: 'closed', lessons }).then(() => toast('Incident closed'))} />
      <ClockModal open={modal === 'clock'} onClose={() => setModal(null)} id={id} />
      <ScopeModal open={modal === 'scope'} onClose={() => setModal(null)} rec={rec} />
      <EditModal open={modal === 'edit'} onClose={() => setModal(null)} rec={rec} />
    </Page>
  )
}

function ClockCard({ c, inc, isOpen, onFile, onSkip, onDecide, onDraft }: { c: any; inc: any; isOpen: boolean; onFile: (followUp?: boolean) => void; onSkip: () => void; onDecide: (v: boolean) => void; onDraft: () => void }) {
  const d = c.data
  const aware = new Date(inc.data.awareAt).getTime()
  const status = d.status
  const muted = status === 'not_in_force' || status === 'not_required'
  const pct = d.dueAt ? Math.min(100, Math.max(0, ((Date.now() - aware) / (new Date(d.dueAt).getTime() - aware)) * 100)) : 0
  return (
    <Card
      compact
      tone={status === 'pending' ? (pct >= 80 ? 'danger' : 'warning') : status === 'filed' ? 'success' : status === 'decision' ? 'ai' : undefined}
      title={d.recipient}
      subtitle={`${REGIME_LABEL[d.regime] || d.regime} · ${d.deadlineText}`}
      style={muted ? { opacity: 0.75 } : undefined}
    >
      <div className="stack-sm">
        <div className="row-between">
          <Badge tone={CLOCK_TONE[status]}>{CLOCK_LABEL[status] || status}</Badge>
          {d.custom && <Tag>Contract / insurance</Tag>}
        </div>
        {status === 'pending' && d.dueAt && (
          <>
            <div style={{ fontSize: 17 }}>
              <Countdown deadline={d.dueAt} startedAt={inc.data.awareAt} />
            </div>
            <ProgressBar value={pct} showValue={false} size="sm" tone={pct >= 80 ? 'danger' : pct >= 50 ? 'warning' : 'success'} />
            <div className="muted tiny">Due {fmtDateTime(d.dueAt)}</div>
          </>
        )}
        {status === 'pending' && !d.dueAt && (
          <div className="small">
            <strong>Without delay.</strong> <span className="muted">Running for {timeAgo(inc.data.awareAt).replace(' ago', '')}.</span>
          </div>
        )}
        {status === 'filed' && (
          <div className="stack-sm small">
            <div>
              Filed {fmtDateTime(d.filedAt)} by {d.filedBy}
            </div>
            <div className="mono tiny">Ref {d.reference}</div>
            {d.dueAt && <Countdown deadline={d.dueAt} doneAt={d.filedAt} compact />}
            {d.followUpDueAt &&
              (d.followUpFiledAt ? (
                <div className="tiny">Detailed report filed {fmtDateTime(d.followUpFiledAt)} · {d.followUpReference}</div>
              ) : (
                <div className="row row-wrap">
                  <span className="tiny muted">Detailed report:</span>
                  <Countdown deadline={d.followUpDueAt} startedAt={inc.data.awareAt} compact />
                </div>
              ))}
          </div>
        )}
        {status === 'decision' && <div className="small">A person must decide whether this breach is likely to result in a <strong>high risk</strong> to people. If yes, they must be told without undue delay.</div>}
        {(status === 'not_required' || status === 'not_in_force') && <div className="muted small">{d.decisionReason}</div>}
        {status === 'not_in_force' && d.ruleKey === 'dpdp_board' && <div className="muted tiny">From 13 May 2027 every personal data breach goes to the Board without delay, with a detailed report within 72 hours.</div>}
        {isOpen && (
          <div className="row row-wrap" style={{ marginTop: 4 }}>
            {status === 'pending' && (
              <Button size="sm" variant="primary" onClick={() => onFile(false)}>
                Mark filed
              </Button>
            )}
            {status === 'filed' && d.followUpDueAt && !d.followUpFiledAt && (
              <Button size="sm" variant="primary" onClick={() => onFile(true)}>
                File detailed report
              </Button>
            )}
            {status === 'decision' && (
              <>
                <Button size="sm" variant="primary" onClick={() => onDecide(true)}>
                  High risk — tell them
                </Button>
                <Button size="sm" onClick={() => onDecide(false)}>
                  Not high risk
                </Button>
              </>
            )}
            {status !== 'filed' && status !== 'not_required' && (
              <Button size="sm" variant="ghost" icon={Sparkles} onClick={onDraft}>
                Draft
              </Button>
            )}
            {status === 'pending' && d.threshold !== 'cyber' && d.regime !== 'dpdp' && (
              <Button size="sm" variant="ghost" onClick={onSkip}>
                Not required
              </Button>
            )}
          </div>
        )}
      </div>
    </Card>
  )
}

function ScopeView({ d }: { d: any }) {
  const { items: systems } = useRecords('system')
  const { items: vendors } = useRecords('vendor')
  const name = (list: any[], id: string) => list.find((x) => x.id === id)?.data?.name || id
  return (
    <div className="stack-sm small">
      <div>
        <span className="muted">Systems: </span>
        {(d.systemIds || []).map((id: string) => (
          <Tag key={id}>{name(systems, id)}</Tag>
        ))}
        {(d.vendorIds || []).length > 0 && <span className="muted"> · vendor {(d.vendorIds || []).map((id: string) => name(vendors, id)).join(', ')}</span>}
      </div>
      <div>
        <span className="muted">Activities: </span>
        {(d.activityRefs || []).join(', ') || '—'}
      </div>
      <div>
        <span className="muted">Data: </span>
        {(d.dataCategories || []).map((k: string) => (
          <Tag key={k} tone={['health', 'reproductive_health', 'genetic', 'biometric'].includes(k) ? 'danger' : undefined}>
            {k.replace(/_/g, ' ')}
          </Tag>
        ))}
      </div>
      <div>
        <span className="muted">Kinds of people: </span>
        {(d.subjectCategories || []).map((k: string) => k.replace(/_/g, ' ')).join(', ') || '—'}
        {d.children ? ' · may include users aged 13–17' : ''}
      </div>
      <div>
        <span className="muted">People live in: </span>
        {(d.peopleCountries || []).join(', ') || '—'} <span className="muted">· data stored in</span> {(d.storedIn || []).join(', ') || '—'}
      </div>
      <div className="row row-wrap">
        <span className="muted">Laws triggered: </span>
        {(d.jurisdictions || []).map((j: string) => (
          <Badge key={j} tone={j === 'EU' ? 'info' : j === 'IN' ? 'warning' : 'primary'}>
            {JURIS_LABEL[j] || j}
          </Badge>
        ))}
      </div>
    </div>
  )
}

function DraftPanel({ clock, draft, langs, curLang, setLang, drafts, isOpen }: { clock: any; draft: any; langs: string[]; curLang: string; setLang: (l: string) => void; drafts: any[]; isOpen: boolean }) {
  const [busy, setBusy] = useState(false)
  const [edit, setEdit] = useState(false)
  const [text, setText] = useState('')
  const make = async () => {
    setBusy(true)
    try {
      await runAction('incidents', 'draft', { clockId: clock.id, language: curLang })
      toast(`Draft for ${clock.data.recipient} (${LANG_NAME[curLang] || curLang}) ready`, 'ai')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Grid cols={3}>
      <div style={{ gridColumn: 'span 2' }} className="stack">
        <div className="row row-wrap">
          <span className="small muted">Language:</span>
          {langs.map((l) => (
            <Button key={l} size="sm" variant={l === curLang ? 'primary' : 'secondary'} onClick={() => setLang(l)}>
              {LANG_NAME[l] || l}
              {drafts.some((x) => x.data.language === l) ? ' ✓' : ''}
            </Button>
          ))}
        </div>
        {clock.data.status === 'not_in_force' && <Callout tone="neutral">DPDP is not in force yet, so this notice is voluntary today. It shows what the law will require from 13 May 2027.</Callout>}
        {draft || busy ? (
          <AiCard
            title={`${clock.data.recipient} · ${LANG_NAME[draft?.data?.language || curLang] || curLang}`}
            body={draft?.data?.bodyMd}
            loading={busy}
            status={draft?.data?.status === 'approved' ? 'accepted' : null}
            confidence={draft?.data?.origin === 'ai' ? 0.8 : null}
            reason={draft?.data?.origin === 'ai' ? 'Written from the incident facts, the scope and the content this rule requires.' : 'Edited by a person.'}
            acceptLabel="Approve"
            onAccept={isOpen && draft && draft.data.status !== 'approved' ? async () => { await runAction('incidents', 'approveDraft', { draftId: draft.id }); toast('Draft approved') } : undefined}
            onRegenerate={isOpen ? make : undefined}
            footer={
              isOpen && draft ? (
                <Button size="sm" variant="ghost" icon={Pencil} onClick={() => { setText(draft.data.bodyMd); setEdit(true) }}>
                  Edit
                </Button>
              ) : null
            }
          />
        ) : (
          <EmptyState
            compact
            icon={Sparkles}
            title={`No ${LANG_NAME[curLang] || curLang} draft yet`}
            action={
              isOpen ? (
                <Button variant="ai" icon={Sparkles} onClick={make}>
                  Draft with AI
                </Button>
              ) : null
            }
          />
        )}
        {draft?.data?.approvedBy && <div className="muted tiny">Approved by {draft.data.approvedBy}, {fmtDateTime(draft.data.approvedAt)}</div>}
      </div>
      <Card compact title="Must cover" subtitle="From the rule in the law library">
        <ul style={{ margin: 0, paddingLeft: 18 }} className="stack-sm small">
          {(clock.data.content || []).map((x: string, i: number) => (
            <li key={i}>{x}</li>
          ))}
        </ul>
      </Card>
      <Modal
        open={edit}
        onClose={() => setEdit(false)}
        width={760}
        title="Edit the draft"
        footer={
          <>
            <Button variant="ghost" onClick={() => setEdit(false)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={async () => { await runAction('incidents', 'saveDraft', { draftId: draft.id, bodyMd: text }); toast('Draft saved'); setEdit(false) }}>
              Save
            </Button>
          </>
        }
      >
        <Grid cols={2}>
          <TextArea value={text} onChange={setText} rows={18} mono />
          <div style={{ maxHeight: 420, overflow: 'auto' }}>
            <Markdown text={text} compact />
          </div>
        </Grid>
      </Modal>
    </Grid>
  )
}

function FileModal({ target, onClose }: { target: { clock: any; followUp?: boolean } | null; onClose: () => void }) {
  const [reference, setReference] = useState('')
  const [filedBy, setFiledBy] = useState('')
  const [filedAt, setFiledAt] = useState(toLocalInput(new Date()))
  const [channel, setChannel] = useState('')
  if (!target) return null
  const c = target.clock
  return (
    <Modal
      open={!!target}
      onClose={onClose}
      title={target.followUp ? `File the detailed report — ${c.data.recipient}` : `Mark filed — ${c.data.recipient}`}
      subtitle="Record the reference or acknowledgement number you received. This stops the reminders."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!reference.trim()} onClick={async () => { await runAction('incidents', 'file', { clockId: c.id, reference, filedBy: filedBy || undefined, filedAt: new Date(filedAt).toISOString(), channel, followUp: !!target.followUp }); toast(`Filed with ${c.data.recipient}`); setReference(''); onClose() }}>
            Save filing
          </Button>
        </>
      }
    >
      <div className="stack">
        <Field label="Reference or acknowledgement number" required>
          <TextInput value={reference} onChange={setReference} placeholder={c.data.ruleKey === 'cert_in' ? 'e.g. CERT-In/2026/10/2291' : 'e.g. 2026-10-0418'} autoFocus />
        </Field>
        <FormRow cols={2}>
          <Field label="Filed by" hint="Leave empty for yourself">
            <TextInput value={filedBy} onChange={setFiledBy} />
          </Field>
          <Field label="Filed at">
            <TextInput type="datetime-local" value={filedAt} onChange={setFiledAt} />
          </Field>
        </FormRow>
        <Field label="How (optional)">
          <TextInput value={channel} onChange={setChannel} placeholder="e.g. Email to incident@cert-in.org.in, online form" />
        </Field>
      </div>
    </Modal>
  )
}

function ReasonModal({ open, onClose, title, subtitle, initial = '', onSave }: { open: boolean; onClose: () => void; title: string; subtitle?: string; initial?: string; onSave: (text: string) => Promise<any> }) {
  const [text, setText] = useState(initial)
  const [prev, setPrev] = useState(initial)
  if (prev !== initial) {
    setPrev(initial)
    setText(initial)
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!text.trim()} onClick={async () => { await onSave(text); setText(''); onClose() }}>
            Save
          </Button>
        </>
      }
    >
      <TextArea value={text} onChange={setText} rows={3} autoFocus />
    </Modal>
  )
}

function ClockModal({ open, onClose, id }: { open: boolean; onClose: () => void; id: string }) {
  const [recipient, setRecipient] = useState('')
  const [hours, setHours] = useState<number | null>(24)
  const [basis, setBasis] = useState('contract')
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add a notification"
      subtitle="For deadlines that are not in the law library: your cyber insurer, employer customers, a sector regulator, a partner hospital."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!recipient.trim()} onClick={async () => { await runAction('incidents', 'addClock', { id, recipient, hours, basis }); toast('Notification added to the clock board'); setRecipient(''); onClose() }}>
            Add
          </Button>
        </>
      }
    >
      <div className="stack">
        <Field label="Who must be told?" required>
          <TextInput value={recipient} onChange={setRecipient} placeholder="e.g. Employer customers (contract)" autoFocus />
        </Field>
        <FormRow cols={2}>
          <Field label="Within how many hours?" hint="Empty = without delay">
            <NumberInput value={hours} onChange={setHours} min={1} suffix="hours" />
          </Field>
          <Field label="Why">
            <Select value={basis} onChange={setBasis} allowEmpty={false} options={[{ value: 'contract', label: 'A contract' }, { value: 'insurance policy', label: 'An insurance policy' }, { value: 'sector rule', label: 'A sector rule' }, { value: 'internal policy', label: 'Our own policy' }]} />
          </Field>
        </FormRow>
      </div>
    </Modal>
  )
}

function ScopeModal({ open, onClose, rec }: { open: boolean; onClose: () => void; rec: any }) {
  const { items: systems } = useRecords('system')
  const [ids, setIds] = useState<string[]>(rec.data.systemIds || [])
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Affected systems"
      subtitle="The app re-reads the register: activities, data, people and countries — and updates the clocks."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" icon={RefreshCw} onClick={async () => { await runAction('incidents', 'rescope', { id: rec.id, systemIds: ids }); toast('Scope and clocks updated'); onClose() }}>
            Re-scope
          </Button>
        </>
      }
    >
      <MultiSelect value={ids} onChange={setIds} options={systems.map((s) => ({ value: s.id, label: s.data.name }))} />
    </Modal>
  )
}

function EditModal({ open, onClose, rec }: { open: boolean; onClose: () => void; rec: any }) {
  const [f, setF] = useState<any>({ title: rec.data.title, description: rec.data.description, measures: rec.data.measures, severity: rec.data.severity, approxSubjects: rec.data.approxSubjects ?? null })
  const set = (k: string) => (v: any) => setF((s: any) => ({ ...s, [k]: v }))
  return (
    <Modal
      open={open}
      onClose={onClose}
      width={640}
      title="Edit the incident"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={async () => { await runAction('incidents', 'update', { id: rec.id, ...f }); toast('Incident updated'); onClose() }}>
            Save
          </Button>
        </>
      }
    >
      <div className="stack">
        <Field label="Title">
          <TextInput value={f.title} onChange={set('title')} />
        </Field>
        <Field label="What happened">
          <TextArea value={f.description} onChange={set('description')} rows={4} />
        </Field>
        <Field label="Done so far">
          <TextArea value={f.measures} onChange={set('measures')} rows={2} />
        </Field>
        <FormRow cols={2}>
          <Field label="Severity">
            <RadioCards value={f.severity} onChange={set('severity')} cols={2} options={['low', 'medium', 'high', 'critical'].map((v) => ({ value: v, label: v }))} />
          </Field>
          <Field label="People affected (approx.)">
            <NumberInput value={f.approxSubjects} onChange={set('approxSubjects')} />
          </Field>
        </FormRow>
      </div>
    </Modal>
  )
}
