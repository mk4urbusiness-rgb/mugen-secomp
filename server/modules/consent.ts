// Server module: consent — consent purposes (from consent-basis activities), cookie scan + inventory, banner designer
// with rollout modes, the real banner script (/p/:orgSlug/consent.js), the hash-chained consent ledger with receipts
// and integrity checks, webhooks, and the DPDP Consent Manager connector (ISO/IEC TS 27560-style artefacts).
import { createHash, createHmac } from 'node:crypto'
import { ApiError, defineServerModule } from '../core/module'
import type { Ctx, Rec } from '../core/module'
import { store } from '../core/store'
import { canonicalJson, sleep } from '../core/util'

const T = {
  purpose: 'consent.purpose',
  banner: 'consent.banner',
  scan: 'consent.scan',
  cookie: 'consent.cookie',
  ledger: 'consent.ledger',
  check: 'consent.check',
  webhook: 'consent.webhook',
  artefact: 'consent.artefact',
}
const GENESIS = '0'.repeat(64)
const DAY = 86400000
const MODES = ['listen', 'permissive', 'strict']
const POSITIONS = ['bottom', 'bottom-left', 'bottom-right', 'center']
const COOKIE_CATEGORIES = ['necessary', 'functional', 'analytics', 'marketing']

const iso = (ms: number) => new Date(ms).toISOString()
const ago = (days: number, hours = 0, minutes = 0) => iso(Date.now() - days * DAY - hours * 3600000 - minutes * 60000)
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex')
const orgIdOf = (ctx: Ctx) => {
  if (!ctx.org) throw new ApiError(400, 'Open a client first')
  return ctx.org.id
}
const PREFIX: Record<string, string> = { org_nirvaya: 'NV', org_kaveri: 'KV', org_peridot: 'PC' }
const prefixOf = (orgId: string, slug = '') => PREFIX[orgId] || (slug || orgId.replace(/^org_/, '')).slice(0, 2).toUpperCase()

function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function shortCat(ctx: Ctx, key: string) {
  const hit = (ctx.catalog?.dataCategories || []).find((c: any) => c.key === key)
  return (hit?.label || key.replace(/_/g, ' ')).split(' (')[0].toLowerCase()
}
function listJoin(items: string[]) {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}
function slugKey(s: string) {
  return String(s || '')
    .toLowerCase()
    .replace(/\(.*?\)/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40)
}

// ------------------------------------------------------------------ banner
function defaultBanner(org: Rec<any>, at: string, by: string) {
  const name = org.data.name
  return {
    mode: 'listen',
    modeSince: at,
    version: 1,
    status: 'live',
    title: 'Your privacy, your choice',
    body: `${name} uses cookies to keep this website working. With your permission we would also like to use analytics and marketing cookies. Nothing optional is switched on until you say yes, and you can change your mind at any time.`,
    acceptLabel: 'Accept all',
    rejectLabel: 'Reject all',
    manageLabel: 'Choose cookies',
    saveLabel: 'Save my choices',
    position: 'bottom',
    accent: org.data.brandColor || '#4f46e5',
    background: '#ffffff',
    text: '#0f172a',
    categories: [
      { key: 'necessary', label: 'Strictly necessary', description: 'Keep the site secure and working, and remember your cookie choices. These are always on.', required: true, enabled: true },
      { key: 'functional', label: 'Preferences and support chat', description: 'Remember your language and keep the support chat open while you move between pages.', required: false, enabled: true },
      { key: 'analytics', label: 'Analytics', description: 'Count visits and see which pages people use, so we can improve the site.', required: false, enabled: true },
      { key: 'marketing', label: 'Marketing', description: 'Measure our ads and show you relevant offers on other websites.', required: false, enabled: true },
    ],
    honourGpc: true,
    allowedOrigins: org.data.website ? [org.data.website] : [],
    noticeUrl: `/p/${org.data.slug}`,
    history: [{ version: 1, at, by, text: 'Banner created in listen mode' }],
  }
}

function getBanner(orgId: string): Rec<any> | null {
  return store.list(T.banner, orgId)[0] || null
}
function ensureBanner(ctx: Ctx): Rec<any> {
  const orgId = orgIdOf(ctx)
  return getBanner(orgId) || store.create(T.banner, orgId, defaultBanner(ctx.org!, new Date().toISOString(), ctx.actor))
}

function noticeRef(orgId: string): { noticeDocumentId: string | null; noticeVersion: string } {
  const docs = store.list<any>('document', orgId, (d: any) => d.kind === 'notice' && d.status === 'published')
  const doc = docs.find((d) => /user|customer|app|public|visitor/i.test(String(d.data.audience || '') + ' ' + String(d.data.title || ''))) || docs[0]
  return doc ? { noticeDocumentId: doc.id, noticeVersion: `v${doc.data.version || 1}` } : { noticeDocumentId: null, noticeVersion: 'v3' }
}

function bannerConfig(org: Rec<any>, b: any, origin: string) {
  return {
    slug: org.data.slug,
    orgName: org.data.name,
    origin,
    mode: b.mode,
    version: b.version,
    title: b.title,
    body: b.body,
    acceptLabel: b.acceptLabel,
    rejectLabel: b.rejectLabel,
    manageLabel: b.manageLabel,
    saveLabel: b.saveLabel,
    position: b.position,
    accent: b.accent,
    background: b.background,
    text: b.text,
    categories: (b.categories || []).filter((c: any) => c.enabled !== false).map((c: any) => ({ key: c.key, label: c.label, description: c.description, required: !!c.required })),
    honourGpc: b.honourGpc !== false,
    noticeUrl: b.noticeUrl || `/p/${org.data.slug}`,
    noticeVersion: noticeRef(org.id).noticeVersion,
  }
}

// ------------------------------------------------------------------ the banner script (runs on the client's website)
// Sent as `(consentClient)(CFG)` via Function#toString — keep it plain browser JavaScript with no imports.
function consentClient(CFG: any) {
  var w: any = window
  var d: any = document
  if (w.SecompConsent && typeof w.SecompConsent._destroy === 'function') {
    try {
      w.SecompConsent._destroy()
    } catch (e) {}
  }
  var PREVIEW = !!CFG.preview
  var KEY = 'secomp_consent_' + CFG.slug
  var VKEY = 'secomp_vid_' + CFG.slug
  var base = CFG.origin || ''
  try {
    var cs = d.currentScript
    if (cs && cs.src && !PREVIEW) base = new URL(cs.src, location.href).origin
  } catch (e) {}
  var gpc = (navigator && (navigator as any).globalPrivacyControl === true) || w.__secompSimulateGpc === true
  var cats = (CFG.categories || []).filter(function (c: any) {
    return c.enabled !== false
  })
  var known: any = {}
  cats.forEach(function (c: any) {
    known[c.key] = true
  })
  var current: any = null
  var root: any = null
  var bannerEl: any = null
  var prefsEl: any = null
  var reopenEl: any = null
  var dimEl: any = null

  function esc(s: any) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (ch: string) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as any)[ch]
    })
  }
  function emit(type: string, data?: any) {
    var detail: any = { type: type }
    for (var k in data || {}) detail[k] = data[k]
    try {
      w.dispatchEvent(new CustomEvent('secomp:consent', { detail: detail }))
    } catch (e) {}
    try {
      if (w.parent && w.parent !== w) {
        var msg: any = { source: 'secomp-consent' }
        for (var j in detail) msg[j] = detail[j]
        w.parent.postMessage(msg, '*')
      }
    } catch (e) {}
  }
  function readCookie(n: string) {
    var parts = String(d.cookie || '').split('; ')
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i]
      if (p.indexOf(n + '=') === 0) return decodeURIComponent(p.slice(n.length + 1))
    }
    return null
  }
  function writeCookie(n: string, v: string, days: number) {
    if (PREVIEW) return
    d.cookie = n + '=' + encodeURIComponent(v) + '; path=/; max-age=' + Math.round(days * 86400) + '; SameSite=Lax'
  }
  function visitorId() {
    var v = readCookie(VKEY)
    if (!v) {
      v = 'v-' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3)
      writeCookie(VKEY, v, 395)
    }
    return v
  }
  function loadStored() {
    if (PREVIEW) return null
    try {
      return JSON.parse(readCookie(KEY) || 'null')
    } catch (e) {
      return null
    }
  }
  function contrast(hex: string) {
    var h = String(hex || '').replace('#', '')
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2]
    var r = parseInt(h.slice(0, 2), 16)
    var g = parseInt(h.slice(2, 4), 16)
    var b = parseInt(h.slice(4, 6), 16)
    if (isNaN(r) || isNaN(g) || isNaN(b)) return '#ffffff'
    return (r * 299 + g * 587 + b * 114) / 1000 > 165 ? '#0f172a' : '#ffffff'
  }
  var A = CFG.accent || '#4f46e5'
  var BG = CFG.background || '#ffffff'
  var TX = CFG.text || '#0f172a'
  var AT = contrast(A)
  var css = [
    '#scc-root{all:initial}',
    '#scc-root *{box-sizing:border-box;font-family:system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;letter-spacing:normal}',
    '#scc-root .scc-banner{position:fixed;z-index:2147483000;background:' + BG + ';color:' + TX + ';font-size:14px;line-height:1.5;box-shadow:0 12px 40px rgba(15,23,42,.22);border:1px solid rgba(15,23,42,.08);animation:scc-in .25s ease-out}',
    '#scc-root .scc-bottom{left:0;right:0;bottom:0;padding:18px 24px;display:flex;gap:24px;align-items:center;flex-wrap:wrap}',
    '#scc-root .scc-bottom .scc-text{flex:1 1 360px}',
    '#scc-root .scc-bottom-left,#scc-root .scc-bottom-right{bottom:16px;width:390px;max-width:calc(100% - 32px);padding:20px;border-radius:14px}',
    '#scc-root .scc-bottom-left{left:16px}#scc-root .scc-bottom-right{right:16px}',
    '#scc-root .scc-center{left:50%;top:50%;transform:translate(-50%,-50%);width:480px;max-width:calc(100% - 32px);padding:24px;border-radius:16px;animation:none}',
    '#scc-root .scc-dim{position:fixed;inset:0;background:rgba(15,23,42,.45);z-index:2147482999}',
    '#scc-root .scc-title{display:block;font-size:16px;font-weight:700;margin:0 0 6px}',
    '#scc-root .scc-p{margin:0;opacity:.88}',
    '#scc-root .scc-p a{color:' + A + ';font-weight:600}',
    '#scc-root .scc-gpc{margin:10px 0 0;padding:8px 10px;border-radius:8px;background:rgba(5,150,105,.12);color:#047857;font-size:12.5px}',
    '#scc-root .scc-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px;align-items:center}',
    '#scc-root .scc-bottom .scc-actions{margin-top:0}',
    '#scc-root .scc-btn{appearance:none;cursor:pointer;border:1.5px solid ' + A + ';background:' + A + ';color:' + AT + ';padding:9px 16px;border-radius:9px;font-size:14px;font-weight:600;line-height:1.2}',
    '#scc-root .scc-btn:hover{filter:brightness(.94)}',
    '#scc-root .scc-ghost{background:transparent;color:' + A + '}',
    '#scc-root .scc-grow{flex:1}',
    '#scc-root .scc-modal{position:fixed;z-index:2147483001;left:50%;top:50%;transform:translate(-50%,-50%);width:520px;max-width:calc(100% - 24px);max-height:calc(100% - 24px);overflow:auto;background:' + BG + ';color:' + TX + ';border-radius:16px;box-shadow:0 24px 60px rgba(15,23,42,.35);padding:22px;font-size:14px;line-height:1.5}',
    '#scc-root .scc-mhead{display:flex;align-items:center;justify-content:space-between;gap:12px}',
    '#scc-root .scc-x{appearance:none;border:0;background:transparent;font-size:22px;line-height:1;cursor:pointer;color:inherit;opacity:.6}',
    '#scc-root .scc-cat{display:flex;gap:14px;align-items:flex-start;justify-content:space-between;padding:12px 0;border-top:1px solid rgba(15,23,42,.08);cursor:pointer}',
    '#scc-root .scc-cat b{display:block;font-size:14px}',
    '#scc-root .scc-cat small{display:block;opacity:.75;font-size:12.5px;margin-top:2px}',
    '#scc-root .scc-sw{position:relative;flex:0 0 auto;width:42px;height:24px;margin-top:2px}',
    '#scc-root .scc-sw input{opacity:0;width:0;height:0;position:absolute}',
    '#scc-root .scc-sw i{position:absolute;inset:0;border-radius:24px;background:#cbd5e1;transition:.2s}',
    '#scc-root .scc-sw i:before{content:"";position:absolute;width:18px;height:18px;left:3px;top:3px;border-radius:50%;background:#fff;transition:.2s;box-shadow:0 1px 2px rgba(0,0,0,.2)}',
    '#scc-root .scc-sw input:checked+i{background:' + A + '}',
    '#scc-root .scc-sw input:checked+i:before{transform:translateX(18px)}',
    '#scc-root .scc-sw input:disabled+i{opacity:.55}',
    '#scc-root .scc-meta{margin-top:12px;font-size:11.5px;opacity:.6}',
    '#scc-root .scc-reopen{position:fixed;z-index:2147483000;left:16px;bottom:16px;width:44px;height:44px;border-radius:50%;border:0;cursor:pointer;background:' + A + ';color:' + AT + ';box-shadow:0 6px 18px rgba(15,23,42,.25);display:flex;align-items:center;justify-content:center}',
    '#scc-root .scc-toast{position:fixed;z-index:2147483002;left:50%;bottom:24px;transform:translateX(-50%);background:#0f172a;color:#fff;padding:10px 16px;border-radius:10px;font-size:13px;box-shadow:0 8px 24px rgba(15,23,42,.3);max-width:calc(100% - 32px)}',
    '@keyframes scc-in{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}',
  ].join('')
  var COOKIE_SVG =
    '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2a10 10 0 1 0 10 10 4 4 0 0 1-5-5 4 4 0 0 1-5-5"/><path d="M8.5 8.5v.01"/><path d="M16 15.5v.01"/><path d="M12 12v.01"/><path d="M11 17v.01"/><path d="M7 14v.01"/></svg>'

  function gpcNote() {
    return gpc && CFG.honourGpc ? '<p class="scc-gpc">Your browser sent a Global Privacy Control signal, so marketing cookies stay off.</p>' : ''
  }
  function bannerHtml(stale: boolean) {
    return (
      '<div class="scc-text"><strong class="scc-title">' +
      esc(CFG.title) +
      '</strong><p class="scc-p">' +
      (stale ? 'We have updated our cookie choices. ' : '') +
      esc(CFG.body) +
      (CFG.noticeUrl ? ' <a href="' + esc(CFG.noticeUrl) + '" target="_blank" rel="noopener">Cookie notice</a>' : '') +
      '</p>' +
      gpcNote() +
      '</div><div class="scc-actions"><button type="button" class="scc-btn" data-a="reject">' +
      esc(CFG.rejectLabel) +
      '</button><button type="button" class="scc-btn scc-ghost" data-a="manage">' +
      esc(CFG.manageLabel) +
      '</button><button type="button" class="scc-btn" data-a="accept">' +
      esc(CFG.acceptLabel) +
      '</button></div>'
    )
  }
  function prefsHtml() {
    var rows = cats
      .map(function (c: any) {
        var on = c.required ? true : current ? !!current[c.key] : false
        if (c.key === 'marketing' && gpc && CFG.honourGpc) on = false
        return (
          '<label class="scc-cat"><span><b>' +
          esc(c.label) +
          (c.required ? ' <span style="opacity:.6;font-weight:500">· always on</span>' : '') +
          '</b><small>' +
          esc(c.description) +
          '</small></span><span class="scc-sw"><input type="checkbox" data-k="' +
          esc(c.key) +
          '"' +
          (on ? ' checked' : '') +
          (c.required ? ' disabled' : '') +
          '><i></i></span></label>'
        )
      })
      .join('')
    return (
      '<div class="scc-mhead"><strong class="scc-title" style="margin:0">Your privacy choices</strong><button type="button" class="scc-x" data-a="close" aria-label="Close">&times;</button></div>' +
      '<p class="scc-p" style="margin:6px 0 10px">Choose which cookies ' +
      esc(CFG.orgName) +
      ' may use. Nothing optional is on until you switch it on, and you can come back here at any time.</p>' +
      gpcNote() +
      rows +
      '<div class="scc-actions"><button type="button" class="scc-btn" data-a="reject">' +
      esc(CFG.rejectLabel) +
      '</button><span class="scc-grow"></span><button type="button" class="scc-btn scc-ghost" data-a="save">' +
      esc(CFG.saveLabel) +
      '</button><button type="button" class="scc-btn" data-a="accept">' +
      esc(CFG.acceptLabel) +
      '</button></div><div class="scc-meta">Privacy notice ' +
      esc(CFG.noticeVersion || '') +
      ' &middot; banner v' +
      esc(CFG.version) +
      ' &middot; your choice is recorded with a receipt</div>'
    )
  }
  function toast(msg: string) {
    if (!root) return
    var t = d.createElement('div')
    t.className = 'scc-toast'
    t.textContent = msg
    root.appendChild(t)
    setTimeout(function () {
      if (t.parentNode) t.parentNode.removeChild(t)
    }, 4000)
  }
  function hideBanner() {
    if (bannerEl) bannerEl.remove()
    if (dimEl) dimEl.remove()
    bannerEl = null
    dimEl = null
  }
  function showBanner(stale: boolean) {
    hideBanner()
    var pos = CFG.position || 'bottom'
    if (pos === 'center') {
      dimEl = d.createElement('div')
      dimEl.className = 'scc-dim'
      root.appendChild(dimEl)
    }
    bannerEl = d.createElement('div')
    bannerEl.className = 'scc-banner scc-' + pos
    bannerEl.setAttribute('role', 'dialog')
    bannerEl.setAttribute('aria-label', 'Cookie choices')
    bannerEl.innerHTML = bannerHtml(stale)
    root.appendChild(bannerEl)
    if (reopenEl) {
      reopenEl.remove()
      reopenEl = null
    }
    emit('banner', { shown: true })
  }
  function showReopen() {
    if (reopenEl || CFG.mode === 'listen') return
    reopenEl = d.createElement('button')
    reopenEl.type = 'button'
    reopenEl.className = 'scc-reopen'
    reopenEl.setAttribute('data-a', 'manage')
    reopenEl.setAttribute('aria-label', 'Cookie settings')
    reopenEl.title = 'Cookie settings'
    reopenEl.innerHTML = COOKIE_SVG
    root.appendChild(reopenEl)
  }
  function openPrefs() {
    if (!root) return
    if (prefsEl) prefsEl.remove()
    hideBanner()
    prefsEl = d.createElement('div')
    prefsEl.innerHTML = '<div class="scc-dim" data-a="close"></div><div class="scc-modal" role="dialog" aria-label="Privacy choices">' + prefsHtml() + '</div>'
    root.appendChild(prefsEl)
  }
  function closePrefs(reshow: boolean) {
    if (prefsEl) prefsEl.remove()
    prefsEl = null
    if (reshow && (PREVIEW || (!current && CFG.mode !== 'listen'))) showBanner(false)
  }
  function allowedCat(cat: string) {
    if (CFG.mode !== 'strict') return true
    if (!known[cat]) return false
    if (cat === 'necessary') return true
    return !!(current && current[cat])
  }
  function activate() {
    if (PREVIEW) return
    var list = d.querySelectorAll('script[type="text/plain"][data-category]')
    var loaded: any[] = []
    var blocked: any[] = []
    for (var i = 0; i < list.length; i++) {
      var s = list[i]
      var cat = s.getAttribute('data-category') || 'unknown'
      var name = s.getAttribute('data-name') || s.getAttribute('src') || 'Inline script'
      if (!allowedCat(cat)) {
        blocked.push({ name: name, category: cat, sorted: !!known[cat] })
        continue
      }
      var n = d.createElement('script')
      for (var j = 0; j < s.attributes.length; j++) {
        var at = s.attributes[j]
        if (at.name !== 'type') n.setAttribute(at.name, at.value)
      }
      n.type = 'text/javascript'
      n.setAttribute('data-scc', 'loaded')
      if (!s.getAttribute('src')) n.text = s.text
      s.parentNode.replaceChild(n, s)
      loaded.push({ name: name, category: cat, beforeConsent: !current })
    }
    emit('scripts', { loaded: loaded, blocked: blocked, mode: CFG.mode })
  }
  function decide(kind: string, ch?: any) {
    var c: any = {}
    cats.forEach(function (cat: any) {
      c[cat.key] = cat.required ? true : kind === 'accept' ? true : kind === 'reject' ? false : !!(ch && ch[cat.key])
    })
    if (gpc && CFG.honourGpc && c.marketing) c.marketing = false
    if (PREVIEW) {
      closePrefs(false)
      hideBanner()
      toast('Preview only: nothing was recorded.')
      setTimeout(function () {
        if (!prefsEl) showBanner(false)
      }, 1800)
      return
    }
    current = c
    writeCookie(KEY, JSON.stringify({ v: CFG.version, c: c, at: new Date().toISOString() }), 180)
    closePrefs(false)
    hideBanner()
    showReopen()
    activate()
    emit('decision', { choices: c, gpc: gpc })
    var body = { visitorId: visitorId(), purposes: c, gpc: gpc, bannerVersion: CFG.version, userAgent: navigator.userAgent, pageUrl: String(w.__secompPageUrl || location.href).slice(0, 300) }
    fetch(base + '/api/public/' + encodeURIComponent(CFG.slug) + '/actions/consent/record', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), credentials: 'omit' })
      .then(function (r) {
        return r.json()
      })
      .then(function (res: any) {
        if (res && res.receipt) {
          writeCookie(KEY, JSON.stringify({ v: CFG.version, c: c, at: res.receipt.recordedAt, r: res.receipt.receiptId }), 180)
          toast('Your choices are saved. Receipt ' + res.receipt.receiptId)
          emit('recorded', { receipt: res.receipt })
        } else toast('Saved on this device.')
      })
      .catch(function () {
        toast('Saved on this device. We could not reach the server.')
      })
  }
  function onClick(e: any) {
    var t = e.target && e.target.closest ? e.target.closest('[data-a]') : null
    if (!t) return
    var a = t.getAttribute('data-a')
    if (a === 'accept') decide('accept')
    else if (a === 'reject') decide('reject')
    else if (a === 'manage') openPrefs()
    else if (a === 'close') closePrefs(true)
    else if (a === 'save') {
      var ch: any = {}
      var inputs = prefsEl ? prefsEl.querySelectorAll('input[data-k]') : []
      for (var i = 0; i < inputs.length; i++) ch[inputs[i].getAttribute('data-k')] = inputs[i].checked
      decide('custom', ch)
    }
  }
  function start() {
    var old = d.getElementById('scc-root')
    if (old) old.remove()
    root = d.createElement('div')
    root.id = 'scc-root'
    var st = d.createElement('style')
    st.textContent = css
    root.appendChild(st)
    d.body.appendChild(root)
    root.addEventListener('click', onClick)
    var s = loadStored()
    current = s && s.c ? s.c : null
    var stale = !!(s && s.v !== CFG.version)
    emit('ready', {
      mode: CFG.mode,
      version: CFG.version,
      gpc: gpc,
      decided: !!current,
      stale: stale,
      choices: current,
      categories: cats.map(function (c: any) {
        return { key: c.key, label: c.label }
      }),
    })
    if (PREVIEW) {
      if (CFG.openPrefs) openPrefs()
      else showBanner(false)
      return
    }
    activate()
    if (CFG.mode === 'listen') return
    if (!current || stale) showBanner(stale)
    else showReopen()
  }
  w.SecompConsent = {
    open: openPrefs,
    get: function () {
      return current
    },
    reset: function () {
      writeCookie(KEY, '', -1)
      current = null
      if (CFG.mode !== 'listen') showBanner(false)
    },
    mode: CFG.mode,
    version: CFG.version,
    _destroy: function () {
      if (root) root.remove()
    },
  }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', start)
  else start()
}

// Served without indentation (the client code has no multi-line strings, so this is safe) to keep it small.
const CLIENT_JS = consentClient.toString().replace(/^[ \t]+/gm, '')
const safeJson = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, ' ')

// ------------------------------------------------------------------ ledger (hash chain)
function ledgerAsc(orgId: string): Rec<any>[] {
  return store.list<any>(T.ledger, orgId).sort((a, b) => a.data.seq - b.data.seq)
}
/** The hashed part of an entry: everything except the hash itself and demo-only "_" fields. */
function coreOf(d: any) {
  const out: any = {}
  for (const k of Object.keys(d || {})) if (k !== 'hash' && !k.startsWith('_')) out[k] = d[k]
  return out
}
function chainHash(prevHash: string, core: any) {
  return sha256(prevHash + canonicalJson(core))
}

function appendLedger(org: Rec<any>, entry: any, at = new Date().toISOString()) {
  const list = ledgerAsc(org.id)
  const last = list[list.length - 1]
  const seq = (last?.data.seq || 0) + 1
  const prevHash = last?.data.hash || GENESIS
  const core = { ...entry, seq, at, prevHash, receiptId: `RC-${prefixOf(org.id, org.data.slug)}-${String(seq).padStart(5, '0')}` }
  const hash = chainHash(prevHash, core)
  return store.create<any>(T.ledger, org.id, { ...core, hash }, { at, silent: true })
}

function verifyChain(orgId: string) {
  const list = ledgerAsc(orgId)
  let prev = GENESIS
  for (let i = 0; i < list.length; i++) {
    const r = list[i]
    const d = r.data
    if (d.prevHash !== prev) {
      return { ok: false, total: list.length, checked: i, brokenAt: d.seq, brokenId: r.id, headHash: null, reason: `Entry #${d.seq} does not point to the hash of entry #${d.seq - 1}, so an entry was removed or inserted.` }
    }
    const re = chainHash(d.prevHash, coreOf(d))
    if (re !== d.hash) {
      return { ok: false, total: list.length, checked: i, brokenAt: d.seq, brokenId: r.id, headHash: null, storedHash: d.hash, recomputedHash: re, reason: `Entry #${d.seq} was changed after it was written: its stored hash no longer matches its content. Every entry after it can no longer be trusted either.` }
    }
    prev = d.hash
  }
  return { ok: true, total: list.length, checked: list.length, brokenAt: null, brokenId: null, headHash: list.length ? prev : null, reason: list.length ? `All ${list.length} entries check out.` : 'No consent has been recorded yet.' }
}

function latestFor(orgId: string, subjectRef: string): Rec<any> | null {
  const list = ledgerAsc(orgId).filter((e) => e.data.subjectRef === subjectRef)
  return list[list.length - 1] || null
}
function latestPerSubject(entries: Rec<any>[]) {
  const m = new Map<string, Rec<any>>()
  for (const e of [...entries].sort((a, b) => a.data.seq - b.data.seq)) m.set(e.data.subjectRef, e)
  return [...m.values()]
}

function privacyEmail(orgId: string) {
  const c = store.list<any>('contact', orgId).find((x) => x.data.kind === 'privacy_contact' || x.data.kind === 'dpo')
  return c?.data.email || 'the privacy team'
}

function receiptOf(org: Rec<any>, e: Rec<any>) {
  const d = e.data
  return {
    receiptId: d.receiptId,
    organisation: org.data.legalName || org.data.name,
    subject: d.subjectRef,
    recordedAt: d.at,
    channel: d.channel,
    action: d.action,
    choices: Object.entries(d.purposes || {}).map(([purpose, granted]) => ({ purpose, granted: !!granted })),
    gpcSignal: !!d.gpc,
    noticeVersion: d.noticeVersion || null,
    ledgerSeq: d.seq,
    hash: d.hash,
    prevHash: d.prevHash,
    howToWithdraw: `Use the cookie button on ${org.data.website || 'the website'}, the privacy settings in the app, or write to ${privacyEmail(org.id)}. Withdrawing is as easy as giving consent.`,
  }
}

// ------------------------------------------------------------------ webhooks
function fireWebhooks(orgId: string, event: string, entry: Rec<any>, at = new Date().toISOString()) {
  const hooks = store.list<any>(T.webhook, orgId, (d: any) => d.active && (d.events || []).includes(event))
  let n = 0
  for (const h of hooks) {
    const payload = canonicalJson({ event, orgId, entry: { seq: entry.data.seq, subjectRef: entry.data.subjectRef, purposes: entry.data.purposes, action: entry.data.action, channel: entry.data.channel, at: entry.data.at, hash: entry.data.hash } })
    const signature = 'sha256=' + createHmac('sha256', h.data.secret || 'whsec_demo').update(payload).digest('hex')
    const ms = 70 + (parseInt(entry.data.hash.slice(0, 2), 16) % 180)
    const delivery = { id: `dl_${entry.data.seq}_${n}_${Date.now().toString(36)}`, event, seq: entry.data.seq, subjectRef: entry.data.subjectRef, at, status: 200, ms, signature }
    store.update(h.id, { recent: [delivery, ...(h.data.recent || [])].slice(0, 8), deliveries: (h.data.deliveries || 0) + 1, lastDeliveryAt: at, lastStatus: 200 }, { silent: true })
    n++
  }
  return n
}

// ------------------------------------------------------------------ purposes
function consentActivities(orgId: string): Rec<any>[] {
  return store.list<any>('activity', orgId, (d: any) => d.lawfulBasisGdpr === 'consent' || d.lawfulBasisDpdp === 'consent').sort((a, b) => String(a.data.ref).localeCompare(String(b.data.ref)))
}

// Demo-quality wording for the seeded activities that still need a purpose (the mock AI uses these).
const PURPOSE_TEXT: Record<string, { key: string; label: string; description: string; toggleText: string }> = {
  'NV-04': { key: 'employer_wellbeing', label: 'Employer wellbeing programme', description: 'If your employer offers Nirvaya, we confirm with them that you are eligible and include your data in the wellbeing dashboard they see — only in groups of 50 people or more, never on its own. Your employer never sees your cycle logs or health details.', toggleText: "Yes, include me in my employer's anonymous wellbeing dashboard" },
  'NV-06': { key: 'clinic_sharing', label: 'Share cycle reports with my clinic', description: 'When you choose, we send a cycle report to the partner fertility clinic you pick. The link works for 7 days and only shows what is in the report. You choose each time.', toggleText: 'Yes, let me share cycle reports with my clinic' },
  'PC-01': { key: 'kyc_checks', label: 'Identity and eligibility checks', description: 'Check your identity with video KYC and read the bank statements you share, so we can decide on your loan application. Kept for 5 years after the loan closes, as RBI rules require.', toggleText: 'Yes, check my identity and documents for this loan' },
  'PC-02': { key: 'credit_scoring', label: 'Credit score and bureau check', description: 'Ask a credit bureau for your report and score your application automatically. You can ask for a person to review any automated decision.', toggleText: 'Yes, check my credit report for this application' },
  'PC-03': { key: 'payment_reminders', label: 'Payment reminders', description: 'Remind you about upcoming and missed payments by app notification, SMS and phone call from our own team.', toggleText: 'Yes, send me payment reminders' },
}

function purposeDraft(ctx: Ctx, a: Rec<any>) {
  const d = a.data
  const cats = (d.dataCategories || []).map((k: string) => shortCat(ctx, k))
  const bases = [d.lawfulBasisGdpr === 'consent' ? 'GDPR Art. 6(1)(a)' : null, d.lawfulBasisDpdp === 'consent' ? 'DPDP s.6' : null].filter(Boolean)
  const known = PURPOSE_TEXT[d.ref]
  return {
    activityId: a.id,
    key: known?.key || slugKey(d.name) || `purpose_${a.id}`,
    label: known?.label || d.name,
    description: known?.description || `${d.purpose} We use ${listJoin(cats)}. Saying no does not affect the rest of the service, and you can change your mind at any time.`,
    toggleText: known?.toggleText || `I agree to: ${d.name}`,
    dataCategories: d.dataCategories || [],
    confidence: d.specialCategories ? 0.84 : 0.8,
    reason: `${d.ref} relies on consent (${bases.join(', ') || 'consent'}) and uses ${listJoin(cats)}. It needs its own yes/no, separate from the other purposes${d.specialCategories ? ', and explicit consent because it includes health data' : ''}.`,
  }
}

// ------------------------------------------------------------------ cookies
interface FoundCookie {
  name: string
  domain: string
  duration?: string
  provider?: string
}
function escRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
function catalogMatch(name: string, cat: any) {
  const list = (cat?.cookies || []) as any[]
  const exact = list.find((c) => c.name === name)
  if (exact) return exact
  return list.find((c) => c.name.includes('*') && new RegExp('^' + c.name.split('*').map(escRe).join('.*') + '$').test(name)) || null
}
function cookieData(f: FoundCookie, m: any, at: string, orgDomain: string) {
  return {
    name: f.name,
    domain: f.domain,
    provider: m?.provider || f.provider || 'Unknown',
    category: m?.category || 'unknown',
    purpose: m?.purpose || '',
    duration: m?.duration || f.duration || 'Unknown',
    firstSeen: at,
    lastSeen: at,
    source: 'scan',
    classifiedBy: m ? 'catalog' : null,
    status: m ? 'classified' : 'unknown',
    thirdParty: !!orgDomain && !f.domain.replace(/^\./, '').endsWith(orgDomain),
  }
}
function domainOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

function siteFor(org: Rec<any>) {
  const dom = domainOf(org.data.website || '') || `${org.data.slug}.demo`
  if (org.id === 'org_nirvaya') {
    return {
      pages: ['/', '/features', '/employers', '/clinics', '/privacy', '/blog/understanding-pcos'],
      cookies: [
        { name: 'secomp_consent', domain: dom },
        { name: '__cf_bm', domain: `.${dom}` },
        { name: 'csrftoken', domain: dom },
        { name: 'rzp_device_id', domain: '.razorpay.com' },
        { name: 'lang', domain: dom },
        { name: 'hh_chat_session', domain: 'widget.helphub.demo', duration: 'Session' },
        { name: '_ga', domain: `.${dom}` },
        { name: '_ga_NV2X81QZ', domain: `.${dom}` },
        { name: '_gid', domain: `.${dom}` },
        { name: '_hjSessionUser_3318472', domain: `.${dom}` },
        { name: '_hjSession_3318472', domain: `.${dom}` },
        { name: 'nv_exp_bucket', domain: dom, duration: '90 days' },
        { name: '_fbp', domain: `.${dom}` },
        { name: '_gcl_au', domain: `.${dom}` },
        { name: 'YSC', domain: '.youtube.com' },
      ] as FoundCookie[],
      newOnScan: [{ name: '_clck', domain: `.${dom}` }] as FoundCookie[],
      scripts: [
        { src: `https://${dom}/p/${org.data.slug}/consent.js`, provider: 'Secomp consent banner', category: 'necessary' },
        { src: 'https://www.googletagmanager.com/gtag/js?id=G-NV2X81QZ', provider: 'Google Analytics 4', category: 'analytics' },
        { src: 'https://static.hotjar.com/c/hotjar-3318472.js', provider: 'Hotjar', category: 'analytics' },
        { src: 'https://www.clarity.ms/tag/nv8k2', provider: 'Microsoft Clarity', category: 'analytics', isNew: true },
        { src: 'https://connect.facebook.net/en_US/fbevents.js', provider: 'Meta Pixel', category: 'marketing' },
        { src: 'https://widget.helphub.demo/chat.js', provider: 'HelpHub support chat', category: 'functional' },
        { src: `https://${dom}/assets/experiments.js`, provider: 'Nirvaya experiments (first party)', category: null },
      ],
      iframes: [{ src: 'https://www.youtube-nocookie.com/embed/nirvaya-cycle-tour', provider: 'YouTube (privacy-enhanced mode)' }],
    }
  }
  if (org.id === 'org_kaveri') {
    return {
      pages: ['/', '/find-a-doctor', '/book-appointment', '/international-patients', '/privacy'],
      cookies: [
        { name: 'JSESSIONID', domain: dom },
        { name: 'secomp_consent', domain: dom },
        { name: 'lang', domain: dom },
        { name: '_ga', domain: `.${dom}` },
        { name: '_gid', domain: `.${dom}` },
        { name: 'kv_appt_flow', domain: dom, duration: '1 day' },
      ] as FoundCookie[],
      newOnScan: [{ name: '_fbp', domain: `.${dom}` }] as FoundCookie[],
      scripts: [
        { src: `https://${dom}/p/${org.data.slug}/consent.js`, provider: 'Secomp consent banner', category: 'necessary' },
        { src: 'https://www.googletagmanager.com/gtag/js?id=G-KV55Q1', provider: 'Google Analytics 4', category: 'analytics' },
        { src: 'https://connect.facebook.net/en_US/fbevents.js', provider: 'Meta Pixel', category: 'marketing', isNew: true },
      ],
      iframes: [{ src: 'https://maps.google.com/maps?q=kaveri+lifeline', provider: 'Google Maps' }],
    }
  }
  return {
    pages: ['/', '/personal-loans', '/apply', '/privacy'],
    cookies: [
      { name: '__cf_bm', domain: `.${dom}` },
      { name: 'csrftoken', domain: dom },
      { name: '_ga', domain: `.${dom}` },
      { name: '_gcl_au', domain: `.${dom}` },
      { name: 'mp_9a3f_mixpanel', domain: `.${dom}` },
      { name: `${org.data.slug.slice(0, 2)}_lead_src`, domain: dom, duration: '30 days' },
    ] as FoundCookie[],
    newOnScan: [] as FoundCookie[],
    scripts: [
      { src: 'https://www.googletagmanager.com/gtag/js', provider: 'Google Analytics 4 / Google Ads', category: 'analytics' },
      { src: 'https://cdn.mxpnl.com/libs/mixpanel-2-latest.min.js', provider: 'Mixpanel', category: 'analytics' },
    ],
    iframes: [] as any[],
  }
}

function guessCookie(c: any, org: Rec<any>) {
  const n = String(c.name).toLowerCase()
  const dom = String(c.domain || '')
  if (/chat|support|helphub|intercom|zendesk|hh_/.test(n) || /helphub|chat/.test(dom)) {
    return { name: c.name, category: 'functional', provider: dom.includes('helphub') ? 'HelpHub (support chat)' : 'Support chat provider', purpose: 'Keeps the support chat conversation open while the visitor moves between pages.', confidence: 0.78, reason: `The name contains "chat_session" and it is set by ${dom || 'the chat widget'}${dom.includes('helphub') ? ', the support desk already on the vendor list (HelpHub Ltd)' : ''}. Chat continuity is a preference feature, not strictly necessary.` }
  }
  if (/exp|ab_|bucket|variant|optimi/.test(n)) {
    return { name: c.name, category: 'analytics', provider: `${org.data.name} (first party) — A/B testing`, purpose: 'Puts the visitor in an experiment group so the team can compare two versions of a page.', confidence: 0.71, reason: '"exp_bucket" is a common name for A/B test assignment. A/B tests measure how visitors behave, so treat it as analytics (needs consent) rather than strictly necessary.' }
  }
  if (/lead|src|utm|campaign|ref/.test(n)) {
    return { name: c.name, category: 'marketing', provider: `${org.data.name} (first party) — campaign tracking`, purpose: 'Remembers which ad or campaign brought the visitor to the site.', confidence: 0.66, reason: 'The name suggests lead-source or campaign attribution, which is a marketing purpose.' }
  }
  if (/appt|flow|cart|checkout|step/.test(n)) {
    return { name: c.name, category: 'necessary', provider: `${org.data.name} (first party)`, purpose: 'Keeps the visitor’s place in a booking or checkout form they started.', confidence: 0.69, reason: 'It looks like it stores progress through a form the visitor asked to use, which counts as strictly necessary.' }
  }
  return { name: c.name, category: 'analytics', provider: 'Unknown', purpose: 'Purpose unclear — check with the web team.', confidence: 0.45, reason: 'Nothing in the name or domain gives the purpose away, so the safe choice is a category that stays blocked until consent.' }
}

function cookieNoticeMd(org: Rec<any>, cookies: Rec<any>[], version: number) {
  const labels: Record<string, string> = { necessary: 'Strictly necessary cookies', functional: 'Preference and support cookies', analytics: 'Analytics cookies', marketing: 'Marketing cookies' }
  const help: Record<string, string> = {
    necessary: 'These keep the site secure and working and remember your cookie choices. They cannot be switched off.',
    functional: 'These remember your settings and keep the support chat going. They are only used if you agree.',
    analytics: 'These help us count visits and see which pages people use. They are only used if you agree.',
    marketing: 'These measure our ads and may be used to show you offers on other websites. They are only used if you agree.',
  }
  let md = `# Cookie notice\n\n_Version ${version} · last updated ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}_\n\n${org.data.legalName || org.data.name} uses cookies and similar technologies on ${org.data.website || 'its website'}. This notice lists every cookie we found when we last scanned the site, what it does and how long it stays.\n\n## Your choices\n\nOnly strictly necessary cookies are used until you choose. Use the cookie button at the bottom of any page to change your mind — saying no is as easy as saying yes. If your browser sends a Global Privacy Control signal, we treat it as a "no" to marketing cookies.\n`
  for (const cat of COOKIE_CATEGORIES) {
    const rows = cookies.filter((c) => c.data.category === cat)
    if (!rows.length) continue
    md += `\n## ${labels[cat]}\n\n${help[cat]}\n\n| Cookie | Set by | What it does | How long |\n| --- | --- | --- | --- |\n`
    for (const c of rows) md += `| \`${c.data.name}\` | ${c.data.provider} | ${c.data.purpose || '—'} | ${c.data.duration} |\n`
  }
  const unknown = cookies.filter((c) => c.data.category === 'unknown')
  if (unknown.length) md += `\n## Being reviewed\n\nWe are still checking ${unknown.length} cookie${unknown.length === 1 ? '' : 's'} (${unknown.map((c) => `\`${c.data.name}\``).join(', ')}). Until then they are treated as optional and stay off unless you agree.\n`
  md += `\n## Contact\n\nQuestions about cookies? Write to ${privacyEmail(org.id)}.\n`
  return md
}

// ------------------------------------------------------------------ Consent Manager artefacts
function validateArtefact(a: any, org: Rec<any>, approvedKeys: string[]) {
  const errors: string[] = []
  const warnings: string[] = []
  if (!a || typeof a !== 'object' || Array.isArray(a)) return { errors: ['The artefact must be a JSON object.'], warnings }
  if (!a.artefact_id || typeof a.artefact_id !== 'string') errors.push('artefact_id is missing.')
  if (!a.data_principal?.ref) errors.push('data_principal.ref is missing — the Consent Manager must identify the person (a pseudonymous reference is enough).')
  const fid = a.data_fiduciary?.id
  if (!fid) errors.push('data_fiduciary.id is missing.')
  else if (fid !== org.data.slug && fid !== org.id) errors.push(`This artefact is for fiduciary "${fid}", not ${org.data.name} ("${org.data.slug}").`)
  if (!Array.isArray(a.purposes) || !a.purposes.length) errors.push('purposes must list at least one purpose.')
  else
    for (const p of a.purposes) {
      if (!p?.id) errors.push('Every purpose needs an id.')
      else if (!approvedKeys.includes(p.id)) errors.push(`Purpose "${p.id}" is not an approved purpose in ${org.data.name}'s register (${approvedKeys.join(', ') || 'none yet'}).`)
    }
  if (!Array.isArray(a.data_items) || !a.data_items.length) errors.push('data_items must list the personal data the consent covers.')
  if (!a.notice?.version) errors.push('notice.version is missing — every consent must say which notice the person saw.')
  const from = Date.parse(a.validity?.from)
  const until = Date.parse(a.validity?.until)
  if (!Number.isFinite(from) || !Number.isFinite(until)) errors.push('validity.from and validity.until must be dates.')
  else if (until <= from) errors.push('validity.until must be after validity.from.')
  else if (a.event !== 'consent_withdrawn' && until < Date.now()) errors.push('This consent has already expired (validity.until is in the past).')
  if (!['consent_given', 'consent_withdrawn', 'consent_updated'].includes(a.event)) errors.push('event must be consent_given, consent_updated or consent_withdrawn.')
  if (!a.signature?.value) errors.push('signature is missing.')
  else warnings.push('Signature not verified: no Consent Manager is registered yet, so there is no public key to check it against.')
  if (a.artefact_id && store.find(T.artefact, org.id, (d: any) => d.artefactId === a.artefact_id && d.status === 'recorded')) errors.push(`Artefact ${a.artefact_id} was already received.`)
  return { errors, warnings }
}

// ------------------------------------------------------------------ seed helpers
const UAS = [
  'Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Mobile Safari/537.36',
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_6) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
  'Mozilla/5.0 (X11; Linux x86_64; rv:131.0) Gecko/20100101 Firefox/131.0',
]

function seedCookies(ctx: Ctx, org: Rec<any>, firstAt: string, lastAt: string, withNew = false) {
  const site = siteFor(org)
  const dom = domainOf(org.data.website || '')
  const found = withNew ? [...site.cookies, ...site.newOnScan] : site.cookies
  for (const f of found) {
    const m = catalogMatch(f.name, ctx.catalog)
    const d = cookieData(f, m, firstAt, dom)
    store.create(T.cookie, org.id, { ...d, lastSeen: lastAt }, { at: firstAt })
  }
  return found
}

function scanFindings(org: Rec<any>, mode: string, unknownNames: string[], site: ReturnType<typeof siteFor>) {
  const findings: Array<{ severity: 'high' | 'medium' | 'info'; text: string }> = []
  const trackers = site.scripts.filter((s: any) => s.category === 'analytics' || s.category === 'marketing')
  if (mode !== 'strict' && trackers.length)
    findings.push({ severity: 'high', text: `${trackers.length} tracking scripts load before the visitor chooses (${trackers.map((s: any) => s.provider).join(', ')}). Switch the banner to strict mode to hold them back until consent.` })
  if (unknownNames.length) findings.push({ severity: 'medium', text: `${unknownNames.length} cookie${unknownNames.length === 1 ? ' is' : 's are'} not in the cookie library (${unknownNames.join(', ')}). Give ${unknownNames.length === 1 ? 'it' : 'them'} a category — strict mode blocks anything unsorted.` })
  const unsortedScripts = site.scripts.filter((s: any) => !s.category)
  if (unsortedScripts.length) findings.push({ severity: 'medium', text: `${unsortedScripts.map((s: any) => s.provider).join(', ')} has no category yet. Tag it in the page with data-category so the banner can control it.` })
  for (const f of site.iframes) findings.push({ severity: 'info', text: `${f.provider} is embedded. It sets no cookies until the visitor presses play.` })
  if (org.id === 'org_nirvaya') findings.push({ severity: 'info', text: 'Razorpay sets rzp_device_id only on the subscription checkout page (fraud prevention, strictly necessary).' })
  return findings
}

function countByCategory(cookies: Rec<any>[]) {
  const out: Record<string, number> = { necessary: 0, functional: 0, analytics: 0, marketing: 0, unknown: 0 }
  for (const c of cookies) out[c.data.category] = (out[c.data.category] || 0) + 1
  return out
}

function seedNirvaya(ctx: Ctx) {
  const org = ctx.org!
  const O = org.id
  const ananya = 'Ananya Iyer'
  const pooja = store.get<any>('per_pooja')?.data?.name || 'Pooja (Support)'

  // Purposes (4 approved). NV-04 and NV-06 are left for "Propose purposes with AI".
  const purposes = [
    { activityId: 'act_nv01', key: 'cycle_tracking', label: 'Cycle tracking and predictions', description: 'Store your period, symptom, mood and fertility logs so the app can predict your next period and fertile window. This is health data, so we only use it with your clear yes.', toggleText: 'Yes, store my cycle logs and give me predictions', channels: ['app'], dataCategories: ['reproductive_health', 'health', 'device'], version: 2, approvedAt: ago(61) },
    { activityId: 'act_nv02', key: 'product_analytics', label: 'Product analytics', description: 'Count which screens and features you use so the product team can improve the app and the website. Never includes your cycle or symptom logs.', toggleText: 'Yes, help improve Nirvaya with usage statistics', channels: ['app', 'web'], dataCategories: ['device', 'behavioural'], version: 1, approvedAt: ago(48) },
    { activityId: 'act_nv03', key: 'insights_research', label: 'Nirvaya Insights and research', description: 'Look for cycle patterns that may suggest PCOS so you can talk to a doctor, and let Pune University Hospital use pseudonymised data to improve the model.', toggleText: 'Yes, check my cycles for PCOS patterns', channels: ['app'], dataCategories: ['reproductive_health', 'health'], version: 1, approvedAt: ago(40) },
    { activityId: 'act_nv05', key: 'newsletter', label: 'Monthly wellbeing newsletter', description: 'Email you a monthly wellbeing newsletter and product news. Every email has a one-click unsubscribe link.', toggleText: 'Yes, send me the monthly newsletter', channels: ['web', 'app'], dataCategories: ['identity', 'contact'], version: 1, approvedAt: ago(55) },
  ]
  for (const p of purposes)
    store.create(T.purpose, O, { ...p, legalBasis: 'consent', required: 'optional', status: 'approved', origin: 'human', approvedBy: ananya }, { id: `cp_nv_${p.key}`, at: ago(70) })

  // Banner — permissive for 34 days, so the "time to go strict" work item shows.
  const b = defaultBanner(org, ago(52), ananya)
  store.create(
    T.banner,
    O,
    {
      ...b,
      mode: 'permissive',
      modeSince: ago(34, 3),
      version: 4,
      position: 'bottom-left',
      title: 'Your privacy, your choice',
      body: 'Nirvaya uses cookies to keep this site working. With your permission we would also like to use analytics cookies to see which pages help people most, and marketing cookies to measure our ads. Nothing optional runs until you say yes.',
      accent: '#db2777',
      allowedOrigins: [org.data.website || 'https://nirvaya.demo'],
      history: [
        { version: 1, at: ago(52), by: ananya, text: 'Banner created in listen mode' },
        { version: 2, at: ago(41), by: 'Anil Kumar', text: 'Texts reviewed; "Reject all" moved to the first layer, same style as "Accept all"' },
        { version: 2, at: ago(34, 3), by: ananya, text: 'Mode changed: listen → permissive' },
        { version: 3, at: ago(20), by: 'Tanvi', text: 'Marketing description shortened' },
        { version: 4, at: ago(12), by: ananya, text: 'Brand colour and position (bottom-left box) updated' },
      ],
    },
    { id: 'cb_nv', at: ago(52) },
  )

  // Cookie inventory (15, two unknown) from two earlier scans.
  const site = siteFor(org)
  const found = seedCookies(ctx, org, ago(45, 2), ago(6, 4))
  const inv = store.list<any>(T.cookie, O)
  const unknownNames = inv.filter((c) => c.data.category === 'unknown').map((c) => c.data.name)
  store.create(T.scan, O, { url: org.data.website, scannedAt: ago(45, 2), pages: site.pages.slice(0, 4), cookies: 13, newCookies: found.slice(0, 13).map((f) => f.name), scripts: site.scripts.filter((s: any) => !s.isNew), iframes: site.iframes, byCategory: countByCategory(inv), unknown: unknownNames.length, findings: scanFindings(org, 'listen', unknownNames, site), by: ananya }, { at: ago(45, 2) })
  store.create(T.scan, O, { url: org.data.website, scannedAt: ago(6, 4), pages: site.pages, cookies: found.length, newCookies: ['nv_exp_bucket', 'hh_chat_session'], scripts: site.scripts.filter((s: any) => !s.isNew), iframes: site.iframes, byCategory: countByCategory(inv), unknown: unknownNames.length, findings: scanFindings(org, 'permissive', unknownNames, { ...site, scripts: site.scripts.filter((s: any) => !s.isNew) }), by: 'Rhea Dsouza' }, { at: ago(6, 4) })

  // Webhooks (deliveries are filled in as the ledger is seeded).
  const hooks = [
    { name: 'Postwave email platform', url: 'https://hooks.postwave.demo/v1/nirvaya/consent', events: ['consent.withdrawn'], active: true, description: 'Stops the newsletter as soon as someone withdraws.', systemId: 'sys_newsletter' },
    { name: 'Amplio Analytics opt-out', url: 'https://api.amplio.demo/v2/privacy/opt-out', events: ['consent.withdrawn'], active: true, description: 'Switches analytics off for the person in the Amplio SDK.', systemId: 'sys_analytics' },
    { name: 'Cycle app backend (consent mirror)', url: 'https://api.nirvaya.demo/internal/consent-sync', events: ['consent.recorded', 'consent.withdrawn'], active: true, description: 'Keeps the app’s own copy of each person’s choices up to date.', systemId: 'sys_cycle_backend' },
    { name: 'HelpHub support desk', url: 'https://hooks.helphub.demo/nirvaya/consent', events: ['consent.withdrawn'], active: false, description: 'Paused — HelpHub does not rely on consent yet.', systemId: 'sys_support' },
  ]
  hooks.forEach((h, i) => store.create(T.webhook, O, { ...h, secret: `whsec_${sha256(h.url).slice(0, 24)}`, recent: [], deliveries: 0, lastDeliveryAt: null, lastStatus: null, createdBy: ananya }, { id: `cw_nv_${i + 1}`, at: ago(30 - i) }))

  // Ledger: 40 hash-chained entries over the last 30 days.
  const rnd = mulberry32(20261021)
  const notice = noticeRef(O)
  const countries = ['IN', 'IN', 'IN', 'IN', 'IN', 'IN', 'DE', 'IE', 'FR', 'NL', 'IN', 'GB']
  type Spec = { t: number; entry: any }
  const specs: Spec[] = []
  const vid = () => 'v-' + Math.floor(rnd() * 36 ** 6).toString(36).padStart(6, '0') + Math.floor(rnd() * 1296).toString(36)
  const webKinds = ['accept', 'accept', 'reject', 'custom', 'accept', 'gpc', 'accept', 'reject', 'custom', 'accept', 'accept', 'gpc', 'custom', 'accept', 'reject', 'accept', 'gpc', 'accept', 'custom', 'accept', 'reject', 'accept', 'gpc', 'accept', 'custom']
  const withdrawFrom: Array<{ t: number; vid: string; country: string; ua: string; prev: any }> = []
  webKinds.forEach((k, i) => {
    const t = 29.5 - i * 1.13 - rnd() * 0.6
    const v = vid()
    const ua = UAS[Math.floor(rnd() * UAS.length)]
    const country = countries[Math.floor(rnd() * countries.length)]
    const gpc = k === 'gpc'
    const purposes: any = { necessary: true, functional: k === 'accept' || k === 'custom' || (gpc && rnd() < 0.5), analytics: k === 'accept' || (k === 'custom' && rnd() < 0.7) || (gpc && rnd() < 0.4), marketing: k === 'accept' }
    const action = k === 'reject' ? 'reject' : 'grant'
    specs.push({ t, entry: { subjectRef: `visitor:${v}`, visitorId: v, purposes, action, channel: 'web', gpc, ...notice, bannerVersion: t > 20 ? 2 : t > 12 ? 3 : 4, bannerMode: 'permissive', userAgentHash: sha256(ua).slice(0, 16), country, source: 'Website banner', pageUrl: `${org.data.website}/` } })
    if ((i === 1 || i === 6 || i === 13) && t > 3) withdrawFrom.push({ t, vid: v, country, ua, prev: purposes })
  })
  for (const w of withdrawFrom) {
    const t = Math.max(0.15, w.t - 2 - rnd() * 4)
    const purposes = { ...w.prev, marketing: false, analytics: w === withdrawFrom[0] ? false : w.prev.analytics }
    specs.push({ t, entry: { subjectRef: `visitor:${w.vid}`, visitorId: w.vid, purposes, action: 'withdraw', channel: 'web', gpc: false, ...notice, bannerVersion: t > 12 ? 3 : 4, bannerMode: 'permissive', userAgentHash: sha256(w.ua).slice(0, 16), country: w.country, source: 'Website preference centre', pageUrl: `${org.data.website}/privacy` } })
  }
  // App consents (channel app), one research withdrawal.
  const appUsers = [48213, 48377, 48902, 49114, 49260, 49501, 49733, 50121]
  appUsers.forEach((u, i) => {
    const t = 27.2 - i * 3.2 - rnd()
    const purposes = { cycle_tracking: true, product_analytics: rnd() < 0.62, insights_research: i % 3 !== 2, newsletter: i % 3 === 0 }
    specs.push({ t, entry: { subjectRef: `user:NV-${u}`, visitorId: null, purposes, action: 'grant', channel: 'app', gpc: false, ...notice, bannerVersion: null, userAgentHash: sha256(UAS[i % 2]).slice(0, 16), country: 'IN', source: i % 2 ? 'Nirvaya Cycle for iOS 4.12' : 'Nirvaya Cycle for Android 4.12' } })
  })
  specs.push({ t: 4.4, entry: { subjectRef: 'user:NV-48213', visitorId: null, purposes: { cycle_tracking: true, product_analytics: false, insights_research: false, newsletter: false }, action: 'withdraw', channel: 'app', gpc: false, ...notice, bannerVersion: null, userAgentHash: sha256(UAS[0]).slice(0, 16), country: 'IN', source: 'Nirvaya Cycle for Android 4.12 — Settings › Privacy' } })
  // Assisted withdrawal through support, and two newsletter sign-ups via the API.
  specs.push({ t: 2.3, entry: { subjectRef: 'user:NV-50121', visitorId: null, purposes: { cycle_tracking: true, product_analytics: false, insights_research: true, newsletter: false }, action: 'withdraw', channel: 'assisted', gpc: false, ...notice, bannerVersion: null, userAgentHash: null, country: 'IN', source: `Support ticket HH-20931 — recorded by ${pooja}` } })
  specs.push({ t: 16.6, entry: { subjectRef: 'subscriber:3f9a2c1d', visitorId: null, purposes: { newsletter: true }, action: 'grant', channel: 'api', gpc: false, ...notice, bannerVersion: null, userAgentHash: null, country: 'IN', source: 'Website newsletter form (API)' } })
  specs.push({ t: 8.1, entry: { subjectRef: 'subscriber:b71e04aa', visitorId: null, purposes: { newsletter: true }, action: 'grant', channel: 'api', gpc: false, ...notice, bannerVersion: null, userAgentHash: null, country: 'IN', source: 'Website newsletter form (API)' } })

  specs.sort((a, b) => b.t - a.t)
  for (const s of specs) {
    const at = iso(Date.now() - s.t * DAY)
    const e = appendLedger(org, s.entry, at)
    fireWebhooks(O, s.entry.action === 'withdraw' ? 'consent.withdrawn' : 'consent.recorded', e, at)
  }
  const v = verifyChain(O)
  store.create(T.check, O, { ...v, at: ago(2, 5), by: ananya }, { at: ago(2, 5) })
}

function seedKaveri(ctx: Ctx) {
  const org = ctx.org!
  const O = org.id
  const who = 'Dr. Lakshmi Rao'
  store.create(T.purpose, O, { activityId: 'act_kv04', key: 'trial_participation', label: 'Clinical trial participation', description: 'Use your health and genetic data for the oncology trial you joined, and send pseudonymised trial data to the sponsor, Helixa Pharma GmbH. You can leave the trial at any time.', toggleText: 'Yes, I agree to take part in the trial', channels: ['assisted'], dataCategories: ['health', 'genetic', 'identity'], legalBasis: 'consent', required: 'optional', status: 'approved', version: 1, origin: 'human', approvedBy: who, approvedAt: ago(33) }, { id: 'cp_kv_trial', at: ago(34) })
  store.create(T.banner, O, { ...defaultBanner(org, ago(6), who), accent: org.data.brandColor || '#0d9488' }, { id: 'cb_kv', at: ago(6) })
  const site = siteFor(org)
  seedCookies(ctx, org, ago(6, 1), ago(6, 1))
  const inv = store.list<any>(T.cookie, O)
  const unknownNames = inv.filter((c) => c.data.category === 'unknown').map((c) => c.data.name)
  store.create(T.scan, O, { url: org.data.website, scannedAt: ago(6, 1), pages: site.pages, cookies: inv.length, newCookies: inv.map((c) => c.data.name), scripts: site.scripts.filter((s: any) => !s.isNew), iframes: site.iframes, byCategory: countByCategory(inv), unknown: unknownNames.length, findings: scanFindings(org, 'listen', unknownNames, site), by: who }, { at: ago(6, 1) })
  const notice = noticeRef(O)
  const patients = ['KV-P-118204', 'KV-P-118391', 'KV-P-119022', 'KV-P-119310', 'KV-P-120077', 'KV-P-120415', 'KV-P-121009']
  const rows: Array<{ t: number; entry: any }> = patients.map((p, i) => ({ t: 30 - i * 3.7, entry: { subjectRef: `patient:${p}`, visitorId: null, purposes: { trial_participation: true }, action: 'grant', channel: 'assisted', gpc: false, ...notice, bannerVersion: null, userAgentHash: null, country: 'IN', source: 'Clinical Trials Unit — signed form scanned by the research nurse' } }))
  rows.push({ t: 3.2, entry: { subjectRef: `patient:${patients[1]}`, visitorId: null, purposes: { trial_participation: false }, action: 'withdraw', channel: 'assisted', gpc: false, ...notice, bannerVersion: null, userAgentHash: null, country: 'IN', source: 'Participant left the trial — recorded by the research nurse' } })
  rows.sort((a, b) => b.t - a.t)
  for (const r of rows) appendLedger(org, r.entry, iso(Date.now() - r.t * DAY))
  store.create(T.check, O, { ...verifyChain(O), at: ago(5), by: who }, { at: ago(5) })
}

// ------------------------------------------------------------------ module
export default defineServerModule({
  id: 'consent',

  rawRoutes: {
    '/p/:orgSlug/consent.js': (req, params) => {
      const headers = { 'content-type': 'application/javascript; charset=utf-8', 'cache-control': 'no-store', 'access-control-allow-origin': '*' }
      const url = new URL(req.url)
      if (url.searchParams.get('lib')) return new Response(`/* Secomp consent banner — library build used by the designer preview */\nwindow.__secompConsentClient = ${CLIENT_JS};\n`, { headers })
      const org = store.find<any>('org', null, (d: any) => d.slug === params.orgSlug)
      if (!org) return new Response('/* Secomp consent banner: unknown organisation */', { status: 404, headers })
      const b = getBanner(org.id)?.data || defaultBanner(org, new Date().toISOString(), 'Secomp')
      const cfg = bannerConfig(org, b, url.origin)
      const label = String(org.data.name).replace(/\*\//g, '')
      return new Response(`/*! Secomp consent banner for ${label} · banner v${cfg.version} · ${cfg.mode} mode */\n(${CLIENT_JS})(${safeJson(cfg)});\n`, { headers })
    },
  },

  publicActions: {
    // POST /api/public/:orgSlug/actions/consent/record — called by consent.js on the client's website.
    record(ctx, body) {
      const org = ctx.org!
      const banner = getBanner(org.id)?.data || defaultBanner(org, new Date().toISOString(), 'Secomp')
      const cats = (banner.categories || []).filter((c: any) => c.enabled !== false)
      const raw = body?.purposes || {}
      const purposes: Record<string, boolean> = {}
      for (const c of cats) purposes[c.key] = c.required ? true : raw[c.key] === true
      const gpc = body?.gpc === true
      if (gpc && banner.honourGpc !== false && 'marketing' in purposes) purposes.marketing = false
      const visitorId = String(body?.visitorId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || `v-anon${Date.now().toString(36)}`
      const subjectRef = `visitor:${visitorId}`
      const prev = latestFor(org.id, subjectRef)
      const optional = cats.filter((c: any) => !c.required).map((c: any) => c.key)
      let action = 'grant'
      if (prev) action = Object.keys(prev.data.purposes || {}).some((k) => prev.data.purposes[k] && purposes[k] === false) ? 'withdraw' : 'update'
      else if (optional.length && optional.every((k: string) => !purposes[k])) action = 'reject'
      const ua = String(body?.userAgent || '')
      const e = appendLedger(org, {
        subjectRef,
        visitorId,
        purposes,
        action,
        channel: 'web',
        gpc,
        ...noticeRef(org.id),
        bannerVersion: banner.version,
        bannerMode: banner.mode,
        userAgentHash: ua ? sha256(ua).slice(0, 16) : null,
        country: null,
        source: 'Website banner',
        pageUrl: String(body?.pageUrl || '').slice(0, 300),
      })
      fireWebhooks(org.id, action === 'withdraw' ? 'consent.withdrawn' : 'consent.recorded', e)
      return { ok: true, receipt: receiptOf(org, e) }
    },
  },

  actions: {
    // ---------------- purposes
    async proposePurposes(ctx) {
      const O = orgIdOf(ctx)
      const purposes = store.list<any>(T.purpose, O)
      const acts = consentActivities(O).filter((a) => !purposes.some((p) => p.data.activityId === a.id && ['approved', 'proposed'].includes(p.data.status)))
      if (!acts.length) return { created: 0, message: 'Every consent-based activity already has a purpose.' }
      const drafts = await ctx.ai.json<any[]>({
        task: 'consent.proposePurposes',
        prompt: `Each processing activity below relies on consent. For each, propose one consent purpose people can say yes or no to. Return a JSON array of {activityId, key, label, description, toggleText, dataCategories, confidence, reason}. Plain, specific wording; nothing pre-ticked.\n\n${JSON.stringify(acts.map((a) => ({ activityId: a.id, ref: a.data.ref, name: a.data.name, purpose: a.data.purpose, dataCategories: a.data.dataCategories })))}`,
        fallback: () => acts.map((a) => purposeDraft(ctx, a)),
      })
      const created: Rec<any>[] = []
      for (const a of acts) {
        const dr = (Array.isArray(drafts) ? drafts : []).find((x: any) => x?.activityId === a.id) || purposeDraft(ctx, a)
        const old = purposes.find((p) => p.data.activityId === a.id && p.data.status === 'dismissed')
        if (old) store.remove(old.id, { silent: true } as any)
        created.push(store.create(T.purpose, O, { ...purposeDraft(ctx, a), ...dr, activityId: a.id, legalBasis: 'consent', required: 'optional', channels: ['app'], status: 'proposed', version: 1, origin: 'ai' }))
      }
      return { created: created.length, items: created }
    },
    acceptPurpose(ctx, body) {
      const p = store.get<any>(body?.id)
      if (!p || p.orgId !== orgIdOf(ctx) || p.type !== T.purpose) throw new ApiError(404, 'Purpose not found')
      const patch: any = {}
      for (const k of ['label', 'description', 'toggleText']) if (typeof body[k] === 'string' && body[k].trim()) patch[k] = body[k].trim()
      if (store.find(T.purpose, p.orgId, (d: any) => d.key === p.data.key && d.status === 'approved')) patch.key = `${p.data.key}_${p.id.slice(-4)}`
      return store.update(p.id, { ...patch, status: 'approved', approvedBy: ctx.actor, approvedAt: new Date().toISOString() })
    },
    dismissPurpose(ctx, body) {
      const p = store.get<any>(body?.id)
      if (!p || p.orgId !== orgIdOf(ctx)) throw new ApiError(404, 'Purpose not found')
      return store.update(p.id, { status: 'dismissed' })
    },
    updatePurpose(ctx, body) {
      const p = store.get<any>(body?.id)
      if (!p || p.orgId !== orgIdOf(ctx)) throw new ApiError(404, 'Purpose not found')
      const patch: any = {}
      for (const k of ['label', 'description', 'toggleText']) if (typeof body[k] === 'string') patch[k] = body[k].trim()
      if (patch.label === '') throw new ApiError(400, 'A purpose needs a name')
      const changed = Object.keys(patch).some((k) => patch[k] !== p.data[k])
      if (!changed) return p
      const version = p.data.status === 'approved' ? (p.data.version || 1) + 1 : p.data.version || 1
      return store.update(p.id, { ...patch, version })
    },
    retirePurpose(ctx, body) {
      const p = store.get<any>(body?.id)
      if (!p || p.orgId !== orgIdOf(ctx)) throw new ApiError(404, 'Purpose not found')
      return store.update(p.id, { status: 'retired', retiredBy: ctx.actor, retiredAt: new Date().toISOString() })
    },

    // ---------------- cookies
    async scan(ctx, body) {
      const O = orgIdOf(ctx)
      const org = ctx.org!
      const url = String(body?.url || org.data.website || '').trim() || `https://${org.data.slug}.demo`
      await sleep(900)
      const site = siteFor(org)
      const dom = domainOf(org.data.website || '')
      const now = new Date().toISOString()
      const existing = store.list<any>(T.cookie, O)
      const added: string[] = []
      for (const f of [...site.cookies, ...site.newOnScan]) {
        const hit = existing.find((c) => c.data.name === f.name)
        if (hit) {
          store.update(hit.id, { lastSeen: now }, { silent: true })
          continue
        }
        store.create(T.cookie, O, cookieData(f, catalogMatch(f.name, ctx.catalog), now, dom))
        added.push(f.name)
      }
      const inv = store.list<any>(T.cookie, O)
      const unknownNames = inv.filter((c) => c.data.category === 'unknown').map((c) => c.data.name)
      const mode = getBanner(O)?.data.mode || 'listen'
      const scan = store.create(T.scan, O, { url, scannedAt: now, pages: site.pages, cookies: site.cookies.length + site.newOnScan.length, newCookies: added, scripts: site.scripts, iframes: site.iframes, byCategory: countByCategory(inv), unknown: unknownNames.length, findings: scanFindings(org, mode, unknownNames, site), by: ctx.actor })
      return { scan, added }
    },
    async classifyCookies(ctx, body) {
      const O = orgIdOf(ctx)
      const ids: string[] | null = Array.isArray(body?.ids) && body.ids.length ? body.ids : null
      const unknown = store.list<any>(T.cookie, O, (d: any, r: any) => d.category === 'unknown' && (!ids || ids.includes(r.id)))
      if (!unknown.length) return { proposed: 0, message: 'Every cookie already has a category.' }
      const out = await ctx.ai.json<any[]>({
        task: 'consent.classifyCookies',
        prompt: `Classify these website cookies into necessary, functional, analytics or marketing. Return a JSON array of {name, category, provider, purpose, confidence, reason}.\n\n${JSON.stringify(unknown.map((c) => ({ name: c.data.name, domain: c.data.domain, duration: c.data.duration })))}`,
        fallback: () => unknown.map((c) => guessCookie(c.data, ctx.org!)),
      })
      for (const c of unknown) {
        const g = (Array.isArray(out) ? out : []).find((x: any) => x?.name === c.data.name) || guessCookie(c.data, ctx.org!)
        const category = COOKIE_CATEGORIES.includes(g.category) ? g.category : 'analytics'
        store.update(c.id, { status: 'proposed', aiProposal: { category, provider: g.provider, purpose: g.purpose, confidence: g.confidence ?? 0.6, reason: g.reason, at: new Date().toISOString() } })
      }
      return { proposed: unknown.length }
    },
    acceptCookie(ctx, body) {
      const c = store.get<any>(body?.id)
      if (!c || c.orgId !== orgIdOf(ctx) || c.type !== T.cookie) throw new ApiError(404, 'Cookie not found')
      const p = c.data.aiProposal
      if (!p) throw new ApiError(400, 'There is no AI suggestion for this cookie')
      const category = COOKIE_CATEGORIES.includes(body?.category) ? body.category : p.category
      return store.update(c.id, { category, provider: p.provider || c.data.provider, purpose: p.purpose || c.data.purpose, classifiedBy: category === p.category ? 'ai' : 'human', status: 'classified', aiProposal: { ...p, accepted: true }, classifiedAt: new Date().toISOString(), classifiedByName: ctx.actor })
    },
    dismissCookie(ctx, body) {
      const c = store.get<any>(body?.id)
      if (!c || c.orgId !== orgIdOf(ctx)) throw new ApiError(404, 'Cookie not found')
      return store.update(c.id, { status: 'unknown', aiProposal: null })
    },
    setCookieCategory(ctx, body) {
      const c = store.get<any>(body?.id)
      if (!c || c.orgId !== orgIdOf(ctx)) throw new ApiError(404, 'Cookie not found')
      if (!COOKIE_CATEGORIES.includes(body?.category)) throw new ApiError(400, 'Choose necessary, functional, analytics or marketing')
      return store.update(c.id, { category: body.category, classifiedBy: 'human', status: 'classified', aiProposal: c.data.aiProposal ? { ...c.data.aiProposal, accepted: false } : null, purpose: body.purpose ?? c.data.purpose, classifiedAt: new Date().toISOString(), classifiedByName: ctx.actor })
    },
    generateCookieNotice(ctx) {
      const O = orgIdOf(ctx)
      const cookies = store.list<any>(T.cookie, O).sort((a, b) => String(a.data.name).localeCompare(String(b.data.name)))
      if (!cookies.length) throw new ApiError(400, 'Scan the website first — the notice is built from the cookie inventory')
      const existing = store.find<any>('document', O, (d: any) => d.kind === 'cookie_notice')
      const version = existing ? (existing.data.version || 1) + (existing.data.status === 'published' ? 1 : 0) : 1
      const bodyMd = cookieNoticeMd(ctx.org!, cookies, version)
      const data = { kind: 'cookie_notice', key: 'cookie_notice', version, title: 'Cookie notice', language: 'en', audience: 'website_visitors', bodyMd, status: 'draft', requiresAttestation: false, contentHash: ctx.hash(bodyMd), source: 'Generated from the cookie inventory' }
      return existing ? store.update(existing.id, data) : store.create('document', O, { ...data, publishedAt: null })
    },
    publishCookieNotice(ctx, body) {
      const doc = store.get<any>(body?.id)
      if (!doc || doc.orgId !== orgIdOf(ctx) || doc.data.kind !== 'cookie_notice') throw new ApiError(404, 'Cookie notice not found')
      return store.update(doc.id, { status: 'published', publishedAt: new Date().toISOString(), publishedBy: ctx.actor, contentHash: ctx.hash(doc.data.bodyMd) })
    },

    // ---------------- banner
    saveBanner(ctx, body) {
      const b = ensureBanner(ctx)
      const patch: any = {}
      for (const k of ['title', 'body', 'acceptLabel', 'rejectLabel', 'manageLabel', 'saveLabel']) if (typeof body?.[k] === 'string') patch[k] = body[k].trim()
      for (const k of ['title', 'body', 'acceptLabel', 'rejectLabel']) if (k in patch && !patch[k]) throw new ApiError(400, `The banner needs ${k === 'rejectLabel' ? 'a "Reject all" button — saying no must be as easy as saying yes' : `a ${k.replace('Label', ' button label')}`}`)
      if (body?.position) {
        if (!POSITIONS.includes(body.position)) throw new ApiError(400, 'Unknown position')
        patch.position = body.position
      }
      for (const k of ['accent', 'background', 'text']) if (body?.[k]) {
        if (!/^#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/.test(body[k])) throw new ApiError(400, `${k} must be a hex colour like #4f46e5`)
        patch[k] = body[k]
      }
      if (typeof body?.honourGpc === 'boolean') patch.honourGpc = body.honourGpc
      if (Array.isArray(body?.categories)) {
        const cats = body.categories.filter((c: any) => COOKIE_CATEGORIES.includes(c?.key))
        if (!cats.some((c: any) => c.key === 'necessary')) throw new ApiError(400, 'Keep the "Strictly necessary" category')
        patch.categories = cats.map((c: any) => ({ key: c.key, label: String(c.label || c.key).trim(), description: String(c.description || '').trim(), required: c.key === 'necessary', enabled: c.key === 'necessary' ? true : c.enabled !== false }))
      }
      if (!Object.keys(patch).length) return b
      const version = (b.data.version || 1) + 1
      const WHAT: Record<string, string> = { title: 'title', body: 'text', acceptLabel: 'buttons', rejectLabel: 'buttons', manageLabel: 'buttons', saveLabel: 'buttons', position: 'position', accent: 'colours', background: 'colours', text: 'colours', honourGpc: 'GPC setting', categories: 'purposes' }
      const changed = Object.keys(patch).map((k) => WHAT[k] || k)
      const text = `Published v${version}: ${[...new Set(changed)].join(', ')} changed`
      return store.update(b.id, { ...patch, version, history: [...(b.data.history || []), { version, at: new Date().toISOString(), by: ctx.actor, text }].slice(-30) })
    },
    setMode(ctx, body) {
      const b = ensureBanner(ctx)
      const mode = body?.mode
      if (!MODES.includes(mode)) throw new ApiError(400, 'Mode must be listen, permissive or strict')
      if (mode === b.data.mode) return { banner: b, warning: null }
      const unknown = store.count(T.cookie, b.orgId, (d: any) => d.category === 'unknown')
      const rec = store.update(b.id, { mode, modeSince: new Date().toISOString(), history: [...(b.data.history || []), { version: b.data.version, at: new Date().toISOString(), by: ctx.actor, text: `Mode changed: ${b.data.mode} → ${mode}` }].slice(-30) })
      return { banner: rec, warning: mode === 'strict' && unknown ? `${unknown} cookie${unknown === 1 ? ' is' : 's are'} not categorised yet, so strict mode blocks ${unknown === 1 ? 'it' : 'them'} until someone sorts ${unknown === 1 ? 'it' : 'them'}.` : null }
    },
    async draftBannerText(ctx) {
      const O = orgIdOf(ctx)
      const org = ctx.org!
      const cookies = store.list<any>(T.cookie, O)
      const prov = (cat: string) => {
        const n: Record<string, number> = {}
        for (const c of cookies) if (c.data.category === cat && !/first party|your website|unknown/i.test(c.data.provider)) {
          const k = String(c.data.provider).replace(/ \(.*\)$/, '')
          n[k] = (n[k] || 0) + 1
        }
        return Object.entries(n).sort((a, b) => b[1] - a[1]).map(([k]) => k).slice(0, 2)
      }
      const an = prov('analytics')
      const mk = prov('marketing')
      return ctx.ai.json({
        task: 'consent.draftBannerText',
        prompt: `Draft a short, plain cookie banner for ${org.data.name}. Analytics: ${an.join(', ')}. Marketing: ${mk.join(', ')}. Return JSON {title, body, acceptLabel, rejectLabel, manageLabel, saveLabel, reason}. Rejecting must be as easy as accepting; nothing pre-ticked.`,
        fallback: () => ({
          title: 'Can we use optional cookies?',
          body: `We use a few cookies to keep ${org.data.name}'s website working. With your permission we'd also use ${an.length ? an.join(' and ') : 'analytics tools'} to see which pages help people most${mk.length ? `, and ${mk.join(' and ')} to measure our ads` : ''}. Nothing optional runs until you say yes, and you can change your mind any time from the cookie button.`,
          acceptLabel: 'Accept all',
          rejectLabel: 'Reject all',
          manageLabel: 'Let me choose',
          saveLabel: 'Save my choices',
          reason: `Names the actual tools found in the last scan (${[...an, ...mk].join(', ') || 'none yet'}), keeps "Reject all" next to "Accept all" with the same weight, and says how to change your mind — the three points regulators check first.`,
        }),
      })
    },

    // ---------------- ledger
    verify(ctx) {
      const O = orgIdOf(ctx)
      const v = verifyChain(O)
      store.create(T.check, O, { ...v, at: new Date().toISOString(), by: ctx.actor }, { silent: true })
      return v
    },
    tamper(ctx) {
      const O = orgIdOf(ctx)
      const list = ledgerAsc(O)
      if (list.length < 3) throw new ApiError(400, 'Record a few consents first')
      if (list.some((e) => e.data._tampered)) throw new ApiError(400, 'One entry is already tampered with — undo it first')
      const mid = list.slice(Math.floor(list.length * 0.35), Math.floor(list.length * 0.75))
      const target = mid.find((e) => e.data.channel === 'web' && e.data.purposes && e.data.purposes.marketing === false) || mid[0] || list[1]
      const before = target.data.purposes
      const after = { ...before }
      const key = 'marketing' in after ? 'marketing' : Object.keys(after).find((k) => !after[k]) || Object.keys(after)[0]
      after[key] = !after[key]
      // A direct database edit: no new hash and no audit record — exactly what the chain is meant to catch.
      store.update(target.id, { purposes: after, _tampered: { at: new Date().toISOString(), by: ctx.actor, field: `purposes.${key}`, original: before } }, { silent: true })
      return { seq: target.data.seq, id: target.id, field: `purposes.${key}`, from: before[key], to: after[key] }
    },
    untamper(ctx) {
      const O = orgIdOf(ctx)
      const hit = ledgerAsc(O).filter((e) => e.data._tampered)
      for (const e of hit) store.update(e.id, { purposes: e.data._tampered.original, _tampered: null }, { silent: true })
      return { restored: hit.map((e) => e.data.seq) }
    },
    withdraw(ctx, body) {
      const O = orgIdOf(ctx)
      const subjectRef = String(body?.subjectRef || '')
      const last = latestFor(O, subjectRef)
      if (!last) throw new ApiError(404, 'No consent recorded for this person')
      const purposes = { ...(last.data.purposes || {}) }
      const keys: string[] = Array.isArray(body?.keys) && body.keys.length ? body.keys : Object.keys(purposes).filter((k) => purposes[k] && k !== 'necessary' && k !== 'cycle_tracking')
      const active = keys.filter((k) => purposes[k])
      if (!active.length) throw new ApiError(400, 'Nothing to withdraw — this person has no optional consent left')
      for (const k of active) purposes[k] = false
      const e = appendLedger(ctx.org!, { subjectRef, visitorId: last.data.visitorId || null, purposes, action: 'withdraw', channel: 'assisted', gpc: false, ...noticeRef(O), bannerVersion: last.data.bannerVersion ?? null, userAgentHash: null, country: last.data.country || null, source: `Recorded by ${ctx.actor}${body?.note ? ` — ${String(body.note).slice(0, 120)}` : ''}` })
      const sent = fireWebhooks(O, 'consent.withdrawn', e)
      return { entry: e, receipt: receiptOf(ctx.org!, e), webhooks: sent }
    },
    receipt(ctx, body) {
      const e = store.get<any>(body?.id)
      if (!e || e.orgId !== orgIdOf(ctx) || e.type !== T.ledger) throw new ApiError(404, 'Entry not found')
      return receiptOf(ctx.org!, e)
    },

    // ---------------- webhooks
    testWebhook(ctx, body) {
      const h = store.get<any>(body?.id)
      if (!h || h.orgId !== orgIdOf(ctx) || h.type !== T.webhook) throw new ApiError(404, 'Webhook not found')
      const at = new Date().toISOString()
      const payload = canonicalJson({ event: 'consent.test', orgId: h.orgId, at })
      const delivery = { id: `dl_test_${Date.now().toString(36)}`, event: 'consent.test', seq: null, subjectRef: null, at, status: 200, ms: 64 + Math.floor(Math.random() * 120), signature: 'sha256=' + createHmac('sha256', h.data.secret || 'whsec_demo').update(payload).digest('hex') }
      store.update(h.id, { recent: [delivery, ...(h.data.recent || [])].slice(0, 8), deliveries: (h.data.deliveries || 0) + 1, lastDeliveryAt: at, lastStatus: 200 })
      return delivery
    },
    toggleWebhook(ctx, body) {
      const h = store.get<any>(body?.id)
      if (!h || h.orgId !== orgIdOf(ctx) || h.type !== T.webhook) throw new ApiError(404, 'Webhook not found')
      return store.update(h.id, { active: !!body.active })
    },
    addWebhook(ctx, body) {
      const O = orgIdOf(ctx)
      const url = String(body?.url || '').trim()
      if (!/^https:\/\/[^\s]+$/.test(url)) throw new ApiError(400, 'Use an https:// address')
      const events = (Array.isArray(body?.events) ? body.events : []).filter((e: string) => ['consent.recorded', 'consent.withdrawn'].includes(e))
      if (!events.length) throw new ApiError(400, 'Choose at least one event')
      return store.create(T.webhook, O, { name: String(body?.name || domainOf(url) || 'Webhook').trim(), url, events, active: true, description: String(body?.description || ''), secret: `whsec_${sha256(url + Date.now()).slice(0, 24)}`, recent: [], deliveries: 0, lastDeliveryAt: null, lastStatus: null, createdBy: ctx.actor })
    },

    // ---------------- DPDP Consent Manager
    receiveArtefact(ctx, body) {
      const O = orgIdOf(ctx)
      const org = ctx.org!
      let a = body?.artefact
      if (typeof a === 'string') {
        try {
          a = JSON.parse(a)
        } catch {
          throw new ApiError(400, 'That is not valid JSON — check for a missing comma or quote')
        }
      }
      const approved = store.list<any>(T.purpose, O, { status: 'approved' }).map((p) => p.data.key)
      const { errors, warnings } = validateArtefact(a, org, approved)
      const now = new Date().toISOString()
      const base = { artefactId: a?.artefact_id || null, principalRef: a?.data_principal?.ref || null, consentManager: a?.consent_manager?.name || 'Unknown', event: a?.event || null, purposes: (a?.purposes || []).map((p: any) => p?.id).filter(Boolean), receivedAt: now, artefact: a }
      if (errors.length) {
        const rec = store.create(T.artefact, O, { ...base, status: 'rejected', errors, warnings })
        return { ok: false, errors, warnings, artefact: rec }
      }
      const subjectRef = `cm:${a.data_principal.ref}`
      const purposes: Record<string, boolean> = {}
      for (const p of a.purposes) purposes[p.id] = a.event !== 'consent_withdrawn' && !['withdrawn', 'denied'].includes(p.status)
      const prev = latestFor(O, subjectRef)
      const action = a.event === 'consent_withdrawn' || (prev && Object.keys(prev.data.purposes || {}).some((k) => prev.data.purposes[k] && purposes[k] === false)) ? 'withdraw' : prev ? 'update' : 'grant'
      const e = appendLedger(org, { subjectRef, visitorId: null, purposes, action, channel: 'consent_manager', gpc: false, noticeDocumentId: noticeRef(O).noticeDocumentId, noticeVersion: String(a.notice.version), bannerVersion: null, userAgentHash: null, country: 'IN', source: `${a.consent_manager?.name || 'Consent Manager'} (sandbox)`, artefactId: a.artefact_id, validUntil: a.validity.until, dataItems: a.data_items })
      const rec = store.create(T.artefact, O, { ...base, status: 'recorded', errors: [], warnings, ledgerEntryId: e.id, ledgerSeq: e.data.seq })
      fireWebhooks(O, action === 'withdraw' ? 'consent.withdrawn' : 'consent.recorded', e)
      return { ok: true, errors: [], warnings, artefact: rec, entry: e, receipt: receiptOf(org, e) }
    },
  },

  gates(ctx) {
    const O = ctx.org!.id
    const href = (p: string) => `/o/${O}/${p}`
    const approved = store.list<any>(T.purpose, O, { status: 'approved' })
    const missing = consentActivities(O).filter((a) => !approved.some((p) => p.data.activityId === a.id))
    const banner = getBanner(O)
    const notice = store.find<any>('document', O, (d: any) => d.kind === 'cookie_notice' && d.status === 'published')
    const v = verifyChain(O)
    return [
      { phase: 4, label: 'Every consent-based activity has its own consent purpose', ok: missing.length === 0, detail: missing.length ? `Missing for ${missing.map((a) => a.data.ref).join(', ')}` : `${approved.length} approved purposes`, href: href('consent') },
      { phase: 4, label: 'Cookie banner runs in strict mode on the main website', ok: banner?.data.mode === 'strict', detail: banner ? `Now in ${banner.data.mode} mode` : 'No banner yet', href: href('consent/banner') },
      { phase: 4, label: 'Cookie notice published from the cookie inventory', ok: !!notice, detail: notice ? `Version ${notice.data.version}` : 'Not published yet', href: href('consent/cookies') },
      { phase: 4, label: 'Consent ledger verified intact', ok: v.ok && v.total > 0, detail: v.total === 0 ? 'No consent recorded yet' : v.ok ? `${v.total} entries, chain intact` : `Broken at entry #${v.brokenAt}`, href: href('consent/ledger') },
    ]
  },

  workItems(ctx) {
    const O = ctx.org!.id
    const href = (p: string) => `/o/${O}/${p}`
    const out: any[] = []
    const v = verifyChain(O)
    if (!v.ok) out.push({ title: `Consent ledger broken at entry #${v.brokenAt} — investigate`, severity: 'high', href: href('consent/ledger'), module: 'consent' })
    const unknown = store.count(T.cookie, O, (d: any) => d.category === 'unknown')
    if (unknown) out.push({ title: `${unknown} cookie${unknown === 1 ? '' : 's'} need${unknown === 1 ? 's' : ''} a category`, severity: 'medium', href: href('consent/cookies'), module: 'consent' })
    const b = getBanner(O)
    if (b && b.data.mode !== 'strict') {
      const days = Math.floor((Date.now() - Date.parse(b.data.modeSince || b.createdAt)) / DAY)
      if (days > 30) out.push({ title: `Cookie banner still in ${b.data.mode} mode after ${days} days`, severity: 'medium', due: iso(Date.parse(b.data.modeSince || b.createdAt) + 30 * DAY), href: href('consent/banner'), module: 'consent' })
    }
    const proposed = store.count(T.purpose, O, { status: 'proposed' })
    if (proposed) out.push({ title: `${proposed} AI-proposed consent purpose${proposed === 1 ? '' : 's'} waiting for review`, severity: 'low', href: href('consent'), module: 'consent' })
    const approved = store.list<any>(T.purpose, O, { status: 'approved' })
    const missing = consentActivities(O).filter((a) => !approved.some((p) => p.data.activityId === a.id))
    if (missing.length && !proposed) out.push({ title: `Consent purpose missing for ${missing.map((a) => a.data.ref).join(', ')}`, severity: 'medium', href: href('consent'), module: 'consent' })
    return out
  },

  metrics(ctx) {
    const O = ctx.org!.id
    const list = ledgerAsc(O)
    const web = latestPerSubject(list.filter((e) => e.data.channel === 'web'))
    const optIn = web.length ? Math.round((100 * web.filter((e) => e.data.purposes?.analytics).length) / web.length) : 0
    const since = Date.now() - 30 * DAY
    const withdrawals = list.filter((e) => e.data.action === 'withdraw' && Date.parse(e.data.at) >= since).length
    const v = verifyChain(O)
    return [
      { key: 'consent_optin', label: 'Website analytics opt-in', value: optIn, unit: '%', good: 'up' },
      { key: 'consent_withdrawals_30d', label: 'Consent withdrawals (30 days)', value: withdrawals, good: 'down' },
      { key: 'consent_ledger_integrity', label: 'Consent ledger integrity', value: list.length ? (v.ok ? 100 : 0) : 0, unit: '%', good: 'up' },
      { key: 'consent_records', label: 'Consent records', value: list.length, good: 'up' },
    ]
  },

  seed(ctx) {
    const org = ctx.org!
    if (org.id === 'org_nirvaya') return seedNirvaya(ctx)
    if (org.id === 'org_kaveri') return seedKaveri(ctx)
    store.create(T.banner, org.id, defaultBanner(org, ago(9), ctx.actor), { at: ago(9) })
  },

  onOrgCreated(ctx) {
    if (ctx.org && !getBanner(ctx.org.id)) store.create(T.banner, ctx.org.id, defaultBanner(ctx.org, new Date().toISOString(), ctx.actor))
  },
})
