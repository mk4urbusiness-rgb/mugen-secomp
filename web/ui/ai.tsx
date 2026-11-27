// AiCard — shows an AI draft with confidence, the reason, and Accept / Dismiss.
import { Check, RefreshCw, Sparkles, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { Badge, Button, Spinner } from './base'
import { cx } from './format'
import { Markdown } from './markdown'

function confidenceInfo(c: number | string | undefined | null): { pct: number; label: string; tone: string } | null {
  if (c === undefined || c === null || c === '') return null
  if (typeof c === 'string') {
    const k = c.toLowerCase()
    if (k === 'high') return { pct: 88, label: 'High confidence', tone: 'success' }
    if (k === 'medium') return { pct: 62, label: 'Medium confidence', tone: 'warning' }
    if (k === 'low') return { pct: 35, label: 'Low confidence', tone: 'danger' }
    const n = parseFloat(k)
    if (!Number.isFinite(n)) return null
    c = n
  }
  const pct = c <= 1 ? Math.round(c * 100) : Math.round(c)
  return { pct, label: `${pct}% confident`, tone: pct >= 75 ? 'success' : pct >= 50 ? 'warning' : 'danger' }
}

export function AiCard({ title = 'AI suggestion', body, children, confidence, reason, onAccept, onDismiss, onRegenerate, acceptLabel = 'Accept', dismissLabel = 'Dismiss', loading, status, footer, className, compact }: { title?: ReactNode; body?: string | null; children?: ReactNode; confidence?: number | string | null; reason?: ReactNode; onAccept?: () => any; onDismiss?: () => any; onRegenerate?: () => any; acceptLabel?: ReactNode; dismissLabel?: ReactNode; loading?: boolean; status?: 'accepted' | 'dismissed' | null; footer?: ReactNode; className?: string; compact?: boolean }) {
  const conf = confidenceInfo(confidence as any)
  return (
    <div className={cx('ai-card', status && `is-${status}`, compact && 'ai-card-compact', className)}>
      <div className="ai-card-head">
        <span className="ai-card-icon">
          <Sparkles size={16} />
        </span>
        <div className="ai-card-title">{title}</div>
        <Badge tone="ai" icon={Sparkles} size="sm">
          AI draft
        </Badge>
        {status === 'accepted' && (
          <Badge tone="success" icon={Check} size="sm">
            Accepted
          </Badge>
        )}
        {status === 'dismissed' && (
          <Badge tone="neutral" size="sm">
            Dismissed
          </Badge>
        )}
      </div>
      <div className="ai-card-body">
        {loading ? (
          <div className="ai-thinking">
            <Spinner size={16} /> Drafting with AI…
            <span className="ai-shimmer" />
          </div>
        ) : (
          <>
            {body ? <Markdown text={body} compact /> : null}
            {children}
          </>
        )}
      </div>
      {!loading && (conf || reason) && (
        <div className="ai-card-meta">
          {conf && (
            <div className="ai-conf">
              <div className="ai-conf-track">
                <div className={cx('ai-conf-fill', `fill-${conf.tone}`)} style={{ width: `${conf.pct}%` }} />
              </div>
              <span>{conf.label}</span>
            </div>
          )}
          {reason && (
            <div className="ai-reason">
              <strong>Why: </strong>
              {reason}
            </div>
          )}
        </div>
      )}
      {!loading && (onAccept || onDismiss || onRegenerate || footer) && !status && (
        <div className="ai-card-foot">
          {footer}
          <div className="grow" />
          {onRegenerate && (
            <Button variant="ghost" size="sm" icon={RefreshCw} onClick={onRegenerate}>
              Try again
            </Button>
          )}
          {onDismiss && (
            <Button variant="ghost" size="sm" icon={X} onClick={onDismiss}>
              {dismissLabel}
            </Button>
          )}
          {onAccept && (
            <Button variant="ai" size="sm" icon={Check} onClick={onAccept}>
              {acceptLabel}
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
