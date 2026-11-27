// Server module: flows — data flows, the residency engine, the transfer register and TIAs.
// Rules live in web/modules/flows/engine.ts (shared with the web pages).
import { ApiError, daysAgo, daysFromNow, defineServerModule, nowIso } from '../core/module'
import type { Ctx, Rec } from '../core/module'
import { assessFlow, countryName, MECHANISMS, OUTCOME_LABEL } from '../../web/modules/flows/engine'
import type { FlowAssessment } from '../../web/modules/flows/engine'

const TIA = 'flows.tia'
const PROP = 'flows.proposal'

const oid = (ctx: Ctx) => ctx.org!.id

function audit(ctx: Ctx, action: string, recType: string, recId: string, summary: string, at?: string) {
  ctx.store.create('audit', oid(ctx), { action, recType, recId, actor: ctx.actor, summary }, { at, silent: true })
}

function getOrg<T = any>(ctx: Ctx, id: string, type?: string): Rec<T> {
  const r = id ? ctx.store.get<T>(id) : null
  if (!r || r.orgId !== oid(ctx) || (type && r.type !== type)) throw new ApiError(404, `${type || 'Record'} not found`)
  return r
}

/** The TIA covering a flow (a concluded one wins). */
export function tiaForFlow(ctx: Ctx, flowId: string): Rec | null {
  const list = ctx.store.list(TIA, oid(ctx), (d: any) => Array.isArray(d.flowIds) && d.flowIds.includes(flowId))
  return list.find((t) => t.data.status === 'concluded') || list[0] || null
}

export function assessOne(ctx: Ctx, flow: Rec): FlowAssessment {
  const tia = tiaForFlow(ctx, flow.id)
  return assessFlow(flow.data, {
    countries: ctx.catalog.countries,
    localisationRules: ctx.catalog.localisationRules,
    sector: ctx.org?.data?.sector,
    tiaConcluded: tia?.data?.status === 'concluded',
  })
}

export function persistAssessment(ctx: Ctx, flow: Rec) {
  const a = assessOne(ctx, flow)
  const tia = tiaForFlow(ctx, flow.id)
  const patch: any = {
    assessment: { ...a, computedAt: nowIso(), catalogVersion: ctx.catalog.version },
    transferStatus: a.transferStatus,
    regime: a.regimes[0]?.regime || 'domestic',
  }
  if (tia) patch.tia = { tiaId: tia.id, status: tia.data.status, conclusion: tia.data.conclusion || '', residualRisk: tia.data.residualRisk || '', concludedAt: tia.data.concludedAt || null, concludedBy: tia.data.concludedBy || null, reviewDueAt: tia.data.reviewDueAt || null }
  const rule = a.regimes.find((r) => r.rule && r.outcome === 'restricted')
  if (rule) {
    patch.localisationRule = rule.rule
    patch.restrictionReason = rule.reasons[0]
  }
  return ctx.store.update(flow.id, patch, { silent: true })
}

export function flowsOfActivity(ctx: Ctx, activityId: string) {
  return ctx.store.list('flow', oid(ctx), { activityId } as any)
}

function nameOf(ctx: Ctx, type: string, id: string | null | undefined): string {
  if (!id) return ''
  const r = ctx.store.get(id)
  return r?.data?.name || ''
}

function flowTitle(ctx: Ctx, f: any) {
  return `${f.sourceLabel || nameOf(ctx, f.sourceType, f.sourceId) || 'Source'} → ${f.destLabel || nameOf(ctx, f.destType, f.destId) || 'Destination'}`
}

function countryLine(ctx: Ctx, f: any) {
  return `${countryName(ctx.catalog.countries, f.sourceCountry)} → ${countryName(ctx.catalog.countries, f.destCountry)}`
}

// ------------------------------------------------------------------ TIA drafting
function tiaDraft(ctx: Ctx, tia: Rec): string {
  const d: any = tia.data
  const flows = (d.flowIds || []).map((id: string) => ctx.store.get(id)).filter(Boolean) as Rec[]
  const f0: any = flows[0]?.data || {}
  const act: any = f0.activityId ? ctx.store.get(f0.activityId)?.data : null
  const C = ctx.catalog.countries
  const dest = C.find((c) => c.code === d.destCountry)
  const src = C.find((c) => c.code === d.sourceCountry)
  const cats = Array.from(new Set(flows.flatMap((f: any) => f.data.dataCategories || []))).map((k) => ctx.catalog.dataCategories.find((x) => x.key === k)?.label || k)
  const vendor: any = f0.destType === 'vendor' && f0.destId ? ctx.store.get(f0.destId)?.data : null
  const mech = MECHANISMS.find((m) => m.value === f0.mechanism)?.label || 'No mechanism recorded yet'
  const sccModule = vendor?.role === 'processor' ? 'Module 2 (controller to processor)' : f0.destType === 'entity' ? 'Module 1 (controller to controller, intra-group)' : 'Module 1 or 2 — confirm the importer’s role'
  const lawLines: string[] = []
  if (dest?.lawNotes) lawLines.push(dest.lawNotes)
  if (d.destCountry === 'US')
    lawLines.push(
      'US surveillance law: FISA Section 702 lets agencies require "electronic communication service providers" — which includes most cloud and SaaS providers — to hand over data of non-US persons. Executive Order 12333 covers access outside the US.',
      'Executive Order 14086 added necessity and proportionality limits and a redress route through the Data Protection Review Court. These are the reasons for the partial adequacy decision.',
    )
  if (d.destCountry === 'IN')
    lawLines.push(
      'India: Section 69 of the IT Act 2000 lets the Government order interception, monitoring or decryption of information. The DPDP Act s.17 allows the Government to exempt its agencies. There is no independent judicial authorisation for these orders.',
      'In practice, requests target Indian companies and telecom providers; a privately run support desk is a less likely target, but cannot be ruled out.',
    )
  if (!lawLines.length) lawLines.push(`Check the laws of ${dest?.name || d.destCountry} on government access to data, and whether people have a way to challenge it.`)
  const measures: string[] = []
  if (f0.destType === 'entity') measures.push('Keep the data in the exporting country; give remote, read-only access through a pseudonymised console.', 'Hold the encryption keys in the EU.')
  if ((f0.dataCategories || []).includes('behavioural') || (f0.dataCategories || []).includes('device'))
    measures.push('Drop IP addresses and pseudonymise user IDs in the SDK before data leaves the phone.', 'Send only an allow-list of events; strip anything that reveals health information.')
  measures.push('Encrypt data in transit (TLS 1.2+) and at rest.', 'Contract: the importer must tell you about any government access request and challenge it where possible; publish a transparency report.', 'Log and review access every month.')
  const residual = d.destCountry === 'US' && (f0.dataCategories || []).some((c: string) => ['health', 'reproductive_health'].includes(c)) ? 'high' : d.destCountry === 'US' || d.destCountry === 'IN' ? 'medium' : 'low'
  return [
    `## Transfer impact assessment — ${d.exporter || f0.sourceLabel} → ${d.importer || f0.destLabel}`,
    '',
    `_AI draft prepared ${new Date().toISOString().slice(0, 10)} in the structure of the EDPB Recommendations 01/2020 (after Schrems II). A person must check every statement and write the conclusion._`,
    '',
    '### 1. Know your transfer',
    `- **Exporter:** ${d.exporter || f0.sourceLabel} (${src?.name || d.sourceCountry})`,
    `- **Importer:** ${d.importer || f0.destLabel} (${dest?.name || d.destCountry})${vendor ? ` — ${vendor.services || ''}` : ''}`,
    `- **Activity:** ${act ? `${act.ref} ${act.name} — ${act.purpose}` : 'not linked'}`,
    `- **Data:** ${cats.join(', ') || 'not recorded'}`,
    `- **Flows covered:** ${flows.map((f: any) => f.data.description || flowTitle(ctx, f.data)).join('; ')}`,
    '',
    '### 2. The transfer tool',
    `- Mechanism on record: **${mech}**.${f0.mechanism === 'scc' ? ` Use the 2021 EU SCCs, ${sccModule}.` : ''}`,
    d.destCountry === 'US' ? '- Check first whether the importer is certified under the EU–US Data Privacy Framework. If it is, the transfer may rely on adequacy instead — but flag it for re-review.' : `- ${dest?.name || d.destCountry} has ${dest?.euAdequacy === 'none' ? 'no' : dest?.euAdequacy === 'partial' ? 'only partial' : 'full'} EU adequacy.`,
    '',
    `### 3. The law and practice in ${dest?.name || d.destCountry}`,
    ...lawLines.map((l) => `- ${l}`),
    '',
    '### 4. Supplementary measures',
    ...measures.map((m) => `- ${m}`),
    '',
    '### 5. Procedural steps',
    '- Sign the SCCs and complete Annexes I–III (parties, description, security measures).',
    '- Record the measures above as controls and assign owners.',
    '',
    '### 6. Re-evaluate',
    `- Review within 12 months, or sooner if the law or an adequacy decision changes${d.destCountry === 'US' ? ' (the DPF is under legal challenge)' : ''}.`,
    '',
    `**Suggested residual risk for a person to confirm: ${residual}.**`,
  ].join('\n')
}

// ------------------------------------------------------------------ AI flow mapping
function mapProposals(ctx: Ctx, act: Rec): any[] {
  const a: any = act.data
  const existing = flowsOfActivity(ctx, act.id)
  const pending = ctx.store.list(PROP, oid(ctx), (d: any) => d.activityId === act.id && d.status === 'proposed')
  const taken = new Set([...existing.map((f) => f.data.destId), ...pending.map((p) => p.data.destId)].filter(Boolean))
  const out: any[] = []
  const subjects = (a.subjectCategories || []).map((k: string) => ctx.catalog.subjectCategories.find((x) => x.key === k)?.label || k)
  const people = subjects.length ? `${subjects[0]}${subjects.length > 1 ? ' and others' : ''}` : 'People'
  const systems = (a.systemIds || []).map((id: string) => ctx.store.get(id)).filter(Boolean) as Rec[]
  for (const s of systems) {
    if (taken.has(s.id) || (s.data.vendorId && existing.some((f) => f.data.destId === s.data.vendorId || f.data.sourceId === s.data.vendorId))) continue
    const sd: any = s.data
    const cats = (a.dataCategories || []).filter((c: string) => (sd.dataCategories || []).includes(c))
    out.push({
      activityId: act.id,
      sourceType: 'external',
      sourceId: null,
      sourceLabel: `${people} (their devices or forms)`,
      destType: 'system',
      destId: s.id,
      destLabel: sd.name,
      dataCategories: cats.length ? cats : a.dataCategories || [],
      mechanism: 'none',
      reason: `${sd.name} is linked to this activity and holds ${(cats.length ? cats : a.dataCategories || []).slice(0, 4).join(', ')}.`,
      hints: { destCountry: sd.country || '', destNote: sd.region || '' },
    })
    taken.add(s.id)
  }
  for (const vid of a.vendorIds || []) {
    const v = ctx.store.get(vid)
    if (!v || taken.has(v.id)) continue
    const covered = systems.some((s: any) => s.data.vendorId === v.id)
    if (covered) continue
    const from = systems[0]
    out.push({
      activityId: act.id,
      sourceType: from ? 'system' : 'external',
      sourceId: from?.id || null,
      sourceLabel: from ? from.data.name : `${people}`,
      destType: 'vendor',
      destId: v.id,
      destLabel: v.data.name,
      dataCategories: a.dataCategories || [],
      mechanism: 'none',
      reason: `${v.data.name} is recorded as a ${String(v.data.role || 'vendor').replace(/_/g, ' ')} for this activity (${v.data.services || 'services not recorded'}).`,
      hints: { sourceCountry: from?.data?.country || '', destCountry: v.data.country || '', destNote: 'vendor head office' },
    })
    taken.add(v.id)
  }
  return out
}

// ------------------------------------------------------------------ CSV
function csvCell(v: any): string {
  const s = v === null || v === undefined ? '' : Array.isArray(v) ? v.join('; ') : String(v)
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

function registerRows(ctx: Ctx) {
  const C = ctx.catalog.countries
  return ctx.store
    .list('flow', oid(ctx))
    .filter((f) => f.data.sourceCountry && f.data.destCountry && f.data.sourceCountry !== f.data.destCountry)
    .map((f) => {
      const a = assessOne(ctx, f)
      const tia = tiaForFlow(ctx, f.id)
      const act = f.data.activityId ? ctx.store.get(f.data.activityId) : null
      return { f, a, tia, act, C }
    })
}

// ------------------------------------------------------------------ module
export default defineServerModule({
  id: 'flows',
  actions: {
    assessAll(ctx) {
      const flows = ctx.store.list('flow', oid(ctx))
      const counts: Record<string, number> = {}
      for (const f of flows) {
        const r = persistAssessment(ctx, f)
        const o = r.data.assessment.outcome
        counts[o] = (counts[o] || 0) + 1
      }
      return { count: flows.length, counts }
    },
    assess(ctx, body) {
      const f = getOrg(ctx, body.flowId, 'flow')
      return persistAssessment(ctx, f).data.assessment
    },
    saveFlow(ctx, body) {
      const d: any = { ...(body || {}) }
      const id = d.id
      delete d.id
      if (!d.sourceCountry || !d.destCountry) throw new ApiError(400, 'Both countries are needed — the app never guesses a country. Pick where the data starts and where it ends up.')
      if (!d.sourceLabel && d.sourceId) d.sourceLabel = nameOf(ctx, d.sourceType, d.sourceId)
      if (!d.destLabel && d.destId) d.destLabel = nameOf(ctx, d.destType, d.destId)
      if (!d.sourceLabel || !d.destLabel) throw new ApiError(400, 'Choose or name both ends of the flow.')
      if (d.sourceCountry === d.destCountry) d.mechanism = 'intra_country'
      else if (d.mechanism === 'intra_country' || !d.mechanism) d.mechanism = d.sourceCountry === 'IN' ? 'dpdp_permitted' : 'none'
      d.dataCategories = Array.isArray(d.dataCategories) ? d.dataCategories : []
      let rec: Rec
      if (id) {
        getOrg(ctx, id, 'flow')
        rec = ctx.store.update(id, d, { actor: ctx.actor })
      } else rec = ctx.store.create('flow', oid(ctx), { origin: 'human', ...d }, { actor: ctx.actor })
      return persistAssessment(ctx, rec)
    },
    deleteFlow(ctx, body) {
      const f = getOrg(ctx, body.id, 'flow')
      for (const t of ctx.store.list(TIA, oid(ctx), (x: any) => (x.flowIds || []).includes(f.id))) ctx.store.update(t.id, { flowIds: t.data.flowIds.filter((x: string) => x !== f.id) }, { silent: true })
      ctx.store.remove(f.id, { actor: ctx.actor })
      return { ok: true }
    },
    async mapActivity(ctx, body) {
      const act = getOrg(ctx, body.activityId, 'activity')
      const fallback = () => mapProposals(ctx, act)
      const res: any = await ctx.ai.json({
        task: 'flows.mapActivity',
        prompt: `Propose the data flows for this processing activity, using only the systems and vendors given. Never guess countries — leave sourceCountry and destCountry empty.\nActivity: ${JSON.stringify(act.data)}\nSystems: ${JSON.stringify((act.data.systemIds || []).map((id: string) => ctx.store.get(id)?.data))}\nReturn a JSON array of {sourceType, sourceId, sourceLabel, destType, destId, destLabel, dataCategories, reason}.`,
        fallback,
      })
      const list: any[] = Array.isArray(res) ? res : Array.isArray(res?.flows) ? res.flows : fallback()
      const created = list
        .filter((p) => p && (p.destLabel || p.destId))
        .map((p) =>
          ctx.store.create(PROP, oid(ctx), {
            ...p,
            activityId: act.id,
            sourceCountry: '', // never guessed — a person fills these in
            destCountry: '',
            status: 'proposed',
            origin: 'ai',
          }),
        )
      return { items: created, message: created.length ? `${created.length} flow${created.length > 1 ? 's' : ''} proposed. Add the countries to accept them.` : 'Every linked system and vendor already has a flow.' }
    },
    acceptProposal(ctx, body) {
      const p = getOrg(ctx, body.id, PROP)
      if (!body.sourceCountry || !body.destCountry) throw new ApiError(400, 'Fill in both countries first — the AI never guesses them.')
      const d: any = p.data
      const flow = ctx.store.create(
        'flow',
        oid(ctx),
        {
          activityId: d.activityId,
          sourceType: d.sourceType,
          sourceId: d.sourceId,
          sourceLabel: d.sourceLabel,
          destType: d.destType,
          destId: d.destId,
          destLabel: d.destLabel,
          sourceCountry: body.sourceCountry,
          destCountry: body.destCountry,
          dataCategories: d.dataCategories || [],
          mechanism: body.sourceCountry === body.destCountry ? 'intra_country' : body.mechanism || (body.sourceCountry === 'IN' ? 'dpdp_permitted' : 'none'),
          description: d.reason || '',
          origin: 'ai',
          confirmedBy: ctx.actor,
        },
        { actor: ctx.actor },
      )
      ctx.store.update(p.id, { status: 'accepted', flowId: flow.id }, { silent: true })
      return persistAssessment(ctx, flow)
    },
    dismissProposal(ctx, body) {
      const p = getOrg(ctx, body.id, PROP)
      return ctx.store.update(p.id, { status: 'dismissed' }, { silent: true })
    },
    startTia(ctx, body) {
      const f = getOrg(ctx, body.flowId, 'flow')
      const have = tiaForFlow(ctx, f.id)
      if (have) return have
      // Reuse one TIA for flows to the same importer and country.
      const reuse = ctx.store.find(TIA, oid(ctx), (d: any) => d.destCountry === f.data.destCountry && ((f.data.destType === 'vendor' && f.data.destId && d.importerId === f.data.destId) || d.importer === f.data.destLabel))
      if (reuse) {
        const upd = ctx.store.update(reuse.id, { flowIds: Array.from(new Set([...(reuse.data.flowIds || []), f.id])) }, { actor: ctx.actor })
        persistAssessment(ctx, f)
        return upd
      }
      const t = ctx.store.create(
        TIA,
        oid(ctx),
        {
          title: `${countryLine(ctx, f.data)}: ${f.data.destLabel}`,
          flowIds: [f.id],
          activityId: f.data.activityId || null,
          exporter: f.data.sourceLabel,
          importer: f.data.destLabel,
          importerId: f.data.destId || null,
          sourceCountry: f.data.sourceCountry,
          destCountry: f.data.destCountry,
          draftMd: '',
          origin: 'human',
          status: 'draft',
          conclusion: '',
          residualRisk: '',
          measures: [],
          startedBy: ctx.actor,
          startedAt: nowIso(),
          reviewDueAt: null,
        },
        { actor: ctx.actor },
      )
      persistAssessment(ctx, f)
      return t
    },
    addFlowToTia(ctx, body) {
      const t = getOrg(ctx, body.id, TIA)
      const f = getOrg(ctx, body.flowId, 'flow')
      const upd = ctx.store.update(t.id, { flowIds: Array.from(new Set([...(t.data.flowIds || []), f.id])) }, { actor: ctx.actor })
      persistAssessment(ctx, f)
      return upd
    },
    async draftTia(ctx, body) {
      const t = getOrg(ctx, body.id, TIA)
      const text = await ctx.ai.text({
        task: 'flows.draftTia',
        prompt: `Draft a transfer impact assessment in the Schrems II (EDPB Recommendations 01/2020) structure for: ${JSON.stringify(t.data)}. Country notes: ${ctx.catalog.countries.find((c) => c.code === t.data.destCountry)?.lawNotes || ''}`,
        fallback: () => tiaDraft(ctx, t),
      })
      return ctx.store.update(t.id, { draftMd: text, origin: 'ai', draftedAt: nowIso() }, { actor: ctx.actor })
    },
    saveTia(ctx, body) {
      const t = getOrg(ctx, body.id, TIA)
      const patch: any = {}
      for (const k of ['draftMd', 'residualRisk', 'reviewDueAt', 'measures', 'conclusion', 'contractRef']) if (k in body) patch[k] = body[k]
      if ('draftMd' in body && body.draftMd !== t.data.draftMd) patch.origin = t.data.origin === 'ai' ? 'ai_edited' : 'human'
      return ctx.store.update(t.id, patch, { actor: ctx.actor })
    },
    concludeTia(ctx, body) {
      const t = getOrg(ctx, body.id, TIA)
      const conclusion = String(body.conclusion || '').trim()
      if (conclusion.length < 30) throw new ApiError(400, 'Write the conclusion in your own words (at least 30 characters). Only a person can conclude a TIA.')
      if (!body.residualRisk) throw new ApiError(400, 'Choose the residual risk.')
      const reviewDueAt = body.reviewDueAt || daysFromNow(365)
      const upd = ctx.store.update(t.id, { conclusion, residualRisk: body.residualRisk, reviewDueAt, measures: body.measures || t.data.measures || [], status: 'concluded', concludedBy: ctx.actor, concludedAt: nowIso() }, { silent: true })
      audit(ctx, 'update', TIA, t.id, `Concluded the transfer assessment "${t.data.title}" (residual risk ${body.residualRisk})`)
      for (const id of t.data.flowIds || []) {
        const f = ctx.store.get(id)
        if (f) persistAssessment(ctx, f)
      }
      return upd
    },
    reopenTia(ctx, body) {
      const t = getOrg(ctx, body.id, TIA)
      const upd = ctx.store.update(t.id, { status: 'draft', reopenedAt: nowIso(), reopenedBy: ctx.actor }, { actor: ctx.actor })
      for (const id of t.data.flowIds || []) {
        const f = ctx.store.get(id)
        if (f) persistAssessment(ctx, f)
      }
      return upd
    },
    exportRegisterCsv(ctx) {
      const head = ['Activity', 'Exporter', 'Importer', 'From', 'To', 'Data', 'Mechanism', 'Outcome', 'Per law', 'TIA status', 'TIA conclusion', 'Residual risk', 'Contract', 'Review date']
      const lines = [head.map(csvCell).join(',')]
      for (const { f, a, tia, act, C } of registerRows(ctx)) {
        lines.push(
          [
            act ? `${act.data.ref} ${act.data.name}` : '',
            f.data.sourceLabel,
            f.data.destLabel,
            countryName(C, f.data.sourceCountry),
            countryName(C, f.data.destCountry),
            (f.data.dataCategories || []).join('; '),
            MECHANISMS.find((m) => m.value === f.data.mechanism)?.label || f.data.mechanism,
            OUTCOME_LABEL[a.outcome],
            a.summary,
            tia ? tia.data.status : a.needsTia ? 'not started' : 'not needed',
            tia?.data?.conclusion || '',
            tia?.data?.residualRisk || '',
            f.data.contractRef || '',
            tia?.data?.reviewDueAt ? String(tia.data.reviewDueAt).slice(0, 10) : '',
          ]
            .map(csvCell)
            .join(','),
        )
      }
      return { filename: `${ctx.org!.data.slug}-transfer-register-${new Date().toISOString().slice(0, 10)}.csv`, csv: lines.join('\n') }
    },
  },

  gates(ctx) {
    const flows = ctx.store.list('flow', oid(ctx))
    const assessed = flows.map((f) => ({ f, a: assessOne(ctx, f) }))
    const cross = assessed.filter((x) => x.a.crossBorder)
    const noMech = cross.filter((x) => !x.f.data.mechanism || x.f.data.mechanism === 'none')
    const tiaOpen = assessed.filter((x) => x.a.outcome === 'tia_required')
    return [
      { phase: 2, label: 'Every cross-border flow has a transfer mechanism', ok: cross.length > 0 && noMech.length === 0, detail: noMech.length ? `${noMech.length} of ${cross.length} cross-border flows have none` : `${cross.length} cross-border flows covered`, href: `/o/${oid(ctx)}/flows/register`, module: 'flows' },
      { phase: 2, label: 'Every required transfer assessment (TIA) is concluded', ok: tiaOpen.length === 0, detail: tiaOpen.length ? `${tiaOpen.length} flow${tiaOpen.length > 1 ? 's still need' : ' still needs'} a concluded TIA` : 'All concluded', href: `/o/${oid(ctx)}/flows/register`, module: 'flows' },
    ]
  },

  workItems(ctx) {
    const O = oid(ctx)
    const items: any[] = []
    for (const t of ctx.store.list(TIA, O)) {
      if (t.data.status !== 'concluded') items.push({ title: `Conclude the transfer assessment: ${t.data.title}`, severity: 'high', href: `/o/${O}/flows/tia/${t.id}`, module: 'flows' })
      else if (t.data.reviewDueAt && new Date(t.data.reviewDueAt).getTime() - Date.now() < 60 * 86400000)
        items.push({ title: `Review the transfer assessment: ${t.data.title}`, due: t.data.reviewDueAt, severity: 'medium', href: `/o/${O}/flows/tia/${t.id}`, module: 'flows' })
    }
    for (const f of ctx.store.list('flow', O)) {
      const a = assessOne(ctx, f)
      if (a.outcome === 'restricted' || a.outcome === 'prohibited')
        items.push({ title: `Restricted transfer: ${f.data.sourceLabel} → ${f.data.destLabel} (${countryLine(ctx, f.data)})`, severity: 'high', href: `/o/${O}/flows`, module: 'flows' })
      else if (a.outcome === 'tia_required' && !tiaForFlow(ctx, f.id))
        items.push({ title: `Start a transfer assessment: ${countryLine(ctx, f.data)} (${f.data.destLabel})`, severity: 'medium', href: `/o/${O}/flows/register`, module: 'flows' })
    }
    return items
  },

  metrics(ctx) {
    const flows = ctx.store.list('flow', oid(ctx))
    const cross = flows.filter((f) => f.data.sourceCountry && f.data.destCountry && f.data.sourceCountry !== f.data.destCountry)
    const withMech = cross.filter((f) => f.data.mechanism && f.data.mechanism !== 'none')
    const tias = ctx.store.list(TIA, oid(ctx))
    return [
      { key: 'cross_border_flows', label: 'Cross-border flows', value: cross.length },
      { key: 'flows_with_mechanism', label: 'Cross-border flows with a mechanism', value: cross.length ? Math.round((withMech.length / cross.length) * 100) : 100, unit: '%', good: 'up' },
      { key: 'tias_concluded', label: 'TIAs concluded', value: tias.filter((t) => t.data.status === 'concluded').length, good: 'up' },
    ]
  },

  seed(ctx) {
    const O = oid(ctx)
    const put = (type: string, id: string, data: any, at: string) => ctx.store.create(type, O, data, { id, at, silent: true })
    if (O === 'org_nirvaya') {
      // A few domestic flows so every signed / maturing record has its map.
      put('flow', 'flow_nv01_app_mumbai', { activityId: 'act_nv01', sourceType: 'external', sourceId: null, sourceLabel: "App on Indian users' phones", destType: 'system', destId: 'sys_cycle_backend', destLabel: 'Cycle app backend (Mumbai)', sourceCountry: 'IN', destCountry: 'IN', dataCategories: ['identity', 'contact', 'device', 'reproductive_health', 'health'], mechanism: 'intra_country', description: 'Cycle logs sync from phones in India to the Mumbai backend.', origin: 'human' }, daysAgo(31))
      put('flow', 'flow_nv03_hospital', { activityId: 'act_nv03', sourceType: 'system', sourceId: 'sys_insights_ml', sourceLabel: 'Insights ML pipeline', destType: 'vendor', destId: 'ven_hospital', destLabel: 'Pune University Hospital (research enclave)', sourceCountry: 'IN', destCountry: 'IN', dataCategories: ['reproductive_health', 'health'], mechanism: 'intra_country', description: 'Quarterly pseudonymised training snapshot for model validation by the hospital research team.', origin: 'human' }, daysAgo(18))
      put('flow', 'flow_nv05_postwave', { activityId: 'act_nv05', sourceType: 'system', sourceId: 'sys_newsletter', sourceLabel: 'Subscriber list', destType: 'vendor', destId: 'ven_postwave', destLabel: 'Postwave Communications (India)', sourceCountry: 'IN', destCountry: 'IN', dataCategories: ['identity', 'contact'], mechanism: 'intra_country', description: 'Monthly newsletter send to opted-in subscribers.', origin: 'human' }, daysAgo(7))
      put('flow', 'flow_nv06_clinics', { activityId: 'act_nv06', sourceType: 'system', sourceId: 'sys_clinic_portal', sourceLabel: 'Clinic sharing portal', destType: 'external', destId: null, destLabel: '40 partner fertility clinics', sourceCountry: 'IN', destCountry: 'IN', dataCategories: ['identity', 'reproductive_health', 'health'], mechanism: 'intra_country', description: 'A user chooses to share a cycle report; the clinic opens it through an expiring link.', origin: 'human' }, daysAgo(12))

      const nv01 = put(TIA, 'tia_nv01_fra_pune', { title: 'Germany → India: Support engineers in Pune', flowIds: ['flow_nv01_fra_pune'], activityId: 'act_nv01', exporter: 'Nirvaya EU cluster (Frankfurt) — data of EU users', importer: 'Support engineers in Pune (Nirvaya Health Pvt Ltd)', importerId: 'ent_nv_india', sourceCountry: 'DE', destCountry: 'IN', draftMd: '', origin: 'ai_edited', status: 'concluded', conclusion: 'The transfer can continue with supplementary measures. Support engineers only see pseudonymised records through a remote console, the data stays in Frankfurt and the keys stay in the EU, so Indian access laws would only reach pseudonymised views. Residual risk is medium because the console shows cycle data.', residualRisk: 'medium', measures: ['Pseudonymised support console', 'Encryption keys held in the EU', 'Access logged and reviewed monthly'], startedBy: 'Ananya Iyer', startedAt: daysAgo(24), concludedBy: 'Ananya Iyer', concludedAt: daysAgo(15), reviewDueAt: daysFromNow(350), contractRef: 'Intra-group SCCs (Module 1), signed 2026-05-14' }, daysAgo(24))
      ctx.store.update(nv01.id, { draftMd: tiaDraft(ctx, nv01) }, { silent: true })
      const nv02 = put(TIA, 'tia_nv02_eu_us', { title: 'Germany → United States: Amplio Analytics Inc.', flowIds: ['flow_nv02_eu_us'], activityId: 'act_nv02', exporter: "Nirvaya Health (EU users' app data)", importer: 'Amplio Analytics Inc. (US)', importerId: 'ven_amplio', sourceCountry: 'DE', destCountry: 'US', draftMd: '', origin: 'ai', status: 'draft', conclusion: '', residualRisk: '', measures: [], startedBy: 'Rhea Dsouza', startedAt: daysAgo(4), draftedAt: daysAgo(4), reviewDueAt: null, contractRef: 'Amplio DPA with SCCs Module 2 (in review)' }, daysAgo(4))
      ctx.store.update(nv02.id, { draftMd: tiaDraft(ctx, nv02) }, { silent: true })
      const nv07 = put(TIA, 'tia_nv07_ie_in', { title: 'Ireland → India: Support agents in Pune', flowIds: ['flow_nv07_ie_in'], activityId: 'act_nv07', exporter: 'HelpHub support desk (Ireland) — tickets of EU users', importer: 'Support agents in Pune (Nirvaya Health Pvt Ltd)', importerId: 'ent_nv_india', sourceCountry: 'IE', destCountry: 'IN', draftMd: '', origin: 'ai', status: 'draft', conclusion: '', residualRisk: '', measures: [], startedBy: 'Rhea Dsouza', startedAt: daysAgo(2), draftedAt: daysAgo(2), reviewDueAt: null }, daysAgo(2))
      ctx.store.update(nv07.id, { draftMd: tiaDraft(ctx, nv07) }, { silent: true })
      audit(ctx, 'update', TIA, 'tia_nv07_ie_in', 'Drafted the transfer assessment Ireland → India with AI', daysAgo(2))
    }
    if (O === 'org_kaveri') {
      const kv = put(TIA, 'tia_kv01_fra_blr', { title: 'Germany → India: HIS (Bengaluru)', flowIds: ['flow_kv01_fra_blr'], activityId: 'act_kv01', exporter: 'Frankfurt liaison office (Kaveri Lifeline GmbH)', importer: 'Kaveri Lifeline Hospitals, Bengaluru', importerId: 'sys_kv_his', sourceCountry: 'DE', destCountry: 'IN', draftMd: '', origin: 'ai_edited', status: 'concluded', conclusion: 'Transfer can continue: SCCs plus encryption in transit and strict access rules. Only the international patients desk opens these records, and the patient asked us to send them.', residualRisk: 'low', measures: ['Encrypted upload portal', 'Access limited to the international patients desk'], startedBy: 'Dr. Lakshmi Rao', startedAt: daysAgo(30), concludedBy: 'Dr. Lakshmi Rao', concludedAt: daysAgo(22), reviewDueAt: daysFromNow(40) }, daysAgo(30))
      ctx.store.update(kv.id, { draftMd: tiaDraft(ctx, kv) }, { silent: true })
    }
    for (const f of ctx.store.list('flow', O)) persistAssessment(ctx, f)
  },
})
