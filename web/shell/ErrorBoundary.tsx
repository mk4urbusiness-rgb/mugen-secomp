// Catches a crashing page so the rest of the app keeps working.
import { AlertTriangle, RotateCcw } from 'lucide-react'
import { Component } from 'react'
import type { ReactNode } from 'react'

export class ErrorBoundary extends Component<{ children?: ReactNode; label?: string }, { error: Error | null }> {
  state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error, info: any) {
    console.error(`[secomp] ${this.props.label || 'page'} crashed:`, error, info?.componentStack)
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="card error-card">
        <div className="card-body">
          <div className="row" style={{ alignItems: 'flex-start', gap: 14 }}>
            <div className="modal-icon" style={{ background: 'var(--danger-bg)', color: 'var(--danger)' }}>
              <AlertTriangle size={18} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="strong" style={{ fontSize: 15 }}>
                This part of the demo hit a problem
              </div>
              <div className="muted small mt-8">{this.props.label ? `${this.props.label}: ` : ''}{String(this.state.error?.message || this.state.error)}</div>
              <div className="row mt-16">
                <button className="btn btn-secondary btn-sm" onClick={() => this.setState({ error: null })}>
                  <RotateCcw size={14} /> Try again
                </button>
                <a className="btn btn-ghost btn-sm" href="/">
                  Go to the start
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>
    )
  }
}
