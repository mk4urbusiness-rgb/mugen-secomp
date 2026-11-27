// Shared bits for the policies (and notices) pages: sub-navigation tabs, a line diff and small labels.
import { BookOpenCheck, Clock3, Scale, ShieldQuestion } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useOrgPath } from '../../api'
import { Badge, Button, Tabs } from '../../ui'

export const POLICY_STATUS: Record<string, string> = {
  not_started: 'Not started',
  draft: 'Draft',
  in_review: 'In review',
  approved: 'Approved',
  published: 'Published',
}

export const FLAG = '⚠ Needs your input'
export const countFlags = (s: string) => (String(s || '').match(/⚠ Needs your input/g) || []).length
export const countWarnings = (s: string) => (String(s || '').match(/⚠/g) || []).length

/** Templates the server adds on top of the catalog (keep in sync with server/modules/policies.ts). */
export const EXTRA_TEMPLATES = [
  {
    key: 'children_data_standard',
    title: "Children's Data Standard",
    kind: 'standard',
    summary: 'How we handle data about under-18s: age checks, verifiable parental consent (DPDP Rule 10), no tracking or targeted ads, and the Fourth Schedule exemptions.',
    body: "# Children's Data Standard\n\nAge checks, verifiable parental consent under DPDP s.9 and Rule 10 (details already held, details the parent gives, or a DigiLocker-style token), no tracking or targeted advertising, and the Fourth Schedule exemptions for clinics, schools and crèches.\n\nDraft it to see the text tailored to your organisation.",
    extra: true,
  },
]

export const KIND_TONE: Record<string, string> = { policy: 'primary', standard: 'info', procedure: 'ai' }

/** Tabs that link the four policy pages together. */
export function PolicyTabs() {
  const p = useOrgPath()
  const { pathname } = useLocation()
  const tabs = [
    { key: 'library', label: 'Policy library', icon: BookOpenCheck, to: p('policies') },
    { key: 'retention', label: 'Retention schedule', icon: Clock3, to: p('policies/retention') },
    { key: 'lawful-basis', label: 'Lawful basis', icon: Scale, to: p('policies/lawful-basis') },
    { key: 'lia', label: 'Legitimate interests (LIA)', icon: ShieldQuestion, to: p('policies/lia') },
  ]
  const active = pathname.endsWith('/retention') ? 'retention' : pathname.endsWith('/lawful-basis') ? 'lawful-basis' : pathname.endsWith('/lia') ? 'lia' : 'library'
  return <Tabs tabs={tabs} value={active} variant="pills" className="mb-16" />
}

// ------------------------------------------------------------------ line diff (LCS)
export type DiffLine = { t: ' ' | '+' | '-'; s: string }

export function lineDiff(a: string, b: string): DiffLine[] {
  const A = String(a || '').split('\n')
  const B = String(b || '').split('\n')
  const n = A.length
  const m = B.length
  const dp: Int32Array[] = Array.from({ length: n + 1 }, () => new Int32Array(m + 1))
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
  const out: DiffLine[] = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (A[i] === B[j]) {
      out.push({ t: ' ', s: A[i] })
      i++
      j++
    } else if (dp[i + 1][j] >= dp[i][j + 1]) out.push({ t: '-', s: A[i++] })
    else out.push({ t: '+', s: B[j++] })
  }
  while (i < n) out.push({ t: '-', s: A[i++] })
  while (j < m) out.push({ t: '+', s: B[j++] })
  return out
}

const lineStyle = (t: DiffLine['t']) =>
  t === '+'
    ? { background: 'var(--success-bg)', color: '#065f46', borderLeft: '3px solid var(--success)' }
    : t === '-'
      ? { background: 'var(--danger-bg)', color: '#991b1b', borderLeft: '3px solid var(--danger)', textDecoration: 'line-through', textDecorationColor: 'rgba(153,27,27,.35)' }
      : { borderLeft: '3px solid transparent', color: 'var(--text-2)' }

/** Side-by-side-free, GitHub-style diff with unchanged runs folded. */
export function DiffView({ from, to, fromLabel, toLabel }: { from: string; to: string; fromLabel?: string; toLabel?: string }) {
  const lines = useMemo(() => lineDiff(from, to), [from, to])
  const [showAll, setShowAll] = useState(false)
  const added = lines.filter((l) => l.t === '+').length
  const removed = lines.filter((l) => l.t === '-').length
  const blocks: Array<{ fold: number } | DiffLine> = []
  if (showAll) blocks.push(...lines)
  else {
    const keep = lines.map((l, i) => l.t !== ' ' || lines.slice(Math.max(0, i - 2), i + 3).some((x) => x.t !== ' '))
    let fold = 0
    lines.forEach((l, i) => {
      if (keep[i]) {
        if (fold) blocks.push({ fold })
        fold = 0
        blocks.push(l)
      } else fold++
    })
    if (fold) blocks.push({ fold })
  }
  return (
    <div className="stack-sm">
      <div className="row-between small">
        <span className="muted">
          {fromLabel} → {toLabel}
        </span>
        <span className="row">
          <Badge tone="success" size="sm">
            +{added}
          </Badge>
          <Badge tone="danger" size="sm">
            −{removed}
          </Badge>
          <Button size="sm" variant="ghost" onClick={() => setShowAll((s) => !s)}>
            {showAll ? 'Fold unchanged lines' : 'Show everything'}
          </Button>
        </span>
      </div>
      {!added && !removed ? (
        <div className="muted small">The two versions are identical.</div>
      ) : (
        <div className="mono" style={{ border: '1px solid var(--border)', borderRadius: 8, overflow: 'auto', maxHeight: 520, background: 'var(--surface)' }}>
          {blocks.map((b, i) =>
            'fold' in b ? (
              <div key={i} className="tiny muted" style={{ padding: '3px 12px', background: 'var(--surface-3)' }}>
                … {b.fold} unchanged line{b.fold === 1 ? '' : 's'}
              </div>
            ) : (
              <div key={i} style={{ ...lineStyle(b.t), padding: '1px 10px', whiteSpace: 'pre-wrap', wordBreak: 'break-word', minHeight: 18 }}>
                <span style={{ display: 'inline-block', width: 14, opacity: 0.6 }}>{b.t === ' ' ? '' : b.t}</span>
                {b.s}
              </div>
            ),
          )}
        </div>
      )}
    </div>
  )
}

/** Labels for retention triggers (kept short). */
export const TRIGGERS: Array<{ value: string; label: string }> = [
  { value: 'from_collection', label: 'From when the data is collected' },
  { value: 'from_last_interaction', label: 'From the last interaction' },
  { value: 'from_contract_end', label: 'From the end of the contract or relationship' },
  { value: 'from_transaction', label: 'From the transaction date' },
  { value: 'statutory', label: 'Set by law or a regulator' },
]
export const triggerLabel = (v: string) => TRIGGERS.find((t) => t.value === v)?.label || (v ? v.replace(/_/g, ' ') : '—')
