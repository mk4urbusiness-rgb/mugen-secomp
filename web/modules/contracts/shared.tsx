import { Badge, StatusPill } from '../../ui'
import { KIND_LABEL, MODULE_CODE, renewalInfo, STATUS_INFO } from './rules'

export function ContractStatus({ status, size }: { status: string | null | undefined; size?: 'sm' | 'md' }) {
  const s = STATUS_INFO[status || 'draft'] || { label: status || '—', tone: 'neutral' }
  return <StatusPill status={status || 'draft'} label={s.label} tone={s.tone as any} size={size} />
}

export function KindBadge({ kind, module }: { kind: string; module?: string | null }) {
  return (
    <Badge tone={['scc', 'idta', 'uk_addendum', 'intra_group'].includes(kind) ? 'info' : kind === 'dpa' ? 'primary' : 'neutral'} size="sm">
      {KIND_LABEL[kind] || kind}
      {module ? ` · M${module}` : ''}
    </Badge>
  )
}

export function ModuleBadge({ module }: { module: string | null | undefined }) {
  if (!module) return null
  return (
    <Badge tone="info">
      Module {module} · {MODULE_CODE[module]}
    </Badge>
  )
}

export function RenewalBadge({ c }: { c: any }) {
  const r = renewalInfo(c)
  if (r.level === 'none' || c.status !== 'signed') return null
  const tone = r.level === 'ok' ? 'neutral' : r.level === 'soon' ? 'warning' : 'danger'
  return (
    <Badge tone={tone} size="sm">
      {r.text}
    </Badge>
  )
}

export const VERDICT: Record<string, { label: string; tone: string }> = {
  present: { label: 'Present', tone: 'success' },
  weak: { label: 'Weak', tone: 'warning' },
  missing: { label: 'Missing', tone: 'danger' },
}
