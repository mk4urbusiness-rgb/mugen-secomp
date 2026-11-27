// Shared bits for the consent pages: tab bar, labels, choice chips, small helpers.
import { Check, X } from 'lucide-react'
import { useMemo } from 'react'
import { useOrgPath, useRecords } from '../../api'
import type { Rec } from '../../shell/types'
import { humanize, Tabs, Tag } from '../../ui'
import type { Tone } from '../../ui'

export const CONSENT_TABS = [
  { key: 'purposes', label: 'Purposes', path: 'consent' },
  { key: 'cookies', label: 'Cookies', path: 'consent/cookies' },
  { key: 'banner', label: 'Banner', path: 'consent/banner' },
  { key: 'ledger', label: 'Consent ledger', path: 'consent/ledger' },
  { key: 'webhooks', label: 'Webhooks', path: 'consent/webhooks' },
  { key: 'manager', label: 'DPDP Consent Manager', path: 'consent/manager' },
]

export function ConsentTabs({ active }: { active: string }) {
  const p = useOrgPath()
  return (
    <div className="mb-16">
      <Tabs tabs={CONSENT_TABS.map((t) => ({ key: t.key, label: t.label, to: p(t.path) }))} value={active} />
    </div>
  )
}

export const CHANNEL_LABEL: Record<string, string> = { web: 'Website', app: 'Mobile app', assisted: 'Assisted by staff', api: 'API', consent_manager: 'Consent Manager' }
export const ACTION_LABEL: Record<string, string> = { grant: 'Gave consent', update: 'Changed choices', withdraw: 'Withdrew', reject: 'Said no to all' }
export const ACTION_TONE: Record<string, Tone> = { grant: 'success', update: 'info', withdraw: 'warning', reject: 'neutral' }
export const CATEGORY_LABEL: Record<string, string> = { necessary: 'Strictly necessary', functional: 'Preferences', analytics: 'Analytics', marketing: 'Marketing', unknown: 'Unknown' }
export const CATEGORY_TONE: Record<string, Tone> = { necessary: 'neutral', functional: 'info', analytics: 'primary', marketing: 'ai', unknown: 'warning' }
export const MODE_INFO: Record<string, { label: string; short: string; text: string; banner: boolean; blocks: boolean }> = {
  listen: { label: 'Listen', short: 'Banner hidden, nothing blocked', text: 'The script is on the site but shows nothing. It notes which cookies and scripts load, so you can sort them before anyone sees a banner.', banner: false, blocks: false },
  permissive: { label: 'Permissive', short: 'Banner shown, nothing blocked yet', text: 'Visitors see the banner and their choices are recorded, but scripts still load. Use this to check the wording and categories with real visitors.', banner: true, blocks: false },
  strict: { label: 'Strict', short: 'Banner shown, scripts wait for consent', text: 'Scripts only run after the visitor agrees to their category, and anything not yet sorted into a category is blocked. This is the target for GDPR and DPDP.', banner: true, blocks: true },
}

export const isConsentBasis = (a: Rec<any>) => a.data.lawfulBasisGdpr === 'consent' || a.data.lawfulBasisDpdp === 'consent'
export const shortHash = (h?: string | null, n = 10) => (h ? `${h.slice(0, n)}…` : '—')

/** Label for each purpose key: banner categories plus the purpose register. */
export function usePurposeLabels() {
  const { items: purposes } = useRecords('consent.purpose')
  const { items: banners } = useRecords('consent.banner')
  return useMemo(() => {
    const m: Record<string, string> = {}
    for (const c of banners[0]?.data?.categories || []) m[c.key] = c.label
    for (const p of purposes) m[p.data.key] = p.data.label
    return m
  }, [purposes, banners])
}

export function latestBySubject(entries: Rec<any>[]) {
  const m = new Map<string, Rec<any>>()
  for (const e of [...entries].sort((a, b) => a.data.seq - b.data.seq)) m.set(e.data.subjectRef, e)
  return [...m.values()]
}

export function ChoiceChips({ purposes, labels, hideNecessary = true }: { purposes: Record<string, boolean> | null | undefined; labels: Record<string, string>; hideNecessary?: boolean }) {
  const entries = Object.entries(purposes || {}).filter(([k]) => !hideNecessary || k !== 'necessary')
  if (!entries.length) return <span className="muted">—</span>
  return (
    <span className="row-wrap gap-4">
      {entries.map(([k, v]) => (
        <Tag key={k} tone={v ? 'success' : undefined} icon={v ? Check : X} title={v ? 'Agreed' : 'Said no'}>
          {labels[k] || humanize(k)}
        </Tag>
      ))}
    </span>
  )
}

export function Code({ children, maxHeight }: { children: string; maxHeight?: number }) {
  return (
    <pre className="md-code mono" style={{ margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-all', maxHeight, overflow: 'auto' }}>
      <code>{children}</code>
    </pre>
  )
}
