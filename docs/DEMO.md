# Secomp demo — build contract

**Goal:** a working, good-looking DEMO of the whole Secomp product so the founder can click through every part and understand it. Seeded with realistic data (Nirvaya Health and two more clients) so every screen has content on first launch.

**Non-goals (do NOT spend time on):** security hardening, real authentication, MFA, CSRF, rate limits, tenant-isolation tests, automated test suites, performance, production deployment, real email, real external integrations. Keep code simple and direct.

**Feature reference:** `docs/MODULES.md` describes what each module does and which screens it has — use it for FEATURES ONLY; ignore its acceptance tests, security and architecture details (this file overrides). Product tone and journeys: `../how-the-app-works.md` (plain words).

---

## 1. Stack and commands

- Bun 1.4, TypeScript. Server in `server/`, client in `web/` — React 19 + `react-router-dom` 7 + `lucide-react` icons, bundled by Bun's HTML import (`import index from '../web/index.html'` in `Bun.serve` routes).
- SQLite via `bun:sqlite`, one **generic records table** (below). File: `data/secomp.sqlite`.
- AI is **mocked** by default (templated text built from the record data, with a short artificial delay). Optional live mode with `ANTHROPIC_API_KEY` + `SECOMP_AI=live`.
- `bun install` · `bun run dev` (hot reload, port 3000, seeds the DB automatically if empty) · `bun run seed` (wipe + reseed) · open http://localhost:3000.

## 2. Folder layout and ownership

```
server/
  index.ts            Bun.serve: HTML routes + /api router            (foundation)
  core/               store, api router, auth, ctx, ai, mail, links, util (foundation)
  catalog/            law library data + index.ts exporting `catalog` (catalog builder)
  modules/index.ts    static list of the 20 server modules            (foundation, pre-filled)
  modules/<id>.ts     one server module                               (module groups)
  seed/base.ts        firm, users, 3 orgs, spine data for each        (foundation)
  seed/index.ts       resets DB, runs base seed, then every module's seed (foundation)
web/
  index.html main.tsx App.tsx styles.css api.ts                        (foundation)
  ui/                 UI kit components                                (foundation)
  shell/              OrgShell, FirmShell, ExternalShell, LinkPage, PublicPage, EmployeePortal shell (foundation)
  pages/              core pages: Login, Clients, People, Departments, Members, Tasks, ActivityLog, Outbox (foundation)
  modules/index.ts    static list of the 20 web modules                (foundation, pre-filled)
  modules/<id>/       one web module: index.tsx + pages                (module groups)
```

Module ids (20): `onboarding, governance, gap, discovery, ropa, flows, dpia, vendors, policies, notices, contracts, rights, incidents, consent, retention, pbd, training, assurance, regwatch, firm`.

Each builder edits ONLY its own files. Module groups never edit `server/core`, `web/ui`, `web/shell`, `web/pages`, the registries or other modules. If something is missing in core, implement a local helper inside your module.

## 3. Server contract

### 3.1 Generic store (`server/core/store.ts`)

One table: `records(id TEXT PRIMARY KEY, org_id TEXT, type TEXT, data TEXT /*JSON*/, created_at TEXT, updated_at TEXT)` with an index on `(org_id, type)`.

```ts
export interface Rec<T = any> { id: string; orgId: string | null; type: string; data: T; createdAt: string; updatedAt: string }
export const store: {
  list<T = any>(type: string, orgId: string | null, where?: Partial<T> | ((d: T, r: Rec<T>) => boolean)): Rec<T>[]  // newest first
  get<T = any>(id: string): Rec<T> | null
  find<T = any>(type: string, orgId: string | null, where: Partial<T> | ((d: T) => boolean)): Rec<T> | null
  create<T = any>(type: string, orgId: string | null, data: T, opts?: { id?: string; actor?: string; at?: string; silent?: boolean }): Rec<T>
  update<T = any>(id: string, patch: Partial<T>, opts?: { actor?: string; silent?: boolean }): Rec<T>   // shallow merge into data
  remove(id: string, opts?: { actor?: string }): void
}
```
Every create/update/remove (except types `audit`, `outbox`, `ai_usage` or `silent`) also writes an `audit` record `{ action, recType, recId, actor, summary }`.

### 3.2 Context passed to module code (`server/core/ctx.ts`)

```ts
interface Ctx {
  now: Date
  user: { id: string; name: string; email: string; firmRole: 'admin' | 'consultant' | null } | null
  role: 'firm_admin' | 'consultant' | 'privacy_manager' | 'privacy_analyst' | 'auditor' | 'executive' | 'link' | 'employee' | 'public'
  org: Rec<Org> | null          // the current client org
  link?: Rec<Link>              // for link actions
  actor: string                 // display name for audit
  store: typeof store
  mail(to: string, subject: string, body: string, opts?: { kind?: string; link?: string }): void   // → 'outbox' record (demo mailbox)
  createLink(opts: { kind: string; subjectType: string; subjectId: string; personId?: string; email: string; name?: string; label: string; days?: number }): { url: string; token: string; link: Rec<Link> }  // also mails it
  ai: {
    text(opts: { task: string; system?: string; prompt?: string; fallback: () => string }): Promise<string>   // mock → fallback(); live → Claude; records ai_usage
    json<T>(opts: { task: string; prompt?: string; fallback: () => T }): Promise<T>
  }
  catalog: Catalog              // server/catalog
  modules: ServerModule[]       // all modules (for aggregation: gates, workItems, metrics)
  task(t: { title: string; detail?: string; module: string; refType?: string; refId?: string; assigneePersonId?: string; assigneeUserId?: string; dueAt?: string; priority?: 'low' | 'normal' | 'high' | 'urgent' }): Rec
  hash(value: unknown): string  // SHA-256 of canonical JSON
}
```

### 3.3 Server module definition (`server/core/module.ts`)

```ts
export function defineServerModule(m: ServerModule): ServerModule
interface ServerModule {
  id: string
  actions?: Record<string, (ctx: Ctx, body: any) => any | Promise<any>>        // POST /api/orgs/:orgId/actions/<id>/<name>
  linkActions?: Record<string, (ctx: Ctx, body: any) => any | Promise<any>>    // POST /api/links/:token/actions/<id>/<name>   (ctx.link, ctx.org set)
  publicActions?: Record<string, (ctx: Ctx, body: any) => any | Promise<any>>  // POST /api/public/:orgSlug/actions/<id>/<name> (ctx.org set)
  employeeActions?: Record<string, (ctx: Ctx, body: any) => any | Promise<any>>// POST /api/employee/:orgSlug/actions/<id>/<name> (body.email identifies the employee)
  gates?: (ctx: Ctx) => Gate[]          // { phase: 1|2|3|4|5, label: string, ok: boolean, detail?: string, href?: string }
  workItems?: (ctx: Ctx) => WorkItem[]  // { title: string, due?: string, severity: 'low'|'medium'|'high', href: string, module: string }
  metrics?: (ctx: Ctx) => Metric[]      // { key: string, label: string, value: number, unit?: string, good?: 'up'|'down' }
  seed?: (ctx: Ctx) => void | Promise<void>       // called once per seeded org (ctx.org set) after the base seed — create this module's demo records
  onOrgCreated?: (ctx: Ctx) => void | Promise<void>
}
```
Hrefs are client paths like `/o/<orgId>/ropa/<activityId>`.

### 3.4 API routes (`server/core/api.ts`) — all JSON

| Method & path | Purpose |
| :--- | :--- |
| `POST /api/auth/login {email, password}` · `POST /api/auth/logout` · `GET /api/me` | demo sign-in (every password is `demo`); cookie `secomp_user=<userId>`; `/api/me` → `{ user, orgs: [{ id, name, slug, role }], firmRole }` |
| `GET /api/auth/as?email=…` | demo one-click sign-in (sets cookie, redirects to `/`) |
| `GET /api/orgs` · `POST /api/orgs {name, …}` · `GET /api/orgs/:orgId` · `PATCH /api/orgs/:orgId` | clients; creating runs every module's `onOrgCreated` |
| `GET /api/orgs/:orgId/records/:type?where={json}` → `{ items }` | list records of a type for the org |
| `GET/PATCH/DELETE /api/orgs/:orgId/records/:type/:id` · `POST /api/orgs/:orgId/records/:type` | generic CRUD (body = data; PATCH merges) |
| `POST /api/orgs/:orgId/actions/:module/:action` | module action → its return value as JSON |
| `GET /api/orgs/:orgId/overview` | aggregated `{ gates, workItems, metrics }` from all modules |
| `GET /api/firm/overview` | per org: name, readiness per phase, metrics, work item counts |
| `GET /api/links/:token` → `{ link, org, person, subject }` · `POST /api/links/:token/verify {code}` (any 6 digits accepted; the demo code is shown) · `POST /api/links/:token/actions/:module/:action` · `GET /api/links/:token/records/:type?where=` | link holders |
| `GET /api/public/:orgSlug` → `{ org }` · `POST /api/public/:orgSlug/actions/:module/:action` · `GET /api/public/:orgSlug/records/:type?where=` (only `document` records with status `published`, and types modules mark public via `publicTypes`) | public pages |
| `POST /api/employee/:orgSlug/start {email}` → `{ ok, person, demoCode }` · `POST /api/employee/:orgSlug/actions/:module/:action` · `GET /api/employee/:orgSlug/records/:type?where=` | employee portal |
| `GET /api/catalog` | the whole catalog |
| `GET /api/outbox` · `GET /api/activity?orgId=` | demo mailbox; audit log |
| `POST /api/dev/reset` | wipe + reseed |
| `GET /p/:orgSlug/consent.js` (raw JS) | served by the consent module via `rawRoutes` (see 3.5) |

Errors: `throw new ApiError(status, message)` → `{ error: message }`.

### 3.5 Extras
- `ServerModule.publicTypes?: string[]` — record types readable on public endpoints.
- `ServerModule.rawRoutes?: Record<string, (req: Request, params: Record<string, string>) => Response>` — e.g. `'/p/:orgSlug/consent.js'`.
- `ServerModule.jobs?: Array<{ id: string; everySeconds: number; run: (ctx: Ctx) => void | Promise<void> }>` — the server runs them on intervals (demo clocks, reminders).

## 4. Web contract

### 4.1 Web module definition (`web/modules/<id>/index.tsx`)

```ts
import type { WebModule } from '../../shell/types'
export const module: WebModule = {
  id: 'ropa',
  nav: [{ label: 'Register (ROPA)', path: 'ropa', group: 'phase2', icon: BookOpen, order: 10 }],
  routes: [{ path: 'ropa', element: <Register /> }, { path: 'ropa/:activityId', element: <ActivityPage /> }],   // relative to /o/:orgId/
  linkPages: { process_owner: ProcessOwnerPage, hod: HodPage, signer: SignerPage },   // rendered at /l/:token after the demo code step; props { link: LinkInfo }
  publicPages: { request: RequestPortal },          // /p/:orgSlug/<key>; props { org: PublicOrg }
  employeePages: [{ path: 'training', label: 'Training', element: <EmployeeTraining /> }],  // /e/:orgSlug/<path>
  firmRoutes: [{ path: 'queue', element: <Queue /> }], firmNav: [{ label: 'Work queue', path: 'queue', icon: ListChecks }],  // /firm/<path>
}
```
Nav groups: `home`, `phase1` (Scope), `phase2` (Discover & assess), `phase3` (Design), `phase4` (Operate), `phase5` (Assure), `settings`. The onboarding module provides the org home route `path: ''`.

### 4.2 API helpers (`web/api.ts`)
```ts
api.get<T>(path) / api.post<T>(path, body) / api.patch<T>(path, body) / api.del(path)   // throw on error; errors toast automatically
useMe() → { me, loading, reload }
useOrg() → { org, orgId, reload }                      // inside /o/:orgId
useRecords<T>(type, where?) → { items: Rec<T>[], loading, reload }
useRecord<T>(type, id) → { rec: Rec<T> | null, loading, reload }
useAction(module, action) → (body?) => Promise<any>    // POST action, then you call reload()
useCatalog() → catalog (cached)
records.create(type, data) / records.update(type, id, patch) / records.remove(type, id)   // for the current org
linkApi(token) / publicApi(slug) / employeeApi(slug) → same helpers scoped to those endpoints
```

### 4.3 UI kit (`web/ui/`) — use it everywhere for a consistent, decent look
`Page` (title, subtitle, actions, back link), `Section`, `Card` (title, actions, footer), `Grid`, `Stat` (label, value, delta, tone), `Table` (columns: {key, label, render?, width?}, rows, onRowClick, empty), `Badge` (tone: neutral|info|success|warning|danger|ai), `StatusPill` (status → colour map for draft/assigned/in_progress/submitted/flow_mapping/evaluation/approved/signed/needs_update/proposed/published/open/closed/overdue/pass/fail), `Button` (variant: primary|secondary|ghost|danger, icon, loading), `IconButton`, `Tabs`, `Modal`, `Drawer`, `ConfirmButton`, `Field` + `TextInput`, `TextArea`, `Select`, `MultiSelect` (checkbox chips), `Checkbox`, `Toggle`, `DateInput`, `NumberInput`, `FormRow`, `Wizard` (steps, one question per screen, progress), `ProgressBar`, `Countdown` (deadline → "5h 12m left", amber/red), `AiCard` (title, body/markdown, confidence, reason, onAccept, onDismiss, "AI draft" badge), `Markdown` (safe renderer), `KeyValue`, `Timeline`, `EmptyState`, `Callout` (info|warning|success), `BarChart`, `Sparkline`, `HeatMap` (rows × cols with 0–5 values), `Avatar`, `Tag`, `Toolbar`, `SearchInput`, `toast(message, tone)`.

Design: clean modern SaaS look — light theme with a soft grey background, white cards, 8px radius, subtle shadows, indigo accent, readable 14px base type, a dark sidebar with phase group headings and icons, top bar with client name + client switcher + "Demo" badge + user menu. Must look good at 1280px and acceptable at tablet width.

## 5. Records — shared types (seeded by `server/seed/base.ts`)

Ids are readable in seeds (e.g. `org_nirvaya`, `act_nv01`). Org records have `orgId = null` and their `id` is the orgId everywhere else.

| type | data fields |
| :--- | :--- |
| `firm` | name |
| `user` | name, email, password ('demo'), firmRole ('admin'\|'consultant'\|null), title |
| `membership` (orgId set) | userId, role ('privacy_manager'\|'privacy_analyst'\|'auditor'\|'executive') |
| `org` | name, slug, legalName, country, region ('in'\|'eu'), sector, size, website, description, serviceLevel ('managed'\|'self_serve'), primaryConsultantId, dsrPublishedDays, catalogVersion, setupComplete |
| `entity` | name, country, kind ('parent'\|'subsidiary'\|'branch'\|'liaison_office') |
| `contact` | kind ('dpo'\|'grievance_officer'\|'eu_representative'\|'uk_representative'\|'privacy_contact'), name, email, phone |
| `department` | name, parentId (null for top level), headPersonId |
| `person` | name, email, phone, departmentId, title, isEmployee, managerId |
| `system` | name, kind ('application'\|'database'\|'file_share'\|'saas'\|'cloud_storage'\|'data_warehouse'\|'paper'\|'other'), provider, country, region, ownerPersonId, description, hosting, source ('manual'\|'discovery'\|'import'\|'ai_proposed') |
| `vendor` | name, website, country, services, role ('processor'\|'sub_processor'\|'controller'\|'joint_controller'), tier ('1'\|'2'\|'3'\|null), dpaStatus ('none'\|'requested'\|'in_review'\|'signed'\|'not_required'), status, contactName, contactEmail |
| `activity` | ref, name, departmentId, entityId, recordType ('controller'\|'processor'\|'joint_controller'\|'unknown'), roleConfirmed, purpose, description, lawfulBasisGdpr, lawfulBasisDpdp, subjectCategories[], dataCategories[], specialCategories, children, volumeBand, sources[], automatedDecisions, profiling, retentionPeriod, retentionDays, retentionTrigger, deletionMethod, securityMeasures, status ('draft'\|'assigned'\|'in_progress'\|'submitted'\|'flow_mapping'\|'evaluation'\|'approved'\|'signed'\|'needs_update'), processOwnerPersonId, signingAuthorityPersonId, systemIds[], vendorIds[], answers {}, inferredFields[], version, signedAt, signedBy, signedHash |
| `flow` | activityId, sourceType ('system'\|'vendor'\|'entity'\|'external'), sourceId, sourceLabel, destType, destId, destLabel, sourceCountry, destCountry, dataCategories[], mechanism ('none'\|'adequacy'\|'scc'\|'bcr'\|'idta'\|'uk_addendum'\|'dpdp_permitted'\|'intra_country'), description |
| `risk` | sourceModule, sourceType, sourceId, title, description, likelihood (1–5), impact (1–5), score, treatment, ownerPersonId, status ('proposed'\|'open'\|'accepted'\|'mitigated'\|'closed'\|'rejected'), origin ('human'\|'ai') |
| `task` | title, detail, module, refType, refId, assigneeUserId, assigneePersonId, dueAt, priority, status ('open'\|'done') |
| `document` | kind ('policy'\|'standard'\|'procedure'\|'notice'\|'cookie_notice'\|'contract'\|'report'), key, version, title, language, audience, bodyMd, status ('draft'\|'in_review'\|'approved'\|'published'\|'retired'), publishedAt, requiresAttestation, contentHash |
| `finding` | entityType, entityId, severity, text, status ('open'\|'responded'\|'closed'), raisedBy, response |
| `link` | token, kind, subjectType, subjectId, personId, email, name, label, expiresAt, revoked, verifiedAt |
| `outbox` | to, subject, body, kind, link |
| `audit` | action, recType, recId, actor, summary |

Module-specific types are prefixed with the module id: `dpia.assessment`, `rights.request`, `consent.ledger`, …

## 6. Demo people and orgs (base seed)

- Firm **Secomp Advisory**. Users (password `demo`): **Midhun** `admin@secomp.demo` (firm admin), **Anil Kumar** `anil@secomp.demo` (consultant).
- **Nirvaya Health** (`org_nirvaya`, slug `nirvaya`, Pune, women's-health app, GDPR + DPDP, managed by Anil) — from `../Understanding/walkthrough-nirvaya-femtech-dpia.md`: Ananya Iyer `ananya@nirvaya.demo` (privacy manager / DPO), Rhea Dsouza `rhea@nirvaya.demo` (analyst), Imran Qureshi `imran@nirvaya.demo` (auditor), Vikram Sethi `vikram@nirvaya.demo` (executive/CEO); departments and heads, people incl. ~20 employees, systems, vendors, entities (India + an EU representative contact), activities NV-01…NV-07 at different workflow stages, flows (Frankfurt→Pune, EU→US analytics, India→US analytics, India→US crash logs, Ireland→India support).
- **Kaveri Lifeline Hospitals** (`org_kaveri`, slug `kaveri`, Bengaluru hospital group with a Frankfurt liaison office) — lighter data from `../Understanding/walkthrough-kaveri-hospital-dpia.md`; privacy manager `lakshmi@kaveri.demo`.
- **Peridot Credit** (`org_peridot`, slug `peridot`, cloud lender, DPDP + RBI, self-serve) — minimal data; privacy manager `neha@peridot.demo`.

## 7. Catalog (`server/catalog/index.ts` → `export const catalog: Catalog`)

```ts
interface Catalog {
  version: string                     // '2026.10'
  frameworks: Array<{ id: string; name: string; shortName: string; jurisdiction: 'EU'|'UK'|'IN'|'GLOBAL'; kind: 'law'|'standard'|'directions'; description: string; requirements: Array<{ id: string; ref: string; title: string; text: string; domain: string; effectiveFrom?: string }> }>
  domains: Array<{ id: string; title: string }>
  controls: Array<{ id: string; title: string; domain: string; description: string; mappings: string[] }>   // requirement ids
  applicabilityQuestions: Array<{ key: string; section: 'entity'|'regulated'|'data'|'technical'; text: string; help?: string; type: 'boolean'|'single'|'multi'|'text'; options?: Array<{ value: string; label: string }>; showIf?: { key: string; equals: any } }>
  countries: Array<{ code: string; name: string; eea: boolean; euAdequacy: 'full'|'partial'|'none'; ukAdequacy: 'full'|'partial'|'none'; lawNotes?: string }>
  localisationRules: Array<{ key: string; regime: string; title: string; dataCategories: string[]; effect: string; detail: string }>
  dataCategories: Array<{ key: string; label: string; special: boolean }>
  subjectCategories: Array<{ key: string; label: string }>
  lawfulBases: Array<{ key: string; regime: 'gdpr'|'uk_gdpr'|'dpdp'; label: string; ref: string }>
  dpiaCriteria: Array<{ key: string; list: 'screening'|'high_risk'; label: string; help?: string; combinationOnly?: boolean; suggestedBy?: string[] }>
  notificationRules: Array<{ key: string; regime: string; recipient: string; deadlineHours: number | null; deadlineText: string; followUpHours?: number; threshold: 'all'|'risk'|'high_risk'|'cyber'; effectiveFrom?: string; content: string[] }>
  dsrRules: Array<{ regime: 'gdpr'|'uk_gdpr'|'dpdp'; rights: Array<{ code: string; label: string; ref: string }>; deadlineDays: number; extensionDays?: number; note: string }>
  retentionRules: Array<{ key: string; law: string; recordType: string; minimum: string; minimumDays?: number; note?: string }>
  languages: Array<{ code: string; name: string; native: string; eighthSchedule: boolean }>
  deadlines: Array<{ key: string; title: string; date: string; status: 'in_force'|'upcoming'|'proposed' }>
  sectors: Array<{ key: string; label: string; regulators: string[] }>
  policyTemplates: Array<{ key: string; title: string; kind: 'policy'|'standard'|'procedure'; summary: string; body: string }>   // markdown with {{placeholders}}
  noticeSections: Array<{ key: string; title: string; gdpr: boolean; dpdp: boolean; help: string }>
  vendorQuestionnaires: Record<'tier1'|'tier2'|'tier3', Array<{ key: string; text: string; type: 'boolean'|'text'|'single'; options?: string[]; riskIf?: any }>>
  dpaClauses: Array<{ key: string; title: string; requirement: string; ref: string; signals: string[]; fallback: string }>
  sccModules: Array<{ module: string; title: string; exporter: 'controller'|'processor'; importer: 'controller'|'processor' }>
  cookies: Array<{ name: string; provider: string; category: 'necessary'|'functional'|'analytics'|'marketing'; purpose: string; duration: string }>
  trainingModules: Array<{ key: string; title: string; audience: string[]; minutes: number; summary: string; body: string; quiz: Array<{ q: string; options: string[]; answer: number }> }>
  regulatorySources: Array<{ key: string; name: string; url: string; jurisdiction: string }>
  ropaQuestions: Array<{ key: string; section: string; text: string; type: 'text'|'textarea'|'single'|'multi'|'boolean'; options?: Array<{ value: string; label: string }>; field?: string; required?: boolean; help?: string }>
}
```

## 8. Demo conventions

- **AI** always via `ctx.ai.text/json` with a good `fallback` that builds a believable, specific draft from the actual record data (names, systems, countries) — never lorem ipsum. Show results with `AiCard` (Accept / Dismiss). Stored proposals carry `origin: 'ai'`.
- **Links & codes:** `ctx.createLink()` creates the link and an outbox email; the link page shows "We sent a code to a•••@… — demo code **246810**" and accepts any 6 digits.
- **Rules** (applicability, transfers, DPIA scores, deadlines, tiers, clocks) are simple deterministic functions in the module — that's the point of the demo.
- Keep every page populated from seed data; every primary button does something real (creates/updates records, runs an action) and shows a toast.
- Plain-language labels and helper text, as in `../how-the-app-works.md`.

## 9. Smoke check (each builder, quick)
- `bun build web/main.tsx --outdir /tmp/<scratch>` succeeds (no errors).
- Start the server on your assigned port, `POST /api/dev/reset`, call your module's main actions with curl, open your pages' data endpoints; stop the server.
- Do NOT write test files.
