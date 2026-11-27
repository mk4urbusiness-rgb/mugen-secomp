// Safe Markdown renderer: headings, paragraphs (single newlines kept), lists (2 levels), blockquotes,
// tables, code, hr, **bold**, *italic*, ~~strike~~, `code`, [links](/path) and bare URLs. Raw HTML is shown as text.
import { Fragment } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { cx } from './format'

function safeHref(href: string): string | null {
  const h = href.trim()
  if (/^(https?:|mailto:|tel:)/i.test(h)) return h
  if (h.startsWith('/') || h.startsWith('#')) return h
  if (/^[a-z][a-z0-9+.-]*:/i.test(h)) return null // javascript:, data: …
  return h
}

function MdLink({ href, children }: { href: string; children: ReactNode }) {
  const h = safeHref(href)
  if (!h) return <>{children}</>
  if (h.startsWith('/')) return <Link to={h}>{children}</Link>
  return (
    <a href={h} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  )
}

const INLINE = /(`[^`\n]+`)|(\*\*(?!\s)[^*]+?\*\*|__(?!\s)[^_]+?__)|(~~[^~\n]+~~)|(\[[^\]\n]+\]\([^)\s]+\))|((?<![\w*])\*(?![\s*])[^*\n]+?\*(?![\w*])|(?<![\w_])_(?![\s_])[^_\n]+?_(?![\w_]))|(https?:\/\/[^\s<>()"']+[^\s<>()"'.,;:!?])/g

function inline(text: string, key = 'i'): ReactNode[] {
  const out: ReactNode[] = []
  let last = 0
  let n = 0
  const re = new RegExp(INLINE.source, 'g')
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index))
    const tok = m[0]
    const k = `${key}-${n++}`
    if (m[1]) out.push(<code key={k}>{tok.slice(1, -1)}</code>)
    else if (m[2]) out.push(<strong key={k}>{inline(tok.slice(2, -2), k)}</strong>)
    else if (m[3]) out.push(<del key={k}>{inline(tok.slice(2, -2), k)}</del>)
    else if (m[4]) {
      const mm = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(tok)!
      out.push(
        <MdLink key={k} href={mm[2]}>
          {inline(mm[1], k)}
        </MdLink>,
      )
    } else if (m[5]) out.push(<em key={k}>{inline(tok.slice(1, -1), k)}</em>)
    else if (m[6])
      out.push(
        <MdLink key={k} href={tok}>
          {tok}
        </MdLink>,
      )
    last = m.index + tok.length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

/** Paragraph text: keep single line breaks. */
function lines(text: string, key: string): ReactNode[] {
  const parts = text.split('\n')
  const out: ReactNode[] = []
  parts.forEach((p, i) => {
    if (i) out.push(<br key={`${key}-br${i}`} />)
    out.push(<Fragment key={`${key}-l${i}`}>{inline(p, `${key}-${i}`)}</Fragment>)
  })
  return out
}

type ListItem = { text: string; children: ListItem[]; ordered: boolean; checked?: boolean | null }

const LIST_RE = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/
const TABLE_SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/

function splitRow(line: string): string[] {
  let s = line.trim()
  if (s.startsWith('|')) s = s.slice(1)
  if (s.endsWith('|')) s = s.slice(0, -1)
  return s.split('|').map((c) => c.trim())
}

function renderList(items: ListItem[], ordered: boolean, key: string): ReactNode {
  const Tag = ordered ? 'ol' : 'ul'
  return (
    <Tag key={key} className={cx(items.some((i) => i.checked !== null && i.checked !== undefined) && 'md-tasklist')}>
      {items.map((it, i) => (
        <li key={`${key}-${i}`}>
          {it.checked !== null && it.checked !== undefined && <input type="checkbox" checked={it.checked} readOnly />}
          {inline(it.text, `${key}-${i}`)}
          {it.children.length > 0 && renderList(it.children, it.children[0].ordered, `${key}-${i}-c`)}
        </li>
      ))}
    </Tag>
  )
}

export function parseMarkdown(src: string): ReactNode[] {
  const text = String(src ?? '').replace(/\r\n?/g, '\n')
  const ls = text.split('\n')
  const out: ReactNode[] = []
  let i = 0
  let b = 0
  while (i < ls.length) {
    const line = ls[i]
    const key = `b${b++}`
    if (!line.trim()) {
      i++
      continue
    }
    // fenced code
    const fence = /^\s*```(\w*)/.exec(line)
    if (fence) {
      const buf: string[] = []
      i++
      while (i < ls.length && !/^\s*```/.test(ls[i])) buf.push(ls[i++])
      i++
      out.push(
        <pre key={key} className="md-code">
          <code>{buf.join('\n')}</code>
        </pre>,
      )
      continue
    }
    // heading
    const h = /^(#{1,6})\s+(.*)$/.exec(line)
    if (h) {
      const level = Math.min(h[1].length + 1, 6)
      const H = `h${level}` as any
      out.push(<H key={key}>{inline(h[2].replace(/\s+#+\s*$/, ''), key)}</H>)
      i++
      continue
    }
    // hr
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      out.push(<hr key={key} />)
      i++
      continue
    }
    // table
    if (line.includes('|') && i + 1 < ls.length && TABLE_SEP.test(ls[i + 1]) && ls[i + 1].includes('-')) {
      const head = splitRow(line)
      const aligns = splitRow(ls[i + 1]).map((c) => (c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : undefined))
      i += 2
      const rows: string[][] = []
      while (i < ls.length && ls[i].includes('|') && ls[i].trim()) rows.push(splitRow(ls[i++]))
      out.push(
        <div key={key} className="md-table-wrap">
          <table className="md-table">
            <thead>
              <tr>
                {head.map((c, j) => (
                  <th key={j} style={{ textAlign: aligns[j] as any }}>
                    {inline(c, `${key}h${j}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri}>
                  {head.map((_, j) => (
                    <td key={j} style={{ textAlign: aligns[j] as any }}>
                      {inline(r[j] ?? '', `${key}r${ri}c${j}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      )
      continue
    }
    // blockquote
    if (/^\s*>/.test(line)) {
      const buf: string[] = []
      while (i < ls.length && /^\s*>/.test(ls[i])) buf.push(ls[i++].replace(/^\s*>\s?/, ''))
      out.push(
        <blockquote key={key} className="md-quote">
          {parseMarkdown(buf.join('\n'))}
        </blockquote>,
      )
      continue
    }
    // list
    if (LIST_RE.test(line)) {
      const root: ListItem[] = []
      const baseIndent = (LIST_RE.exec(line)![1] || '').length
      let ordered = /\d/.test(LIST_RE.exec(line)![2])
      while (i < ls.length) {
        const m = LIST_RE.exec(ls[i])
        if (!m) {
          // continuation line of the previous item
          if (ls[i].trim() && /^\s{2,}/.test(ls[i]) && root.length) {
            const last = root[root.length - 1]
            const target = last.children.length ? last.children[last.children.length - 1] : last
            target.text += ' ' + ls[i].trim()
            i++
            continue
          }
          break
        }
        const indent = m[1].length
        let body = m[3]
        let checked: boolean | null = null
        const cb = /^\[([ xX])\]\s+(.*)$/.exec(body)
        if (cb) {
          checked = cb[1] !== ' '
          body = cb[2]
        }
        const item: ListItem = { text: body, children: [], ordered: /\d/.test(m[2]), checked }
        if (indent > baseIndent + 1 && root.length) root[root.length - 1].children.push(item)
        else root.push(item)
        i++
      }
      out.push(renderList(root, ordered, key))
      continue
    }
    // paragraph
    const buf: string[] = []
    while (i < ls.length && ls[i].trim() && !/^(#{1,6})\s+/.test(ls[i]) && !/^\s*```/.test(ls[i]) && !/^\s*>/.test(ls[i]) && !(LIST_RE.test(ls[i]) && buf.length === 0) && !(ls[i].includes('|') && i + 1 < ls.length && TABLE_SEP.test(ls[i + 1]))) {
      if (buf.length && LIST_RE.test(ls[i])) break
      buf.push(ls[i++])
    }
    if (!buf.length) {
      buf.push(ls[i++])
    }
    out.push(<p key={key}>{lines(buf.join('\n'), key)}</p>)
  }
  return out
}

export function Markdown({ text, children, className, compact }: { text?: string | null; children?: string; className?: string; compact?: boolean }) {
  const src = text ?? children ?? ''
  return <div className={cx('md', compact && 'md-compact', className)}>{parseMarkdown(src)}</div>
}
