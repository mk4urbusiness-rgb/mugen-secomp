// Small shared pieces for the pbd pages.
import { FileText, GitPullRequest, ListChecks, ShoppingCart, Ticket, Webhook, Wrench } from 'lucide-react'
import { useOrgPath } from '../../api'
import { Badge, Tabs } from '../../ui'
import { OUTCOME_LABEL, OUTCOME_TONE, SOURCE_LABEL, TIER_LABEL, TIER_TONE } from './rules'
import type { Outcome } from './rules'

const SOURCE_ICON: Record<string, any> = { form: FileText, jira: Ticket, github: GitPullRequest, webhook: Webhook, procurement: ShoppingCart, change: Wrench }

export function OutcomeBadge({ outcome, size }: { outcome: Outcome | string | null | undefined; size?: 'sm' | 'md' }) {
  const o = (outcome || 'no_impact') as Outcome
  return (
    <Badge tone={OUTCOME_TONE[o] || 'neutral'} size={size}>
      {OUTCOME_LABEL[o] || o}
    </Badge>
  )
}

export function SourceBadge({ source, kind }: { source: string; kind?: string }) {
  const key = kind === 'change' && source !== 'jira' ? 'change' : source
  return (
    <Badge size="sm" icon={SOURCE_ICON[key] || FileText}>
      {SOURCE_LABEL[key] || source}
    </Badge>
  )
}

export function TierBadge({ tier, size = 'sm' }: { tier: string | null | undefined; size?: 'sm' | 'md' }) {
  if (!tier) return <Badge size={size}>No tier</Badge>
  return (
    <Badge tone={TIER_TONE[tier] || 'neutral'} size={size}>
      {TIER_LABEL[tier] || `Tier ${tier}`}
    </Badge>
  )
}

export function PbdTabs({ active }: { active: 'screenings' | 'procurement' | 'integrations' }) {
  const p = useOrgPath()
  return (
    <Tabs
      value={active}
      tabs={[
        { key: 'screenings', label: 'Feature screenings', icon: ListChecks, to: p('pbd') },
        { key: 'procurement', label: 'Purchase requests', icon: ShoppingCart, to: p('pbd/procurement') },
        { key: 'integrations', label: 'Jira, GitHub & CI', icon: Webhook, to: p('pbd/integrations') },
      ]}
    />
  )
}

/** Simple Yes / No switch made of two buttons. */
export function YesNo({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="row" style={{ gap: 4, flexShrink: 0 }}>
      <button type="button" className={`btn btn-sm ${value ? 'btn-primary' : 'btn-secondary'}`} onClick={() => onChange(true)} style={{ minWidth: 52 }}>
        Yes
      </button>
      <button type="button" className={`btn btn-sm ${!value ? 'btn-primary' : 'btn-secondary'}`} onClick={() => onChange(false)} style={{ minWidth: 52 }}>
        No
      </button>
    </div>
  )
}

export const COMMON_COUNTRIES = ['IN', 'US', 'SG', 'IE', 'DE', 'NL', 'FR', 'GB', 'AE', 'AU', 'JP', 'CA']

/** Renders `backtick` segments as inline code. */
export function CodeText({ text }: { text: string }) {
  const parts = String(text || '').split('`')
  return (
    <>
      {parts.map((part, i) =>
        i % 2 ? (
          <code key={i} className="mono" style={{ background: 'var(--surface-3)', padding: '1px 4px', borderRadius: 4, fontSize: 12 }}>
            {part}
          </code>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </>
  )
}
