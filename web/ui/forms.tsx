// Form controls. All onChange callbacks receive the VALUE (not the event):
// <TextInput value={name} onChange={setName} />, <Select value={v} onChange={setV} options={[...]} />.
import { Check, Search, X } from 'lucide-react'
import { useId } from 'react'
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react'
import { cx, humanize } from './format'

export type Option = { value: string; label: ReactNode; hint?: ReactNode; disabled?: boolean }
export type OptionsInput = Array<Option | string | { key: string; label: ReactNode } | { id: string; name?: ReactNode; label?: ReactNode; title?: ReactNode }>

/** Accepts ['a','b'], [{value,label}], [{key,label}] or [{id,name}] (records: map them first). */
export function normalizeOptions(options: OptionsInput | undefined): Option[] {
  return (options || []).map((o: any) => {
    if (typeof o === 'string') return { value: o, label: humanize(o) }
    if ('value' in o) return { value: String(o.value), label: o.label ?? String(o.value), hint: o.hint, disabled: o.disabled }
    if ('key' in o) return { value: String(o.key), label: o.label ?? o.title ?? String(o.key), hint: o.hint }
    if ('id' in o) return { value: String(o.id), label: o.label ?? o.name ?? o.title ?? o.data?.name ?? String(o.id) }
    return { value: String(o), label: String(o) }
  })
}

export function Field({ label, hint, error, required, children, className, inline }: { label?: ReactNode; hint?: ReactNode; error?: ReactNode; required?: boolean; children?: ReactNode; className?: string; inline?: boolean }) {
  return (
    <div className={cx('field', inline && 'field-inline', error && 'has-error', className)}>
      {label && (
        <label className="field-label">
          {label}
          {required && <span className="req">*</span>}
        </label>
      )}
      <div className="field-control">{children}</div>
      {error ? <div className="field-error">{error}</div> : hint ? <div className="field-hint">{hint}</div> : null}
    </div>
  )
}

/** A row of fields side by side (wraps on small screens). */
export function FormRow({ children, cols }: { children?: ReactNode; cols?: number }) {
  return (
    <div className="form-row" style={cols ? { gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` } : undefined}>
      {children}
    </div>
  )
}

interface InputBase {
  placeholder?: string
  disabled?: boolean
  autoFocus?: boolean
  className?: string
  style?: CSSProperties
  name?: string
  id?: string
  onEnter?: () => void
  onBlur?: () => void
}

export function TextInput({ value, onChange, type = 'text', placeholder, disabled, autoFocus, className, style, name, id, onEnter, onBlur, prefix, maxLength }: InputBase & { value: string | null | undefined; onChange: (v: string) => void; type?: string; prefix?: ReactNode; maxLength?: number }) {
  const input = (
    <input
      id={id}
      name={name}
      className={cx('input', className)}
      style={prefix ? undefined : style}
      type={type}
      value={value ?? ''}
      placeholder={placeholder}
      disabled={disabled}
      autoFocus={autoFocus}
      maxLength={maxLength}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onBlur}
      onKeyDown={onEnter ? (e: KeyboardEvent) => e.key === 'Enter' && onEnter() : undefined}
    />
  )
  if (!prefix) return input
  return (
    <div className="input-affix" style={style}>
      <span className="input-prefix">{prefix}</span>
      {input}
    </div>
  )
}

export function TextArea({ value, onChange, rows = 4, placeholder, disabled, autoFocus, className, style, onBlur, mono }: InputBase & { value: string | null | undefined; onChange: (v: string) => void; rows?: number; mono?: boolean }) {
  return (
    <textarea
      className={cx('input', 'textarea', mono && 'mono', className)}
      style={style}
      rows={rows}
      value={value ?? ''}
      placeholder={placeholder}
      disabled={disabled}
      autoFocus={autoFocus}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onBlur}
    />
  )
}

export function Select({ value, onChange, options, placeholder, disabled, className, style, allowEmpty = true }: { value: string | null | undefined; onChange: (v: string) => void; options: OptionsInput; placeholder?: string; disabled?: boolean; className?: string; style?: CSSProperties; allowEmpty?: boolean }) {
  const opts = normalizeOptions(options)
  const v = value ?? ''
  const known = opts.some((o) => o.value === v)
  return (
    <select className={cx('input', 'select', className)} style={style} value={v} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
      {(placeholder !== undefined || (allowEmpty && !known)) && <option value="">{placeholder ?? 'Choose…'}</option>}
      {!known && v && <option value={v}>{humanize(v)}</option>}
      {opts.map((o) => (
        <option key={o.value} value={o.value} disabled={o.disabled}>
          {typeof o.label === 'string' || typeof o.label === 'number' ? o.label : o.value}
        </option>
      ))}
    </select>
  )
}

/** Checkbox chips: click to toggle each option. */
export function MultiSelect({ value, onChange, options, disabled, max }: { value: string[] | null | undefined; onChange: (v: string[]) => void; options: OptionsInput; disabled?: boolean; max?: number }) {
  const opts = normalizeOptions(options)
  const cur = Array.isArray(value) ? value : []
  const toggle = (v: string) => {
    if (disabled) return
    if (cur.includes(v)) onChange(cur.filter((x) => x !== v))
    else if (!max || cur.length < max) onChange([...cur, v])
  }
  return (
    <div className={cx('chips', disabled && 'is-disabled')}>
      {opts.map((o) => {
        const on = cur.includes(o.value)
        return (
          <button type="button" key={o.value} className={cx('chip', on && 'is-on')} onClick={() => toggle(o.value)} disabled={disabled || o.disabled} aria-pressed={on} title={typeof o.hint === 'string' ? o.hint : undefined}>
            <span className="chip-box">{on && <Check size={11} strokeWidth={3} />}</span>
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

/** Single choice as large radio cards (good for one-question-per-screen wizards). */
export function RadioCards({ value, onChange, options, cols = 1 }: { value: string | null | undefined; onChange: (v: string) => void; options: OptionsInput; cols?: number }) {
  const opts = normalizeOptions(options)
  return (
    <div className="radio-cards" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {opts.map((o) => (
        <button type="button" key={o.value} className={cx('radio-card', value === o.value && 'is-on')} onClick={() => onChange(o.value)} disabled={o.disabled}>
          <span className="radio-dot" />
          <span className="radio-text">
            <span className="radio-label">{o.label}</span>
            {o.hint && <span className="radio-hint">{o.hint}</span>}
          </span>
        </button>
      ))}
    </div>
  )
}

export function Checkbox({ checked, onChange, label, hint, disabled }: { checked: boolean | null | undefined; onChange: (v: boolean) => void; label?: ReactNode; hint?: ReactNode; disabled?: boolean }) {
  const id = useId()
  return (
    <label className={cx('checkbox', disabled && 'is-disabled')} htmlFor={id}>
      <input id={id} type="checkbox" checked={!!checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="checkbox-box">{checked && <Check size={12} strokeWidth={3} />}</span>
      {(label || hint) && (
        <span className="checkbox-text">
          {label && <span>{label}</span>}
          {hint && <span className="checkbox-hint">{hint}</span>}
        </span>
      )}
    </label>
  )
}

export function Toggle({ checked, onChange, label, disabled, hint }: { checked: boolean | null | undefined; onChange: (v: boolean) => void; label?: ReactNode; disabled?: boolean; hint?: ReactNode }) {
  return (
    <label className={cx('toggle', checked && 'is-on', disabled && 'is-disabled')}>
      <button type="button" role="switch" aria-checked={!!checked} className="toggle-track" disabled={disabled} onClick={() => onChange(!checked)}>
        <span className="toggle-thumb" />
      </button>
      {(label || hint) && (
        <span className="toggle-text">
          {label && <span>{label}</span>}
          {hint && <span className="checkbox-hint">{hint}</span>}
        </span>
      )}
    </label>
  )
}

/** value: 'yyyy-mm-dd' or an ISO date-time; onChange gives 'yyyy-mm-dd' ('' when cleared). */
export function DateInput({ value, onChange, disabled, min, max, className }: { value: string | null | undefined; onChange: (v: string) => void; disabled?: boolean; min?: string; max?: string; className?: string }) {
  const v = value ? String(value).slice(0, 10) : ''
  return <input type="date" className={cx('input', 'date', className)} value={v} disabled={disabled} min={min} max={max} onChange={(e) => onChange(e.target.value)} />
}

export function NumberInput({ value, onChange, min, max, step, placeholder, disabled, suffix, className }: { value: number | null | undefined; onChange: (v: number | null) => void; min?: number; max?: number; step?: number; placeholder?: string; disabled?: boolean; suffix?: ReactNode; className?: string }) {
  const input = (
    <input
      type="number"
      className={cx('input', 'number', className)}
      value={value === null || value === undefined || Number.isNaN(value) ? '' : value}
      min={min}
      max={max}
      step={step}
      placeholder={placeholder}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
    />
  )
  if (!suffix) return input
  return (
    <div className="input-affix">
      {input}
      <span className="input-suffix">{suffix}</span>
    </div>
  )
}

export function SearchInput({ value, onChange, placeholder = 'Search…', autoFocus, style }: { value: string; onChange: (v: string) => void; placeholder?: string; autoFocus?: boolean; style?: CSSProperties }) {
  return (
    <div className="search" style={style}>
      <Search size={15} className="search-icon" />
      <input className="input search-input" value={value} placeholder={placeholder} autoFocus={autoFocus} onChange={(e) => onChange(e.target.value)} />
      {value && (
        <button className="search-clear" onClick={() => onChange('')} aria-label="Clear search">
          <X size={14} />
        </button>
      )}
    </div>
  )
}
