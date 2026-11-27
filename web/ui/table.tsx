// Table: columns [{ key, label, render?, width?, align? }], rows (records or plain objects).
// Without render, a cell shows row[key] — or row.data[key] for records — nicely formatted.
import { ChevronDown, ChevronsUpDown, ChevronUp } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { cx, displayValue } from './format'
import { EmptyState } from './layout'

export interface Column<T = any> {
  key: string
  label: ReactNode
  render?: (row: T, index: number) => ReactNode
  width?: number | string
  align?: 'left' | 'right' | 'center'
  /** Value used for sorting (defaults to the raw cell value). false = not sortable. */
  sort?: ((row: T) => any) | false
  className?: string
}

export function cellValue(row: any, key: string): any {
  if (!row) return undefined
  if (key.includes('.')) return key.split('.').reduce((o, k) => (o == null ? undefined : o[k]), row)
  if (key in row && key !== 'data') return row[key]
  if (row.data && typeof row.data === 'object') return row.data[key]
  return undefined
}

export function Table<T = any>({ columns, rows, onRowClick, empty = 'Nothing here yet.', rowKey, dense, loading, maxHeight, rowClassName, className }: { columns: Column<T>[]; rows: T[]; onRowClick?: (row: T) => void; empty?: ReactNode; rowKey?: (row: T, i: number) => string; dense?: boolean; loading?: boolean; maxHeight?: number | string; rowClassName?: (row: T) => string | undefined; className?: string }) {
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null)
  const sorted = useMemo(() => {
    const list = Array.isArray(rows) ? rows : []
    if (!sort) return list
    const col = columns.find((c) => c.key === sort.key)
    if (!col) return list
    const get = typeof col.sort === 'function' ? col.sort : (r: any) => cellValue(r, col.key)
    return [...list].sort((a, b) => {
      const va = get(a)
      const vb = get(b)
      if (va == null && vb == null) return 0
      if (va == null) return 1
      if (vb == null) return -1
      if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * sort.dir
      return String(Array.isArray(va) ? va.join(',') : va).localeCompare(String(Array.isArray(vb) ? vb.join(',') : vb), undefined, { numeric: true }) * sort.dir
    })
  }, [rows, sort, columns])

  const toggle = (c: Column<T>) => {
    if (c.sort === false) return
    setSort((s) => (!s || s.key !== c.key ? { key: c.key, dir: 1 } : s.dir === 1 ? { key: c.key, dir: -1 } : null))
  }

  return (
    <div className={cx('table-wrap', className)} style={maxHeight ? { maxHeight, overflowY: 'auto' } : undefined}>
      <table className={cx('table', dense && 'table-dense', onRowClick && 'table-clickable')}>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} style={{ width: c.width, textAlign: c.align }} className={cx(c.sort !== false && 'is-sortable', c.className)} onClick={() => toggle(c)}>
                <span className="th-inner">
                  {c.label}
                  {c.sort !== false && c.label !== '' && (
                    <span className="th-sort">{sort?.key === c.key ? sort.dir === 1 ? <ChevronUp size={12} /> : <ChevronDown size={12} /> : <ChevronsUpDown size={12} />}</span>
                  )}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {loading && !sorted.length
            ? [0, 1, 2].map((i) => (
                <tr key={`sk${i}`} className="skeleton-row">
                  {columns.map((c) => (
                    <td key={c.key}>
                      <span className="skeleton" />
                    </td>
                  ))}
                </tr>
              ))
            : sorted.map((row: any, i) => (
                <tr key={rowKey ? rowKey(row, i) : row?.id ?? i} onClick={onRowClick ? () => onRowClick(row) : undefined} className={rowClassName?.(row)}>
                  {columns.map((c) => {
                    let content: ReactNode
                    if (c.render) content = c.render(row, i)
                    else {
                      const v = cellValue(row, c.key)
                      const s = displayValue(v)
                      content = s === '' ? <span className="muted">—</span> : s
                    }
                    return (
                      <td key={c.key} style={{ textAlign: c.align }} className={c.className}>
                        {content}
                      </td>
                    )
                  })}
                </tr>
              ))}
        </tbody>
      </table>
      {!loading && !sorted.length && (typeof empty === 'string' ? <EmptyState title={empty} compact /> : empty)}
    </div>
  )
}
