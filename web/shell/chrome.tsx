// Shared top-bar pieces: brand mark, Demo badge, outbox link with count, client switcher, user menu.
import { Building2, ChevronDown, FlaskConical, LogOut, Mail, RefreshCw, ShieldCheck, Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, onMutate, signOut, useMe } from '../api'
import { Avatar, Dropdown, MenuDivider, MenuItem, MenuLabel, roleLabel, toast } from '../ui'
import { hashIndex } from '../ui/format'

const ORG_COLORS = ['#4f46e5', '#db2777', '#0d9488', '#16a34a', '#d97706', '#7c3aed', '#2563eb', '#dc2626']
export function orgColor(name: string, brand?: string) {
  return brand || ORG_COLORS[hashIndex(name || '?', ORG_COLORS.length)]
}

export function OrgMark({ name, brand, size = 26 }: { name: string; brand?: string; size?: number }) {
  const letters = String(name || '?')
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase()
  return (
    <span className="tb-org-dot" style={{ background: orgColor(name, brand), width: size, height: size, fontSize: Math.round(size * 0.44) }}>
      {letters}
    </span>
  )
}

export function BrandMark({ sub }: { sub?: string }) {
  return (
    <Link to="/" className="sb-brand" style={{ textDecoration: 'none' }}>
      <span className="sb-logo">
        <ShieldCheck size={17} />
      </span>
      <span className="sb-brand-text">
        Secomp
        {sub && <small>{sub}</small>}
      </span>
    </Link>
  )
}

export function DemoBadge() {
  return (
    <span className="demo-badge" title="Demo data — nothing here is real. Emails go to the demo mailbox.">
      <FlaskConical size={11} /> Demo
    </span>
  )
}

const SEEN_KEY = 'secomp_outbox_seen'
function readSeen() {
  try {
    return Number(localStorage.getItem(SEEN_KEY) || 0)
  } catch {
    return 0
  }
}
export function markOutboxSeen(n: number) {
  try {
    localStorage.setItem(SEEN_KEY, String(n))
  } catch {}
}

export function OutboxLink() {
  const [count, setCount] = useState<number | null>(null)
  useEffect(() => {
    let alive = true
    const load = () =>
      api
        .get<{ items: any[] }>('/api/outbox?limit=500', { quiet: true })
        .then((r) => alive && setCount(r.items.length))
        .catch(() => {})
    load()
    const off = onMutate(load)
    return () => {
      alive = false
      off()
    }
  }, [])
  const fresh = count !== null && count > readSeen()
  return (
    <Link to="/outbox" className="tb-icon-link" title="Demo mailbox — every email the app sends lands here">
      <Mail size={16} />
      <span className="tb-hide-sm">Mailbox</span>
      {count !== null && <span className={`tb-count ${fresh ? 'is-new' : ''}`}>{count}</span>}
    </Link>
  )
}

export function OrgSwitcher({ current, brand }: { current: { id: string; name: string } | null; brand?: string }) {
  const { me } = useMe()
  const navigate = useNavigate()
  const orgs = me?.orgs || []
  return (
    <Dropdown
      align="left"
      width={300}
      trigger={
        <button className="tb-switch" title="Switch client">
          {current && <OrgMark name={current.name} brand={brand} />}
          <span className="tb-client-name">{current?.name || 'Choose a client'}</span>
          <ChevronDown size={15} className="muted" />
        </button>
      }
    >
      <MenuLabel>Your clients</MenuLabel>
      {orgs.map((o) => (
        <MenuItem key={o.id} active={o.id === current?.id} onClick={() => navigate(`/o/${o.id}`)} hint={roleLabel(o.role)}>
          <span className="row">
            <OrgMark name={o.name} size={20} />
            {o.name}
          </span>
        </MenuItem>
      ))}
      {me?.firmRole && (
        <>
          <MenuDivider />
          <MenuItem icon={Building2} to="/firm">
            Firm workspace
          </MenuItem>
        </>
      )}
    </Dropdown>
  )
}

export function UserMenu({ role }: { role?: string }) {
  const { me } = useMe()
  const navigate = useNavigate()
  const u = me?.user
  if (!u) return null
  const shownRole = role || (u.firmRole === 'admin' ? 'firm_admin' : u.firmRole === 'consultant' ? 'consultant' : '')
  return (
    <Dropdown
      width={260}
      trigger={
        <button className="tb-user">
          <Avatar name={u.name} size={28} />
          <span className="tb-hide-sm" style={{ textAlign: 'left' }}>
            <div className="tb-user-name">{u.name}</div>
            <div className="tb-user-role">{roleLabel(shownRole) || u.title}</div>
          </span>
          <ChevronDown size={14} className="muted tb-hide-sm" />
        </button>
      }
    >
      <div style={{ padding: '8px 10px 6px' }}>
        <div className="strong">{u.name}</div>
        <div className="muted small">{u.email}</div>
        {u.title && <div className="muted tiny">{u.title}</div>}
      </div>
      <MenuDivider />
      <MenuItem icon={Users} to="/login">
        Switch demo user
      </MenuItem>
      {me?.firmRole && (
        <MenuItem icon={Building2} to="/firm">
          Firm workspace
        </MenuItem>
      )}
      <MenuItem icon={Mail} to="/outbox">
        Demo mailbox
      </MenuItem>
      <MenuItem
        icon={RefreshCw}
        onClick={async () => {
          if (!window.confirm('Reset all demo data? Everything goes back to the starting state.')) return
          toast('Resetting the demo data…', 'info')
          await api.post('/api/dev/reset', {})
          toast('Demo data reset', 'success')
          setTimeout(() => window.location.reload(), 400)
        }}
      >
        Reset demo data
      </MenuItem>
      <MenuDivider />
      <MenuItem
        icon={LogOut}
        danger
        onClick={async () => {
          await signOut()
          navigate('/login')
        }}
      >
        Sign out
      </MenuItem>
    </Dropdown>
  )
}
