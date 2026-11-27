// Public page /p/:orgSlug/consent-demo — a sample marketing website that loads the REAL banner script
// (/p/:orgSlug/consent.js). Choices made here are posted to the consent ledger.
import { Eraser, ExternalLink, RefreshCw, UserPlus } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { PublicOrg } from '../../shell/types'
import { Badge, Button, Callout, Card, Grid, Page, StatusPill, Tag, Toggle, toast } from '../../ui'
import { BrowserFrame } from './BannerPreview'
import { MODE_INFO, shortHash } from './shared'

const TRACKERS = [
  { name: 'Google Analytics 4', category: 'analytics' },
  { name: 'Hotjar', category: 'analytics' },
  { name: 'Meta Pixel', category: 'marketing' },
  { name: 'HelpHub support chat', category: 'functional' },
  { name: 'Site experiments (not categorised)', category: 'unsorted' },
]
const CAT_LABEL: Record<string, string> = { analytics: 'Analytics', marketing: 'Marketing', functional: 'Preferences', unsorted: 'No category' }

function siteHtml(org: PublicOrg, gpc: boolean) {
  const brand = org.brandColor || '#db2777'
  const site = (org.website || `https://${org.slug}.demo`).replace(/\/$/, '')
  const nv = org.slug === 'nirvaya'
  const name = nv ? 'Nirvaya Cycle' : org.name
  const h1 = nv ? 'Know your cycle.<br>Keep your data yours.' : `Welcome to ${org.name}`
  const lead = nv
    ? 'Track periods, symptoms and moods, get predictions you can trust, and share a report with your clinic only when you choose. Indian users’ data stays in India; EU data stays in Frankfurt.'
    : (org.description || `${org.name} — a demo website showing the consent banner.`).replace(/</g, '')
  const features = nv
    ? [
        ['Period and fertility predictions', 'Learns from your own logs. Works offline and syncs when you are back online.'],
        ['Symptoms, moods and notes', 'Log how you feel in two taps. Your notes are encrypted on our servers.'],
        ['Share with your clinic — only if you want', 'Send a cycle report to one of 40 partner fertility clinics. Links expire after 7 days.'],
      ]
    : [
        ['Trusted care', 'Explore our services and book an appointment online.'],
        ['Your privacy', 'We only use optional cookies if you agree.'],
        ['Contact us', 'Questions about your data? Write to our privacy team.'],
      ]
  const tracker = (name: string, category: string, extra = '') =>
    `<script type="text/plain" data-category="${category}" data-name="${name}">__demo(${JSON.stringify(name)}, ${JSON.stringify(category)});${extra}</script>`
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${name}</title>
<style>
:root{--b:${brand}}
*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#1f2937;background:#fff}
a{color:inherit;text-decoration:none}
.nav{display:flex;align-items:center;justify-content:space-between;padding:16px 36px;border-bottom:1px solid #f3e8ef;position:sticky;top:0;background:rgba(255,255,255,.94);z-index:5}
.logo{display:flex;align-items:center;gap:10px;font-weight:800;font-size:18px}
.logo i{width:30px;height:30px;border-radius:9px;background:linear-gradient(135deg,var(--b),#f9a8d4);display:inline-block}
.links{display:flex;gap:22px;font-size:14px;color:#4b5563}
.cta{background:var(--b);color:#fff;padding:9px 16px;border-radius:999px;font-weight:600;font-size:14px}
.hero{display:grid;grid-template-columns:1.15fr .85fr;gap:36px;align-items:center;padding:48px 36px 34px;background:radial-gradient(900px 360px at 85% 0%,#fdf2f8,transparent)}
h1{font-size:42px;line-height:1.08;margin:0 0 14px;letter-spacing:-.02em}
.lead{font-size:16.5px;line-height:1.6;color:#4b5563;max-width:520px}
.stores{display:flex;gap:10px;margin-top:22px}.store{background:#111827;color:#fff;padding:10px 16px;border-radius:12px;font-size:13px;font-weight:600}
.phone{justify-self:center;width:230px;height:410px;border-radius:34px;background:#111827;padding:11px;box-shadow:0 30px 60px rgba(219,39,119,.22)}
.screen{height:100%;border-radius:25px;background:linear-gradient(180deg,#fff,#fdf2f8);padding:20px 16px;display:flex;flex-direction:column;gap:10px}
.ring{width:140px;height:140px;border-radius:50%;margin:8px auto;border:13px solid #fbcfe8;border-top-color:var(--b);border-right-color:var(--b);display:flex;align-items:center;justify-content:center;flex-direction:column;font-weight:800;font-size:26px}
.ring small{font-size:11px;font-weight:600;color:#9d174d}
.chip{background:#fff;border:1px solid #fce7f3;border-radius:12px;padding:9px 11px;font-size:12px}
.features{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;padding:26px 36px}
.f{border:1px solid #f3e8ef;border-radius:16px;padding:18px}
.f b{display:block;margin-bottom:6px}
.f p{margin:0;color:#6b7280;font-size:14px;line-height:1.55}
.trust{margin:6px 36px 26px;padding:20px 24px;border-radius:18px;background:#111827;color:#f9fafb;display:flex;gap:22px;align-items:center;flex-wrap:wrap}
.trust b{font-size:17px}.trust span{opacity:.8;font-size:14px}
footer{border-top:1px solid #f3e8ef;padding:20px 36px 96px;font-size:13px;color:#6b7280;display:flex;gap:16px;flex-wrap:wrap}
footer a{text-decoration:underline;cursor:pointer}
.chat{position:fixed;right:18px;bottom:18px;width:54px;height:54px;border-radius:50%;background:#0ea5e9;color:#fff;display:flex;align-items:center;justify-content:center;box-shadow:0 8px 20px rgba(14,165,233,.4);font-size:12px;font-weight:700;z-index:10}
@media (max-width:760px){.hero{grid-template-columns:1fr}.phone{display:none}.features{grid-template-columns:1fr}.links{display:none}}
</style></head><body>
<nav class="nav"><span class="logo"><i></i>${name}</span><span class="links">${(nv ? ['Features', 'For employers', 'For clinics', 'Blog'] : ['Services', 'Find us', 'About', 'Contact']).map((l) => `<a>${l}</a>`).join('')}</span><a class="cta">${nv ? 'Get the app' : 'Contact us'}</a></nav>
<section class="hero"><div><h1>${h1}</h1><p class="lead">${lead}</p><div class="stores">${nv ? '<span class="store">App Store</span><span class="store">Google Play</span>' : '<span class="store">Get started</span><span class="store" style="background:#fff;color:#111827;border:1px solid #e5e7eb">Learn more</span>'}</div></div>
${nv ? '<div class="phone"><div class="screen"><div style="font-size:12px;color:#9d174d;font-weight:700">TODAY · DAY 12</div><div class="ring">4 days<small>until your period</small></div><div class="chip">Fertile window: high chance today</div><div class="chip">Logged: mild cramps · calm mood</div></div></div>' : `<div class="phone" style="background:linear-gradient(160deg,${brand},#0f172a)"><div class="screen" style="justify-content:center"><div class="chip"><b>${org.name.replace(/</g, '')}</b></div><div class="chip">Book an appointment</div><div class="chip">Talk to our team</div><div class="chip">Your privacy choices</div></div></div>`}
</section>
<section class="features">${features.map(([t, d]) => `<div class="f"><b>${t}</b><p>${d}</p></div>`).join('')}</section>
<div class="trust"><b>Private by design</b><span>${nv ? 'No selling of data · Health data only with your clear yes · Delete your account any time' : 'Optional cookies only if you agree · Change your choice any time from the cookie button'}</span></div>
<footer><span>© 2026 ${org.legalName.replace(/</g, '')}</span><a href="/p/${org.slug}" target="_blank">Privacy centre</a><a onclick="window.SecompConsent && SecompConsent.open()">Cookie settings</a><span>${site.replace(/^https?:\/\//, '')}</span></footer>
<script>
window.__secompSimulateGpc = ${gpc ? 'true' : 'false'};
window.__secompPageUrl = ${JSON.stringify(site + '/')};
function __demo(name, category){ try { parent.postMessage({ source: 'secomp-demo', name: name, category: category }, '*') } catch (e) {} }
</script>
${tracker('Google Analytics 4', 'analytics')}
${tracker('Hotjar', 'analytics')}
${tracker('Meta Pixel', 'marketing')}
${tracker('HelpHub support chat', 'functional', "var c=document.createElement('div');c.className='chat';c.textContent='Chat';document.body.appendChild(c);")}
${tracker('Site experiments (not categorised)', 'unsorted')}
<script src="/p/${encodeURIComponent(org.slug)}/consent.js?t=${Date.now()}"></script>
</body></html>`
}

type TrackerState = { status: 'waiting' | 'running' | 'blocked'; beforeConsent?: boolean }

export function ConsentDemoSite({ org }: { org: PublicOrg }) {
  const [gpc, setGpc] = useState(false)
  const [nonce, setNonce] = useState(0)
  const [info, setInfo] = useState<any>(null)
  const [state, setState] = useState<Record<string, TrackerState>>({})
  const [receipt, setReceipt] = useState<any>(null)
  const html = useMemo(() => siteHtml(org, gpc), [org, gpc, nonce])

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      const d: any = e.data
      if (!d || typeof d !== 'object') return
      if (d.source === 'secomp-consent') {
        if (d.type === 'ready') {
          setInfo((i: any) => ({ ...d, categories: d.categories || i?.categories }))
          setState({})
        } else if (d.type === 'scripts') {
          setState((s) => {
            const n = { ...s }
            for (const x of d.loaded || []) n[x.name] = { status: 'running', beforeConsent: !!x.beforeConsent }
            for (const x of d.blocked || []) if (!n[x.name] || n[x.name].status !== 'running') n[x.name] = { status: 'blocked' }
            return n
          })
        } else if (d.type === 'decision') setInfo((i: any) => ({ ...(i || {}), decided: true, choices: d.choices }))
        else if (d.type === 'recorded') {
          setReceipt(d.receipt)
          toast(`Recorded in ${org.name}'s consent ledger as entry #${d.receipt.ledgerSeq}`, 'success')
        }
      }
    }
    window.addEventListener('message', onMsg)
    return () => window.removeEventListener('message', onMsg)
  }, [org.name])

  const clearCookies = (both: boolean) => {
    const kill = (n: string) => (document.cookie = `${n}=; path=/; max-age=0; SameSite=Lax`)
    kill(`secomp_consent_${org.slug}`)
    if (both) kill(`secomp_vid_${org.slug}`)
    setReceipt(null)
    setNonce((n) => n + 1)
  }
  const mode = info?.mode || 'listen'
  const mi = MODE_INFO[mode] || MODE_INFO.listen
  const ledgerUrl = `/o/${org.id}/consent/ledger${receipt ? `?q=${encodeURIComponent(receipt.receiptId)}` : ''}`

  return (
    <Page
      title="Demo website with the live cookie banner"
      subtitle={`A sample ${org.name} marketing page. It loads the real banner script, exactly as the install snippet would — choose here and the decision lands in the consent ledger.`}
      wide
    >
      <Card compact>
        <div className="row-between" style={{ flexWrap: 'wrap', gap: 12 }}>
          <div className="row-wrap" style={{ gap: 10 }}>
            <Badge tone={mode === 'strict' ? 'success' : mode === 'permissive' ? 'warning' : 'neutral'}>{mi.label} mode</Badge>
            <span className="small muted">{info ? `Banner v${info.version} · ${mi.short}` : 'Loading the banner script…'}</span>
            {info?.gpc && <Tag tone="success">GPC signal sent</Tag>}
          </div>
          <div className="row-wrap" style={{ gap: 8 }}>
            <Toggle checked={gpc} onChange={(v) => { setGpc(v); setNonce((n) => n + 1) }} label="Simulate Global Privacy Control" />
            <Button size="sm" icon={Eraser} onClick={() => clearCookies(false)}>
              Forget my choice
            </Button>
            <Button size="sm" icon={UserPlus} onClick={() => clearCookies(true)}>
              New visitor
            </Button>
            <Button size="sm" variant="ghost" icon={RefreshCw} onClick={() => setNonce((n) => n + 1)}>
              Reload
            </Button>
          </div>
        </div>
      </Card>
      {mode === 'listen' && info && <Callout tone="info" title="The banner is hidden in listen mode">The script only notes what the page loads. Switch the mode to permissive or strict on the Banner page, then reload this page.</Callout>}
      <BrowserFrame url={org.website || `https://${org.slug}.demo`}>
        <iframe key={nonce} title="Demo website" srcDoc={html} style={{ width: '100%', height: 600, border: 0, display: 'block', background: '#fff' }} />
      </BrowserFrame>
      <Grid cols={3}>
        <Card title="What this page loaded" subtitle={mode === 'strict' ? 'Scripts wait for the visitor to agree to their category.' : 'Not blocked yet — the banner is not in strict mode.'}>
          <div className="stack-sm">
            {TRACKERS.map((t) => {
              const s = state[t.name]
              return (
                <div key={t.name} className="row-between" style={{ gap: 8 }}>
                  <span className="small">
                    <strong>{t.name}</strong>
                    <br />
                    <span className="tiny muted">{CAT_LABEL[t.category]}</span>
                  </span>
                  {!s ? (
                    <StatusPill status="pending" label="Waiting" size="sm" />
                  ) : s.status === 'blocked' ? (
                    <StatusPill status="closed" label={t.category === 'unsorted' ? 'Blocked: no category' : 'Blocked until consent'} size="sm" />
                  ) : s.beforeConsent ? (
                    <StatusPill status="at_risk" label="Ran before consent" size="sm" />
                  ) : (
                    <StatusPill status="pass" label="Running: agreed" size="sm" />
                  )}
                </div>
              )
            })}
            {mode !== 'strict' && <div className="tiny muted">Scripts that already ran keep running until the page reloads.</div>}
          </div>
        </Card>
        <Card title="Last choice recorded" subtitle="Posted by the banner to the consent ledger.">
          {receipt ? (
            <div className="stack-sm small">
              <span>
                Entry <strong>#{receipt.ledgerSeq}</strong> · receipt <span className="mono">{receipt.receiptId}</span>
              </span>
              <span className="row-wrap gap-4">
                {receipt.choices
                  .filter((c: any) => c.purpose !== 'necessary')
                  .map((c: any) => (
                    <Tag key={c.purpose} tone={c.granted ? 'success' : undefined}>
                      {c.granted ? 'Yes' : 'No'}: {(info?.categories || []).find((x: any) => x.key === c.purpose)?.label || c.purpose}
                    </Tag>
                  ))}
              </span>
              <span className="tiny muted">
                hash <span className="mono">{shortHash(receipt.hash, 20)}</span>
                {receipt.gpcSignal ? ' · GPC honoured' : ''} · {receipt.action}
              </span>
            </div>
          ) : (
            <span className="small muted">{info?.decided ? 'A choice is already stored in this browser. Use the cookie button on the page to change it, or “Forget my choice”.' : 'Nothing yet. Use the banner on the page above.'}</span>
          )}
          <div className="mt-16">
            <Button size="sm" icon={ExternalLink} onClick={() => window.open(ledgerUrl, '_blank')}>
              Open the ledger
            </Button>
          </div>
        </Card>
        <Card title="How to try it">
          <ol className="small" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7 }}>
            <li>Choose in the banner: accept, reject or pick categories.</li>
            <li>Watch the scripts list change (in strict mode).</li>
            <li>Open the ledger — your entry is at the top, chained to the one before.</li>
            <li>Press the cookie button on the page and switch something off: that is a withdrawal, and the webhooks fire.</li>
            <li>Turn on Global Privacy Control and choose again: marketing stays off.</li>
          </ol>
        </Card>
      </Grid>
    </Page>
  )
}
