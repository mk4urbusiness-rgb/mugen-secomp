// Shared server types for the Secomp demo. See docs/DEMO.md §3 and §5.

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

export interface User {
  name: string
  email: string
  password: string
  firmRole: 'admin' | 'consultant' | null
  title?: string
}

export interface Org {
  name: string
  slug: string
  legalName?: string
  country?: string
  city?: string
  region?: 'in' | 'eu'
  sector?: string
  size?: string
  website?: string
  description?: string
  serviceLevel?: 'managed' | 'self_serve'
  primaryConsultantId?: string | null
  dsrPublishedDays?: number
  catalogVersion?: string
  setupComplete?: boolean
  frameworks?: string[]
  [k: string]: any
}

export interface Link {
  token: string
  kind: string
  subjectType: string
  subjectId: string
  personId?: string | null
  email: string
  name?: string
  label: string
  expiresAt: string
  revoked: boolean
  verifiedAt: string | null
}

export interface Person {
  name: string
  email: string
  phone?: string
  departmentId?: string | null
  title?: string
  isEmployee?: boolean
  managerId?: string | null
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

// The law library (built by the catalog builder in server/catalog). Loose on purpose.
export interface Catalog {
  version: string
  frameworks: Array<{ id: string; name: string; shortName: string; jurisdiction: string; kind: string; description: string; requirements: Array<{ id: string; ref: string; title: string; text: string; domain: string; effectiveFrom?: string }> }>
  domains: Array<{ id: string; title: string }>
  controls: Array<{ id: string; title: string; domain: string; description: string; mappings: string[] }>
  applicabilityQuestions: any[]
  countries: Array<{ code: string; name: string; eea: boolean; euAdequacy: 'full' | 'partial' | 'none'; ukAdequacy: 'full' | 'partial' | 'none'; lawNotes?: string }>
  localisationRules: any[]
  dataCategories: Array<{ key: string; label: string; special: boolean }>
  subjectCategories: Array<{ key: string; label: string }>
  lawfulBases: Array<{ key: string; regime: string; label: string; ref: string }>
  dpiaCriteria: any[]
  notificationRules: any[]
  dsrRules: any[]
  retentionRules: any[]
  languages: any[]
  deadlines: any[]
  sectors: any[]
  policyTemplates: any[]
  noticeSections: any[]
  vendorQuestionnaires: Record<string, any[]>
  dpaClauses: any[]
  sccModules: any[]
  cookies: any[]
  trainingModules: any[]
  regulatorySources: any[]
  ropaQuestions: any[]
  [k: string]: any
}

export interface TaskInput {
  title: string
  detail?: string
  module: string
  refType?: string
  refId?: string
  assigneePersonId?: string
  assigneeUserId?: string
  dueAt?: string
  priority?: 'low' | 'normal' | 'high' | 'urgent'
}

export interface CtxUser {
  id: string
  name: string
  email: string
  firmRole: 'admin' | 'consultant' | null
}

export interface Ctx {
  now: Date
  user: CtxUser | null
  role: Role
  org: Rec<Org> | null
  link?: Rec<Link>
  /** Employee portal: the signed-in employee (person record), when known. */
  person?: Rec<Person> | null
  actor: string
  store: typeof import('./store').store
  mail(to: string, subject: string, body: string, opts?: { kind?: string; link?: string }): void
  createLink(opts: { kind: string; subjectType: string; subjectId: string; personId?: string; email: string; name?: string; label: string; days?: number }): { url: string; token: string; link: Rec<Link> }
  ai: {
    text(opts: { task: string; system?: string; prompt?: string; fallback: () => string }): Promise<string>
    json<T = any>(opts: { task: string; system?: string; prompt?: string; fallback: () => T }): Promise<T>
  }
  catalog: Catalog
  modules: ServerModule[]
  task(t: TaskInput): Rec
  hash(value: unknown): string
}

export type ActionFn = (ctx: Ctx, body: any) => any | Promise<any>

export interface ServerModule {
  id: string
  actions?: Record<string, ActionFn>
  linkActions?: Record<string, ActionFn>
  publicActions?: Record<string, ActionFn>
  employeeActions?: Record<string, ActionFn>
  gates?: (ctx: Ctx) => Gate[]
  workItems?: (ctx: Ctx) => WorkItem[]
  metrics?: (ctx: Ctx) => Metric[]
  seed?: (ctx: Ctx) => void | Promise<void>
  onOrgCreated?: (ctx: Ctx) => void | Promise<void>
  publicTypes?: string[]
  rawRoutes?: Record<string, (req: Request, params: Record<string, string>) => Response | Promise<Response>>
  jobs?: Array<{ id: string; everySeconds: number; run: (ctx: Ctx) => void | Promise<void> }>
}
