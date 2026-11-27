// Shared web types (docs/DEMO.md §4). Module builders import from here.
import type { ComponentType, ReactNode } from 'react'

export interface Rec<T = any> {
  id: string
  orgId: string | null
  type: string
  data: T
  createdAt: string
  updatedAt: string
}

export type Role =
  | 'firm_admin'
  | 'consultant'
  | 'privacy_manager'
  | 'privacy_analyst'
  | 'auditor'
  | 'executive'
  | 'link'
  | 'employee'
  | 'public'

/** Sidebar groups: Home · 1 Scope · 2 Discover & assess · 3 Design · 4 Operate · 5 Assure · Settings */
export type NavGroup = 'home' | 'phase1' | 'phase2' | 'phase3' | 'phase4' | 'phase5' | 'settings'

export interface NavItem {
  label: string
  /** Relative to /o/:orgId/ (or /firm/ for firmNav). '' = the home page. */
  path: string
  group?: NavGroup
  /** A lucide-react icon component, e.g. BookOpen */
  icon?: ComponentType<any>
  /** Lower comes first inside its group (default 50). */
  order?: number
  /** Only show for these roles (default: everyone). */
  roles?: Role[] | string[]
  badge?: string | number
}

export interface RouteDef {
  /** Relative path, react-router syntax: 'ropa', 'ropa/:activityId'. '' = home (index). */
  path: string
  element: ReactNode
}

export interface EmployeePage {
  path: string
  label: string
  element: ReactNode
  icon?: ComponentType<any>
  /** One line shown on the portal home card. */
  description?: string
}

export interface PublicContact {
  id: string
  kind: string
  name: string
  email: string
  phone?: string
}

export interface PublicOrg {
  id: string
  name: string
  slug: string
  legalName: string
  country: string
  city: string
  region: 'in' | 'eu' | string
  website: string
  sector: string
  description: string
  dsrPublishedDays: number
  brandColor?: string | null
  frameworks: string[]
  contacts: PublicContact[]
  entities: Array<{ id: string; name: string; country: string; kind: string }>
}

/** What a link page receives: props { link: LinkInfo } (also available through useLink()). */
export interface LinkInfo {
  token: string
  id: string
  kind: string
  label: string
  subjectType: string
  subjectId: string
  personId: string | null
  email: string
  name: string
  expiresAt: string
  verifiedAt: string | null
  /** The raw link record. */
  rec: Rec<any>
  org: PublicOrg | null
  /** The org record (full data) — handy for names. */
  orgRec: Rec<any> | null
  person: Rec<any> | null
  subject: Rec<any> | null
  /** Refetch link + subject after you changed something. */
  reload: () => void
}

export interface EmployeeInfo {
  email: string
  person: Rec<any>
  org: PublicOrg
  slug: string
  signOut: () => void
}

export interface WebModule {
  id: string
  nav?: NavItem[]
  /** Pages under /o/:orgId/ */
  routes?: RouteDef[]
  /** Rendered at /l/:token after the demo code step, chosen by link.kind. */
  linkPages?: Record<string, ComponentType<{ link: LinkInfo }>>
  /** Rendered at /p/:orgSlug/<key>. */
  publicPages?: Record<string, ComponentType<{ org: PublicOrg }>>
  /** Optional labels for the public privacy-centre index (/p/:orgSlug). */
  publicLinks?: Array<{ page: string; label: string; description?: string }>
  /** Tabs of the employee portal /e/:orgSlug/<path>. */
  employeePages?: EmployeePage[]
  /** Pages under /firm/ ('' = firm home). */
  firmRoutes?: RouteDef[]
  firmNav?: NavItem[]
}

export interface MeOrg {
  id: string
  name: string
  slug: string
  role: Role
}

export interface Me {
  user: { id: string; name: string; email: string; firmRole: 'admin' | 'consultant' | null; title?: string } | null
  orgs: MeOrg[]
  firmRole: 'admin' | 'consultant' | null
}

export interface Gate {
  phase: 1 | 2 | 3 | 4 | 5
  label: string
  ok: boolean
  detail?: string
  href?: string
  module?: string
}

export interface WorkItem {
  title: string
  due?: string
  severity: 'low' | 'medium' | 'high'
  href: string
  module: string
}

export interface Metric {
  key: string
  label: string
  value: number
  unit?: string
  good?: 'up' | 'down'
  module?: string
}

export interface Overview {
  gates: Gate[]
  workItems: WorkItem[]
  metrics: Metric[]
}
