// Wizard — one question per screen, with a progress bar and Back / Next.
import { ArrowLeft, ArrowRight, Check } from 'lucide-react'
import { useState } from 'react'
import type { ReactNode } from 'react'
import { Button } from './base'
import { cx } from './format'

export interface WizardStep {
  key?: string
  title: ReactNode
  help?: ReactNode
  /** The question UI. Either content or render(). */
  content?: ReactNode
  render?: () => ReactNode
  /** false disables Next. */
  valid?: boolean
  optional?: boolean
}

export function Wizard({ steps, step, onStep, onFinish, onCancel, finishLabel = 'Finish', nextLabel = 'Next', loading, header, className }: { steps: WizardStep[]; step?: number; onStep?: (i: number) => void; onFinish: () => any; onCancel?: () => void; finishLabel?: ReactNode; nextLabel?: ReactNode; loading?: boolean; header?: ReactNode; className?: string }) {
  const [inner, setInner] = useState(0)
  const cur = Math.max(0, Math.min(step ?? inner, steps.length - 1))
  const go = (i: number) => {
    setInner(i)
    onStep?.(i)
  }
  const s = steps[cur]
  if (!s) return null
  const last = cur === steps.length - 1
  const pct = Math.round(((cur + 1) / steps.length) * 100)
  return (
    <div className={cx('wizard', className)}>
      {header}
      <div className="wizard-progress">
        <div className="wizard-progress-top">
          <span>
            Question {cur + 1} of {steps.length}
          </span>
          <span>{pct}%</span>
        </div>
        <div className="progress-track">
          <div className="progress-fill fill-primary" style={{ width: `${pct}%` }} />
        </div>
      </div>
      <div className="wizard-step" key={s.key ?? cur}>
        <h2 className="wizard-title">
          {s.title}
          {s.optional && <span className="wizard-optional">optional</span>}
        </h2>
        {s.help && <div className="wizard-help">{s.help}</div>}
        <div className="wizard-content">{s.render ? s.render() : s.content}</div>
      </div>
      <div className="wizard-foot">
        {onCancel && cur === 0 ? (
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        ) : (
          <Button variant="ghost" icon={ArrowLeft} onClick={() => go(cur - 1)} disabled={cur === 0}>
            Back
          </Button>
        )}
        <div className="wizard-dots">
          {steps.map((_, i) => (
            <span key={i} className={cx('wizard-dot', i < cur && 'is-done', i === cur && 'is-current')} />
          ))}
        </div>
        {last ? (
          <Button variant="primary" icon={Check} onClick={onFinish} loading={loading} disabled={s.valid === false}>
            {finishLabel}
          </Button>
        ) : (
          <Button variant="primary" iconRight={ArrowRight} onClick={() => go(cur + 1)} disabled={s.valid === false}>
            {nextLabel}
          </Button>
        )}
      </div>
    </div>
  )
}
