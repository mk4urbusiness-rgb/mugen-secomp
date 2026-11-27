// Simple SVG/HTML charts: BarChart, Sparkline, HeatMap (0–5 scale), Ring (percentage donut).
import type { ReactNode } from 'react'
import { cx, fmtNumber } from './format'

const TONE_COLOR: Record<string, string> = {
  primary: 'var(--accent)',
  info: 'var(--info)',
  success: 'var(--success)',
  warning: 'var(--warning)',
  danger: 'var(--danger)',
  ai: 'var(--ai)',
  neutral: 'var(--muted-2)',
}
export function toneColor(t?: string) {
  if (!t) return TONE_COLOR.primary
  return TONE_COLOR[t] || t
}

export interface BarDatum {
  label: string
  value: number
  tone?: string
  color?: string
  hint?: string
}

/** Vertical bars (SVG) by default; horizontal = labelled rows (best for long labels). */
export function BarChart({ data, height = 180, unit = '', max, horizontal, showValues = true, onBarClick }: { data: BarDatum[]; height?: number; unit?: string; max?: number; horizontal?: boolean; showValues?: boolean; onBarClick?: (d: BarDatum) => void }) {
  const list = data || []
  const top = Math.max(max ?? 0, ...list.map((d) => Number(d.value) || 0), 1)
  if (!list.length) return <div className="muted small">No data yet.</div>
  if (horizontal) {
    return (
      <div className="hbar">
        {list.map((d, i) => (
          <div key={i} className={cx('hbar-row', onBarClick && 'is-clickable')} onClick={onBarClick ? () => onBarClick(d) : undefined} title={d.hint}>
            <div className="hbar-label">{d.label}</div>
            <div className="hbar-track">
              <div className="hbar-fill" style={{ width: `${((Number(d.value) || 0) / top) * 100}%`, background: d.color || toneColor(d.tone) }} />
            </div>
            {showValues && (
              <div className="hbar-value">
                {fmtNumber(d.value)}
                {unit}
              </div>
            )}
          </div>
        ))}
      </div>
    )
  }
  const W = Math.max(320, list.length * 64)
  const H = height
  const padB = 34
  const padT = 18
  const bw = Math.min(44, (W / list.length) * 0.6)
  const step = W / list.length
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} width="100%" height={H} preserveAspectRatio="xMidYMid meet" role="img">
      {[0.25, 0.5, 0.75, 1].map((g) => (
        <line key={g} x1={0} x2={W} y1={padT + (H - padB - padT) * (1 - g)} y2={padT + (H - padB - padT) * (1 - g)} className="chart-grid" />
      ))}
      {list.map((d, i) => {
        const v = Number(d.value) || 0
        const h = ((H - padB - padT) * v) / top
        const x = i * step + (step - bw) / 2
        const y = H - padB - h
        return (
          <g key={i} onClick={onBarClick ? () => onBarClick(d) : undefined} style={onBarClick ? { cursor: 'pointer' } : undefined}>
            <title>{`${d.label}: ${fmtNumber(v)}${unit}`}</title>
            <rect x={x} y={y} width={bw} height={Math.max(h, v ? 2 : 0)} rx={4} fill={d.color || toneColor(d.tone)} />
            {showValues && (
              <text x={x + bw / 2} y={y - 5} textAnchor="middle" className="chart-value">
                {fmtNumber(v)}
                {unit}
              </text>
            )}
            <text x={i * step + step / 2} y={H - 12} textAnchor="middle" className="chart-label">
              {d.label.length > 12 ? d.label.slice(0, 11) + '…' : d.label}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

export function Sparkline({ values, width = 120, height = 32, tone = 'primary', fill = true }: { values: number[]; width?: number; height?: number; tone?: string; fill?: boolean }) {
  const v = (values || []).map((x) => Number(x) || 0)
  if (v.length < 2) return <svg width={width} height={height} />
  const min = Math.min(...v)
  const max = Math.max(...v)
  const span = max - min || 1
  const pts = v.map((x, i) => [(i / (v.length - 1)) * (width - 4) + 2, height - 3 - ((x - min) / span) * (height - 6)])
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')
  const color = toneColor(tone)
  const last = pts[pts.length - 1]
  return (
    <svg width={width} height={height} className="sparkline" viewBox={`0 0 ${width} ${height}`}>
      {fill && <path d={`${d} L${last[0]},${height} L${pts[0][0]},${height} Z`} fill={color} opacity={0.12} />}
      <path d={d} fill="none" stroke={color} strokeWidth={1.8} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={last[0]} cy={last[1]} r={2.6} fill={color} />
    </svg>
  )
}

const HEAT = ['#f1f5f9', '#dcfce7', '#fef9c3', '#fde68a', '#fdba74', '#fca5a5']
const HEAT_TEXT = ['#94a3b8', '#166534', '#854d0e', '#92400e', '#9a3412', '#991b1b']

export function heatColor(level: number) {
  const l = Math.max(0, Math.min(5, Math.round(Number(level) || 0)))
  return { background: HEAT[l], color: HEAT_TEXT[l] }
}

/** rows × cols grid. values[r][c] is shown in the cell; colour comes from level(v,r,c) (default: the value, 0–5). */
export function HeatMap({ rows, cols, values, level, display, onCellClick, rowTitle, colTitle }: { rows: ReactNode[]; cols: ReactNode[]; values: number[][]; level?: (v: number, r: number, c: number) => number; display?: (v: number, r: number, c: number) => ReactNode; onCellClick?: (r: number, c: number, v: number) => void; rowTitle?: ReactNode; colTitle?: ReactNode }) {
  return (
    <div className="heatmap-wrap">
      {colTitle && <div className="heatmap-coltitle">{colTitle}</div>}
      <div className="heatmap-body">
        {rowTitle && <div className="heatmap-rowtitle">{rowTitle}</div>}
        <table className="heatmap">
          <thead>
            <tr>
              <th />
              {cols.map((c, j) => (
                <th key={j}>{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <th>{r}</th>
                {cols.map((_, j) => {
                  const v = values?.[i]?.[j] ?? 0
                  const lv = level ? level(v, i, j) : v
                  return (
                    <td key={j} style={heatColor(lv)} className={cx(onCellClick && 'is-clickable')} onClick={onCellClick ? () => onCellClick(i, j, v) : undefined}>
                      {display ? display(v, i, j) : v || ''}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/** Percentage donut. */
export function Ring({ value, size = 64, stroke = 7, tone, label }: { value: number; size?: number; stroke?: number; tone?: string; label?: ReactNode }) {
  const pct = Math.max(0, Math.min(100, Number(value) || 0))
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const t = tone || (pct >= 80 ? 'success' : pct >= 40 ? 'primary' : 'warning')
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--border)" strokeWidth={stroke} fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r} stroke={toneColor(t)} strokeWidth={stroke} fill="none" strokeDasharray={`${(c * pct) / 100} ${c}`} strokeLinecap="round" transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </svg>
      <div className="ring-label">{label ?? `${Math.round(pct)}%`}</div>
    </div>
  )
}
