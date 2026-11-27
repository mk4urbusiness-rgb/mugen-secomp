// Overlays and navigation widgets: Modal, Drawer, ConfirmButton, Tabs, Dropdown, MenuItem.
import { AlertTriangle, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { Button, renderIcon } from './base'
import type { ButtonProps, IconLike } from './base'
import { cx } from './format'

function useEscape(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return
    const fn = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', fn)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', fn)
      document.body.style.overflow = prev
    }
  }, [open])
}

export function Modal({ open, onClose, title, subtitle, children, footer, width = 560, icon }: { open: boolean; onClose: () => void; title?: ReactNode; subtitle?: ReactNode; children?: ReactNode; footer?: ReactNode; width?: number; icon?: IconLike }) {
  useEscape(open, onClose)
  if (!open) return null
  return createPortal(
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ maxWidth: width }} role="dialog" aria-modal="true">
        <div className="modal-head">
          {icon && <span className="modal-icon">{renderIcon(icon, 18)}</span>}
          <div className="modal-titles">
            {title && <div className="modal-title">{title}</div>}
            {subtitle && <div className="modal-subtitle">{subtitle}</div>}
          </div>
          <button className="modal-x" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}

export function Drawer({ open, onClose, title, subtitle, children, footer, width = 520 }: { open: boolean; onClose: () => void; title?: ReactNode; subtitle?: ReactNode; children?: ReactNode; footer?: ReactNode; width?: number }) {
  useEscape(open, onClose)
  if (!open) return null
  return createPortal(
    <div className="overlay overlay-drawer" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="drawer" style={{ width: `min(${width}px, 100vw)` }} role="dialog" aria-modal="true">
        <div className="drawer-head">
          <div className="modal-titles">
            {title && <div className="modal-title">{title}</div>}
            {subtitle && <div className="modal-subtitle">{subtitle}</div>}
          </div>
          <button className="modal-x" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <div className="drawer-body">{children}</div>
        {footer && <div className="drawer-foot">{footer}</div>}
      </aside>
    </div>,
    document.body,
  )
}

/** A button that asks "Are you sure?" before running onConfirm. */
export function ConfirmButton({ onConfirm, confirm = 'Are you sure?', title = 'Please confirm', confirmLabel = 'Yes, continue', children, variant = 'danger', confirmVariant, icon, size, disabled }: { onConfirm: () => any; confirm?: ReactNode; title?: ReactNode; confirmLabel?: ReactNode; children?: ReactNode; variant?: ButtonProps['variant']; confirmVariant?: ButtonProps['variant']; icon?: IconLike; size?: ButtonProps['size']; disabled?: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant={variant} icon={icon} size={size} disabled={disabled} onClick={() => setOpen(true)}>
        {children}
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={title}
        icon={AlertTriangle}
        width={440}
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              variant={confirmVariant || (variant === 'danger' ? 'danger' : 'primary')}
              autoFocus
              onClick={async () => {
                await onConfirm()
                setOpen(false)
              }}
            >
              {confirmLabel}
            </Button>
          </>
        }
      >
        <div className="confirm-text">{confirm}</div>
      </Modal>
    </>
  )
}

// ------------------------------------------------------------------ Tabs
export interface TabDef {
  key?: string
  id?: string
  value?: string
  label: ReactNode
  count?: number
  badge?: ReactNode
  icon?: IconLike
  content?: ReactNode
  /** Navigate to this path when clicked (route-based tabs). */
  to?: string
}

/** Controlled (value + onChange) or uncontrolled (content inside each tab). */
export function Tabs({ tabs, value, active, onChange, children, className, variant = 'line' }: { tabs: TabDef[]; value?: string; active?: string; onChange?: (key: string) => void; children?: ReactNode; className?: string; variant?: 'line' | 'pills' }) {
  const keys = tabs.map((t, i) => t.key ?? t.id ?? t.value ?? String(i))
  const [inner, setInner] = useState(keys[0])
  const navigate = useNavigate()
  const cur = value ?? active ?? (keys.includes(inner) ? inner : keys[0])
  const idx = Math.max(0, keys.indexOf(cur))
  const content = tabs[idx]?.content
  return (
    <div className={cx('tabs', `tabs-${variant}`, className)}>
      <div className="tab-bar" role="tablist">
        {tabs.map((t, i) => (
          <button
            key={keys[i]}
            role="tab"
            aria-selected={i === idx}
            className={cx('tab', i === idx && 'is-active')}
            onClick={() => {
              if (t.to) navigate(t.to)
              setInner(keys[i])
              onChange?.(keys[i])
            }}
          >
            {renderIcon(t.icon, 15)}
            <span>{t.label}</span>
            {t.count !== undefined && <span className="tab-count">{t.count}</span>}
            {t.badge}
          </button>
        ))}
      </div>
      {content !== undefined && <div className="tab-panel">{content}</div>}
      {children}
    </div>
  )
}

// ------------------------------------------------------------------ Dropdown
export function Dropdown({ trigger, children, align = 'right', width = 240, className }: { trigger: ReactNode; children: ReactNode | ((close: () => void) => ReactNode); align?: 'left' | 'right'; width?: number; className?: string }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const fn = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', fn)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', fn)
      document.removeEventListener('keydown', esc)
    }
  }, [open])
  const close = () => setOpen(false)
  return (
    <div className={cx('dropdown', className)} ref={ref}>
      <div className="dropdown-trigger" onClick={() => setOpen((o) => !o)}>
        {trigger}
      </div>
      {open && (
        <div className={cx('dropdown-menu', `align-${align}`)} style={{ width }} onClick={(e) => (e.target as HTMLElement).closest('[data-close]') && close()}>
          {typeof children === 'function' ? (children as any)(close) : children}
        </div>
      )}
    </div>
  )
}

export function MenuItem({ icon, children, onClick, to, danger, active, hint }: { icon?: IconLike; children: ReactNode; onClick?: () => any; to?: string; danger?: boolean; active?: boolean; hint?: ReactNode }) {
  const navigate = useNavigate()
  return (
    <button className={cx('menu-item', danger && 'is-danger', active && 'is-active')} data-close onClick={() => (to ? navigate(to) : onClick?.())}>
      {renderIcon(icon, 15)}
      <span className="menu-item-label">{children}</span>
      {hint && <span className="menu-item-hint">{hint}</span>}
    </button>
  )
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <div className="menu-label">{children}</div>
}

export function MenuDivider() {
  return <div className="menu-divider" />
}
