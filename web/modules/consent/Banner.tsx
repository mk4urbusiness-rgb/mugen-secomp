// Banner designer: texts, purposes, colours and position with a live preview (the real script), the rollout mode
// (listen → permissive → strict) and the install snippet.
import { ExternalLink, Eye, Radio, Send, Shield, Sparkles } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useAction, useOrg, useRecords } from '../../api'
import { AiCard, Badge, Button, Callout, Card, ConfirmButton, CopyButton, Field, fmtDate, FormRow, Page, RadioCards, Tabs, TextArea, TextInput, Timeline, Toggle, toast } from '../../ui'
import { BannerPreview } from './BannerPreview'
import { Code, ConsentTabs, MODE_INFO } from './shared'

const FIELDS = ['title', 'body', 'acceptLabel', 'rejectLabel', 'manageLabel', 'saveLabel', 'position', 'accent', 'background', 'text', 'categories', 'honourGpc']
const pick = (d: any) => Object.fromEntries(FIELDS.map((k) => [k, d?.[k]]))
const SWATCHES = ['#db2777', '#4f46e5', '#0d9488', '#2563eb', '#ea580c', '#0f172a']
const POSITIONS = [
  { value: 'bottom', label: 'Bottom bar', hint: 'Full width along the bottom' },
  { value: 'bottom-left', label: 'Bottom-left box', hint: 'Small card, page stays usable' },
  { value: 'bottom-right', label: 'Bottom-right box', hint: 'Small card on the right' },
  { value: 'center', label: 'Centre pop-up', hint: 'Dims the page until they choose' },
]
const MODE_ORDER = ['listen', 'permissive', 'strict']

function ColourField({ label, value, onChange, swatches }: { label: string; value: string; onChange: (v: string) => void; swatches?: string[] }) {
  return (
    <Field label={label}>
      <div className="stack-sm">
        <TextInput value={value} onChange={onChange} prefix={<span style={{ width: 14, height: 14, borderRadius: 4, background: value, border: '1px solid var(--border-strong)', display: 'inline-block' }} />} />
        {swatches && (
          <div className="row gap-4">
            {swatches.map((c) => (
              <button
                key={c}
                type="button"
                title={c}
                onClick={() => onChange(c)}
                style={{ width: 22, height: 22, borderRadius: 6, background: c, border: value === c ? '2px solid var(--text)' : '1px solid var(--border-strong)', cursor: 'pointer', padding: 0 }}
              />
            ))}
          </div>
        )}
      </div>
    </Field>
  )
}

export function BannerPage() {
  const { org } = useOrg()
  const { items } = useRecords('consent.banner')
  const { items: cookies } = useRecords('consent.cookie')
  const banner = items[0]
  const save = useAction('consent', 'saveBanner')
  const setMode = useAction('consent', 'setMode')
  const draftText = useAction('consent', 'draftBannerText')
  const [draft, setDraft] = useState<any>(null)
  const [view, setView] = useState('banner')
  const [gpc, setGpc] = useState(false)
  const [ai, setAi] = useState<any>(null)
  const [aiBusy, setAiBusy] = useState(false)

  useEffect(() => {
    if (banner) setDraft(pick(banner.data))
    // reset the form when the saved version changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [banner?.id, banner?.data?.version])

  const slug = org?.data?.slug || ''
  const dirty = !!(banner && draft && JSON.stringify(pick(banner.data)) !== JSON.stringify(draft))
  const set = (k: string, v: any) => setDraft((d: any) => ({ ...d, [k]: v }))
  const setCat = (key: string, patch: any) => setDraft((d: any) => ({ ...d, categories: d.categories.map((c: any) => (c.key === key ? { ...c, ...patch } : c)) }))
  const unknown = cookies.filter((c) => c.data.category === 'unknown').length
  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  const previewCfg = useMemo(() => (draft && banner ? { ...draft, mode: banner.data.mode, version: banner.data.version, orgName: org?.data?.name, noticeUrl: banner.data.noticeUrl, noticeVersion: 'v3' } : null), [draft, banner, org])

  if (!banner || !draft)
    return (
      <Page title="Cookie banner">
        <ConsentTabs active="banner" />
        <Card>Loading…</Card>
      </Page>
    )

  const mode = banner.data.mode
  const days = Math.floor((Date.now() - Date.parse(banner.data.modeSince || banner.createdAt)) / 86400000)
  const snippet = `<!-- Secomp consent banner: paste just before </head> on every page -->\n<script src="${origin}/p/${slug}/consent.js" async></script>\n\n<!-- Mark each tracking script with its category, so the banner can hold it back until consent -->\n<script type="text/plain" data-category="analytics" src="https://www.googletagmanager.com/gtag/js?id=G-XXXX"></script>\n<script type="text/plain" data-category="marketing" src="https://connect.facebook.net/en_US/fbevents.js"></script>\n\n<!-- Optional: a "Cookie settings" link in the footer -->\n<a href="#" onclick="SecompConsent.open(); return false">Cookie settings</a>`

  const doSave = async () => {
    await save(draft)
    toast(`Banner v${banner.data.version + 1} published — the website picks it up on the next page view`, 'success')
  }
  const runAi = async () => {
    setAiBusy(true)
    try {
      setAi(await draftText())
    } finally {
      setAiBusy(false)
    }
  }

  return (
    <Page
      title="Cookie banner"
      subtitle="Design the banner, choose how strictly it runs, and copy the snippet for the website. The preview runs the real banner script."
      actions={
        <>
          <Button icon={ExternalLink} onClick={() => window.open(`/p/${slug}/consent-demo`, '_blank')}>
            Open demo website
          </Button>
          <Button variant="primary" icon={Send} disabled={!dirty} onClick={doSave}>
            {dirty ? 'Save and publish' : `Published · v${banner.data.version}`}
          </Button>
        </>
      }
    >
      <ConsentTabs active="banner" />

      <Card title="Rollout mode" subtitle="Go live in three careful steps, so nothing breaks and nothing slips through." icon={Radio}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
          {MODE_ORDER.map((m, i) => {
            const info = MODE_INFO[m]
            const active = m === mode
            const passed = MODE_ORDER.indexOf(mode) > i
            return (
              <div key={m} style={{ border: active ? '2px solid var(--accent)' : '1px solid var(--border)', background: active ? 'var(--accent-50)' : 'var(--surface)', borderRadius: 10, padding: 14 }} className="stack-sm">
                <div className="row-between">
                  <strong>
                    {i + 1}. {info.label}
                  </strong>
                  {active ? <Badge tone="primary">Current</Badge> : passed ? <Badge tone="success">Done</Badge> : null}
                </div>
                <div className="small">{info.text}</div>
                <div className="row-wrap gap-4 mt-8">
                  <Badge tone={info.banner ? 'info' : 'neutral'} size="sm">{info.banner ? 'Banner shown' : 'No banner'}</Badge>
                  <Badge tone={info.blocks ? 'success' : 'warning'} size="sm">{info.blocks ? 'Scripts wait for consent' : 'Scripts not blocked'}</Badge>
                  <Badge tone={info.banner ? 'success' : 'neutral'} size="sm">{info.banner ? 'Choices recorded' : 'Nothing recorded'}</Badge>
                </div>
                {!active && (
                  <div className="mt-8">
                    <ConfirmButton
                      variant={m === 'strict' ? 'primary' : 'secondary'}
                      confirmVariant="primary"
                      size="sm"
                      title={`Switch to ${info.label.toLowerCase()} mode?`}
                      confirm={m === 'strict' && unknown ? `${unknown} cookie${unknown === 1 ? ' is' : 's are'} still unsorted, so strict mode will block ${unknown === 1 ? 'it' : 'them'} — that is the safe default. ${info.text}` : info.text}
                      confirmLabel={`Switch to ${info.label.toLowerCase()}`}
                      onConfirm={async () => {
                        const r = await setMode({ mode: m })
                        toast(r.warning || `Banner is now in ${info.label.toLowerCase()} mode`, r.warning ? 'warning' : 'success')
                      }}
                    >
                      Switch to {info.label.toLowerCase()}
                    </ConfirmButton>
                  </div>
                )}
              </div>
            )
          })}
        </div>
        <div className="small muted mt-8">
          In {MODE_INFO[mode].label.toLowerCase()} mode since {fmtDate(banner.data.modeSince)} ({days} day{days === 1 ? '' : 's'}).{' '}
          {mode !== 'strict' && days > 30 && <Badge tone="warning">Time to move to the next step</Badge>}
        </div>
      </Card>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))', gap: 16, alignItems: 'start' }}>
        <div className="stack">
          <Card
            title="Texts"
            subtitle="Short and specific. Say what is optional and how to change your mind."
            actions={
              <Button size="sm" variant="ai" icon={Sparkles} onClick={runAi} loading={aiBusy}>
                Draft with AI
              </Button>
            }
          >
            <div className="stack">
              {(ai || aiBusy) && (
                <AiCard
                  title="Suggested banner text"
                  loading={aiBusy}
                  reason={ai?.reason}
                  confidence={0.8}
                  acceptLabel="Use this text"
                  onAccept={() => {
                    setDraft((d: any) => ({ ...d, title: ai.title, body: ai.body, acceptLabel: ai.acceptLabel || d.acceptLabel, rejectLabel: ai.rejectLabel || d.rejectLabel, manageLabel: ai.manageLabel || d.manageLabel, saveLabel: ai.saveLabel || d.saveLabel }))
                    setAi(null)
                    toast('Text added to the form — check the preview, then publish', 'ai')
                  }}
                  onDismiss={() => setAi(null)}
                >
                  {ai && (
                    <div className="small">
                      <strong>{ai.title}</strong>
                      <div>{ai.body}</div>
                    </div>
                  )}
                </AiCard>
              )}
              <Field label="Heading">
                <TextInput value={draft.title} onChange={(v) => set('title', v)} />
              </Field>
              <Field label="Message">
                <TextArea value={draft.body} onChange={(v) => set('body', v)} rows={4} />
              </Field>
              <FormRow cols={2}>
                <Field label="Accept button">
                  <TextInput value={draft.acceptLabel} onChange={(v) => set('acceptLabel', v)} />
                </Field>
                <Field label="Reject button" hint="Same size and colour as Accept">
                  <TextInput value={draft.rejectLabel} onChange={(v) => set('rejectLabel', v)} />
                </Field>
                <Field label="Choose button">
                  <TextInput value={draft.manageLabel} onChange={(v) => set('manageLabel', v)} />
                </Field>
                <Field label="Save button (preference centre)">
                  <TextInput value={draft.saveLabel} onChange={(v) => set('saveLabel', v)} />
                </Field>
              </FormRow>
            </div>
          </Card>

          <Card title="Purposes in the banner" subtitle="Each one gets its own switch in the preference centre. All optional ones start off.">
            <div className="stack">
              {(draft.categories || []).map((c: any) => (
                <div key={c.key} style={{ border: '1px solid var(--border)', borderRadius: 10, padding: 12 }} className="stack-sm">
                  <div className="row-between">
                    <Toggle checked={c.enabled !== false} disabled={c.required} onChange={(v) => setCat(c.key, { enabled: v })} label={<strong>{c.label}</strong>} />
                    <Badge tone={c.required ? 'neutral' : 'info'} size="sm">
                      {c.required ? 'Always on' : 'Off until they agree'}
                    </Badge>
                  </div>
                  <TextInput value={c.label} onChange={(v) => setCat(c.key, { label: v })} placeholder="Name shown to visitors" />
                  <TextArea value={c.description} onChange={(v) => setCat(c.key, { description: v })} rows={2} placeholder="What it is for, in one sentence" />
                </div>
              ))}
              <Toggle checked={draft.honourGpc !== false} onChange={(v) => set('honourGpc', v)} label="Honour Global Privacy Control" hint="If the browser sends a GPC signal, marketing stays off and the ledger records the signal. Required in about 12 US states; for GDPR and DPDP it is your policy choice." />
            </div>
          </Card>

          <Card title="Look and position">
            <div className="stack">
              <Field label="Position">
                <RadioCards value={draft.position} onChange={(v) => set('position', v)} options={POSITIONS} cols={2} />
              </Field>
              <FormRow cols={3}>
                <ColourField label="Button colour" value={draft.accent} onChange={(v) => set('accent', v)} swatches={SWATCHES} />
                <ColourField label="Background" value={draft.background} onChange={(v) => set('background', v)} swatches={['#ffffff', '#f8fafc', '#0f172a']} />
                <ColourField label="Text" value={draft.text} onChange={(v) => set('text', v)} swatches={['#0f172a', '#334155', '#ffffff']} />
              </FormRow>
            </div>
          </Card>
        </div>

        <div className="stack" style={{ position: 'sticky', top: 12 }}>
          <Card
            title="Live preview"
            subtitle={dirty ? 'Unsaved changes — this is how it will look' : 'This is what visitors see now'}
            icon={Eye}
            actions={<Tabs variant="pills" value={view} onChange={setView} tabs={[{ key: 'banner', label: 'Banner' }, { key: 'prefs', label: 'Preference centre' }]} />}
          >
            <div className="stack">
              {previewCfg && <BannerPreview cfg={previewCfg} slug={slug} prefs={view === 'prefs'} gpc={gpc} url={org?.data?.website || `https://${slug}.demo`} />}
              <div className="row-between">
                <Toggle checked={gpc} onChange={setGpc} label="Preview as a visitor whose browser sends GPC" />
                {dirty && (
                  <Button size="sm" variant="ghost" onClick={() => setDraft(pick(banner.data))}>
                    Undo changes
                  </Button>
                )}
              </div>
            </div>
          </Card>

          <Card title="Install snippet" subtitle="One line in the page head. The script is small, has no dependencies and reads its settings from Secomp." icon={Shield} actions={<CopyButton text={snippet} label="Copy" />}>
            <div className="stack">
              <Code>{snippet}</Code>
              <Callout tone="info">
                In strict mode, scripts tagged <span className="mono">type="text/plain"</span> only run after the visitor agrees to their category. Scripts without a category are blocked.
              </Callout>
            </div>
          </Card>

          <Card title="Change history">
            <Timeline items={[...(banner.data.history || [])].reverse().slice(0, 8).map((h: any) => ({ title: h.text, actor: h.by, time: h.at }))} />
          </Card>
        </div>
      </div>
    </Page>
  )
}
