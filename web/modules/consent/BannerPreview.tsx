// Live preview of the banner. It runs the REAL banner script (/p/:slug/consent.js?lib=1) inside an iframe,
// fed with the unsaved designer settings, so what you see is exactly what visitors will get.
import { Lock } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'

export function previewDoc(cfg: any, slug: string, opts: { prefs?: boolean; gpc?: boolean }) {
  const c = { ...cfg, slug: `${slug}-preview`, preview: true, openPrefs: !!opts.prefs, origin: '' }
  const json = JSON.stringify(c).replace(/</g, '\\u003c')
  return `<!doctype html><html><head><meta charset="utf-8"><style>
body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:#fff;color:#0f172a}
.nav{display:flex;align-items:center;justify-content:space-between;padding:14px 22px;border-bottom:1px solid #eef0f4}
.logo{display:flex;align-items:center;gap:8px;font-weight:700}.logo i{width:22px;height:22px;border-radius:7px;background:${cfg.accent || '#4f46e5'};display:inline-block}
.bar{height:9px;border-radius:6px;background:#eef1f6;margin:8px 0}
.hero{padding:26px 22px;display:grid;grid-template-columns:1.2fr .8fr;gap:22px}
.blk{border-radius:12px;background:#f3f5f9;height:150px}
.cards{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;padding:0 22px}
.cards div{height:70px;border-radius:10px;background:#f6f7fa}
</style></head><body>
<div class="nav"><span class="logo"><i></i>${(cfg.orgName || 'Your site').replace(/</g, '')}</span><span style="display:flex;gap:14px"><span class="bar" style="width:46px"></span><span class="bar" style="width:46px"></span><span class="bar" style="width:46px"></span></span></div>
<div class="hero"><div><div class="bar" style="height:20px;width:80%"></div><div class="bar" style="height:20px;width:60%"></div><div class="bar" style="width:90%;margin-top:16px"></div><div class="bar" style="width:84%"></div><div class="bar" style="width:70%"></div></div><div class="blk"></div></div>
<div class="cards"><div></div><div></div><div></div></div>
<script>window.__secompSimulateGpc=${opts.gpc ? 'true' : 'false'}</script>
<script src="/p/${encodeURIComponent(slug)}/consent.js?lib=1"></script>
<script>window.__secompConsentClient && window.__secompConsentClient(${json})</script>
</body></html>`
}

export function BrowserFrame({ url, children }: { url: string; children: ReactNode }) {
  return (
    <div style={{ border: '1px solid var(--border-strong)', borderRadius: 12, overflow: 'hidden', background: '#fff', boxShadow: 'var(--shadow)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', background: 'var(--surface-3)', borderBottom: '1px solid var(--border)' }}>
        <span style={{ display: 'flex', gap: 6 }}>
          {['#f87171', '#fbbf24', '#34d399'].map((c) => (
            <span key={c} style={{ width: 10, height: 10, borderRadius: '50%', background: c, display: 'inline-block' }} />
          ))}
        </span>
        <span className="small muted row" style={{ flex: 1, background: '#fff', border: '1px solid var(--border)', borderRadius: 7, padding: '3px 10px', gap: 6, minWidth: 0 }}>
          <Lock size={12} />
          <span className="truncate">{url}</span>
        </span>
      </div>
      {children}
    </div>
  )
}

export function BannerPreview({ cfg, slug, prefs, gpc, height = 430, url }: { cfg: any; slug: string; prefs?: boolean; gpc?: boolean; height?: number; url: string }) {
  const [doc, setDoc] = useState('')
  const key = JSON.stringify(cfg) + String(prefs) + String(gpc)
  useEffect(() => {
    const t = setTimeout(() => setDoc(previewDoc(cfg, slug, { prefs, gpc })), doc ? 220 : 0)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, slug])
  return (
    <BrowserFrame url={url}>
      <iframe title="Banner preview" srcDoc={doc} style={{ width: '100%', height, border: 0, display: 'block', background: '#fff' }} />
    </BrowserFrame>
  )
}
