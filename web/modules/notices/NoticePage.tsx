// One notice: generate from the register, edit, checklist (GDPR Arts 13–14 + DPDP Rule 3), readability,
// translations with native-speaker approval, versions with diff, and publishing to the public page.
import { AlertTriangle, ArrowLeftRight, BadgeCheck, BookOpen, CheckCircle2, Eraser, ExternalLink, Eye, FileText, History, Languages, ListChecks, Pencil, Plus, Save, Sparkles, Trash2, Upload, XCircle } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useAction, useCatalog, useOrg, useOrgPath, useRecord, useRecords } from '../../api'
import { Badge, Button, Callout, Card, ConfirmButton, Drawer, EmptyState, Field, fmtDate, fmtDateTime, Grid, LoadingBlock, Markdown, MultiSelect, Page, ProgressBar, Ring, Select, Stepper, StatusPill, Table, Tabs, Tag, TextArea, timeAgo, toast } from '../../ui'
import { DiffView } from '../policies/shared'
import { audienceOf, readability, runChecklist, scopeOf } from './logic'
import { LANG_STATUS_TONE, useLangName } from './NoticesList'

const STATE_ICON = { pass: CheckCircle2, warn: AlertTriangle, fail: XCircle }
const STATE_COLOR = { pass: 'var(--success)', warn: 'var(--warning)', fail: 'var(--danger)' }
const warnCount = (s: string) => (String(s || '').match(/⚠/g) || []).length

export function NoticePage() {
  const { id = '' } = useParams()
  return <NoticeEditor key={id} id={id} />
}

function NoticeEditor({ id }: { id: string }) {
  const p = useOrgPath()
  const { org } = useOrg()
  const catalog = useCatalog()
  const langName = useLangName()
  const { rec: n, loading } = useRecord('notices.notice', id)
  const { items: versions } = useRecords('notices.version', { noticeId: id })
  const { items: acts } = useRecords('activity')
  const { items: contacts } = useRecords('contact')
  const { items: risks } = useRecords('risk')
  const generate = useAction('notices', 'generate')
  const save = useAction('notices', 'save')
  const approve = useAction('notices', 'approve')
  const publish = useAction('notices', 'publish')
  const removeNotes = useAction('notices', 'removeNotes')
  const [tab, setTab] = useState('text')
  const [mode, setMode] = useState<'edit' | 'preview'>('preview')
  const [text, setText] = useState('')
  const [base, setBase] = useState<string | null>(null)

  const en = useMemo(() => versions.filter((v) => v.data.language === 'en').sort((a, b) => b.data.version - a.data.version), [versions])
  const cur = en[0]
  const key = cur ? `${cur.id}:${cur.updatedAt}` : null
  useEffect(() => {
    if (!cur) return
    if (base === null || text === base) {
      setText(cur.data.bodyMd)
      setBase(cur.data.bodyMd)
    }
  }, [key])

  const o: any = org?.data || {}
  const fw: string[] = o.frameworks || []
  const gdpr = fw.includes('gdpr') || fw.includes('uk_gdpr')
  const dpdp = fw.includes('dpdp')
  const scope = n ? scopeOf(n, acts) : []
  const children = scope.some((a) => a.data.children || (a.data.subjectCategories || []).includes('children'))
  const needsRep = gdpr && (contacts.some((c) => c.data.kind === 'eu_representative') || !o.euEstablishment)
  const checks = useMemo(() => runChecklist(text, catalog.noticeSections || [], { gdpr, dpdp, children, needsRep }), [text, catalog, gdpr, dpdp, children, needsRep])
  const read = useMemo(() => readability(text), [text])

  if (loading && !n) return <LoadingBlock />
  if (!n) return <Page title="Notice not found" back={p('notices')}><EmptyState title="This notice does not exist" /></Page>

  const d = n.data
  const dirty = base !== null && text !== base
  const editable = !!cur && ['draft', 'in_review'].includes(cur.data.status)
  const warns = warnCount(text)
  const pass = checks.filter((c) => c.state === 'pass').length
  const fails = checks.filter((c) => c.state === 'fail').length
  const step = cur?.data.status === 'published' ? 'published' : cur?.data.status === 'approved' ? 'approved' : 'draft'
  const translations = (d.languages || []).filter((l: string) => l !== 'en')
  const approvedTr = translations.filter((l: string) => versions.some((v) => v.data.language === l && v.data.version === d.currentVersion && v.data.status === 'approved'))
  const slug = o.slug
  const publicUrl = `/p/${slug}/notice?audience=${d.audience}`
  const risk = risks.find((r) => /parental consent/i.test(r.data.title) && r.data.status === 'open')

  const doSave = async () => {
    await save({ id, language: 'en', bodyMd: text })
    setBase(text)
    toast('Saved', 'success')
  }

  return (
    <Page
      title={d.title}
      back={{ to: p('notices'), label: 'Privacy notices' }}
      badge={
        <span className="row gap-4">
          <StatusPill status={d.status} />
          {d.stale && (
            <Badge tone="danger" icon={AlertTriangle}>
              Out of date
            </Badge>
          )}
        </span>
      }
      subtitle={
        <span className="row-wrap">
          <span>{audienceOf(d.audience).label}</span>
          <span>· working on version {d.currentVersion}</span>
          {d.publishedVersion ? <span>· version {d.publishedVersion} live since {fmtDate(d.publishedAt)}</span> : <span>· never published</span>}
        </span>
      }
      actions={
        <>
          {d.publishedVersion && (
            <Button icon={ExternalLink} href={publicUrl}>
              Public page
            </Button>
          )}
          <ConfirmButton
            variant="ai"
            icon={Sparkles}
            title="Generate from the register?"
            confirm={`The AI builds a fresh draft of version ${cur && ['draft', 'in_review'].includes(cur.data.status) ? cur.data.version : (d.currentVersion || 0) + 1} from ${scope.length} activit${scope.length === 1 ? 'y' : 'ies'}, their vendors, transfers, retention periods, the rights in the law library and your contacts.${dirty ? ' Your unsaved edits will be replaced.' : ''}`}
            confirmLabel="Generate"
            confirmVariant="ai"
            onConfirm={async () => {
              const r = await generate({ id })
              setBase(null)
              toast(`Version ${r.version} drafted from the register${r.notes ? ` — ${r.notes} item${r.notes === 1 ? '' : 's'} marked ⚠ to check` : ''}`, 'ai')
            }}
          >
            Generate from the register
          </ConfirmButton>
          {cur?.data.status === 'approved' && (
            <ConfirmButton
              variant="primary"
              icon={Upload}
              title={`Publish version ${cur.data.version}?`}
              confirmLabel="Publish"
              confirmVariant="primary"
              confirm={
                <div className="stack-sm">
                  <div>
                    These languages go live at <span className="mono">{publicUrl}</span>: <strong>{['English', ...approvedTr.map((l: string) => langName(l))].join(', ')}</strong>.
                  </div>
                  {translations.length > approvedTr.length && <Callout tone="warning">Not approved for this version yet, so not published: {translations.filter((l: string) => !approvedTr.includes(l)).map((l: string) => langName(l)).join(', ')}.</Callout>}
                  <div className="small muted">Each language is saved as a document with a fingerprint, and the previous version stays in the public version history.</div>
                </div>
              }
              onConfirm={async () => {
                const r = await publish({ id })
                toast(`Published in ${r.published.length} language${r.published.length === 1 ? '' : 's'}`, 'success')
              }}
            >
              Publish
            </ConfirmButton>
          )}
        </>
      }
    >
      {d.stale && (
        <Callout tone="danger" title="The register changed after this notice was published">
          <ul style={{ margin: '4px 0 0 18px' }}>
            {(d.staleReasons || []).map((r: string) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
          <div className="small mt-8">Generate a new version from the register, check it, approve it and publish it to bring the public notice up to date.</div>
        </Callout>
      )}

      {scope.length === 0 && acts.length > 0 && (
        <Callout tone="warning" title={`No activity in the register covers ${audienceOf(d.audience).label.toLowerCase()} yet`} className={d.stale ? 'mt-16' : 'mb-16'} action={<Button size="sm" to={p('ropa')}>Open the register</Button>}>
          A notice is a view of the register, so the sections about data, purposes, legal basis and retention stay empty until their activities are recorded. Add them (for example payroll and HR records), then generate again.
        </Callout>
      )}

      <Card compact className={d.stale ? 'mt-16' : undefined}>
        <Stepper
          steps={[
            { key: 'draft', label: 'Draft from the register' },
            { key: 'approved', label: 'Legal approval' },
            { key: 'published', label: 'Published' },
          ]}
          current={step}
        />
      </Card>

      <Tabs
        className="mt-16"
        value={tab}
        onChange={setTab}
        tabs={[
          { key: 'text', label: 'English text', icon: FileText },
          { key: 'translations', label: 'Translations', icon: Languages, count: translations.length },
          { key: 'versions', label: 'Versions', icon: History, count: versions.length },
          { key: 'sources', label: 'Register sources', icon: BookOpen, count: scope.length },
        ]}
      />

      {tab === 'text' && (
        <Grid cols={3} gap={16}>
          <div style={{ gridColumn: 'span 2' }} className="stack">
            {!cur ? (
              <Card>
                <EmptyState icon={Sparkles} title="No draft yet" text="Generate the first draft from the register." />
              </Card>
            ) : (
              <>
                {warns > 0 && editable && (
                  <Callout
                    tone="warning"
                    title={`${warns} item${warns === 1 ? '' : 's'} marked ⚠`}
                    action={
                      text.includes('> ⚠') ? (
                        <Button size="sm" icon={Eraser} onClick={async () => { if (dirty) await save({ id, language: 'en', bodyMd: text }); await removeNotes({ id }); setBase(null); toast('Draft notes removed', 'success') }}>
                          Remove draft notes
                        </Button>
                      ) : undefined
                    }
                  >
                    “Draft notes” are messages for your team about gaps in the register; “Needs your input” marks a fact that is missing. Resolve them — in the register or in the text — before legal approval.
                  </Callout>
                )}
                <Card
                  title={`Version ${cur.data.version} · English`}
                  subtitle={
                    <span>
                      {cur.data.origin === 'ai' ? 'AI draft from the register' : cur.data.origin === 'ai_edited' ? `AI draft, edited by ${cur.data.editedBy}` : `Written by ${cur.data.createdBy}`} · {timeAgo(cur.data.editedAt || cur.data.regeneratedAt || cur.createdAt)}
                      {cur.data.approvedBy && ` · approved by ${cur.data.approvedBy}`}
                    </span>
                  }
                  actions={
                    <span className="row">
                      <StatusPill status={cur.data.status} size="sm" />
                      <Tabs
                        variant="pills"
                        value={mode}
                        onChange={(v) => setMode(v as any)}
                        tabs={[
                          { key: 'preview', label: 'Preview', icon: Eye },
                          { key: 'edit', label: 'Edit', icon: Pencil },
                        ]}
                      />
                    </span>
                  }
                  footer={
                    editable ? (
                      <div className="row">
                        <Button icon={Save} onClick={doSave} disabled={!dirty}>
                          Save
                        </Button>
                        {dirty && <Badge tone="warning" size="sm">Unsaved changes</Badge>}
                        <div className="grow" />
                        <Button
                          variant="primary"
                          icon={BadgeCheck}
                          disabled={warns > 0}
                          title={warns ? 'Resolve the items marked ⚠ first' : undefined}
                          onClick={async () => {
                            if (dirty) {
                              await save({ id, language: 'en', bodyMd: text })
                              setBase(text)
                            }
                            await approve({ id, language: 'en' })
                            toast(`Version ${cur.data.version} approved — ready to publish`, 'success')
                          }}
                        >
                          Approve (legal review)
                        </Button>
                      </div>
                    ) : cur.data.status === 'approved' ? (
                      <span className="small muted">Approved by {cur.data.approvedBy}. Publish it from the top right, or edit to start a new version.</span>
                    ) : (
                      <span className="small muted">Published text. Editing creates a new version.</span>
                    )
                  }
                >
                  {mode === 'edit' ? (
                    <TextArea value={text} onChange={setText} rows={32} mono />
                  ) : (
                    <div style={{ maxHeight: 1240, overflow: 'auto' }}>
                      <Markdown text={text} />
                    </div>
                  )}
                  {mode === 'edit' && !editable && dirty && (
                    <div className="row mt-8">
                      <Button variant="primary" icon={Save} onClick={doSave}>
                        Save as version {(d.currentVersion || 0) + 1}
                      </Button>
                    </div>
                  )}
                </Card>
              </>
            )}
          </div>
          <div className="stack">
            <Card title="Checklist" subtitle={`${gdpr ? 'GDPR Arts 13–14' : ''}${gdpr && dpdp ? ' + ' : ''}${dpdp ? 'DPDP Rule 3' : ''}`} icon={ListChecks} actions={<Badge tone={fails ? 'danger' : pass === checks.length ? 'success' : 'warning'}>{pass}/{checks.length}</Badge>}>
              <ProgressBar value={pass} max={checks.length || 1} showValue={false} tone={fails ? 'danger' : pass === checks.length ? 'success' : 'warning'} size="sm" />
              <div className="stack-sm mt-8">
                {checks.map((c) => {
                  const Icon = STATE_ICON[c.state]
                  return (
                    <div key={c.key} className="row" style={{ alignItems: 'flex-start' }} title={c.help}>
                      <Icon size={16} style={{ color: STATE_COLOR[c.state], flex: 'none', marginTop: 2 }} />
                      <div style={{ minWidth: 0 }}>
                        <div className="small strong">{c.title}</div>
                        <div className="tiny muted">
                          {c.note} · {c.laws.join(' · ')}
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            </Card>
            <Card title="Readability" subtitle="Flesch reading ease — aim for 50 or more" icon={BookOpen}>
              <div className="row gap-16">
                <Ring value={read.score} tone={read.tone} label={<span className="small strong">{read.score}</span>} />
                <div className="stack-sm">
                  <div className="strong">{read.label}</div>
                  <div className="small muted">
                    {read.words} words · {read.sentences} sentences · {read.avgWords} words per sentence
                  </div>
                  {read.long.length > 0 && <div className="small">{read.long.length} sentence{read.long.length === 1 ? '' : 's'} over 25 words</div>}
                </div>
              </div>
              {read.long.length > 0 && (
                <div className="tiny muted mt-8" style={{ borderLeft: '3px solid var(--warning-border)', paddingLeft: 8 }}>
                  Longest: “{read.long[0].slice(0, 180)}{read.long[0].length > 180 ? '…' : ''}”
                </div>
              )}
            </Card>
            {risk && children && (
              <Callout tone="warning" title="Children's data">
                The register has an open risk: “{risk.data.title}”. Make sure the children's section describes what the app really does.
              </Callout>
            )}
          </div>
        </Grid>
      )}

      {tab === 'translations' && <Translations notice={n} versions={versions} />}
      {tab === 'versions' && <Versions versions={versions} en={en} />}
      {tab === 'sources' && <Sources notice={n} acts={acts} scope={scope} />}
    </Page>
  )
}

// ------------------------------------------------------------------ translations
function Translations({ notice, versions }: { notice: any; versions: any[] }) {
  const catalog = useCatalog()
  const langName = useLangName()
  const translate = useAction('notices', 'translate')
  const removeLanguage = useAction('notices', 'removeLanguage')
  const [add, setAdd] = useState('')
  const [review, setReview] = useState<string | null>(null)
  const d = notice.data
  const langs: string[] = (d.languages || []).filter((l: string) => l !== 'en')
  const available = (catalog.languages || []).filter((l: any) => l.code !== 'en' && !langs.includes(l.code))
  const rows = langs.map((l) => {
    const vs = versions.filter((v) => v.data.language === l).sort((a, b) => b.data.version - a.data.version)
    return { id: l, lang: l, latest: vs[0], live: vs.find((v) => v.data.status === 'published') }
  })
  const enCurrent = d.currentVersion
  const meta = (code: string) => (catalog.languages || []).find((l: any) => l.code === code)

  return (
    <div className="stack">
      <Callout tone="info" icon={Languages} title="How translations work">
        The AI translates the current English version. Each translation is a <strong>translated draft — it needs native-speaker review</strong>: a reviewer reads it, corrects it and approves it. Only approved translations of the current version are published.
      </Callout>
      <Card padded={false}>
        <Table
          rows={rows}
          empty="No translations yet — add a language below."
          columns={[
            {
              key: 'lang',
              label: 'Language',
              render: (r) => (
                <div>
                  <div className="strong">{langName(r.lang)}</div>
                  {meta(r.lang)?.eighthSchedule && <div className="tiny muted">Eighth Schedule language (DPDP s.5(3))</div>}
                </div>
              ),
            },
            {
              key: 'based',
              label: 'Based on',
              width: 170,
              render: (r) =>
                r.latest ? (
                  <span className="small">
                    English v{r.latest.data.version}
                    {r.latest.data.version !== enCurrent && <div className="tiny" style={{ color: 'var(--warning)' }}>English is now v{enCurrent} — translate again</div>}
                  </span>
                ) : (
                  <span className="muted">—</span>
                ),
            },
            {
              key: 'status',
              label: 'Status',
              render: (r) =>
                !r.latest ? (
                  <Badge size="sm">Not translated yet</Badge>
                ) : r.latest.data.status === 'in_review' ? (
                  <Badge tone="warning" size="sm" icon={AlertTriangle}>Translated draft — needs native-speaker review</Badge>
                ) : (
                  <span className="row-wrap gap-4">
                    <StatusPill status={r.latest.data.status} size="sm" />
                    {r.latest.data.approvedBy && <span className="tiny muted">by {r.latest.data.approvedBy}</span>}
                  </span>
                ),
            },
            { key: 'live', label: 'Live', width: 110, render: (r) => (r.live ? <Badge tone="success" size="sm">v{r.live.data.version}</Badge> : <span className="muted">—</span>) },
            {
              key: 'actions',
              label: '',
              width: 300,
              render: (r) => (
                <span className="row">
                  {r.latest && (
                    <Button size="sm" icon={Eye} onClick={() => setReview(r.lang)}>
                      {r.latest.data.status === 'in_review' ? 'Review' : 'Open'}
                    </Button>
                  )}
                  {(!r.latest || r.latest.data.version !== enCurrent) && (
                    <Button size="sm" variant="ai" icon={Sparkles} onClick={async () => { await translate({ id: notice.id, language: r.lang }); toast(`${langName(r.lang)}: translated draft ready for review`, 'ai') }}>
                      Translate v{enCurrent}
                    </Button>
                  )}
                  {!r.live && (
                    <Button size="sm" variant="ghost" icon={Trash2} onClick={async () => { await removeLanguage({ id: notice.id, language: r.lang }); toast(`${langName(r.lang)} removed`, 'info') }}>
                      Remove
                    </Button>
                  )}
                </span>
              ),
            },
          ]}
        />
      </Card>
      <Card title="Add a language" icon={Plus}>
        <div className="row-wrap">
          <div style={{ minWidth: 320 }}>
            <Select value={add} onChange={setAdd} placeholder="Choose a language…" options={available.map((l: any) => ({ value: l.code, label: `${l.native} · ${l.name}${l.eighthSchedule ? ' (Eighth Schedule)' : ''}` }))} />
          </div>
          <Button
            variant="ai"
            icon={Sparkles}
            disabled={!add}
            onClick={async () => {
              await translate({ id: notice.id, language: add })
              toast(`${langName(add)}: translated draft ready for review`, 'ai')
              setReview(add)
              setAdd('')
            }}
          >
            Translate with AI
          </Button>
        </div>
        <div className="tiny muted mt-8">The demo translator fully covers headings and standard wording for Hindi, Marathi, Tamil, German and French. Other languages show the English text for the reviewer.</div>
      </Card>
      {review && <ReviewDrawer notice={notice} lang={review} versions={versions} onClose={() => setReview(null)} />}
    </div>
  )
}

function ReviewDrawer({ notice, lang, versions, onClose }: { notice: any; lang: string; versions: any[]; onClose: () => void }) {
  const langName = useLangName()
  const save = useAction('notices', 'save')
  const approve = useAction('notices', 'approve')
  const v = versions.filter((x) => x.data.language === lang).sort((a, b) => b.data.version - a.data.version)[0]
  const [text, setText] = useState(v?.data.bodyMd || '')
  const [mode, setMode] = useState('preview')
  useEffect(() => setText(v?.data.bodyMd || ''), [v?.id, v?.updatedAt])
  const editable = v && ['draft', 'in_review'].includes(v.data.status)
  return (
    <Drawer
      open
      onClose={onClose}
      width={760}
      title={`${langName(lang)} · version ${v?.data.version ?? '—'}`}
      subtitle={v?.data.status === 'in_review' ? 'Translated draft — needs native-speaker review' : v?.data.approvedBy ? `Approved by ${v.data.approvedBy} (${v.data.reviewNote || 'review'})` : ''}
      footer={
        editable ? (
          <>
            <Button icon={Save} onClick={async () => { await save({ id: notice.id, language: lang, bodyMd: text }); toast('Translation saved', 'success') }}>
              Save
            </Button>
            <Button
              variant="primary"
              icon={BadgeCheck}
              onClick={async () => {
                await save({ id: notice.id, language: lang, bodyMd: text })
                await approve({ id: notice.id, language: lang, note: `Native-speaker review (${langName(lang)})` })
                toast(`${langName(lang)} approved`, 'success')
                onClose()
              }}
            >
              I have reviewed it — approve
            </Button>
          </>
        ) : (
          <Button onClick={onClose}>Close</Button>
        )
      }
    >
      {!v ? (
        <EmptyState title="Not translated yet" />
      ) : (
        <div className="stack">
          {v.data.status === 'in_review' && <Callout tone="warning" title="Translated draft — needs native-speaker review">Read the whole text, correct anything that sounds wrong, and translate any lines still in English. Approving records your name as the reviewer.</Callout>}
          <Tabs variant="pills" value={mode} onChange={setMode} tabs={[{ key: 'preview', label: 'Preview', icon: Eye }, { key: 'edit', label: 'Edit', icon: Pencil }]} />
          {mode === 'edit' && editable ? <TextArea value={text} onChange={setText} rows={28} mono /> : <Markdown text={text} />}
        </div>
      )}
    </Drawer>
  )
}

// ------------------------------------------------------------------ versions
function Versions({ versions, en }: { versions: any[]; en: any[] }) {
  const langName = useLangName()
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  const sorted = [...versions].sort((x, y) => y.data.version - x.data.version || String(x.data.language).localeCompare(String(y.data.language)))
  const from = en.find((v) => v.id === a) || en[1] || en[0]
  const to = en.find((v) => v.id === b) || en[0]
  const opts = en.map((v) => ({ value: v.id, label: `Version ${v.data.version} (${v.data.status})` }))
  return (
    <div className="stack-lg">
      <Card padded={false} title="All versions" icon={History}>
        <Table
          rows={sorted}
          dense
          columns={[
            { key: 'version', label: 'Version', width: 80, render: (v) => <strong>v{v.data.version}</strong> },
            { key: 'language', label: 'Language', width: 170, render: (v) => langName(v.data.language) },
            { key: 'status', label: 'Status', width: 130, render: (v) => <StatusPill status={v.data.status} size="sm" tone={LANG_STATUS_TONE[v.data.status] as any} /> },
            { key: 'origin', label: 'Written by', width: 170, render: (v) => (v.data.origin === 'ai' ? <Badge tone="ai" size="sm" icon={Sparkles}>AI draft</Badge> : v.data.origin === 'ai_edited' ? <span className="small">AI, edited by {v.data.editedBy}</span> : <span className="small">{v.data.createdBy}</span>) },
            { key: 'approvedBy', label: 'Approved by', render: (v) => (v.data.approvedBy ? <span className="small">{v.data.approvedBy} · {v.data.reviewNote}</span> : <span className="muted">—</span>) },
            { key: 'publishedAt', label: 'Published', width: 130, render: (v) => (v.data.publishedAt ? fmtDate(v.data.publishedAt) : <span className="muted">—</span>) },
            { key: 'hash', label: 'Fingerprint', width: 120, render: (v) => (v.data.contentHash ? <span className="mono tiny" title={v.data.contentHash}>{String(v.data.contentHash).slice(0, 10)}…</span> : <span className="muted">—</span>) },
          ]}
        />
      </Card>
      <Card title="Compare English versions" icon={ArrowLeftRight}>
        {en.length < 2 ? (
          <div className="small muted">Only one English version so far.</div>
        ) : (
          <div className="stack">
            <Grid cols={2} gap={12}>
              <Field label="From">
                <Select value={from?.id} onChange={setA} options={opts} allowEmpty={false} />
              </Field>
              <Field label="To">
                <Select value={to?.id} onChange={setB} options={opts} allowEmpty={false} />
              </Field>
            </Grid>
            <DiffView from={from?.data.bodyMd || ''} to={to?.data.bodyMd || ''} fromLabel={`v${from?.data.version}`} toLabel={`v${to?.data.version}`} />
          </div>
        )}
      </Card>
    </div>
  )
}

// ------------------------------------------------------------------ register sources
function Sources({ notice, acts, scope }: { notice: any; acts: any[]; scope: any[] }) {
  const p = useOrgPath()
  const nav = useNavigate()
  const catalog = useCatalog()
  const setScope = useAction('notices', 'setScope')
  const custom = Array.isArray(notice.data.activityIds)
  const [sel, setSel] = useState<string[]>(scope.map((a) => a.id))
  const sorted = [...acts].sort((a, b) => String(a.data.ref).localeCompare(String(b.data.ref)))
  const vendorsOf = (a: any) => (a.data.vendorIds || []).length
  return (
    <div className="stack">
      <Card
        padded={false}
        title={`This notice is built from ${scope.length} activit${scope.length === 1 ? 'y' : 'ies'}`}
        subtitle={custom ? 'Chosen by hand.' : `Chosen automatically: activities about ${audienceOf(notice.data.audience).label.toLowerCase()} (processor activities are left out — the controller gives that notice).`}
        icon={BookOpen}
      >
        <Table
          rows={[...scope].sort((a, b) => String(a.data.ref).localeCompare(String(b.data.ref)))}
          empty="No activity in the register covers this audience yet."
          onRowClick={(a) => nav(p(`ropa/${a.id}`))}
          columns={[
            { key: 'ref', label: 'Ref', width: 70, render: (a) => <strong>{a.data.ref}</strong> },
            { key: 'name', label: 'Activity' },
            { key: 'data', label: 'Kinds of data', render: (a) => <div className="row-wrap gap-4">{(a.data.dataCategories || []).slice(0, 4).map((c: string) => <Tag key={c}>{String((catalog.dataCategories || []).find((x: any) => x.key === c)?.label || c).split(' (')[0]}</Tag>)}</div> },
            { key: 'retention', label: 'Retention', render: (a) => (a.data.retentionPeriod ? <span className="small">{a.data.retentionPeriod}</span> : <Badge tone="warning" size="sm">Not set</Badge>) },
            { key: 'vendors', label: 'Recipients', width: 100, render: (a) => vendorsOf(a) },
            { key: 'status', label: 'Status', width: 130, render: (a) => <StatusPill status={a.data.status} size="sm" /> },
          ]}
        />
      </Card>
      <Card title="Change which activities it covers">
        <div className="stack">
          <MultiSelect value={sel} onChange={setSel} options={sorted.map((a) => ({ value: a.id, label: `${a.data.ref} ${a.data.name}` }))} />
          <div className="row">
            <Button variant="primary" onClick={async () => { await setScope({ id: notice.id, activityIds: sel }); toast('Scope saved — generate again to update the text', 'success') }}>
              Use these activities
            </Button>
            {custom && (
              <Button variant="ghost" onClick={async () => { await setScope({ id: notice.id, activityIds: null }); toast('Back to the automatic choice', 'info') }}>
                Choose automatically
              </Button>
            )}
          </div>
        </div>
      </Card>
      <div className="tiny muted">Last generated {notice.data.lastGeneratedAt ? fmtDateTime(notice.data.lastGeneratedAt) : 'never'}.</div>
    </div>
  )
}
