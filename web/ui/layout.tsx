// Layout and display components: Page, Section, Card, Grid, Stat, KeyValue, EmptyState, Callout,
// Toolbar, Timeline, ProgressBar, Countdown, Stepper, LoadingBlock.
import { AlertTriangle, ArrowDownRight, ArrowLeft, ArrowUpRight, Check, CheckCircle2, Clock, Info, Inbox, XCircle } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { renderIcon, Spinner } from './base'
import type { IconLike, Tone } from './base'
import { cx, displayValue, fmtDateTime, fmtDuration, timeAgo } from './format'

// ------------------------------------------------------------------ Page
export function Page({ title, subtitle, actions, back, children, badge, wide, className }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; back?: string | { to: string; label?: string }; children?: ReactNode; badge?: ReactNode; wide?: boolean; className?: string }) {
  const b = typeof back === 'string' ? { to: back, label: 'Back' } : back
  return (
    <div className={cx('page', wide && 'page-wide', className)}>
      {b && (
        <Link to={b.to} className="page-back">
          <ArrowLeft size={14} /> {b.label || 'Back'}
        </Link>
      )}
      <div className="page-head">
        <div className="page-titles">
          <h1 className="page-title">
            {title}
            {badge && <span className="page-badge">{badge}</span>}
          </h1>
          {subtitle && <div className="page-subtitle">{subtitle}</div>}
        </div>
        {actions && <div className="page-actions">{actions}</div>}
      </div>
      <div className="page-body">{children}</div>
    </div>
  )
}

export function Section({ title, subtitle, actions, children, className }: { title?: ReactNode; subtitle?: ReactNode; actions?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <section className={cx('section', className)}>
      {(title || actions) && (
        <div className="section-head">
          <div>
            {title && <h2 className="section-title">{title}</h2>}
            {subtitle && <div className="section-subtitle">{subtitle}</div>}
          </div>
          {actions && <div className="section-actions">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  )
}

// ------------------------------------------------------------------ Card
export function Card({ title, subtitle, actions, footer, children, padded = true, onClick, to, tone, icon, className, style, compact }: { title?: ReactNode; subtitle?: ReactNode; actions?: ReactNode; footer?: ReactNode; children?: ReactNode; padded?: boolean; onClick?: () => void; to?: string; tone?: Tone | string; icon?: IconLike; className?: string; style?: CSSProperties; compact?: boolean }) {
  const navigate = useNavigate()
  const clickable = !!(onClick || to)
  return (
    <div
      className={cx('card', clickable && 'card-clickable', tone && `card-tone-${tone}`, compact && 'card-compact', className)}
      style={style}
      onClick={clickable ? () => (to ? navigate(to) : onClick?.()) : undefined}
      role={clickable ? 'button' : undefined}
      tabIndex={clickable ? 0 : undefined}
      onKeyDown={clickable ? (e) => e.key === 'Enter' && (to ? navigate(to) : onClick?.()) : undefined}
    >
      {(title || actions) && (
        <div className="card-head">
          {icon && <span className="card-icon">{renderIcon(icon, 18)}</span>}
          <div className="card-titles">
            {title && <div className="card-title">{title}</div>}
            {subtitle && <div className="card-subtitle">{subtitle}</div>}
          </div>
          {actions && (
            <div className="card-actions" onClick={(e) => e.stopPropagation()}>
              {actions}
            </div>
          )}
        </div>
      )}
      {children !== undefined && children !== null && <div className={cx('card-body', !padded && 'card-body-flush')}>{children}</div>}
      {footer && <div className="card-foot">{footer}</div>}
    </div>
  )
}

/** Responsive grid: cols = columns at desktop width (collapses on small screens), or min = minimum card width in px. */
export function Grid({ cols = 3, min, gap = 16, children, className, style }: { cols?: number; min?: number; gap?: number; children?: ReactNode; className?: string; style?: CSSProperties }) {
  const template = min ? `repeat(auto-fill, minmax(${min}px, 1fr))` : `repeat(${cols}, minmax(0, 1fr))`
  return (
    <div className={cx('grid', !min && `grid-cols-${Math.min(cols, 6)}`, className)} style={{ gridTemplateColumns: template, gap, ...style }}>
      {children}
    </div>
  )
}

// ------------------------------------------------------------------ Stat
export function Stat({ label, value, delta, tone, hint, icon, unit, good = 'up', to, onClick }: { label: ReactNode; value: ReactNode; delta?: number | string; tone?: Tone | string; hint?: ReactNode; icon?: IconLike; unit?: string; good?: 'up' | 'down'; to?: string; onClick?: () => void }) {
  const navigate = useNavigate()
  let deltaEl: ReactNode = null
  if (delta !== undefined && delta !== null && delta !== '') {
    const n = typeof delta === 'number' ? delta : parseFloat(String(delta))
    const up = n > 0
    const positive = Number.isFinite(n) && n !== 0 ? (good === 'up' ? up : !up) : null
    deltaEl = (
      <span className={cx('stat-delta', positive === true && 'is-good', positive === false && 'is-bad')}>
        {Number.isFinite(n) && n !== 0 && (up ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />)}
        {typeof delta === 'number' ? `${delta > 0 ? '+' : ''}${delta}` : delta}
      </span>
    )
  }
  const clickable = !!(to || onClick)
  return (
    <div className={cx('stat', tone && `stat-tone-${tone}`, clickable && 'stat-clickable')} onClick={clickable ? () => (to ? navigate(to) : onClick?.()) : undefined}>
      <div className="stat-top">
        <span className="stat-label">{label}</span>
        {icon && <span className="stat-icon">{renderIcon(icon, 16)}</span>}
      </div>
      <div className="stat-value">
        {value}
        {unit && <span className="stat-unit">{unit}</span>}
      </div>
      {(deltaEl || hint) && (
        <div className="stat-foot">
          {deltaEl}
          {hint && <span className="stat-hint">{hint}</span>}
        </div>
      )}
    </div>
  )
}

// ------------------------------------------------------------------ KeyValue
export function KeyValue({ items, cols = 2, className }: { items: Array<{ label: ReactNode; value: ReactNode; full?: boolean } | null | false> | Record<string, ReactNode>; cols?: 1 | 2 | 3 | 4; className?: string }) {
  const list = Array.isArray(items) ? (items.filter(Boolean) as Array<{ label: ReactNode; value: ReactNode; full?: boolean }>) : Object.entries(items).map(([label, value]) => ({ label, value, full: false }))
  return (
    <dl className={cx('kv', `kv-cols-${cols}`, className)}>
      {list.map((it, i) => {
        const v = it.value
        const shown = v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length) ? <span className="muted">—</span> : typeof v === 'object' && !Array.isArray(v) ? v : displayValue(v) || <span className="muted">—</span>
        return (
          <div key={i} className={cx('kv-item', it.full && 'kv-full')}>
            <dt>{it.label}</dt>
            <dd>{shown}</dd>
          </div>
        )
      })}
    </dl>
  )
}

// ------------------------------------------------------------------ EmptyState / Callout / Loading
export function EmptyState({ icon = Inbox, title, text, children, action, compact }: { icon?: IconLike; title: ReactNode; text?: ReactNode; children?: ReactNode; action?: ReactNode; compact?: boolean }) {
  return (
    <div className={cx('empty', compact && 'empty-compact')}>
      <div className="empty-icon">{renderIcon(icon, compact ? 20 : 26)}</div>
      <div className="empty-title">{title}</div>
      {(text || children) && <div className="empty-text">{text || children}</div>}
      {action && <div className="empty-action">{action}</div>}
    </div>
  )
}

const CALLOUT_ICON: Record<string, any> = { info: Info, warning: AlertTriangle, success: CheckCircle2, danger: XCircle, ai: Info, neutral: Info }

export function Callout({ tone = 'info', title, children, icon, action, className }: { tone?: 'info' | 'warning' | 'success' | 'danger' | 'ai' | 'neutral'; title?: ReactNode; children?: ReactNode; icon?: IconLike; action?: ReactNode; className?: string }) {
  return (
    <div className={cx('callout', `callout-${tone}`, className)}>
      <div className="callout-icon">{renderIcon(icon || CALLOUT_ICON[tone], 18)}</div>
      <div className="callout-body">
        {title && <div className="callout-title">{title}</div>}
        {children && <div className="callout-text">{children}</div>}
      </div>
      {action && <div className="callout-action">{action}</div>}
    </div>
  )
}

export function LoadingBlock({ text = 'Loading…', height = 160 }: { text?: string; height?: number }) {
  return (
    <div className="loading-block" style={{ minHeight: height }}>
      <Spinner size={20} /> <span>{text}</span>
    </div>
  )
}

export function Toolbar({ children, right, className }: { children?: ReactNode; right?: ReactNode; className?: string }) {
  return (
    <div className={cx('toolbar', className)}>
      <div className="toolbar-left">{children}</div>
      {right && <div className="toolbar-right">{right}</div>}
    </div>
  )
}

// ------------------------------------------------------------------ Timeline
export interface TimelineItem {
  title?: ReactNode
  label?: ReactNode
  time?: string
  at?: string
  detail?: ReactNode
  text?: ReactNode
  actor?: string
  tone?: Tone | string
  icon?: IconLike
}

export function Timeline({ items, empty = 'Nothing has happened yet.' }: { items: TimelineItem[]; empty?: ReactNode }) {
  if (!items?.length) return <div className="muted small">{empty}</div>
  return (
    <ol className="timeline">
      {items.map((it, i) => {
        const t = it.time || it.at
        return (
          <li key={i} className={cx('tl-item', it.tone && `tl-${it.tone}`)}>
            <span className="tl-dot">{renderIcon(it.icon, 12)}</span>
            <div className="tl-content">
              <div className="tl-title">{it.title ?? it.label}</div>
              {(it.detail || it.text) && <div className="tl-detail">{it.detail ?? it.text}</div>}
              <div className="tl-meta">
                {it.actor && <span>{it.actor}</span>}
                {it.actor && t && <span> · </span>}
                {t && <span title={fmtDateTime(t)}>{timeAgo(t)}</span>}
              </div>
            </div>
          </li>
        )
      })}
    </ol>
  )
}

// ------------------------------------------------------------------ ProgressBar / Countdown / Stepper
export function ProgressBar({ value, max = 100, tone, label, showValue = true, size = 'md' }: { value: number; max?: number; tone?: Tone | string; label?: ReactNode; showValue?: boolean; size?: 'sm' | 'md' | 'lg' }) {
  const pct = Math.max(0, Math.min(100, max ? (Number(value) / max) * 100 : 0))
  const t = tone || (pct >= 80 ? 'success' : pct >= 40 ? 'primary' : 'warning')
  return (
    <div className={cx('progress', `progress-${size}`)}>
      {(label || showValue) && (
        <div className="progress-top">
          {label && <span className="progress-label">{label}</span>}
          {showValue && <span className="progress-value">{Math.round(pct)}%</span>}
        </div>
      )}
      <div className="progress-track">
        <div className={cx('progress-fill', `fill-${t}`)} style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

/** Deadline → "5h 12m left" (amber when under a day or 25% of the window, red when overdue). */
export function Countdown({ deadline, startedAt, label, compact, doneAt }: { deadline: string | number | Date | null | undefined; startedAt?: string | number | Date; label?: string; compact?: boolean; doneAt?: string | null }) {
  const [, setTick] = useState(0)
  const end = deadline ? new Date(deadline as any).getTime() : NaN
  const left = end - Date.now()
  useEffect(() => {
    if (!Number.isFinite(end) || doneAt) return
    const id = setInterval(() => setTick((t) => t + 1), Math.abs(left) < 3600000 ? 1000 : 30000)
    return () => clearInterval(id)
  }, [end, doneAt, Math.abs(left) < 3600000])
  if (!Number.isFinite(end)) return <span className="muted">No deadline</span>
  if (doneAt) {
    const early = end - new Date(doneAt).getTime()
    return (
      <span className={cx('countdown', early >= 0 ? 'cd-ok' : 'cd-late')}>
        <Check size={13} /> {early >= 0 ? `Done with ${fmtDuration(early)} to spare` : `Done ${fmtDuration(early)} late`}
      </span>
    )
  }
  let tone = 'cd-ok'
  if (left < 0) tone = 'cd-late'
  else {
    const start = startedAt ? new Date(startedAt as any).getTime() : NaN
    const ratio = Number.isFinite(start) && end > start ? left / (end - start) : null
    if (left < 86400000 || (ratio !== null && ratio < 0.25)) tone = 'cd-soon'
  }
  const text = left < 0 ? `Overdue by ${fmtDuration(left)}` : `${fmtDuration(left)} left`
  return (
    <span className={cx('countdown', tone, compact && 'cd-compact')} title={`Due ${fmtDateTime(end)}`}>
      <Clock size={13} />
      {label && <span className="cd-label">{label}</span>}
      {text}
    </span>
  )
}

/** Horizontal workflow steps, e.g. Draft → Submitted → Approved → Signed. */
export function Stepper({ steps, current }: { steps: Array<string | { key: string; label: string }>; current: string | number }) {
  const list = steps.map((s) => (typeof s === 'string' ? { key: s, label: s } : s))
  const idx = typeof current === 'number' ? current : list.findIndex((s) => s.key === current)
  return (
    <ol className="stepper">
      {list.map((s, i) => (
        <li key={s.key} className={cx('step', i < idx && 'is-done', i === idx && 'is-current')}>
          <span className="step-dot">{i < idx ? <Check size={12} /> : i + 1}</span>
          <span className="step-label">{s.label}</span>
        </li>
      ))}
    </ol>
  )
}

export function Divider({ label }: { label?: ReactNode }) {
  return label ? (
    <div className="divider-label">
      <span>{label}</span>
    </div>
  ) : (
    <hr className="divider" />
  )
}
