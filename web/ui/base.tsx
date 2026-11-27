// Small building blocks: Button, IconButton, Badge, StatusPill, Tag, Avatar, Spinner, CopyButton.
import { Check, Copy, Loader2, X } from 'lucide-react'
import { createElement, isValidElement, useEffect, useRef, useState } from 'react'
import type { ComponentType, CSSProperties, MouseEvent, ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { cx, hashIndex, humanize, initials } from './format'
import { toast } from './toast'

export type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'ai' | 'primary'
export type IconLike = ComponentType<any> | ReactNode

/** Accepts a lucide icon component (BookOpen) or an element (<BookOpen />). */
export function renderIcon(icon: IconLike | undefined, size = 16, className?: string): ReactNode {
  if (!icon) return null
  if (isValidElement(icon)) return icon
  if (typeof icon === 'function' || (typeof icon === 'object' && icon !== null && '$$typeof' in (icon as any))) {
    return createElement(icon as ComponentType<any>, { size, className, 'aria-hidden': true })
  }
  return null
}

export function Spinner({ size = 16, className }: { size?: number; className?: string }) {
  return <Loader2 size={size} className={cx('spin', className)} aria-label="Loading" />
}

// ------------------------------------------------------------------ Button
export interface ButtonProps {
  children?: ReactNode
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'ai' | 'link'
  size?: 'sm' | 'md' | 'lg'
  icon?: IconLike
  iconRight?: IconLike
  loading?: boolean
  disabled?: boolean
  /** May return a promise — the button shows a spinner until it settles. */
  onClick?: (e: MouseEvent<HTMLButtonElement>) => any
  /** Navigate to a client path instead of onClick. */
  to?: string
  /** Open an external URL. */
  href?: string
  type?: 'button' | 'submit' | 'reset'
  title?: string
  className?: string
  block?: boolean
  style?: CSSProperties
  autoFocus?: boolean
}

export function Button({ children, variant = 'secondary', size = 'md', icon, iconRight, loading, disabled, onClick, to, href, type = 'button', title, className, block, style, autoFocus }: ButtonProps) {
  const [busy, setBusy] = useState(false)
  const mounted = useRef(true)
  const navigate = useNavigate()
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const isLoading = loading || busy
  const handle = async (e: MouseEvent<HTMLButtonElement>) => {
    if (to) {
      e.preventDefault()
      navigate(to)
      return
    }
    if (href) {
      e.preventDefault()
      window.open(href, href.startsWith('/') ? '_self' : '_blank', 'noopener')
      return
    }
    if (!onClick) return
    let r: any
    try {
      r = onClick(e)
    } catch (err: any) {
      console.error(err)
      if (err && !err.status) toast(err.message || 'Something went wrong', 'danger')
      return
    }
    if (r && typeof r.then === 'function') {
      setBusy(true)
      try {
        await r
      } catch (err: any) {
        // API errors toast already; log anything else.
        if (!err || typeof err.status !== 'number') {
          console.error(err)
          toast(err?.message || 'Something went wrong', 'danger')
        }
      } finally {
        if (mounted.current) setBusy(false)
      }
    }
  }
  const iconSize = size === 'sm' ? 14 : 16
  return (
    <button
      type={type}
      className={cx('btn', `btn-${variant}`, `btn-${size}`, block && 'btn-block', isLoading && 'is-loading', !children && 'btn-icon-only', className)}
      onClick={type === 'submit' && !onClick && !to ? undefined : handle}
      disabled={disabled || isLoading}
      title={title}
      style={style}
      autoFocus={autoFocus}
    >
      {isLoading ? <Spinner size={iconSize} /> : renderIcon(icon, iconSize)}
      {children !== undefined && children !== null && children !== false && <span className="btn-label">{children}</span>}
      {!isLoading && renderIcon(iconRight, iconSize)}
    </button>
  )
}

export function IconButton({ icon, label, onClick, to, variant = 'ghost', size = 'md', disabled, className, active }: { icon: IconLike; label: string; onClick?: (e: any) => any; to?: string; variant?: ButtonProps['variant']; size?: 'sm' | 'md'; disabled?: boolean; className?: string; active?: boolean }) {
  return <Button icon={icon} title={label} onClick={onClick} to={to} variant={variant} size={size} disabled={disabled} className={cx('icon-btn', active && 'is-active', className)} />
}

export function CopyButton({ text, label = 'Copy', size = 'sm', variant = 'secondary' }: { text: string; label?: string; size?: 'sm' | 'md'; variant?: ButtonProps['variant'] }) {
  const [done, setDone] = useState(false)
  return (
    <Button
      size={size}
      variant={variant}
      icon={done ? Check : Copy}
      onClick={async () => {
        const full = text.startsWith('/') ? window.location.origin + text : text
        try {
          await navigator.clipboard.writeText(full)
        } catch {
          const ta = document.createElement('textarea')
          ta.value = full
          document.body.appendChild(ta)
          ta.select()
          document.execCommand('copy')
          ta.remove()
        }
        setDone(true)
        toast('Copied to the clipboard', 'info')
        setTimeout(() => setDone(false), 1500)
      }}
    >
      {label}
    </Button>
  )
}

// ------------------------------------------------------------------ Badge / StatusPill / Tag
export function Badge({ tone = 'neutral', children, icon, title, className, size = 'md' }: { tone?: Tone | string; children?: ReactNode; icon?: IconLike; title?: string; className?: string; size?: 'sm' | 'md' }) {
  return (
    <span className={cx('badge', `badge-${tone}`, size === 'sm' && 'badge-sm', className)} title={title}>
      {renderIcon(icon, 12)}
      {children}
    </span>
  )
}

const STATUS_TONE: Record<string, Tone> = {
  draft: 'neutral',
  assigned: 'info',
  in_progress: 'primary',
  submitted: 'ai',
  flow_mapping: 'info',
  evaluation: 'warning',
  approved: 'success',
  signed: 'success',
  needs_update: 'warning',
  proposed: 'ai',
  published: 'success',
  open: 'warning',
  closed: 'neutral',
  overdue: 'danger',
  pass: 'success',
  fail: 'danger',
  done: 'success',
  complete: 'success',
  completed: 'success',
  active: 'success',
  inactive: 'neutral',
  in_review: 'ai',
  review: 'ai',
  requested: 'info',
  pending: 'info',
  sent: 'info',
  received: 'info',
  new: 'info',
  responded: 'info',
  accepted: 'info',
  mitigated: 'success',
  rejected: 'neutral',
  retired: 'neutral',
  archived: 'neutral',
  none: 'danger',
  not_required: 'neutral',
  allowed: 'success',
  restricted: 'danger',
  blocked: 'danger',
  tia_required: 'warning',
  tia_draft: 'warning',
  tia_concluded: 'success',
  concluded: 'success',
  required: 'warning',
  verified: 'success',
  expired: 'neutral',
  revoked: 'neutral',
  withdrawn: 'neutral',
  failed: 'danger',
  breach: 'danger',
  high: 'danger',
  critical: 'danger',
  urgent: 'danger',
  medium: 'warning',
  low: 'info',
  normal: 'neutral',
  yes: 'success',
  no: 'neutral',
  managed: 'primary',
  self_serve: 'neutral',
  ai: 'ai',
  human: 'neutral',
  live: 'success',
  scheduled: 'info',
  planned: 'info',
  on_track: 'success',
  at_risk: 'warning',
  late: 'danger',
}

export function statusTone(status: string): Tone {
  return STATUS_TONE[String(status || '').toLowerCase()] || 'neutral'
}

/** Coloured pill for a workflow status (draft, submitted, signed, open, overdue …). */
export function StatusPill({ status, label, tone, size }: { status: string | null | undefined; label?: ReactNode; tone?: Tone; size?: 'sm' | 'md' }) {
  if (!status && !label) return null
  const s = String(status || '')
  return (
    <span className={cx('pill', `pill-${tone || statusTone(s)}`, size === 'sm' && 'pill-sm')}>
      <span className="pill-dot" />
      {label ?? humanize(s)}
    </span>
  )
}

export function Tag({ children, onRemove, tone, icon, title, onClick }: { children: ReactNode; onRemove?: () => void; tone?: Tone | string; icon?: IconLike; title?: string; onClick?: () => void }) {
  return (
    <span className={cx('tag', tone && `tag-${tone}`, onClick && 'is-clickable')} title={title} onClick={onClick}>
      {renderIcon(icon, 12)}
      {children}
      {onRemove && (
        <button
          className="tag-x"
          onClick={(e) => {
            e.stopPropagation()
            onRemove()
          }}
          aria-label="Remove"
        >
          <X size={12} />
        </button>
      )}
    </span>
  )
}

// ------------------------------------------------------------------ Avatar
const AVATAR_COLORS = ['#4f46e5', '#0891b2', '#059669', '#d97706', '#db2777', '#7c3aed', '#2563eb', '#dc2626', '#0d9488', '#9333ea']

export function Avatar({ name, size = 28, src, title, className }: { name: string; size?: number; src?: string; title?: string; className?: string }) {
  const bg = AVATAR_COLORS[hashIndex(name || '?', AVATAR_COLORS.length)]
  const style: CSSProperties = { width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.4)), background: src ? undefined : bg }
  return (
    <span className={cx('avatar', className)} style={style} title={title ?? name}>
      {src ? <img src={src} alt="" /> : initials(name)}
    </span>
  )
}

/** Avatar + name (+ optional subtitle) in one line. */
export function PersonChip({ name, sub, size = 24 }: { name: string; sub?: ReactNode; size?: number }) {
  if (!name) return <span className="muted">—</span>
  return (
    <span className="person-chip">
      <Avatar name={name} size={size} />
      <span className="person-chip-text">
        <span className="person-chip-name">{name}</span>
        {sub && <span className="person-chip-sub">{sub}</span>}
      </span>
    </span>
  )
}
