// Server module: contracts — register, playbook check + AI clause review, SCC/IDTA assembler,
// intra-group agreement and e-signature through private links. See docs/MODULES.md §11.
import { ApiError, daysAgo, daysFromNow, defineServerModule, newId, nowIso } from '../core/module'
import type { Ctx, Rec } from '../core/module'
import { assembleIntraGroup, assembleScc, flowCoverage, KIND_LABEL, KIND_LONG, playbookCheck, renewalInfo, reviewClauses } from '../../web/modules/contracts/rules'
import type { Role } from '../../web/modules/contracts/rules'
import { AMPLIO_DPA_TEXT, fullDpaText, vendorTemplateDpa } from '../../web/modules/contracts/samples'

const C = 'contracts.contract'
const KINDS = ['msa', 'dpa', 'scc', 'idta', 'uk_addendum', 'intra_group', 'other']
const STATUSES = ['draft', 'in_review', 'negotiating', 'sent_for_signature', 'signed', 'expired', 'terminated']
const TRANSFER_KINDS = ['scc', 'idta', 'uk_addendum', 'intra_group']

const oid = (ctx: Ctx) => ctx.org!.id
const href = (ctx: Ctx, rel = '') => `/o/${oid(ctx)}/contracts${rel ? '/' + rel : ''}`
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`
const longDate = (d = new Date()) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

function own(ctx: Ctx, type: string, id: string, what = 'Record'): Rec {
  const r = id ? ctx.store.get(id) : null
  if (!r || r.type !== type || r.orgId !== oid(ctx)) throw new ApiError(404, `${what} not found`)
  return r
}

function clauses(ctx: Ctx): any[] {
  return (ctx.catalog as any).dpaClauses || []
}

function orgName(ctx: Ctx): string {
  return ctx.org?.data?.legalName || ctx.org?.data?.name || 'the company'
}

function counterpartyName(ctx: Ctx, c: Rec): string {
  if (c.data.counterpartyVendorId) return ctx.store.get(c.data.counterpartyVendorId)?.data?.name || c.data.counterpartyName || 'the counterparty'
  if (c.data.counterpartyEntityId) return ctx.store.get(c.data.counterpartyEntityId)?.data?.name || c.data.counterpartyName || 'the group company'
  return c.data.counterpartyName || 'the counterparty'
}

function privacyEmail(ctx: Ctx, orgId = oid(ctx)): string {
  const c = ctx.store.find('contact', orgId, (d: any) => d.kind === 'privacy_contact') || ctx.store.find('contact', orgId, (d: any) => d.kind === 'dpo')
  return c?.data?.email || 'privacy@example.demo'
}

/** Processors that need a DPA: personal data (Tier 1/2), processor role, still in use. */
function processors(ctx: Ctx, orgId = oid(ctx)): Rec[] {
  return ctx.store.list<any>(
    'vendor',
    orgId,
    (d: any) => (d.role === 'processor' || d.role === 'sub_processor') && d.personalData !== false && d.tier !== '3' && !['offboarded'].includes(d.status) && d.dpaStatus !== 'not_required',
  )
}

/** Keep the vendor's DPA status in line with its contracts. */
function syncVendor(ctx: Ctx, vendorId: string | null | undefined, orgId = oid(ctx)) {
  if (!vendorId) return
  const v = ctx.store.get(vendorId)
  if (!v || v.type !== 'vendor') return
  const cs = ctx.store.list<any>(C, orgId, (d: any) => d.counterpartyVendorId === vendorId && (d.kind === 'dpa' || d.dataProtectionTerms === true))
  if (!cs.length) return
  const rank: Record<string, number> = { signed: 5, sent_for_signature: 4, negotiating: 4, in_review: 4, draft: 3, expired: 1, terminated: 0 }
  const best = [...cs].sort((a, b) => (rank[b.data.status] ?? 0) - (rank[a.data.status] ?? 0))[0]
  const s = best.data.status
  const dpaStatus = s === 'signed' ? 'signed' : ['in_review', 'negotiating', 'sent_for_signature'].includes(s) ? 'in_review' : s === 'draft' ? 'requested' : 'none'
  if (v.data.dpaStatus !== dpaStatus || v.data.dpaContractId !== best.id) ctx.store.update<any>(v.id, { dpaStatus, dpaContractId: best.id })
}

function sccInputs(ctx: Ctx, flow: Rec) {
  const o = flow.orgId!
  return {
    catalog: ctx.catalog,
    org: ctx.store.get(o)!,
    flow,
    activity: flow.data.activityId ? ctx.store.get(flow.data.activityId) : null,
    vendors: ctx.store.list<any>('vendor', o),
    entities: ctx.store.list<any>('entity', o),
    systems: ctx.store.list<any>('system', o),
    contacts: ctx.store.list<any>('contact', o),
    subprocessors: ctx.store.list<any>('vendors.subprocessor', o),
    assessments: ctx.store.list<any>('vendors.assessment', o),
  }
}

function makeDocument(ctx: Ctx, key: string, title: string, bodyMd: string, status: string, at?: string): Rec {
  const prev = ctx.store.list<any>('document', oid(ctx), (d: any) => d.kind === 'contract' && d.key === key)
  return ctx.store.create<any>(
    'document',
    oid(ctx),
    { kind: 'contract', key, version: prev.length + 1, title, language: 'en', audience: 'counterparty', bodyMd, status, publishedAt: null, requiresAttestation: false, contentHash: ctx.hash(bodyMd) },
    at ? { at } : undefined,
  )
}

function markFlows(ctx: Ctx, c: Rec) {
  if (!TRANSFER_KINDS.includes(c.data.kind)) return
  for (const id of c.data.flowIds || []) {
    const f = ctx.store.get(id)
    if (!f || f.type !== 'flow' || f.orgId !== c.orgId) continue
    const mechanism = c.data.kind === 'intra_group' ? 'scc' : c.data.kind
    const patch: any = { mechanism, mechanismRef: c.id }
    if (f.data.transferStatus === 'restricted' && (!f.data.mechanism || f.data.mechanism === 'none')) {
      patch.transferStatus = 'tia_required'
      patch.restrictionReason = ''
      patch.tia = f.data.tia || { status: 'required' }
    }
    ctx.store.update<any>(f.id, patch)
  }
}

function withPlaybook(ctx: Ctx, text: string, by: string) {
  const r = playbookCheck(text, clauses(ctx))
  return { at: nowIso(), by, results: r.results, present: r.present, missing: r.missing }
}

// ------------------------------------------------------------------ module
export default defineServerModule({
  id: 'contracts',
  actions: {
    create(ctx, body) {
      const kind = KINDS.includes(body?.kind) ? body.kind : 'dpa'
      const v = body.counterpartyVendorId ? own(ctx, 'vendor', body.counterpartyVendorId, 'Vendor') : null
      const e = body.counterpartyEntityId ? own(ctx, 'entity', body.counterpartyEntityId, 'Entity') : null
      const cp = v?.data?.name || e?.data?.name || String(body.counterpartyName || '').trim()
      const title = String(body.title || '').trim() || `${KIND_LONG[kind]}${cp ? ` — ${cp}` : ''}`
      const text = String(body.text || '').slice(0, 100000)
      const c = ctx.store.create<any>(C, oid(ctx), {
        kind,
        title,
        counterpartyVendorId: v?.id || null,
        counterpartyEntityId: e?.id || null,
        counterpartyName: cp,
        status: text ? 'in_review' : 'draft',
        effectiveDate: body.effectiveDate ? new Date(body.effectiveDate).toISOString() : null,
        expiryDate: body.expiryDate ? new Date(body.expiryDate).toISOString() : null,
        renewalNoticeDays: Number(body.renewalNoticeDays) || 60,
        flowIds: Array.isArray(body.flowIds) ? body.flowIds : [],
        text,
        playbook: text ? withPlaybook(ctx, text, ctx.actor) : null,
        review: null,
        signers: [],
        notes: String(body.notes || ''),
        dataProtectionTerms: kind === 'dpa' || !!body.dataProtectionTerms,
        createdBy: ctx.actor,
      })
      syncVendor(ctx, v?.id)
      return c
    },

    /** Start our own DPA (playbook template) for a processor that has none. */
    startDpa(ctx, body) {
      const v = own(ctx, 'vendor', body.vendorId, 'Vendor')
      const text = fullDpaText(v.data.name, orgName(ctx))
      const c = ctx.store.create<any>(C, oid(ctx), {
        kind: 'dpa',
        title: `Data processing agreement — ${v.data.name}`,
        counterpartyVendorId: v.id,
        counterpartyEntityId: null,
        counterpartyName: v.data.name,
        status: 'draft',
        effectiveDate: null,
        expiryDate: null,
        renewalNoticeDays: 60,
        flowIds: [],
        text,
        playbook: withPlaybook(ctx, text, ctx.actor),
        review: null,
        signers: [],
        notes: `Started from the ${ctx.org?.data?.name || ''} DPA template (all playbook clauses included).`,
        dataProtectionTerms: true,
        createdBy: ctx.actor,
      })
      syncVendor(ctx, v.id)
      return c
    },

    update(ctx, body) {
      const c = own(ctx, C, body.id, 'Contract')
      const p = body.patch || {}
      const patch: any = {}
      for (const k of ['title', 'notes', 'counterpartyName']) if (k in p) patch[k] = String(p[k] || '')
      for (const k of ['effectiveDate', 'expiryDate']) if (k in p) patch[k] = p[k] ? new Date(p[k]).toISOString() : null
      if ('renewalNoticeDays' in p) patch.renewalNoticeDays = Number(p.renewalNoticeDays) || 0
      if ('status' in p && STATUSES.includes(p.status)) patch.status = p.status
      if ('kind' in p && KINDS.includes(p.kind)) patch.kind = p.kind
      if ('flowIds' in p && Array.isArray(p.flowIds)) patch.flowIds = p.flowIds
      const upd = ctx.store.update<any>(c.id, patch)
      if (patch.status === 'signed') {
        ctx.store.update<any>(c.id, { signedAt: c.data.signedAt || nowIso(), signedBy: c.data.signedBy || ctx.actor })
        markFlows(ctx, upd)
      }
      syncVendor(ctx, upd.data.counterpartyVendorId)
      return ctx.store.get(c.id)
    },

    /** Save pasted contract text and run the rule-based playbook check. */
    check(ctx, body) {
      const c = own(ctx, C, body.id, 'Contract')
      const text = String(body.text ?? c.data.text ?? '').slice(0, 100000)
      if (!text.trim()) throw new ApiError(400, 'Paste the contract text first')
      const upd = ctx.store.update<any>(c.id, { text, playbook: withPlaybook(ctx, text, ctx.actor), status: c.data.status === 'draft' ? 'in_review' : c.data.status })
      syncVendor(ctx, upd.data.counterpartyVendorId)
      return upd
    },

    /** AI clause review: per clause present / weak / missing with a quote and a suggested redline. */
    async review(ctx, body) {
      const c = own(ctx, C, body.id, 'Contract')
      const text = String(c.data.text || c.data.bodyMd || '')
      if (!text.trim()) throw new ApiError(400, 'Paste the contract text first')
      const who = counterpartyName(ctx, c)
      const fb = { ...reviewClauses(text, clauses(ctx), who, ctx.org?.data?.name || orgName(ctx)), confidence: 0.78 }
      const out: any = await ctx.ai.json({
        task: 'contracts.reviewContract',
        prompt: `Review this contract against the clause playbook for a privacy team. For each playbook clause return verdict "present", "weak" or "missing", a short exact quote from the contract, a plain-language comment and a suggested redline. Answer as JSON {"items":[{"key","title","ref","verdict","quote","comment","redline"}],"summary"}.\nPlaybook: ${JSON.stringify(clauses(ctx).map((x: any) => ({ key: x.key, title: x.title, ref: x.ref, requirement: x.requirement, fallback: x.fallback })))}\nContract (${who}):\n${text.slice(0, 30000)}`,
        fallback: () => fb,
      })
      const keys = new Set(clauses(ctx).map((x: any) => x.key))
      const okItems = Array.isArray(out?.items) && out.items.length && out.items.every((i: any) => keys.has(i?.key) && ['present', 'weak', 'missing'].includes(i?.verdict))
      const items = okItems ? out.items : fb.items
      const counts = {
        present: items.filter((i: any) => i.verdict === 'present').length,
        weak: items.filter((i: any) => i.verdict === 'weak').length,
        missing: items.filter((i: any) => i.verdict === 'missing').length,
      }
      const review = { items, counts, summary: okItems && out.summary ? out.summary : fb.summary, confidence: fb.confidence, status: 'proposed', origin: 'ai', at: nowIso() }
      const upd = ctx.store.update<any>(c.id, { review, status: c.data.status === 'draft' ? 'in_review' : c.data.status })
      syncVendor(ctx, upd.data.counterpartyVendorId)
      return upd
    },

    /** Accept (and send the redlines to the counterparty) or dismiss the AI review. */
    reviewDecision(ctx, body) {
      const c = own(ctx, C, body.id, 'Contract')
      const r = c.data.review
      if (!r) throw new ApiError(400, 'Run the AI review first')
      if (!body.accept) return ctx.store.update<any>(c.id, { review: { ...r, status: 'dismissed', decidedBy: ctx.actor, decidedAt: nowIso() } })
      const keep: string[] | null = Array.isArray(body.keys) ? body.keys : null
      const changes = (r.items || []).filter((i: any) => i.verdict !== 'present' && (!keep || keep.includes(i.key)))
      const redlineMd = changes
        .map((i: any, n: number) => `${n + 1}. **${i.title}** (${i.ref}) — ${i.verdict === 'missing' ? 'please add' : 'please replace with'}:\n\n   > ${i.redline}\n\n   *Why:* ${i.comment}`)
        .join('\n\n')
      const patch: any = { review: { ...r, status: 'accepted', decidedBy: ctx.actor, decidedAt: nowIso(), acceptedKeys: changes.map((i: any) => i.key) }, redlineMd }
      if (['draft', 'in_review'].includes(c.data.status)) patch.status = changes.length ? 'negotiating' : 'in_review'
      const v = c.data.counterpartyVendorId ? ctx.store.get(c.data.counterpartyVendorId) : null
      const to = v?.data?.contactEmail
      if (body.send !== false && changes.length && to) {
        const first = String(v?.data?.contactName || '').replace(/^(Dr|Mr|Mrs|Ms|Prof)\.?\s+/i, '').split(' ')[0] || 'there'
        ctx.mail(
          to,
          `${ctx.org?.data?.name}: requested changes to "${c.data.title}"`,
          `Hi ${first},\n\nThank you for sending "${c.data.title}". Before we can sign, we need ${plural(changes.length, 'change')}:\n\n${redlineMd}\n\nHappy to discuss on a call.\n\nBest regards,\n${ctx.actor}\n${ctx.org?.data?.name}`,
          { kind: 'contract_redlines' },
        )
        patch.redlinesSentAt = nowIso()
        patch.redlinesSentTo = to
      }
      const upd = ctx.store.update<any>(c.id, patch)
      syncVendor(ctx, upd.data.counterpartyVendorId)
      return upd
    },

    /** SCC / IDTA assembler: build the document from the register and save it as a draft contract. */
    sccGenerate(ctx, body) {
      const flow = own(ctx, 'flow', body.flowId, 'Flow')
      const roles = (r: any): Role | null => (r === 'controller' || r === 'processor' ? r : null)
      const kind = ['scc', 'idta', 'uk_addendum'].includes(body.kind) ? body.kind : null
      const s = assembleScc({ ...sccInputs(ctx, flow), exporterRole: roles(body.exporterRole), importerRole: roles(body.importerRole), kind, date: longDate() })
      const doc = makeDocument(ctx, `scc-${flow.id}`, s.title, s.bodyMd, 'draft')
      const c = ctx.store.create<any>(C, oid(ctx), {
        kind: s.kind,
        title: s.title,
        counterpartyVendorId: s.counterpartyVendorId,
        counterpartyEntityId: s.counterpartyEntityId,
        counterpartyName: s.importer.name,
        status: 'draft',
        effectiveDate: null,
        expiryDate: null,
        renewalNoticeDays: 60,
        flowIds: [flow.id],
        sccModule: s.module,
        roles: { exporter: s.roles.exporter, importer: s.roles.importer },
        parties: { exporter: s.exporter, importer: s.importer },
        documentId: doc.id,
        text: s.bodyMd,
        playbook: null,
        review: null,
        signers: [],
        notes: `Assembled from the register for ${flow.data.sourceLabel} → ${flow.data.destLabel}.`,
        createdBy: ctx.actor,
      })
      return c
    },

    /** Intra-group agreement from the entity list and the flows between group companies. */
    intraGroupGenerate(ctx) {
      const o = oid(ctx)
      const entities = ctx.store.list<any>('entity', o)
      if (entities.length < 2) throw new ApiError(400, 'An intra-group agreement needs at least two group companies')
      const g = assembleIntraGroup({ catalog: ctx.catalog, org: ctx.org!, entities, flows: ctx.store.list<any>('flow', o), activities: ctx.store.list<any>('activity', o), vendors: ctx.store.list<any>('vendor', o), contacts: ctx.store.list<any>('contact', o), date: longDate() })
      const doc = makeDocument(ctx, 'intra-group', g.title, g.bodyMd, 'draft')
      return ctx.store.create<any>(C, o, {
        kind: 'intra_group',
        title: g.title,
        counterpartyVendorId: null,
        counterpartyEntityId: null,
        counterpartyName: entities.map((e) => e.data.name).join(' · '),
        status: 'draft',
        effectiveDate: null,
        expiryDate: null,
        renewalNoticeDays: 90,
        flowIds: g.flowIds,
        sccModule: null,
        documentId: doc.id,
        text: g.bodyMd,
        playbook: null,
        review: null,
        signers: [],
        notes: `Covers ${plural(entities.length, 'group company')} and ${plural(g.flowIds.length, 'transfer')}.`,
        createdBy: ctx.actor,
      })
    },

    /** E-signature: one private link per signer. */
    sendForSignature(ctx, body) {
      const c = own(ctx, C, body.id, 'Contract')
      if (c.data.status === 'signed') throw new ApiError(409, 'This contract is already signed')
      const list = (Array.isArray(body.signers) ? body.signers : []).filter((s: any) => s && String(s.email || '').includes('@'))
      if (!list.length) throw new ApiError(400, 'Add at least one signer with an email address')
      const signers = [...(c.data.signers || []).filter((s: any) => s.signedAt)]
      const now = nowIso()
      for (const s of list) {
        const l = ctx.createLink({
          kind: 'contract_signer',
          subjectType: C,
          subjectId: c.id,
          personId: s.personId || undefined,
          email: String(s.email).trim(),
          name: String(s.name || '').trim(),
          label: `Review and sign: ${c.data.title}`,
          days: 14,
        })
        signers.push({ id: newId('sig'), name: String(s.name || '').trim(), email: String(s.email).trim(), title: String(s.title || ''), personId: s.personId || null, party: s.party === 'us' ? 'us' : 'counterparty', linkId: l.link.id, url: l.url, requestedAt: now, signedAt: null })
      }
      const upd = ctx.store.update<any>(c.id, { signers, status: 'sent_for_signature', sentForSignatureAt: now })
      syncVendor(ctx, upd.data.counterpartyVendorId)
      return upd
    },

    renew(ctx, body) {
      const c = own(ctx, C, body.id, 'Contract')
      const months = Math.max(1, Math.min(60, Number(body.months) || 12))
      const base = c.data.expiryDate && new Date(c.data.expiryDate).getTime() > Date.now() ? new Date(c.data.expiryDate) : new Date()
      base.setMonth(base.getMonth() + months)
      const renewals = [...(c.data.renewals || []), { at: nowIso(), by: ctx.actor, from: c.data.expiryDate || null, to: base.toISOString(), months }]
      const upd = ctx.store.update<any>(c.id, { expiryDate: base.toISOString(), renewals, status: c.data.status === 'expired' ? 'signed' : c.data.status })
      syncVendor(ctx, upd.data.counterpartyVendorId)
      return upd
    },

    terminate(ctx, body) {
      const c = own(ctx, C, body.id, 'Contract')
      const upd = ctx.store.update<any>(c.id, { status: 'terminated', terminatedAt: nowIso(), terminatedBy: ctx.actor, terminationReason: String(body.reason || '') })
      syncVendor(ctx, upd.data.counterpartyVendorId)
      return upd
    },
  },

  linkActions: {
    sign(ctx, body) {
      const l = ctx.link
      if (!l || l.data.kind !== 'contract_signer') throw new ApiError(403, 'This link is not for signing a contract')
      const c = ctx.store.get(l.data.subjectId)
      if (!c || c.type !== C || c.orgId !== l.orgId) throw new ApiError(404, 'Contract not found')
      const signers: any[] = [...(c.data.signers || [])]
      let idx = signers.findIndex((s) => s.linkId === l.id)
      if (idx >= 0 && signers[idx].signedAt) return c
      const name = String(body?.name || '').trim()
      if (name.length < 3) throw new ApiError(400, 'Type your full name to sign')
      if (!body?.agree) throw new ApiError(400, 'Tick the statement to confirm you can sign')
      const at = nowIso()
      const party = idx >= 0 && signers[idx].party === 'us' ? ctx.org?.data?.legalName || ctx.org?.data?.name : c.data.counterpartyName
      const statement = `I, ${name}, have read "${c.data.title}" and sign it on behalf of ${body.onBehalfOf || party || 'my organisation'}.`
      const hash = ctx.hash({ contract: c.id, content: ctx.hash(c.data.text || c.data.title), signer: l.data.email, name, at })
      const entry = { signedAt: at, signedName: name, statement, hash, signedTitle: String(body?.title || '') }
      if (idx < 0) {
        signers.push({ id: newId('sig'), name: l.data.name || name, email: l.data.email, party: 'counterparty', linkId: l.id, url: `/l/${l.data.token}`, requestedAt: l.createdAt, ...entry })
        idx = signers.length - 1
      } else signers[idx] = { ...signers[idx], ...entry }
      const all = signers.every((s) => s.signedAt)
      const patch: any = { signers }
      if (all) {
        patch.status = 'signed'
        patch.signedAt = at
        patch.signedBy = signers.map((s) => s.signedName).join(', ')
        patch.signedHash = ctx.hash(signers.map((s) => s.hash))
        if (!c.data.effectiveDate) patch.effectiveDate = at
      }
      const upd = ctx.store.update<any>(c.id, patch)
      const team = privacyEmail(ctx, c.orgId!)
      const page = `/o/${c.orgId}/contracts/${c.id}`
      if (all) {
        syncVendor(ctx, upd.data.counterpartyVendorId, c.orgId!)
        markFlows(ctx, upd)
        if (c.data.documentId) {
          const d = ctx.store.get(c.data.documentId)
          if (d && d.type === 'document') ctx.store.update<any>(d.id, { status: 'approved', signedAt: at })
        }
        ctx.mail(team, `Signed: ${c.data.title}`, `All signatures are in for **${c.data.title}**.\n\n${signers.map((s) => `- ${s.signedName} (${s.email}) — ${new Date(s.signedAt).toLocaleString('en-GB')}`).join('\n')}\n\nSignature reference: \`${String(patch.signedHash).slice(0, 16)}\`\n\n[Open the contract](${page})`, { kind: 'contract_signed', link: page })
      } else {
        const waiting = signers.filter((s) => !s.signedAt).map((s) => s.name || s.email)
        ctx.mail(team, `${name} signed ${c.data.title}`, `${name} signed **${c.data.title}**. Still waiting for: ${waiting.join(', ')}.\n\n[Open the contract](${page})`, { kind: 'contract_signed', link: page })
      }
      ctx.mail(l.data.email, `Your signed copy: ${c.data.title}`, `Thank you, ${name.split(' ')[0]}. You signed **${c.data.title}** on ${new Date(at).toLocaleString('en-GB')}.\n\nSignature reference: \`${hash.slice(0, 16)}\``, { kind: 'contract_copy' })
      return upd
    },

    decline(ctx, body) {
      const l = ctx.link
      if (!l || l.data.kind !== 'contract_signer') throw new ApiError(403, 'This link is not for signing a contract')
      const c = ctx.store.get(l.data.subjectId)
      if (!c || c.type !== C || c.orgId !== l.orgId) throw new ApiError(404, 'Contract not found')
      const reason = String(body?.reason || '').trim()
      if (reason.length < 3) throw new ApiError(400, 'Tell us briefly what needs to change')
      const signers = (c.data.signers || []).map((s: any) => (s.linkId === l.id ? { ...s, declinedAt: nowIso(), declineReason: reason } : s))
      const upd = ctx.store.update<any>(c.id, { signers, status: 'negotiating' })
      syncVendor(ctx, upd.data.counterpartyVendorId, c.orgId!)
      const page = `/o/${c.orgId}/contracts/${c.id}`
      ctx.mail(privacyEmail(ctx, c.orgId!), `${l.data.name || l.data.email} asked for changes to ${c.data.title}`, `${l.data.name || l.data.email} did not sign yet and wrote:\n\n> ${reason}\n\n[Open the contract](${page})`, { kind: 'contract_declined', link: page })
      return upd
    },
  },

  gates(ctx) {
    const o = oid(ctx)
    const procs = processors(ctx)
    const unsigned = procs.filter((v) => v.data.dpaStatus !== 'signed')
    const t1 = unsigned.filter((v) => v.data.tier === '1')
    const contracts = ctx.store.list<any>(C, o)
    const needing = ctx.store.list<any>('flow', o).filter((f) => flowCoverage(f, contracts, ctx.catalog).needs)
    const uncovered = needing.filter((f) => !flowCoverage(f, contracts, ctx.catalog).coveredBy)
    return [
      {
        phase: 3,
        label: 'DPA signed with every processor',
        ok: procs.length > 0 && unsigned.length === 0,
        detail: unsigned.length
          ? `${procs.length - unsigned.length} of ${procs.length} processors have a signed DPA. Missing: ${unsigned.map((v) => `${v.data.name}${v.data.tier === '1' ? ' (Tier 1)' : ''}`).join(', ')}.${t1.length ? ' Start with Tier 1.' : ''}`
          : `All ${procs.length} processors have a signed DPA.`,
        href: href(ctx),
      },
      {
        phase: 3,
        label: 'SCCs or IDTA in place for every transfer that needs them',
        ok: uncovered.length === 0,
        detail: needing.length
          ? uncovered.length
            ? `${needing.length - uncovered.length} of ${needing.length} transfers covered. Still needed: ${uncovered.map((f) => `${f.data.sourceLabel} → ${f.data.destLabel}`).join('; ')}.`
            : `All ${needing.length} transfers from the EU/UK to countries without adequacy have signed clauses.`
          : 'No transfers from the EU or UK need clauses.',
        href: href(ctx, 'scc'),
      },
    ]
  },

  workItems(ctx) {
    const o = oid(ctx)
    const items: any[] = []
    const now = Date.now()
    for (const c of ctx.store.list<any>(C, o)) {
      const d = c.data
      if (['in_review', 'negotiating'].includes(d.status)) items.push({ title: `${KIND_LABEL[d.kind] || 'Contract'} ${d.status === 'in_review' ? 'in review' : 'being negotiated'}: ${d.title}`, severity: 'medium', href: href(ctx, c.id), module: 'contracts' })
      if (d.status === 'sent_for_signature') {
        const waiting = (d.signers || []).filter((s: any) => !s.signedAt)
        if (waiting.length) items.push({ title: `Waiting for ${waiting.map((s: any) => s.name || s.email).join(', ')} to sign ${d.title}`, severity: 'low', href: href(ctx, c.id), module: 'contracts' })
      }
      if (d.status === 'signed') {
        const r = renewalInfo(d, now)
        if (r.level === 'soon' || r.level === 'due' || r.level === 'expired')
          items.push({ title: `${d.title}: ${r.text.toLowerCase()}`, due: r.level === 'soon' ? r.noticeDate || undefined : d.expiryDate, severity: r.level === 'soon' ? 'medium' : 'high', href: href(ctx, c.id), module: 'contracts' })
      }
      if (d.review?.status === 'proposed') items.push({ title: `AI review of ${d.title} waiting for a person`, severity: 'low', href: href(ctx, c.id), module: 'contracts' })
    }
    for (const v of processors(ctx).filter((x) => x.data.dpaStatus === 'none'))
      items.push({ title: `${v.data.name} processes personal data without a DPA`, severity: v.data.tier === '1' ? 'high' : 'medium', href: `/o/${o}/vendors/${v.id}`, module: 'contracts' })
    const contracts = ctx.store.list<any>(C, o)
    for (const f of ctx.store.list<any>('flow', o)) {
      const cov = flowCoverage(f, contracts, ctx.catalog)
      if (cov.needs && !cov.coveredBy && !cov.pending) items.push({ title: `Transfer clauses needed: ${f.data.sourceLabel} → ${f.data.destLabel}`, severity: 'high', href: href(ctx, `scc?flow=${f.id}`), module: 'contracts' })
    }
    return items
  },

  metrics(ctx) {
    const o = oid(ctx)
    const procs = processors(ctx)
    const signed = procs.filter((v) => v.data.dpaStatus === 'signed').length
    const contracts = ctx.store.list<any>(C, o)
    const expiring = contracts.filter((c) => {
      if (c.data.status !== 'signed' || !c.data.expiryDate) return false
      const t = new Date(c.data.expiryDate).getTime() - Date.now()
      return t >= 0 && t <= 90 * 86400000
    }).length
    return [
      { key: 'dpa_coverage', label: 'Processors with a signed DPA', value: procs.length ? Math.round((100 * signed) / procs.length) : 0, unit: '%', good: 'up' },
      { key: 'contracts_expiring_90d', label: 'Contracts ending in 90 days', value: expiring, good: 'down' },
      { key: 'contracts_in_review', label: 'Contracts in review', value: contracts.filter((c) => ['in_review', 'negotiating', 'sent_for_signature'].includes(c.data.status)).length, good: 'down' },
    ]
  },

  seed(ctx) {
    const o = oid(ctx)
    if (o === 'org_nirvaya') seedNirvaya(ctx)
    else if (o === 'org_kaveri') seedKaveri(ctx)
    else if (o === 'org_peridot') seedPeridot(ctx)
    for (const v of ctx.store.list<any>('vendor', o)) syncVendor(ctx, v.id)
  },
})

// ------------------------------------------------------------------ seed
interface SeedContract {
  id: string
  kind: string
  title: string
  vendor?: string
  entity?: string
  counterpartyName?: string
  status: string
  effective?: number // days ago
  expiry?: number // days from now
  notice?: number
  signed?: number // days ago
  text?: string
  checked?: number // playbook check, days ago
  checkedBy?: string
  notes?: string
  flowIds?: string[]
  sccModule?: string | null
  documentId?: string
  signers?: any[]
  dataProtectionTerms?: boolean
  created?: number
}

function seedContract(ctx: Ctx, s: SeedContract): Rec | null {
  if (s.vendor && !ctx.store.get(s.vendor)) return null
  const v = s.vendor ? ctx.store.get(s.vendor) : null
  const playbook = s.text && s.checked !== undefined ? { ...withPlaybook(ctx, s.text, s.checkedBy || ctx.actor), at: daysAgo(s.checked) } : null
  return ctx.store.create<any>(
    C,
    oid(ctx),
    {
      kind: s.kind,
      title: s.title,
      counterpartyVendorId: s.vendor || null,
      counterpartyEntityId: s.entity || null,
      counterpartyName: s.counterpartyName || v?.data?.name || '',
      status: s.status,
      effectiveDate: s.effective !== undefined ? daysAgo(s.effective) : null,
      expiryDate: s.expiry !== undefined ? daysFromNow(s.expiry) : null,
      renewalNoticeDays: s.notice ?? 60,
      flowIds: s.flowIds || [],
      sccModule: s.sccModule || null,
      documentId: s.documentId || null,
      text: s.text || '',
      playbook,
      review: null,
      signers: s.signers || [],
      signedAt: s.signed !== undefined ? daysAgo(s.signed) : null,
      signedBy: s.signers?.length ? s.signers.map((x: any) => x.signedName).join(', ') : s.signed !== undefined ? 'Signed on paper (uploaded)' : null,
      notes: s.notes || '',
      dataProtectionTerms: s.kind === 'dpa' || !!s.dataProtectionTerms,
      createdBy: ctx.actor,
    },
    { id: s.id, at: daysAgo(s.created ?? (s.effective !== undefined ? s.effective + 10 : 20)) },
  )
}

function signer(ctx: Ctx, name: string, email: string, party: 'us' | 'counterparty', ago: number, title = '') {
  const at = daysAgo(ago)
  return { id: newId('sig'), name, email, title, personId: null, party, linkId: null, url: null, requestedAt: daysAgo(ago + 2), signedAt: at, signedName: name, statement: `I, ${name}, sign on behalf of my organisation.`, hash: ctx.hash({ name, email, at }) }
}

/** Generate an SCC document for a seeded, already-signed contract. */
function seedScc(ctx: Ctx, id: string, flowId: string, signedAgo: number, signers: any[], counterpartyNote?: string) {
  const flow = ctx.store.get(flowId)
  if (!flow || flow.orgId !== oid(ctx)) return null
  const s = assembleScc({ ...sccInputs(ctx, flow), date: longDate(new Date(daysAgo(signedAgo + 3))) })
  const doc = makeDocument(ctx, `scc-${flowId}`, s.title, s.bodyMd, 'approved', daysAgo(signedAgo + 3))
  const c = seedContract(ctx, {
    id,
    kind: s.kind,
    title: s.title,
    vendor: s.counterpartyVendorId || undefined,
    entity: s.counterpartyEntityId || undefined,
    counterpartyName: s.importer.name,
    status: 'signed',
    effective: signedAgo,
    signed: signedAgo,
    flowIds: [flowId],
    sccModule: s.module,
    documentId: doc.id,
    text: s.bodyMd,
    signers,
    notes: counterpartyNote || `Assembled from the register for ${flow.data.sourceLabel} → ${flow.data.destLabel}.`,
    created: signedAgo + 3,
  })
  if (c) {
    ctx.store.update<any>(c.id, { roles: { exporter: s.roles.exporter, importer: s.roles.importer }, parties: { exporter: s.exporter, importer: s.importer } })
    ctx.store.update<any>(flow.id, { mechanismRef: c.id })
  }
  return c
}

function seedNirvaya(ctx: Ctx) {
  const legal = orgName(ctx)
  seedContract(ctx, { id: 'ctr_nv_gcp_msa', kind: 'msa', title: 'Google Cloud Master Agreement', vendor: 'ven_gcp', status: 'signed', effective: 720, signed: 720, notice: 90, notes: 'Evergreen; renews with the Google Cloud commitment.' })
  seedContract(ctx, {
    id: 'ctr_nv_gcp_dpa',
    kind: 'dpa',
    title: 'Google Cloud Data Processing Addendum (with SCCs)',
    vendor: 'ven_gcp',
    status: 'signed',
    effective: 430,
    signed: 430,
    text: fullDpaText('Google Cloud', legal, '14. Regions. Customer data for India stays in Mumbai (asia-south1); EU customer data stays in Frankfurt (europe-west3).'),
    checked: 431,
    checkedBy: 'Anil Kumar',
  })
  seedContract(ctx, { id: 'ctr_nv_amplio_msa', kind: 'msa', title: 'Amplio Analytics subscription agreement', vendor: 'ven_amplio', status: 'signed', effective: 655, signed: 655, expiry: 75, notice: 60, notes: 'Two-year term. 60 days’ notice to cancel or renegotiate.' })
  seedContract(ctx, {
    id: 'ctr_nv_amplio_dpa',
    kind: 'dpa',
    title: 'Amplio Data Processing Addendum v3.2',
    vendor: 'ven_amplio',
    status: 'in_review',
    expiry: 75,
    notice: 60,
    text: AMPLIO_DPA_TEXT,
    checked: 5,
    checkedBy: 'Rhea Dsouza',
    notes: 'New version sent by Amplio with the renewal. Replaces the 2024 DPA.',
    created: 6,
  })
  seedScc(ctx, 'ctr_nv_amplio_scc', 'flow_nv02_eu_us', 400, [signer(ctx, 'Vikram Sethi', 'vikram@nirvaya.demo', 'us', 400, 'CEO'), signer(ctx, 'Jordan Ellis', 'privacy@amplio.demo', 'counterparty', 401, 'Privacy Counsel')])
  seedContract(ctx, { id: 'ctr_nv_crash_dpa', kind: 'dpa', title: 'CrashLens DPA (requested)', vendor: 'ven_crashlens', status: 'draft', notes: 'Asked CrashLens for its DPA 16 days ago with the questionnaire. They sent the SOC 2 report first.', created: 16 })
  seedContract(ctx, { id: 'ctr_nv_helphub_dpa', kind: 'dpa', title: 'HelpHub Data Processing Agreement', vendor: 'ven_helphub', status: 'signed', effective: 225, signed: 225, expiry: 505, notice: 90, text: fullDpaText('HelpHub Ltd', legal), checked: 230, checkedBy: 'Ananya Iyer' })
  seedContract(ctx, { id: 'ctr_nv_keka_dpa', kind: 'dpa', title: 'Keka DPA and confidentiality schedule', vendor: 'ven_keka', status: 'signed', effective: 800, signed: 800, expiry: 110, notice: 90, notes: 'Renews with the Keka subscription.' })
  seedContract(ctx, { id: 'ctr_nv_postwave_dpa', kind: 'dpa', title: 'Postwave Data Processing Agreement', vendor: 'ven_postwave', status: 'signed', effective: 380, signed: 380, expiry: 350, notice: 30 })
  seedContract(ctx, {
    id: 'ctr_nv_pixelcraft_msa',
    kind: 'msa',
    title: 'Pixelcraft Studios — app development services agreement',
    vendor: 'ven_pixelcraft',
    status: 'signed',
    effective: 540,
    signed: 540,
    expiry: 190,
    notice: 60,
    notes: 'Has no data protection terms. Pixelcraft engineers can reach production, so a DPA is still needed.',
  })
  seedContract(ctx, {
    id: 'ctr_nv_hospital_jca',
    kind: 'other',
    title: 'Joint controller arrangement (Art. 26) — Nirvaya Insights research',
    vendor: 'ven_hospital',
    status: 'in_review',
    dataProtectionTerms: true,
    text: `JOINT CONTROLLER ARRANGEMENT between ${legal} and Pune University Hospital
1. Purpose. The parties jointly decide the purposes and means of processing for the Nirvaya Insights PCOS research (NV-03). Annex 1 describes the processing, the categories of data subjects and the types of data.
2. Responsibilities. Nirvaya answers data subject requests and gives the privacy notice in the app; the hospital runs the ethics approval and the clinical review.
3. Security. Each party applies technical and organisational measures appropriate to health data, including encryption and access logging.
4. Breaches. Each party will notify the other of a personal data breach without undue delay and within 24 hours.
5. Contact point. Data subjects may contact either party; requests are passed to Nirvaya within 2 working days.`,
    notes: 'Draft from the hospital’s legal team. Data subject contact point agreed; liability still open.',
    created: 12,
  })
  seedScc(ctx, 'ctr_nv_scc_fra_pune', 'flow_nv01_fra_pune', 200, [signer(ctx, 'Vikram Sethi', 'vikram@nirvaya.demo', 'us', 200, 'CEO'), signer(ctx, 'Ananya Iyer', 'ananya@nirvaya.demo', 'us', 200, 'Data Protection Officer')])
}

function seedKaveri(ctx: Ctx) {
  const legal = orgName(ctx)
  seedContract(ctx, { id: 'ctr_kv_ms_dpa', kind: 'dpa', title: 'Microsoft Products and Services DPA', vendor: 'ven_kv_microsoft', status: 'signed', effective: 300, signed: 300, text: fullDpaText('Microsoft Ireland Operations Ltd', legal), checked: 305, checkedBy: 'Dr. Lakshmi Rao' })
  seedContract(ctx, { id: 'ctr_kv_paynest', kind: 'dpa', title: 'PayNest merchant agreement and DPA', vendor: 'ven_kv_payments', status: 'signed', effective: 680, signed: 680, expiry: 45, notice: 60, notes: 'Card acquiring. Renewal terms under negotiation.' })
  seedContract(ctx, { id: 'ctr_kv_cctv_dpa', kind: 'dpa', title: 'SecureSight DPA (requested)', vendor: 'ven_kv_cctv', status: 'draft', notes: 'SecureSight has remote access to the CCTV system for maintenance.', created: 19 })
  seedContract(ctx, { id: 'ctr_kv_helixa', kind: 'other', title: 'Clinical trial agreement with data protection schedule — Helixa Pharma', vendor: 'ven_kv_sponsor', status: 'signed', effective: 400, signed: 400, expiry: 1060, notice: 90, dataProtectionTerms: true, notes: 'Kaveri acts as processor for the sponsor.' })
  const o = oid(ctx)
  const entities = ctx.store.list<any>('entity', o)
  if (entities.length >= 2) {
    const g = assembleIntraGroup({ catalog: ctx.catalog, org: ctx.org!, entities, flows: ctx.store.list<any>('flow', o), activities: ctx.store.list<any>('activity', o), vendors: ctx.store.list<any>('vendor', o), contacts: ctx.store.list<any>('contact', o), date: longDate(new Date(daysAgo(43))) })
    const doc = makeDocument(ctx, 'intra-group', g.title, g.bodyMd, 'approved', daysAgo(43))
    const c = seedContract(ctx, {
      id: 'ctr_kv_intragroup',
      kind: 'intra_group',
      title: g.title,
      counterpartyName: entities.map((e) => e.data.name).join(' · '),
      status: 'signed',
      effective: 40,
      signed: 40,
      expiry: 1055,
      notice: 90,
      flowIds: g.flowIds,
      documentId: doc.id,
      text: g.bodyMd,
      signers: [signer(ctx, 'Dr. Suresh Hegde', 'suresh.hegde@kaveri.demo', 'us', 40, 'Medical Director'), signer(ctx, 'Thomas Becker', 'thomas.becker@kaveri.demo', 'us', 41, 'Liaison Office Manager')],
      created: 43,
    })
    if (c) for (const f of g.flowIds) ctx.store.update<any>(f, { mechanismRef: c.id })
  }
}

function seedPeridot(ctx: Ctx) {
  seedContract(ctx, { id: 'ctr_pc_aws_dpa', kind: 'dpa', title: 'AWS Data Processing Addendum', vendor: 'ven_pc_aws', status: 'signed', effective: 200, signed: 200, text: fullDpaText('Amazon Web Services', orgName(ctx)), checked: 201, checkedBy: 'Neha Sharma' })
  seedContract(ctx, { id: 'ctr_pc_kyc_dpa', kind: 'dpa', title: 'VerifyNow KYC data processing addendum', vendor: 'ven_pc_kyc', status: 'in_review', text: vendorTemplateDpa('VerifyNow KYC Pvt Ltd'), checked: 2, checkedBy: 'Neha Sharma', created: 4 })
}
