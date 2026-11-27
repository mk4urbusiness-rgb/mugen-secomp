// toast(message, tone) — small notifications, top-right. <ToastHost /> is mounted once in main.tsx.
import { AlertTriangle, CheckCircle2, Info, Sparkles, X, XCircle } from 'lucide-react'
import { useEffect, useState } from 'react'

export type ToastTone = 'success' | 'info' | 'warning' | 'danger' | 'error' | 'ai'
type Item = { id: number; message: string; tone: ToastTone }

let items: Item[] = []
const subs = new Set<() => void>()
const recent = new Map<string, number>()
let nextId = 1

function emit() {
  for (const s of subs) s()
}

function dismiss(id: number) {
  items = items.filter((t) => t.id !== id)
  emit()
}

export function toast(message: string, tone: ToastTone = 'success') {
  const msg = String(message ?? '')
  const key = `${tone}:${msg}`
  const now = Date.now()
  if ((recent.get(key) || 0) > now - 2500) return
  recent.set(key, now)
  const t: Item = { id: nextId++, message: msg, tone: tone === 'error' ? 'danger' : tone }
  items = [...items, t].slice(-5)
  emit()
  setTimeout(() => dismiss(t.id), t.tone === 'danger' ? 6500 : 3800)
}
toast.success = (m: string) => toast(m, 'success')
toast.info = (m: string) => toast(m, 'info')
toast.warning = (m: string) => toast(m, 'warning')
toast.error = (m: string) => toast(m, 'danger')

const ICON: Record<string, any> = { success: CheckCircle2, info: Info, warning: AlertTriangle, danger: XCircle, ai: Sparkles }

export function ToastHost() {
  const [, setN] = useState(0)
  useEffect(() => {
    const fn = () => setN((n) => n + 1)
    subs.add(fn)
    return () => {
      subs.delete(fn)
    }
  }, [])
  return (
    <div className="toast-host" role="status" aria-live="polite">
      {items.map((t) => {
        const Icon = ICON[t.tone] || Info
        return (
          <div key={t.id} className={`toast toast-${t.tone}`}>
            <Icon size={18} className="toast-icon" />
            <div className="toast-msg">{t.message}</div>
            <button className="toast-x" onClick={() => dismiss(t.id)} aria-label="Dismiss">
              <X size={14} />
            </button>
          </div>
        )
      })}
    </div>
  )
}
