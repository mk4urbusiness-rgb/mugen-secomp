# Foundation notes (read after DEMO.md)

Everything in DEMO.md §2–8 is built. This file lists what differs, the seed ids, the UI-kit gotchas and a copy-paste module example.

## 1. Differences from / additions to DEMO.md

- **Form controls pass the value, not the event:** `<TextInput value={v} onChange={setV} />`, `Select`, `TextArea`, `DateInput` (gives `'yyyy-mm-dd'`), `NumberInput` (gives `number | null`), `Checkbox`/`Toggle` (give `boolean`), `MultiSelect` (gives `string[]`). Never write `e.target.value`.
- `Select`/`MultiSelect`/`RadioCards` options accept `['a','b']`, `[{value,label}]`, `[{key,label}]` (catalog lists) or `[{id,name}]`.
- `Button` `onClick` may return a promise: the button shows a spinner until it settles. `to="/path"` navigates. API errors toast by themselves — do not catch them just to toast again.
- Every successful POST/PATCH/DELETE fires a change event; **all mounted `useRecords`/`useRecord`/`useApi` hooks refetch automatically**. Calling `reload()` is optional.
- `api.get('/orgs')` and `api.get('/api/orgs')` are the same (the `/api` prefix is optional).
- Extra web helpers in `web/api.ts`: `useApi(path)`, `runAction(module, action, body)`, `createLink({...})`, `orgPath('ropa/act_nv01')` / `useOrgPath()`, `useOverview()`, `labelOf(catalog.dataCategories, 'health')`, `useLink()`, `usePublicOrg()`, `useEmployee()`, `signInAs(email, next)`.
- Extra UI: `Stepper`, `Ring`, `RadioCards`, `PersonChip`, `CopyButton`, `Dropdown`/`MenuItem`, `Divider`, `LoadingBlock`, `Spinner`, and data-aware `PersonSelect`, `DepartmentSelect`, `PersonName`, `usePeopleMap()`, `useDepartmentsMap()`.
- `WebModule.publicLinks?: [{ page, label, description }]` labels your public pages on the privacy-centre index `/p/:orgSlug`.
- Server extras: `ctx.person` (employee portal / link person), `store.listAll(type, where?)` (all orgs), `store.count(type, orgId, where?)`, `store.transaction(fn)`; helpers exported from `server/core/module.ts`: `ApiError, newId, nowIso, daysFromNow, daysAgo, hashValue`.
- Jobs (`jobs: [{ id, everySeconds, run }]`) run **once per client org** each interval (`ctx.org` set, actor "Secomp scheduler").
- Module seeds run with `ctx.user` = the org's privacy manager (Ananya / Lakshmi / Neha), `ctx.role = 'privacy_manager'`, AI in instant mock mode, and **automatic audit records switched off** (write your own `audit` records with `ctx.store.create('audit', orgId, { action, recType, recId, actor, summary }, { at })` if you want history).
- Live AI uses the Anthropic SDK (`@anthropic-ai/sdk`, model `claude-sonnet-5-5`, `SECOMP_AI=live` + `ANTHROPIC_API_KEY`) rather than raw fetch; any failure falls back to the mock draft.
- Demo login: `GET /api/auth/as?email=…&next=/o/org_nirvaya/ropa` signs in and redirects (use it for screenshots). `GET /api/auth/demo-users` lists the cards.
- Demo shortcuts for walkthroughs/screenshots: `/l/<token>?code=246810` skips the code screen; `/e/nirvaya?as=meera.kulkarni@nirvaya.demo` signs an employee straight into the portal.
- `POST /api/orgs/:orgId/links {kind, subjectType, subjectId, personId, email, name, label, days?}` → `{ url, token, link }` (also emails it). `POST /api/orgs/:orgId/import/:type {items}` bulk-creates. `GET/POST/PATCH/DELETE /api/orgs/:orgId/members`.
- Link holders can also `GET /api/links/:token/records/:type/:id`, `POST …/records/:type`, `PATCH …/records/:type/:id`.
- Activities carry a few hint fields modules may use: `dpiaScore`, `dpiaScoreAi`, `dpiaScoreNote`, `dpiaChosen`, `roleHistory`, `submittedAt`, `approvedAt/By`. Flows carry `regime`, `transferStatus` (`allowed | restricted | tia_required | tia_concluded`), `tia {status, conclusion, measures, residualRisk}`, `restrictionReason`. Systems carry `vendorId`, `dataCategories`.
- Extra shared types: `requirement` (custom requirements: `title, text, source:'custom', domain, ownerPersonId, status, appliesTo[]`); person has `userId` (when the person is also a demo user), `company`, `country`.
- Core pages live at `/o/:orgId/settings/{profile,members,departments,people,tasks,activity}`. "Tasks" sits in the Home nav group. If no module provides route `''`, a built-in home (`web/pages/OrgHome.tsx`) shows counts, the phase checklist from `gates`, `workItems` and `metrics`.
- The sidebar shows `ok/total` gates per phase next to each phase heading.

## 2. Seed ids (server/seed/base.ts)

- Firm `firm_secomp`. Users: `usr_midhun` admin@secomp.demo (firm admin), `usr_anil` anil@secomp.demo (consultant), `usr_ananya`, `usr_rhea`, `usr_imran`, `usr_vikram` (@nirvaya.demo), `usr_lakshmi` lakshmi@kaveri.demo, `usr_neha` neha@peridot.demo. Every password: `demo`.
- **Nirvaya** `org_nirvaya` (slug `nirvaya`): entity `ent_nv_india`; contacts `con_nv_dpo|grievance|eurep|privacy`; departments `dep_product › dep_cycle_app, dep_growth`, `dep_data_science › dep_insights`, `dep_partnerships › dep_employer, dep_clinic`, `dep_engineering › dep_platform`, `dep_people › dep_people_ops`, `dep_cx › dep_support`, `dep_legal`.
  People (`per_*`): `ananya rhea imran vikram rohan meera arjun sahil tanvi nandini neelam aditi karan gaurav farah lavanya siddharth vivek aakash kunal priya harsh divya sunita shreya pooja ishaan` (employees, email `first.last@nirvaya.demo`; Ananya/Rhea/Imran/Vikram use `name@nirvaya.demo`) + outside contacts `per_anand` (Pune University Hospital), `per_rahul_px` (Pixelcraft agency), `per_jonas` (EU rep).
  Systems: `sys_cycle_backend sys_eu_cluster sys_analytics sys_crash sys_support sys_keka sys_workspace sys_bigquery sys_clinic_portal sys_employer_dashboard sys_insights_ml sys_newsletter`.
  Vendors: `ven_gcp ven_amplio ven_crashlens ven_helphub ven_keka ven_pixelcraft ven_hospital ven_postwave`.
  Activities: `act_nv01` signed · `act_nv02` flow_mapping · `act_nv03` evaluation (joint controller) · `act_nv04` submitted (DPIA 5→3) · `act_nv05` approved (Vikram signs) · `act_nv06` in_progress · `act_nv07` draft.
  Flows: `flow_nv01_fra_pune` (SCC, TIA concluded) · `flow_nv02_eu_us` (TIA draft) · `flow_nv02_in_us` (allowed) · `flow_nv02_crash_us` (restricted, CERT-In) · `flow_nv04_fra_pune` (mechanism none) · `flow_nv07_in_ie` (allowed) · `flow_nv07_ie_in` (TIA required).
  Risks: `risk_nv_under18` (5×4=20) `risk_nv_health_analytics` `risk_nv_eu_us` `risk_nv_crash_logs` `risk_nv_insights_wrong` `risk_nv_employer_reid` `risk_nv_agency_access` (AI-proposed). Requirement `req_nv_no_health_analytics`. Finding `fnd_nv02_health` (Imran, open). Tasks `task_nv_*`.
- **Kaveri** `org_kaveri` (slug `kaveri`): `ent_kv_india`, `ent_kv_frankfurt` (liaison office, DE); `dep_kv_*`; 15 `per_kv_*`; systems `sys_kv_his sys_kv_cctv sys_kv_sepsis sys_kv_ctms sys_kv_pos sys_kv_m365`; vendors `ven_kv_sponsor ven_kv_payments ven_kv_cctv ven_kv_microsoft`; activities `act_kv01` (signed) … `act_kv05` (KV-02 CCTV and KV-03 sepsis AI have `dpiaScore: 5`, KV-04 is `processor`); flows `flow_kv01_fra_blr` (TIA concluded), `flow_kv04_blr_de`, `flow_kv05_pos`.
- **Peridot** `org_peridot` (slug `peridot`, self-serve, `setupComplete: false`): `per_pc_*` (8), `sys_pc_lms sys_pc_kyc sys_pc_bureau sys_pc_crm`, `ven_pc_aws ven_pc_kyc ven_pc_bureau`, `act_pc01..03`, `risk_pc_contacts`.

## 3. Example module (copy, rename, adapt)

### server/modules/example.ts
```ts
import { ApiError, defineServerModule } from '../core/module'
import type { Ctx } from '../core/module'

const T = 'example.note' // module-specific record types are prefixed with the module id

function draftFor(ctx: Ctx, act: any) {
  return `## Summary of ${act.data.ref} ${act.data.name}\n\n- **Purpose:** ${act.data.purpose}\n- **Systems:** ${(act.data.systemIds || []).map((id: string) => ctx.store.get(id)?.data?.name).filter(Boolean).join(', ')}\n\nNext step: confirm the retention period with ${ctx.store.get(act.data.processOwnerPersonId)?.data?.name || 'the process owner'}.`
}

export default defineServerModule({
  id: 'example',
  actions: {
    // POST /api/orgs/:orgId/actions/example/draft { activityId }
    async draft(ctx, body) {
      const act = ctx.store.get(body.activityId)
      if (!act || act.orgId !== ctx.org!.id) throw new ApiError(404, 'Activity not found')
      const text = await ctx.ai.text({ task: 'example.draft', prompt: `Summarise this processing activity: ${JSON.stringify(act.data)}`, fallback: () => draftFor(ctx, act) })
      return ctx.store.create(T, ctx.org!.id, { activityId: act.id, body: text, status: 'proposed', origin: 'ai' })
    },
    async accept(ctx, body) {
      ctx.task({ title: 'Review the accepted summary', module: 'example', refType: 'activity', refId: body.activityId, priority: 'normal' })
      return ctx.store.update(body.id, { status: 'published' })
    },
    async ask(ctx, body) { // send a private link
      const p = ctx.store.get(body.personId)!
      return ctx.createLink({ kind: 'example_review', subjectType: 'activity', subjectId: body.activityId, personId: p.id, email: p.data.email, name: p.data.name, label: 'Check a short summary' })
    },
  },
  linkActions: {
    async confirm(ctx, body) { // ctx.link + ctx.org are set
      return ctx.store.update(ctx.link!.data.subjectId, { exampleConfirmedBy: ctx.actor })
    },
  },
  gates: (ctx) => [{ phase: 2, label: 'Every activity has a summary', ok: ctx.store.count(T, ctx.org!.id) >= ctx.store.count('activity', ctx.org!.id), href: `/o/${ctx.org!.id}/example` }],
  workItems: (ctx) => ctx.store.list(T, ctx.org!.id, { status: 'proposed' }).map((n) => ({ title: 'AI summary waiting for review', severity: 'low' as const, href: `/o/${ctx.org!.id}/example`, module: 'example' })),
  metrics: (ctx) => [{ key: 'notes', label: 'Summaries', value: ctx.store.count(T, ctx.org!.id) }],
  seed(ctx) {
    if (ctx.org!.id !== 'org_nirvaya') return
    ctx.store.create(T, ctx.org!.id, { activityId: 'act_nv01', body: '## Cycle tracking\nSigned by Vikram Sethi.', status: 'published', origin: 'human' })
  },
})
```

### web/modules/example/index.tsx
```tsx
import { NotebookPen } from 'lucide-react'
import { useParams } from 'react-router-dom'
import { linkApi, useAction, useOrgPath, useRecord, useRecords } from '../../api'
import type { LinkInfo, WebModule } from '../../shell/types'
import { AiCard, Button, Card, KeyValue, Page, StatusPill, Table, toast } from '../../ui'

function ListPage() {
  const { items, loading } = useRecords('activity')
  const p = useOrgPath()
  return (
    <Page title="Example" subtitle="Plain-language explanation of this page.">
      <Table loading={loading} rows={items} onRowClick={(r) => (location.href = p(`example/${r.id}`))}
        columns={[{ key: 'ref', label: 'Ref', width: 80 }, { key: 'name', label: 'Activity' },
                  { key: 'status', label: 'Status', render: (r) => <StatusPill status={r.data.status} /> }]} />
    </Page>
  )
}

function DetailPage() {
  const { id } = useParams()
  const { rec } = useRecord('activity', id)
  const { items: notes } = useRecords('example.note', { activityId: id })
  const draft = useAction('example', 'draft')
  const accept = useAction('example', 'accept')
  const note = notes[0]
  return (
    <Page title={rec ? `${rec.data.ref} ${rec.data.name}` : '…'} back={useOrgPath()('example')}
      actions={<Button variant="ai" onClick={() => draft({ activityId: id })}>Draft with AI</Button>}>
      <Card title="Details"><KeyValue items={[{ label: 'Purpose', value: rec?.data.purpose }, { label: 'Status', value: <StatusPill status={rec?.data.status} /> }]} /></Card>
      {note && <AiCard title="Summary" body={note.data.body} confidence={0.8} reason="Built from the record's purpose and systems."
        status={note.data.status === 'published' ? 'accepted' : null}
        onAccept={async () => { await accept({ id: note.id, activityId: id }); toast('Summary accepted') }} />}
    </Page>
  )
}

function ReviewLink({ link }: { link: LinkInfo }) {
  const confirm = linkApi(link.token).useAction('example', 'confirm')
  return <Card title={link.label}><Button variant="primary" onClick={async () => { await confirm(); toast('Thanks!') }}>Looks right</Button></Card>
}

export const module: WebModule = {
  id: 'example',
  nav: [{ label: 'Example', path: 'example', group: 'phase2', icon: NotebookPen, order: 50 }],
  routes: [{ path: 'example', element: <ListPage /> }, { path: 'example/:id', element: <DetailPage /> }],
  linkPages: { example_review: ReviewLink },
}
```
(Use `useNavigate()` from react-router-dom instead of `location.href` in real pages.)

## 4. Checking your work
- `bun build web/modules/<id>/index.tsx --outdir <scratch> --target browser`
- `SECOMP_DB=<scratch>/db-<id>.sqlite PORT=<port> bun server/index.ts` (seeds itself when empty; `POST /api/dev/reset` reseeds and runs every module seed; the response lists seed `errors`).
- Pages: `http://localhost:<port>/api/auth/as?email=ananya@nirvaya.demo&next=/o/org_nirvaya/<your path>`. Browser console errors are echoed to the server terminal.
