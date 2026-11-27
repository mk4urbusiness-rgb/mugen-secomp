# Secomp — build specification

This is the contract every builder follows. Read it fully before writing code.

Product intent lives in three documents one folder up — read the parts relevant to your work:

- `../workflow.md` — the 5 phases / 9 buckets a client must complete for GDPR and DPDP compliance.
- `../automation-plan.md` — what the platform automates for each of the 31 items, what stays human, and the regulatory facts (dates, clocks, penalties) as of October 2026.
- `../how-the-app-works.md` — the end-to-end experience in plain words: roles, sign-in, onboarding, the five phases, five everyday stories, and how each part works. Its section 3 (people), 4 (sign-in), 5 (onboarding), 7 (stories) and 9 (parts) are binding UX requirements.

The older prototype in `../DPIA/` (Bun, vanilla TS, SQLite) is a **reference only**: you may read it for domain logic (applicability questions, ROPA questions, residency rules, DPIA formula, scanner detectors) but this is a fresh codebase — do not copy its files wholesale, and do not import from it.

Brand: the product is called **Secomp**.

---

## 1. Principles (non-negotiable)

1. **Rules decide, AI drafts and reviews, a person confirms.** No AI output changes a legal status, approves, signs or sends anything outside the organisation by itself. AI results are stored with `origin = 'ai'` and a state such as `proposed` until a named person accepts them.
2. **A blank beats a plausible wrong answer.** Never invent facts (countries, retention periods, legal bases). Unknown → empty + a question/task.
3. **Personal data stays with the client.** Scanners report locations, types and counts, never values. Nothing personal is sent to the AI model except where a module explicitly handles a person's own request (and even then, prefer metadata).
4. **Every decision is evidence.** Every write is in the audit log; signatures seal a SHA-256 hash of canonical content; signed-then-edited is detectable.
5. **Type once, use everywhere.** Shared facts live in the spine (section 5) and are read by every module.
6. **Tenant isolation is absolute.** Every query on tenant data is scoped by `org_id`. Another organisation's record answers **404**, never 403.
7. **Deterministic and testable.** Time comes from an injectable clock; AI comes from an injectable provider with a deterministic `mock`; email/SMS go to an outbox. Tests never touch the network.

---

## 2. Tech stack and constraints

- **Runtime:** Bun 1.4 (installed). TypeScript everywhere, `"strict": true`. ES modules.
- **Database:** `bun:sqlite` (WAL mode, foreign keys ON). A production move to PostgreSQL with row-level security is documented, not built: keep SQL simple and portable (no SQLite-only tricks beyond JSON functions), keep every tenant table's `org_id` column, and go through the repository helpers.
- **Server:** `Bun.serve` with `routes` for HTML entry points (Bun bundles TS imported by HTML automatically) and a `fetch` handler that dispatches our own route table for `/api/*`.
- **Client:** vanilla TypeScript SPA (no framework), hash-free path routing via History API, a shared UI kit in `public/ui/`. Light and dark themes via CSS variables and `prefers-color-scheme`.
- **Dependencies:** runtime `@anthropic-ai/sdk`, `zod`; optional small, permissively licensed (MIT/Apache/BSD) helpers only if clearly worth it (for example a QR-code encoder for MFA enrolment). No AGPL/GPL/ELv2/non-commercial code. Dev: `typescript`, `@types/bun`.
- **No network in tests.** Real HTTP calls (website scans, regulatory sources, Anthropic API) are behind injectable fetchers with fixtures in tests.
- **Data directory:** everything runtime goes under `SECOMP_DATA_DIR` (default `./data`): `secomp.sqlite`, `uploads/`, `exports/`.

---

## 3. Repository layout and file ownership

```
secomp/
  package.json  tsconfig.json  bunfig.toml  .gitignore  .env.example  README.md
  docs/
    SPEC.md            ← this file (owner: lead)
    MODULES.md         ← module requirements (owner: lead)
    CORE-API.md        ← written by the foundation builder: the real core API, with examples
    modules/<id>.md    ← each module documents itself (owner: that module)
    core-requests/<id>.md ← a module's requests for core changes (owner: that module)
  src/
    server.ts          ← boot: config, db, migrations, modules, scheduler, Bun.serve
    app.ts             ← createApp(options) → { fetch, routes, ctx factories, jobs, stop }  (used by tests)
    config.ts
    core/              ← owner: foundation builder (modules must NOT edit)
      catalog/types.ts ← catalog contract (already written; extend, don't break)
      catalog/*.ts     ← loader, overlays, versions, queries
      ...              ← see section 4
    catalog/content/   ← catalog content (owner: catalog builders)
    modules/
      index.ts         ← static list of all modules (owner: foundation; pre-filled with all ids)
      <id>/            ← owner: that module's builder
        module.ts      ← export default defineModule({...})
        ...            ← schema, engine, routes, ai tasks, jobs, hooks
        *.test.ts      ← module tests (colocated)
  public/
    index.html  app.ts ← SPA shell (owner: foundation)
    external.html external.ts ← shell for link holders, employees and the public (owner: foundation)
    ui/                ← UI kit + styles (owner: foundation)
    modules/index.ts   ← static client registry (owner: foundation; pre-filled)
    modules/<id>/      ← client pages of a module (owner: that module)
    external/index.ts  ← static registry of external pages (owner: foundation; pre-filled)
    external/<id>/     ← external pages of a module (owner: that module)
  scanner/             ← discovery CLI (owner: discovery module)
  scripts/             ← create-admin (foundation), seed-demo (integration)
  test/                ← core tests, helpers, cross-module e2e (owner: foundation / integration)
```

**Ownership rule:** a builder edits only files it owns. If a module needs something from core, it (a) implements a local helper inside its own folder when reasonable, and (b) writes the request to `docs/core-requests/<id>.md` (what, why, proposed signature). The integration stage applies those requests.

---

## 4. Core platform (foundation builder)

### 4.1 Config and boot
`src/config.ts` reads env vars (with `.env` support via Bun): `PORT` (3000), `SECOMP_DATA_DIR`, `SECOMP_BASE_URL` (http://localhost:3000), `SECOMP_ENV` (`development`|`test`|`production`), `SECOMP_AI_PROVIDER` (`mock` default; `anthropic` when chosen), `ANTHROPIC_API_KEY`, `SECOMP_AI_MODEL` (default `claude-sonnet-5-5`), `SECOMP_SESSION_IDLE_MINUTES` (720), `SECOMP_SESSION_MAX_DAYS` (7), `SECOMP_SIGNUP_ENABLED` (true in development), `SECOMP_MAIL_PROVIDER` (`outbox`), `SECOMP_COOKIE_SECURE` (auto from base URL scheme). `createApp()` takes overrides so tests can inject everything.

### 4.2 Database and migrations
- `openDb(path | ':memory:')`, WAL, `foreign_keys=ON`, busy timeout.
- Migration runner keyed by **owner**: table `schema_migrations(owner TEXT, version INTEGER, applied_at TEXT, PRIMARY KEY(owner, version))`. Core migrations have owner `core`; each module supplies `migrations: { version, sql }[]` and owner = module id. Migrations are append-only.
- Helpers: `tx(db, fn)`, JSON column helpers (`toJson`, `fromJson`), `newId(prefix)` (sortable, e.g. `act_01J…` — time-prefixed random, 26 chars base32), `nowIso(clock)`.
- **Tenant scoping helper:** a `Repo`/query helper that requires `orgId` for tenant tables, so forgetting the scope is hard. Every tenant table has `org_id TEXT NOT NULL` and an index on it.

### 4.3 HTTP layer and route definitions
Routes are plain objects collected from core and modules:

```ts
defineRoute({
  method: 'GET'|'POST'|'PUT'|'PATCH'|'DELETE',
  path: '/api/orgs/:orgId/ropa/activities/:id',
  access: AccessSpec,          // see 4.5
  body?: ZodSchema, query?: ZodSchema,
  rateLimit?: { key: 'ip'|'user'|'link', max: number, windowSec: number },
  handler: async (ctx, req) => Response | object,   // objects are JSON-encoded
})
```
- One dispatcher, **one guard** applied to every route: resolves the actor (session / link session / public), the organisation, checks access, then calls the handler. A route without `access` does not compile.
- Errors: `throw new HttpError(status, code, message)`; validation errors → 400 with field messages; unknown → 500 with a request id (never leak stack traces).
- **CSRF barrier:** every state-changing request must be `application/json` and same-origin (`Origin`/`Sec-Fetch-Site` check). File uploads are base64 inside JSON (max 15 MB per file). The only exception is explicitly flagged public cross-origin endpoints (consent collection, `access.public` with `cors: { orgAllowedOrigins: true }`).
- Rate limits are stored in the database (survive restarts). Sign-in: 10 attempts / 15 min per IP+email. Link and public pages: sensible defaults (e.g. 120/min per link session; 30/min per IP for public form posts).
- Security headers on every response: CSP (`default-src 'self'; img-src 'self' data:; style-src 'self'; frame-ancestors 'none'` — loosen only for the consent script endpoint), `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, HSTS when secure.
- Route metadata is exported so a test can walk every route (see 4.22).

### 4.4 Identity: firms, users, sign-in
- **Firms:** `firms(id, name, created_at)`. A deployment has one or more firms (consultancies). `scripts/create-admin.ts` creates the first firm and firm admin, printing a one-time invite link (not a password).
- **Users:** email (unique, lowercased), name, password hash (`Bun.password.hash`, argon2id), status (`active|disabled`), `firm_id`, firm role (`firm_admin`, `firm_user`, or none for client staff), flags `content_editor` (may approve regulatory-catalog changes), `must_change_password`.
- **Invitations:** admins invite by email → outbox email with a one-time link (72 h). Accepting sets name + password (min 12 chars, not in a small common-password list, not equal to email) and, where required, enrols MFA.
- **Sign-in:** email + password → if MFA enabled, TOTP code (RFC 6238, 30 s, ±1 step) or a recovery code → session. "Forgot password" sends a one-time reset link (30 min) — response is identical whether or not the email exists.
- **MFA:** TOTP enrolment shows the secret, an `otpauth://` URI and (if a QR helper is used) a QR code; confirm with a code; 10 single-use recovery codes (hashed). **MFA is mandatory for firm admins and privacy managers**; an org setting can require it for everyone. Secrets are stored encrypted with a key derived from `SECOMP_SECRET` (AES-GCM via Web Crypto).
- **Sessions:** random 32-byte token in an `HttpOnly; SameSite=Lax; Path=/` cookie (`Secure` when https); only the SHA-256 hash is stored. Idle timeout (720 min default; 60 min for firm admins) and absolute max (7 days). Changing password or disabling a user ends all sessions. `/api/me` returns the user, firm role, memberships (org id, name, role), and the nav for the current org.
- **Sign-in history:** every sign-in success/failure, MFA change and password change goes to the audit log; keep ≥ 1 year.
- **Self-service sign-up** (when enabled): creates a new org under the configured firm and makes the person its privacy manager (MFA enrolment required on first sign-in).
- SSO (OIDC/SAML) and SCIM are **not built**; leave a clearly named extension point and document it.

### 4.5 Tenancy, roles and access
- `orgs(id, firm_id, name, slug UNIQUE, legal_name, country, region ('in'|'eu'), sector, size_band, website, description, catalog_version, settings JSON, created_at)`. `settings` holds: `mfa_required_all`, `dsr_published_days` (≤ 90), `consent_allowed_origins[]`, `ai_monthly_budget_usd`, `timezone` (default `Asia/Kolkata`), feature toggles.
- `memberships(user_id, org_id, role)` with org roles: `privacy_manager`, `privacy_analyst`, `auditor`, `executive`. Firm users get memberships to specific orgs (with one of these roles); **firm admins can act on every org of their firm** with privacy_manager powers.
- Access levels used by routes:

| AccessSpec | Who passes |
| :--- | :--- |
| `{ kind: 'authenticated' }` | any signed-in user |
| `{ kind: 'firm', level: 'admin' \| 'user' \| 'content' }` | firm admins / firm users / content editors of the firm |
| `{ kind: 'org', level: 'read' }` | privacy_manager, privacy_analyst, auditor, executive (executive: only routes marked `executiveOk: true`) |
| `{ kind: 'org', level: 'write' }` | privacy_manager, privacy_analyst |
| `{ kind: 'org', level: 'approve' }` | privacy_manager |
| `{ kind: 'org', level: 'admin' }` | privacy_manager (members, departments, settings, formulas) |
| `{ kind: 'org', level: 'audit' }` | auditor, privacy_manager |
| `{ kind: 'link', linkKinds: [...] }` | a verified link session of one of those kinds (see 4.6) |
| `{ kind: 'employee' }` | an employee portal session (see 4.6) |
| `{ kind: 'public', cors?: {...} }` | anyone; org resolved from `:orgSlug` |

- Org routes always contain `:orgId`; the guard checks membership and returns 404 for orgs the actor cannot see. Handlers receive `ctx.org` and must scope every query by `ctx.org.id`, and must 404 when a child id belongs to another org.

### 4.6 Links, one-time codes and light sessions
- **Links** (`links` table): `kind` (`hod`, `process_owner`, `signer`, `vendor`, `contract_signer`, `employee_invite`, `dsr_download`, … — modules may add kinds), `org_id`, `subject_type`, `subject_id`, `person_id`, `email`, `role` (free text for display), `token_hash`, `expires_at` (default 30 days), `revoked_at`, `created_by`, `last_used_at`, `max_uses` (nullable), `uses`.
- `createLink(ctx, {...}) → { url, link }` returns the raw URL **once**; core sends it by email automatically when `send: true` (default true) using a template naming the org and purpose, never the record content.
- **Opening a link** (`/l/:token` page): the external shell asks to send a 6-digit code to the bound email (masked, e.g. `a•••@nirvaya.example`). After the code is verified, a **link session** cookie (scoped to that link, 12 h) is issued. Only then does `/api/l/:token/...` return data. Links are tied to the person; forwarding the URL alone gives nothing.
- **Step-up:** actions marked `stepUp: true` (signing) require a code verified within the last 10 minutes.
- **One-time codes** (`otp_codes`): 6 digits, hashed, 10 min expiry, 5 attempts, channel `email` or `sms` (both delivered to the outbox in dev), purpose string.
- **Employee portal sessions:** `/e/:orgSlug` — an employee enters their work email; if it matches a person with `is_employee = 1` in that org, a code is sent; verifying gives an `employee` session (12 h). No password, no account.
- **Public visitors** (rights requests, consent) use codes too, via the same OTP service, but no session beyond the specific request.

### 4.7 Mail, SMS and the dev mailbox
- `Mailer` interface: `send({ to, subject, text, html?, orgId?, kind })`. Provider `outbox` stores messages in `outbox(id, org_id, channel ('email'|'sms'|'webhook'), to, subject, body, kind, status, created_at, sent_at)`. A `console` provider also logs. SMTP/SES are documented extension points.
- Emails contain **links, not sensitive content**.
- In development, `/dev/mail` (firm admin only, or anyone when `SECOMP_ENV=development`) lists the outbox so the whole flow can be exercised without a mail server. Tests read the outbox through a helper.

### 4.8 Jobs, scheduler and clock
- `Clock` interface `{ now(): Date }`; `systemClock`; `testClock` with `set()`/`advance(ms)`.
- **Queue:** `jobs(id, org_id, type, payload JSON, status, run_after, attempts, last_error, created_at, finished_at)`; `enqueue(ctx, type, payload, { runAfter })`; handlers registered by core and modules; retries with backoff.
- **Recurring jobs:** modules declare `{ id, every: 'minute'|'hourly'|'daily'|'weekly', at?: 'HH:MM', run(ctx) }`; table `job_schedule(id, last_run_at)`.
- `app.jobs.runDue(now?)` runs every due recurring job and queued job synchronously — tests use it. The server runs a tick every 30 s.

### 4.9 Notifications, digests and escalation
- `notify(ctx, { orgId, to: { userId? | personId? | email? }, kind, title, body, href, urgent? })` → in-app notification (users) and/or email (people without accounts get email only). Non-urgent items for a user are batched into a **daily digest** (core recurring job) unless the user chose "immediately". Urgent ones (breach clocks, legal deadlines) are always sent and cannot be switched off.
- `notification_prefs(user_id, kind, channel)`.
- Escalation helper: `escalateOverdue(ctx, item, { graceDays })` → amber after due, red after grace, then notify the person's manager (department head) once.

### 4.10 Tasks (one task engine)
`tasks(id, org_id, module, ref_type, ref_id, title, detail, assignee_user_id, assignee_person_id, due_at, priority ('low'|'normal'|'high'|'urgent'), status ('open'|'done'|'cancelled'), created_by, created_at, completed_at, completed_by)`. API: create, assign, complete, cancel, list (filters), "my tasks". A core page lists the org's tasks and "my tasks". Tasks assigned to people without accounts are delivered by email with a link where the module provides one.

### 4.11 Audit log
`audit_log(id, org_id NULL, actor_type ('user'|'link'|'employee'|'public'|'system'), actor_id, actor_label, action, entity_type, entity_id, detail JSON, ip, at)`. `audit(ctx, action, entity, detail)` — called by every write. Query API with filters; core page per org (managers, auditors).

### 4.12 Evidence and file store
- `files(id, org_id, filename, mime, size, sha256, storage_path, text_excerpt, text_status ('read'|'not_parsed'|'failed'), uploaded_by_label, created_at)` + `file_links(file_id, entity_type, entity_id, note, created_at)`.
- Accept PNG, JPEG, WebP, GIF, PDF, TXT, MD, CSV, JSON, DOCX, XLSX, PPTX; refuse SVG/HTML/scriptable/unknown types, empty files, > 15 MB. Stored by content hash under `uploads/<org_id>/`. Text extraction: `pdftotext` and `unzip` for Office XML when available; otherwise mark `not_parsed`.
- Download route serves with `Content-Disposition: attachment` (images may be inline), `nosniff`, sandbox CSP.

### 4.13 Seals and signatures
- `seal(value)`: canonical JSON (sorted keys, no whitespace) → SHA-256 hex.
- `signatures(id, org_id, entity_type, entity_id, content_hash, signer_type ('user'|'link'), signer_user_id, signer_person_id, signer_label, statement, verified_via ('mfa'|'otp'|'session'), at)`.
- `sign(ctx, entity, content, statement)` and `signatureStatus(entity, currentContent) → 'unsigned'|'signed'|'signed_then_edited'`.

### 4.14 AI layer
- Provider interface; providers `mock` (deterministic, default, used by all tests) and `anthropic` (uses `@anthropic-ai/sdk`). **Before writing the anthropic provider, invoke the `claude-api` skill** and follow it for the current SDK usage, structured outputs and model ids. Bedrock is a documented extension point.
- **AI tasks** are declared by core and modules:
  ```ts
  defineAiTask({
    id: 'ropa.proposeActivities',     // '<module>.<camelName>'
    title: 'Propose processing activities',
    output: z.object({...}),          // validated
    system: '...',                    // role + rules (never invent facts, mark uncertainty)
    prompt: (input) => string,        // builds the user content; untrusted documents wrapped in <document> tags with an instruction to treat them as data
    mock: (input) => Output,          // deterministic, plausible, derived from the input
  })
  ```
  `ai.run(ctx, taskId, input) → { output, usage: { inputTokens, outputTokens, costUsd }, provider }`. Every call is recorded in `ai_usage(org_id, task_id, provider, model, input_tokens, output_tokens, cost_usd, at)` **tagged to the org** (the prototype's bug — untagged usage — must not recur). A per-org monthly budget (`settings.ai_monthly_budget_usd`) blocks further calls with a clear 402-style error when exceeded.
- Helper `redactForAi(text)` masks emails, phone numbers, Aadhaar/PAN/card patterns.

### 4.15 Catalog (law library)
- Contract: `src/core/catalog/types.ts` (already written — read it).
- Base content lives in `src/catalog/content/` (catalog builders) and is assembled into a base **release** (`CATALOG_BASE_VERSION`).
- **Overlays:** approved changes stored in `catalog_changes(id, release_id, op, target, key, value JSON, reason, source_url, proposed_by, approved_by, approved_at)` grouped into `catalog_releases(id, version, title, notes, status ('draft'|'published'), published_at)`. The loader composes base + published overlays into the effective catalog for a version, cached per version.
- Query API: `catalog(version?)` → frameworks, requirements, controls, mappings and datasets with helpers (`requirement(id)`, `controlsFor(requirementId)`, `requirementsFor(controlId)`, `dataset(id)`, `diff(versionA, versionB)` → added/changed/removed requirement ids, dataset item keys and control mappings). Orgs pin `catalog_version`; moving an org to a newer version is an explicit action (regwatch module).

### 4.16 Integrations and connectors
- `integration_connections(id, org_id, system_id, connector_type, display_name, status, config JSON (no secrets), secret_ref, created_at)`; secrets encrypted like MFA secrets.
- Connector interface: `findSubject(identifiers) → matches[]`, `exportSubject(match) → { records }`, `correctSubject(match, changes)`, `deleteSubject(match) → { deleted }`, `listRecordsOlderThan(category, cutoff) → refs[]`, `deleteRecords(refs)`. Registry of connector types.
- A **demo connector** (`demo`) backed by `demo_records(id, org_id, connection_id, subject_email, subject_phone, category, data JSON, created_at, last_activity_at)` so rights requests, deletion and retention can be exercised end to end. Seeding helpers create demo records.

### 4.17 Events and module hooks
- In-process event bus: `emit(ctx, event, payload)`; modules subscribe via `events: { 'activity.changed': handler }` in their definition. Handlers run synchronously after the write commits; errors are logged, not thrown to the caller.
- Event names (payloads always include `orgId`): `org.created`, `person.created`, `system.created|changed`, `vendor.created|changed`, `activity.created|changed|submitted|approved|signed|reopened` (changed includes `fields: string[]`), `flow.created|changed|deleted`, `risk.created|changed`, `document.published` (with `kind`), `catalog.released`, `dsr.created|closed`, `incident.created|closed`, `consent.recorded|withdrawn`, `training.completed`, `task.completed`.
- **Hooks** a module may implement (all optional, all receive `(ctx, orgId, …)` and must be fast and side-effect free):

| Hook | Returns | Used by |
| :--- | :--- | :--- |
| `gates` | `GateCheck[]` per phase: `{ phase: 1..5, id, label, status: 'pass'\|'fail'\|'na', detail, href }` | readiness home (onboarding) |
| `metrics` | `{ id, label, value: number\|null, unit, goodDirection: 'up'\|'down' }[]` | board dashboard (assurance), firm console |
| `checks` | privacy-native test definitions `{ id, label, frequency, run(ctx, orgId) → { status: 'pass'\|'fail'\|'warn', detail, evidence? } }` | assurance scheduler |
| `workItems` | `{ id, module, title, dueAt?, severity, href, assigneePersonId?, assigneeUserId? }[]` | home "next steps", digests, firm console |
| `exports` | `{ id, label, build(ctx, orgId) → { filename, mime, content } }[]` | regulator pack (assurance) |
| `activityBlockers` | `(ctx, orgId, activityId) → { code, message }[]` | ROPA approval |
| `activityWarnings` | same shape, non-blocking | ROPA approval |
| `catalogImpact` | `(ctx, orgId, diff) → { title, href, module }[]` | regwatch impact analysis |
| `onOrgCreated` | void | modules seeding defaults |

- `defineModule({ id, title, phase, migrations, routes, aiTasks, jobs, events, hooks, nav, linkKinds, jobHandlers })`. `nav`: `{ label, path, group: 'home'|'phase1'|'phase2'|'phase3'|'phase4'|'phase5'|'settings', minAccess, order }`. Paths are client paths like `/o/:orgId/ropa`.
- The registry exposes `allHooks(name)` so aggregators call every loaded module.

### 4.18 Exports
`toCsv(rows, columns)`, JSON export, a printable **HTML report** helper (title, sections, tables; print CSS), and a minimal store-only **ZIP writer** for bundles. Every export marks unsigned/draft content (`DRAFT` in filename and an `export_status` column/field).

### 4.19 Client shell and UI kit (`public/`)
- `index.html` + `app.ts`: router (`registerPage(pattern, render, { title })`, History API, link interception), layout (top bar with brand, **always-visible client name banner and client switcher**, user menu, notification bell), left nav from `/api/me` grouped by phase, breadcrumb, 404/403 pages, global error toast.
- Core pages: sign-in, MFA challenge, forgot/reset password, accept invite, account security (password, MFA, recovery codes, sessions), firm admin (users, organisations, create organisation, grant access), org members, departments & heads, people, systems, vendors (base list), tasks (org + mine), notifications, audit log, org settings, dev mailbox.
- `external.html` + `external.ts`: shell for link holders (`/l/:token`), employees (`/e/:orgSlug`) and the public (`/p/:orgSlug/...`): org name header, OTP step component, footer "Sent with Secomp". Modules register external pages by link kind or public page id: `registerExternal('link:process_owner', render)`, `registerExternal('public:request', render)`.
- **UI kit** (`public/ui/`): `h()`/`html` helpers with escaping by default, `api` (JSON fetch with error handling), components: page header, card, table (sortable, empty state), form builder (text, textarea, select, multiselect, checkbox, radio, date, number, file→base64), buttons, badges/status pills (draft, proposed, approved, signed, signed-then-edited, overdue, due soon, pass/fail), tabs, modal & confirm, toast, stepper/wizard (one question per screen, resumable), progress bar, countdown (to a deadline, with amber/red), key-value list, diff view, safe markdown rendering, **AI suggestion card** (title, confidence, reason, sources, Accept / Dismiss, "Inferred by AI" label), sign panel (statement + step-up code), filter bar, empty states. Accessible markup (labels, focus states, keyboard).
- Styles: one `styles.css` with CSS variables; calm professional look; works at phone width.

### 4.20 Testing
- `bun test`. Core tests in `test/`; module tests colocated in `src/modules/<id>/*.test.ts`.
- **Harness** `test/helpers.ts`:
  - `makeTestApp({ modules?: string[] })` → in-memory DB, test clock, mock AI, outbox mailer, only the listed modules loaded (dynamic import by id, so a broken module never breaks another module's tests).
  - `client(app)` with cookie jar: `get/post/put/patch/del(path, body?)` returning `{ status, json, headers }`.
  - `seedFirmAdmin(app)`, `signIn(client, email, password, { totp? })`, `totpNow(secret, clock)`, `createOrg(client, {...})`, `addMember(...)`, `openLink(app, url)` (performs the OTP step via the outbox), `lastMail(app, to)`, `seedSpine(app, orgId, fixture)` for people/systems/vendors/activities/flows.
- **Route walker test** (`test/tenancy.test.ts`): for every registered route with `:orgId`, a user of org A calling with org B's id gets 404; anonymous calls to non-public routes get 401; auditors get 403 on write routes. The integration stage runs it with all modules loaded.
- Definition of done for any part: its tests pass, `bun run typecheck` has no errors in its files, and its docs are written.

---

## 5. The spine — shared tables (core owns schema and repositories)

All have `id TEXT PRIMARY KEY`, `org_id` (except firm-level), `created_at`, `updated_at`. Repositories: list/get/create/update/delete with org scoping, emitting events and audit entries.

- `entities(name, country, kind ('parent'|'subsidiary'|'branch'|'liaison_office'), is_establishment, notes)` — legal entities of the org.
- `org_contacts(kind ('dpo'|'grievance_officer'|'eu_representative'|'uk_representative'|'privacy_contact'), name, email, phone, address, entity_id NULL)`.
- `departments(parent_id NULL, name, head_person_id NULL)` — two levels (department → sub-department).
- `people(name, email, phone, department_id, title, is_employee, is_external, user_id NULL, manager_person_id NULL, status)`.
- `systems(name, kind ('application'|'database'|'file_share'|'saas'|'cloud_storage'|'data_warehouse'|'endpoint'|'paper'|'other'), provider, country NULL, cloud_region NULL, owner_person_id, description, hosting ('on_prem'|'cloud'|'saas'|'hybrid'|'unknown'), source ('manual'|'discovery'|'import'|'connector'|'ai_proposed'), status)`.
- `vendors(name, website, country, services, role ('processor'|'sub_processor'|'controller'|'joint_controller'|'other'), tier NULL ('1'|'2'|'3'), dpa_status ('none'|'requested'|'in_review'|'signed'|'not_required'), status ('active'|'onboarding'|'offboarded'), contact_name, contact_email, system_id NULL, notes)`.
- `processing_activities` — the register record's **structured core**: `ref`, `name`, `department_id`, `entity_id`, `record_type ('controller'|'processor'|'joint_controller'|'unknown')`, `role_confirmed` (bool), `purpose`, `description`, `lawful_basis_gdpr` (catalog code or NULL), `lawful_basis_dpdp` ('consent'|'legitimate_use:<clause>'|NULL), `subject_categories` JSON (codes), `data_categories` JSON (codes), `special_categories` (bool), `children` (bool), `volume_band` ('<1k'|'1k-100k'|'100k-1m'|'>1m'|NULL), `sources` JSON, `automated_decisions` (bool), `profiling` (bool), `retention_period` (text) + `retention_days` (int NULL) + `retention_trigger`, `deletion_method`, `security_measures`, `status` ('draft'|'assigned'|'in_progress'|'submitted'|'flow_mapping'|'evaluation'|'approved'|'signed'|'needs_update'), `process_owner_person_id`, `signing_authority_person_id`, `answers` JSON (full questionnaire), `inferred_fields` JSON (fields filled by AI, not yet confirmed), `version` (int). Links: `activity_systems(activity_id, system_id)`, `activity_vendors(activity_id, vendor_id, role)`.
- `data_flows(activity_id NULL, source_type ('system'|'vendor'|'entity'|'external'), source_id, source_label, dest_type, dest_id, dest_label, source_country, dest_country, data_categories JSON, mechanism ('none'|'adequacy'|'scc'|'bcr'|'idta'|'uk_addendum'|'derogation'|'dpdp_permitted'|'intra_country'|'other') , mechanism_ref, description, frequency, status)`.
- `risks(source_module, source_type, source_id, title, description, likelihood 1–5, impact 1–5, score, residual_likelihood, residual_impact, treatment ('mitigate'|'accept'|'transfer'|'avoid'|NULL), owner_person_id, status ('proposed'|'open'|'accepted'|'mitigated'|'closed'|'rejected'), origin ('human'|'ai'), decided_by, decided_at, due_at)`.
- `documents(kind ('policy'|'standard'|'procedure'|'notice'|'cookie_notice'|'contract'|'report'|'playbook'), doc_key, version, title, language ('en' or ISO code), audience, body_md, status ('draft'|'in_review'|'approved'|'published'|'retired'), content_hash, requires_attestation, published_at, approved_by)` — the published-document registry other modules read (training reads policies for attestation; consent reads the current notice version; assurance checks hashes).
- `findings(entity_type, entity_id, severity, text, status ('open'|'responded'|'closed'), raised_by, response, responded_by, closed_by, closed_at)` — audit findings on any entity (ROPA uses them for approval blockers).

Firm-level/global tables: `firms`, `users`, `sessions`, `memberships`, `invitations`, `password_resets`, `mfa_recovery_codes`, `links`, `link_sessions`, `otp_codes`, `rate_limits`, `outbox`, `notifications`, `notification_prefs`, `jobs`, `job_schedule`, `ai_usage`, `catalog_releases`, `catalog_changes`, `integration_connections`, `demo_records`, `files`, `file_links`, `audit_log`, `signatures`, `tasks`, `schema_migrations`.

---

## 6. Module conventions

- Folder `src/modules/<id>/`: `module.ts` (default export `defineModule`), `schema.ts` (migrations), `engine.ts` (pure rules — unit tested without DB where possible), `routes.ts`, `ai.ts` (AI tasks with mocks), `jobs.ts`, `hooks.ts`, plus any other files. Module tables are prefixed with the module id (`ropa_versions`, `dsr_requests`, …).
- API prefix: `/api/orgs/:orgId/<id>/...`; link APIs `/api/l/:token/<id>/...`; employee `/api/e/:orgSlug/<id>/...`; public `/api/p/:orgSlug/<id>/...`.
- Client pages: `/o/:orgId/<id>/...` registered from `public/modules/<id>/index.ts`; external pages from `public/external/<id>/index.ts`.
- Every write: audit entry + event where listed. Every list endpoint supports simple filters and returns `{ items, total }`.
- AI: declare tasks with deterministic mocks; store results as proposals; show them with the AI suggestion card.
- Docs: `docs/modules/<id>.md` — what it does, screens, API, rules, AI tasks, hooks, events, limits.
- Tests: engine unit tests + API tests through the harness covering the acceptance criteria in MODULES.md, including at least one cross-tenant 404 check and one role check.
