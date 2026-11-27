// Server module: training — employee portal, role-based training, policy acceptance, champions and workshops
// (MODULES.md §17, automation plan 8.1 and 8.2).
import { ApiError, daysAgo, daysFromNow, defineServerModule, nowIso } from '../core/module'
import type { Ctx, Rec } from '../core/module'
import {
  allModules,
  attestationDocs,
  attestedCurrent,
  AUDIENCE_LABEL,
  concernLabel,
  daysOverdue,
  effStatus,
  GRACE_DAYS,
  gradeQuiz,
  PASS_MARK,
  TARGET,
  topDepartment,
} from '../../web/modules/training/rules'
import type { TrainingModule } from '../../web/modules/training/rules'

const T_MOD = 'training.module'
const T_ASSIGN = 'training.assignment'
const T_RULE = 'training.rule'
const T_ATTEST = 'training.attestation'
const T_CHAMP = 'training.champion'
const T_WORKSHOP = 'training.workshop'
const T_DIGEST = 'training.digest'
const T_CONCERN = 'training.concern'

const oid = (ctx: Ctx) => ctx.org!.id
const firstName = (name: string) => String(name || '').replace(/^(Dr|Mr|Mrs|Ms|Prof)\.?\s+/i, '').split(' ')[0]

// ------------------------------------------------------------------ helpers
function modules(ctx: Ctx, includeDrafts = false): TrainingModule[] {
  return allModules(ctx.catalog.trainingModules || [], ctx.store.list(T_MOD, oid(ctx)), includeDrafts)
}

function findModule(ctx: Ctx, ref: string): TrainingModule {
  const m = modules(ctx, true).find((x) => x.ref === ref)
  if (!m) throw new ApiError(404, 'Training module not found')
  return m
}

function employees(ctx: Ctx) {
  return ctx.store.list<any>('person', oid(ctx), (d: any) => !!d.isEmployee).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}

function deptLookup(ctx: Ctx) {
  const deps = ctx.store.list<any>('department', oid(ctx))
  const byId = new Map(deps.map((d) => [d.id, d]))
  return { deps, byId, top: (id: string | null | undefined) => topDepartment(id, (x) => byId.get(x) || null) }
}

function topDepartments(ctx: Ctx) {
  return ctx.store.list<any>('department', oid(ctx), (d: any) => !d.parentId).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}

function portalUrl(ctx: Ctx, path = '') {
  return `/e/${ctx.org!.data.slug}${path ? '/' + path : ''}`
}

function privacyManager(ctx: Ctx): { personId: string | null; userId: string | null; name: string; email: string } {
  for (const role of ['privacy_manager', 'privacy_analyst']) {
    const mem = ctx.store.find<any>('membership', oid(ctx), { role } as any)
    if (!mem) continue
    const user = ctx.store.get<any>(mem.data.userId)
    const person = ctx.store.find<any>('person', oid(ctx), (d: any) => d.userId === mem.data.userId || (user && d.email === user.data.email))
    return { personId: person?.id || null, userId: mem.data.userId, name: person?.data?.name || user?.data?.name || 'Privacy team', email: person?.data?.email || user?.data?.email || '' }
  }
  return { personId: null, userId: null, name: 'Privacy team', email: '' }
}

function privacyInbox(ctx: Ctx) {
  const c = ctx.store.find<any>('contact', oid(ctx), { kind: 'privacy_contact' } as any) || ctx.store.find<any>('contact', oid(ctx), { kind: 'dpo' } as any)
  return c?.data?.email || privacyManager(ctx).email
}

function dpoLine(ctx: Ctx) {
  const c = ctx.store.find<any>('contact', oid(ctx), { kind: 'dpo' } as any)
  return c ? `${c.data.name} (${c.data.email})` : privacyManager(ctx).name
}

/** Who an overdue assignment escalates to: manager → department head → privacy manager. */
function escalationTarget(ctx: Ctx, person: Rec<any>): Rec<any> | null {
  if (person.data.managerId) {
    const m = ctx.store.get<any>(person.data.managerId)
    if (m) return m
  }
  const dep = person.data.departmentId ? ctx.store.get<any>(person.data.departmentId) : null
  if (dep?.data?.headPersonId && dep.data.headPersonId !== person.id) return ctx.store.get<any>(dep.data.headPersonId)
  const pm = privacyManager(ctx)
  return pm.personId ? ctx.store.get<any>(pm.personId) : null
}

function stats(ctx: Ctx) {
  const now = Date.now()
  const assigns = ctx.store.list<any>(T_ASSIGN, oid(ctx))
  const done = assigns.filter((a) => a.data.status === 'completed').length
  const overdue = assigns.filter((a) => effStatus(a.data, now) === 'overdue')
  const docs = attestationDocs(ctx.store.list<any>('document', oid(ctx)))
  const staff = employees(ctx)
  const atts = ctx.store.list<any>(T_ATTEST, oid(ctx))
  let required = 0
  let accepted = 0
  const pendingByDoc: Array<{ doc: Rec<any>; pending: number }> = []
  for (const doc of docs) {
    let pending = 0
    for (const p of staff) {
      required++
      if (attestedCurrent(atts, p.id, doc)) accepted++
      else pending++
    }
    pendingByDoc.push({ doc, pending })
  }
  return {
    assigns,
    done,
    completionPct: assigns.length ? Math.round((done / assigns.length) * 100) : 0,
    overdue,
    docs,
    attestationPct: required ? Math.round((accepted / required) * 100) : 0,
    required,
    accepted,
    pendingByDoc,
  }
}

// ------------------------------------------------------------------ AI: module from our policies
const RULE_WORDS = /\b(must|never|only|always|do not|don't|we |our |should|keep|use|report|lock|share|delete|encrypt|collect|tell|review|ask)\b/i

/** Rule-like bullet points from a policy (skips inventories and lists of names). */
function bullets(md: string, max = 4): string[] {
  return String(md || '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => /^[-*] |^\d+\. /.test(l))
    .map((l) => l.replace(/^[-*] |^\d+\. /, '').replace(/\{\{[^}]+\}\}/g, '').trim())
    .filter((l) => l.length > 12 && l.length < 220 && RULE_WORDS.test(l))
    .slice(0, max)
}

function shuffleWithAnswer(correct: string, wrong: string[], seed: number) {
  const opts = [correct, ...wrong.slice(0, 3)]
  const pos = seed % opts.length
  ;[opts[0], opts[pos]] = [opts[pos], opts[0]]
  return { options: opts, answer: pos }
}

function draftModule(ctx: Ctx, input: { title?: string; audience?: string; docs: Rec<any>[]; focus?: string }) {
  const orgName = ctx.org!.data.name
  const aud = input.audience || 'all'
  const audLabel = AUDIENCE_LABEL[aud] || aud
  const docs = input.docs
  const reqs = ctx.store.list<any>('requirement', oid(ctx), (d: any) => d.source === 'custom')
  const title = input.title?.trim() || (aud === 'all' ? `Our privacy rules at ${orgName}` : `Privacy at ${orgName} for ${audLabel.toLowerCase()}`)
  const sensitive = ctx.catalog.dataCategories.filter((c) => c.special).map((c) => c.label.toLowerCase())
  const used = new Map<string, number>()
  for (const a of ctx.store.list<any>('activity', oid(ctx))) for (const sid of a.data.systemIds || []) used.set(sid, (used.get(sid) || 0) + 1)
  const sys = ctx.store
    .list<any>('system', oid(ctx))
    .sort((a, b) => (used.get(b.id) || 0) - (used.get(a.id) || 0) || a.id.localeCompare(b.id))
    .slice(0, 4)
    .map((s) => s.data.name)
  const lines: string[] = []
  lines.push(`## Why this matters at ${orgName}`)
  lines.push(`${orgName} looks after personal data in systems like ${sys.join(', ') || 'our apps and tools'}. Our own policies set out how we handle it. This short module walks through the parts that matter most in your work${aud === 'all' ? '' : ` as part of the ${audLabel.toLowerCase()} team`}.`)
  if (input.focus) lines.push('', `> ${input.focus}`)
  for (const d of docs.slice(0, 4)) {
    const b = bullets(d.data.bodyMd || '', 4)
    if (b.length < 2) continue
    lines.push('', `## What our ${d.data.title} says`, ...b.map((x) => `- ${x}`))
  }
  if (reqs.length) {
    lines.push('', '## Rules we set for ourselves', ...reqs.slice(0, 3).map((r) => `- **${r.data.title}.** ${r.data.text || ''}`.trim()))
  }
  lines.push('', '## In your day-to-day')
  const tips: Record<string, string[]> = {
    engineering: ['Run the five-question privacy screen on every ticket that touches personal data.', 'Never write emails, phone numbers or health details to logs.', 'Ask before adding any SDK that sends data outside the company.'],
    product: ['Screen new features with the five questions before design starts.', 'Collect only the fields the feature needs, and make sharing opt-in.', 'Plan deletion when you plan the feature.'],
    marketing: ['Only message people who opted in for that channel.', 'Never upload customer lists to a new tool before the vendor is approved.', 'Withdrawals of consent must work as easily as giving it.'],
    support: ['Verify identity before discussing an account.', 'Log every request about personal data — the clock starts on day one.', 'Do not paste health details into internal chat.'],
    data: ['Use pseudonymised data wherever possible.', 'Health and cycle data never goes to analytics SDKs.', 'Check the register before using data for a new model.'],
    all: ['Use approved tools only — no personal email or WhatsApp for work data.', 'Lock your screen and report lost devices at once.', 'If something looks wrong, raise it in the employee portal.'],
  }
  lines.push(...(tips[aud] || tips.all).map((t) => `- ${t}`))
  lines.push('', '## Who to ask', `Our Data Protection Officer is ${dpoLine(ctx)}. Asking first is always better than guessing.`)

  // Quiz from the facts above.
  const people = employees(ctx).map((p) => p.data.name)
  const dpo = ctx.store.find<any>('contact', oid(ctx), { kind: 'dpo' } as any)?.data?.name || privacyManager(ctx).name
  const others = people.filter((n) => n !== dpo).slice(3, 6)
  const firstDocBullets = docs.length ? bullets(docs[0].data.bodyMd || '', 6).map((b) => b.replace(/\*\*|__|`/g, '').replace(/^[^:]{2,40}:\s*/, (m) => m.charAt(0).toUpperCase() + m.slice(1))) : []
  const quiz = [
    { q: `Who is ${orgName}'s Data Protection Officer?`, ...shuffleWithAnswer(dpo, others.length >= 3 ? others : ['The CEO', 'Your line manager', 'The IT helpdesk'], 1) },
    { q: 'A colleague asks you to send a customer list over WhatsApp. What do you do?', ...shuffleWithAnswer('Use an approved tool, and only if they need it for their job', ['Send it — they are a colleague', 'Send a screenshot instead', 'Email it to their personal address'], 2) },
    { q: `Which of these does ${orgName} treat as sensitive data?`, ...shuffleWithAnswer(sensitive.slice(0, 2).join(' and ') || 'health data', ['Office address', 'Job title', 'Preferred language'], 3) },
    {
      q: firstDocBullets[0] ? `Which of these is part of our ${docs[0].data.title}?` : 'A new feature will use personal data in a new way. What comes first?',
      ...(firstDocBullets[0]
        ? shuffleWithAnswer(firstDocBullets[0], ['Keep personal data as long as it might be useful', 'Share data with any vendor that asks for it', 'Skip the privacy check when a deadline is close'], 0)
        : shuffleWithAnswer('Fill in the five-question privacy screen', ['Ship it and tell privacy later', 'Ask a vendor to decide', 'Nothing — features are out of scope'], 0)),
    },
    { q: 'You think you may have sent personal data to the wrong person. What now?', ...shuffleWithAnswer('Report it to the privacy team straight away', ['Wait and see if they reply', 'Delete the sent email and forget it', 'Tell only your manager next week'], 1) },
  ]
  const summary = `Built from ${docs.length ? docs.map((d) => `our ${d.data.title} (v${d.data.version || 1})`).join(', ') : `${orgName}'s register and contacts`}: what the rules mean for ${audLabel.toLowerCase()}, who to ask, and a 5-question check.`
  return { title, summary, body: lines.join('\n'), quiz, minutes: 10, audience: [aud] }
}

// ------------------------------------------------------------------ digest
function digestFor(ctx: Ctx, champ: Rec<any>) {
  const { byId, top } = deptLookup(ctx)
  const dep = byId.get(champ.data.departmentId)
  const person = ctx.store.get<any>(champ.data.personId)
  const month = new Date().toLocaleString('en-GB', { month: 'long', year: 'numeric' })
  const now = Date.now()
  const staff = employees(ctx).filter((p) => top(p.data.departmentId) === champ.data.departmentId)
  const staffIds = new Set(staff.map((p) => p.id))
  const assigns = ctx.store.list<any>(T_ASSIGN, oid(ctx), (d: any) => staffIds.has(d.personId))
  const done = assigns.filter((a) => a.data.status === 'completed').length
  const overdue = assigns.filter((a) => effStatus(a.data, now) === 'overdue')
  const docs = attestationDocs(ctx.store.list<any>('document', oid(ctx)))
  const atts = ctx.store.list<any>(T_ATTEST, oid(ctx))
  const pendingPol = docs.map((d) => ({ d, n: staff.filter((p) => !attestedCurrent(atts, p.id, d)).length })).filter((x) => x.n > 0)
  const deptIds = new Set([...byId.values()].filter((d) => top(d.id) === champ.data.departmentId).map((d) => d.id))
  const acts = ctx.store.list<any>('activity', oid(ctx), (d: any) => deptIds.has(d.departmentId) && !['signed', 'approved'].includes(d.status))
  const tasks = ctx.store.list<any>('task', oid(ctx), (d: any) => d.status !== 'done' && staffIds.has(d.assigneePersonId))
  const screenings = ctx.store.list<any>('pbd.screening', oid(ctx), (d: any) => d.status === 'open' && deptIds.has(d.departmentId))
  const names = (ids: string[]) => ids.map((id) => ctx.store.get<any>(id)?.data?.name).filter(Boolean)
  const lines = [
    `## ${month} privacy digest — ${dep?.data?.name || 'your department'}`,
    `Hi ${firstName(person?.data?.name || 'there')}, here is what is due in your area this month. Thank you for being our privacy champion.`,
    '',
    `**Training:** ${done} of ${assigns.length} assignments done (${assigns.length ? Math.round((done / assigns.length) * 100) : 0}%).${overdue.length ? ` Overdue: ${[...new Set(names(overdue.map((a) => a.data.personId)))].slice(0, 5).join(', ')}.` : ' Nothing overdue — well done.'}`,
    pendingPol.length ? `**Policies to accept:** ${pendingPol.map((x) => `${x.d.data.title} v${x.d.data.version} (${x.n} still to accept)`).join('; ')}.` : '**Policies:** everyone has accepted the current versions.',
    acts.length ? `**Register:** ${acts.slice(0, 3).map((a) => `${a.data.ref} ${a.data.name} (${String(a.data.status).replace(/_/g, ' ')})`).join('; ')} still need attention.` : '**Register:** all activities of your area are approved or signed.',
    screenings.length ? `**Privacy screenings waiting:** ${screenings.map((s) => `${s.data.ref} ${s.data.title}`).join('; ')}.` : null,
    tasks.length ? `**Open tasks for your team:** ${tasks.length} (oldest: "${tasks.sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0].data.title}").` : null,
    '',
    '**One thing to share this month:** remind the team that health and cycle data never goes into analytics tools, and that anything worrying can be raised anonymously in the employee portal.',
  ].filter((l) => l !== null)
  return lines.join('\n')
}

// ------------------------------------------------------------------ assignment
function assignTo(ctx: Ctx, input: { moduleRef: string; scope: string; departmentIds?: string[]; titleKeywords?: string; dueDays?: number; at?: string; quiet?: boolean; ruleId?: string }) {
  const m = findModule(ctx, input.moduleRef)
  if (m.status !== 'approved') throw new ApiError(400, 'Approve the module before assigning it')
  const { byId } = deptLookup(ctx)
  const wanted = new Set<string>()
  for (const id of input.departmentIds || []) {
    wanted.add(id)
    for (const d of byId.values()) if (d.data.parentId === id) wanted.add(d.id)
  }
  const kw = String(input.titleKeywords || '')
    .toLowerCase()
    .split(/[,;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
  const staff = employees(ctx).filter((p) => {
    if (input.scope === 'departments') return wanted.has(p.data.departmentId)
    if (input.scope === 'titles') return kw.some((k) => String(p.data.title || '').toLowerCase().includes(k))
    return true
  })
  const existing = new Set(ctx.store.list<any>(T_ASSIGN, oid(ctx), { moduleRef: m.ref } as any).map((a) => a.data.personId))
  const due = daysFromNow(input.dueDays ?? 30, input.at ? new Date(input.at) : new Date())
  const created: Rec[] = []
  for (const p of staff) {
    if (existing.has(p.id)) continue
    created.push(
      ctx.store.create(
        T_ASSIGN,
        oid(ctx),
        { personId: p.id, departmentId: p.data.departmentId || null, moduleRef: m.ref, moduleTitle: m.title, dueAt: due, status: 'assigned', score: null, completedAt: null, certificateId: null, certificateHash: null, remindersSent: 0, lastReminderAt: null, escalatedAt: null, escalatedTo: null, ruleId: input.ruleId || null, attempts: 0 },
        input.at ? { at: input.at, silent: true } : undefined,
      ),
    )
    if (!input.quiet && p.data.email)
      ctx.mail(
        p.data.email,
        `Privacy training for you: ${m.title}`,
        `Hi ${firstName(p.data.name)},\n\nPlease complete **${m.title}** (about ${m.minutes} minutes) by ${new Date(due).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}.\n\nIt ends with a short quiz — ${PASS_MARK}% to pass — and you get a certificate.\n\n[Open the employee portal](${portalUrl(ctx, `training?module=${encodeURIComponent(m.ref)}`)})\n\nThe ${ctx.org!.data.name} privacy team`,
        { kind: 'training:assigned', link: portalUrl(ctx, 'training') },
      )
  }
  return { module: m, created, skipped: staff.length - created.length, matched: staff.length }
}

function certificateFor(ctx: Ctx, person: Rec<any>, m: TrainingModule, score: number, at: string) {
  const hash = ctx.hash({ org: oid(ctx), person: person.id, module: m.ref, title: m.title, score, at })
  return { certificateId: `CERT-${hash.slice(0, 8).toUpperCase()}`, certificateHash: hash }
}

// ------------------------------------------------------------------ module
export default defineServerModule({
  id: 'training',

  actions: {
    /** AI drafts a module from the org's published policies → a proposal that needs approval. */
    async generateModule(ctx, body) {
      const all = ctx.store.list<any>('document', oid(ctx), (d: any) => d.status === 'published' && ['policy', 'standard', 'procedure'].includes(d.kind))
      const chosen = body.documentIds?.length ? all.filter((d) => body.documentIds.includes(d.id)) : all
      const fb = draftModule(ctx, { title: body.title, audience: body.audience, docs: chosen, focus: body.focus })
      const r = await ctx.ai.json<any>({
        task: 'training.generateModule',
        system: 'You write short, plain-language privacy training for employees, based only on the company policies you are given.',
        prompt: `Write a 10-minute training module for ${AUDIENCE_LABEL[body.audience] || 'all staff'} at ${ctx.org!.data.name}. Reply as JSON {title, summary, body (markdown with ## headings), quiz: [{q, options (4), answer (index)}] x5}. Use only these policies:\n\n${chosen.map((d) => `# ${d.data.title} v${d.data.version}\n${String(d.data.bodyMd || '').slice(0, 3000)}`).join('\n\n')}`,
        fallback: () => fb,
      })
      const validQuiz = Array.isArray(r?.quiz) && r.quiz.length >= 3 && r.quiz.every((q: any) => q && Array.isArray(q.options) && q.options.length >= 2 && Number.isInteger(q.answer))
      return ctx.store.create(T_MOD, oid(ctx), {
        title: String(r?.title || fb.title),
        summary: String(r?.summary || fb.summary),
        body: String(r?.body || fb.body),
        quiz: validQuiz ? r.quiz : fb.quiz,
        audience: fb.audience,
        minutes: 10,
        origin: 'ai',
        status: 'proposed',
        version: 1,
        language: 'en',
        sourceDocIds: chosen.map((d) => d.id),
        sourceTitles: chosen.map((d) => `${d.data.title} v${d.data.version || 1}`),
        generatedBy: ctx.actor,
      })
    },

    async approveModule(ctx, body) {
      const m = ctx.store.get<any>(body.id)
      if (!m || m.type !== T_MOD) throw new ApiError(404, 'Module not found')
      return ctx.store.update(m.id, { status: 'approved', approvedBy: ctx.actor, approvedAt: nowIso() })
    },

    async dismissModule(ctx, body) {
      const m = ctx.store.get<any>(body.id)
      if (!m || m.type !== T_MOD) throw new ApiError(404, 'Module not found')
      return ctx.store.update(m.id, { status: 'rejected', rejectedBy: ctx.actor })
    },

    /** Assign a module by audience: everyone, departments (with their teams) or job-title keywords. */
    async assign(ctx, body) {
      if (!body.moduleRef) throw new ApiError(400, 'Choose a module')
      const scope = ['departments', 'titles'].includes(body.scope) ? body.scope : 'all'
      const rule = ctx.store.create<any>(T_RULE, oid(ctx), { moduleRef: body.moduleRef, scope, departmentIds: body.departmentIds || [], titleKeywords: body.titleKeywords || '', dueDays: Number(body.dueDays) || 30, createdBy: ctx.actor })
      const r = assignTo(ctx, { ...body, scope, ruleId: rule.id })
      ctx.store.update(rule.id, { moduleTitle: r.module.title, assignedCount: r.created.length }, { silent: true })
      return { created: r.created.length, skipped: r.skipped, matched: r.matched, ruleId: rule.id }
    },

    /** One reminder email per person with everything still open. */
    async remind(ctx, body) {
      const now = Date.now()
      const open = ctx.store.list<any>(T_ASSIGN, oid(ctx), (d: any) => d.status !== 'completed').filter((a) => (body.onlyOverdue ? effStatus(a.data, now) === 'overdue' : true)).filter((a) => !body.departmentId || a.data.departmentId === body.departmentId)
      const byPerson = new Map<string, Rec<any>[]>()
      for (const a of open) byPerson.set(a.data.personId, [...(byPerson.get(a.data.personId) || []), a])
      for (const [pid, list] of byPerson) {
        const p = ctx.store.get<any>(pid)
        if (!p?.data?.email) continue
        ctx.mail(p.data.email, `Reminder: ${list.length} privacy training${list.length === 1 ? '' : 's'} to finish`, `Hi ${firstName(p.data.name)},\n\nA friendly reminder — these are still open:\n\n${list.map((a) => `- **${a.data.moduleTitle}** — ${effStatus(a.data, now) === 'overdue' ? `overdue by ${daysOverdue(a.data, now)} days` : `due ${new Date(a.data.dueAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}`}`).join('\n')}\n\n[Open the employee portal](${portalUrl(ctx, 'training')})\n\nThe ${ctx.org!.data.name} privacy team`, { kind: 'training:reminder', link: portalUrl(ctx, 'training') })
        for (const a of list) ctx.store.update(a.id, { remindersSent: (a.data.remindersSent || 0) + 1, lastReminderAt: nowIso() }, { silent: true })
      }
      return { people: byPerson.size, assignments: open.length }
    },

    /** Overdue past the grace days → email the person's manager (once a week at most). */
    async escalate(ctx) {
      const now = Date.now()
      const due = ctx.store.list<any>(T_ASSIGN, oid(ctx), (d: any) => d.status !== 'completed').filter((a) => effStatus(a.data, now) === 'overdue' && daysOverdue(a.data, now) >= GRACE_DAYS && (!a.data.escalatedAt || now - new Date(a.data.escalatedAt).getTime() > 7 * 86400000))
      const byManager = new Map<string, { mgr: Rec<any>; items: Array<{ a: Rec<any>; p: Rec<any> }> }>()
      for (const a of due) {
        const p = ctx.store.get<any>(a.data.personId)
        if (!p) continue
        const mgr = escalationTarget(ctx, p)
        if (!mgr) continue
        const e = byManager.get(mgr.id) || { mgr, items: [] }
        e.items.push({ a, p })
        byManager.set(mgr.id, e)
      }
      for (const { mgr, items } of byManager.values()) {
        if (mgr.data.email)
          ctx.mail(mgr.data.email, `Overdue privacy training in your team (${items.length})`, `Hi ${firstName(mgr.data.name)},\n\nThese privacy trainings are more than ${GRACE_DAYS} days overdue:\n\n${items.map(({ a, p }) => `- **${p.data.name}** — ${a.data.moduleTitle} (overdue by ${daysOverdue(a.data, now)} days)`).join('\n')}\n\nCould you ask them to finish it this week? It takes about 10–15 minutes in the employee portal.\n\nThe ${ctx.org!.data.name} privacy team`, { kind: 'training:escalation' })
        for (const { a } of items) ctx.store.update(a.id, { escalatedAt: nowIso(), escalatedTo: mgr.id }, { silent: true })
      }
      return { managers: byManager.size, assignments: due.length }
    },

    async appointChampion(ctx, body) {
      const dep = ctx.store.get<any>(body.departmentId)
      const p = ctx.store.get<any>(body.personId)
      if (!dep || !p) throw new ApiError(400, 'Choose a department and a person')
      const cur = ctx.store.find<any>(T_CHAMP, oid(ctx), { departmentId: dep.id } as any)
      const rec = cur ? ctx.store.update(cur.id, { personId: p.id, since: nowIso() }) : ctx.store.create(T_CHAMP, oid(ctx), { departmentId: dep.id, personId: p.id, since: nowIso() })
      if (p.data.email)
        ctx.mail(p.data.email, `You are now the privacy champion for ${dep.data.name}`, `Hi ${firstName(p.data.name)},\n\nThank you for agreeing to be the privacy champion for **${dep.data.name}**.\n\nEach month you will get a short digest of what is due in your area — training, policies to accept and privacy reviews — so you can nudge the team. It takes about 15 minutes a month.\n\nThe ${ctx.org!.data.name} privacy team`, { kind: 'training:champion' })
      return rec
    },

    async removeChampion(ctx, body) {
      ctx.store.remove(body.id)
      return { ok: true }
    },

    async digest(ctx, body) {
      const champ = ctx.store.get<any>(body.championId)
      if (!champ || champ.type !== T_CHAMP) throw new ApiError(404, 'Champion not found')
      const text = await ctx.ai.text({ task: 'training.writeDigest', system: 'You write a short, friendly monthly privacy digest for a department champion.', prompt: `Write the monthly digest from these facts (keep every number):\n\n${digestFor(ctx, champ)}`, fallback: () => digestFor(ctx, champ) })
      return ctx.store.create(T_DIGEST, oid(ctx), { championId: champ.id, personId: champ.data.personId, departmentId: champ.data.departmentId, month: new Date().toLocaleString('en-GB', { month: 'long', year: 'numeric' }), body: text, status: 'draft', origin: 'ai' })
    },

    async sendDigest(ctx, body) {
      const d = ctx.store.get<any>(body.id)
      if (!d || d.type !== T_DIGEST) throw new ApiError(404, 'Digest not found')
      const p = ctx.store.get<any>(d.data.personId)
      if (p?.data?.email) ctx.mail(p.data.email, `Your privacy digest — ${d.data.month}`, d.data.body, { kind: 'training:digest' })
      return ctx.store.update(d.id, { status: 'sent', sentAt: nowIso(), sentBy: ctx.actor })
    },

    async logWorkshop(ctx, body) {
      if (!String(body.title || '').trim()) throw new ApiError(400, 'Give the workshop a title')
      const held = body.status === 'held' || (body.date && new Date(body.date).getTime() < Date.now())
      return ctx.store.create(T_WORKSHOP, oid(ctx), { title: body.title, scheduledFor: body.date ? new Date(body.date + 'T10:00:00').toISOString() : nowIso(), facilitatorPersonId: body.facilitatorPersonId || null, departmentIds: body.departmentIds || [], attendeeIds: body.attendeeIds || [], notes: body.notes || '', status: held ? 'held' : 'planned' })
    },

    async remindAttestation(ctx, body) {
      const docs = attestationDocs(ctx.store.list<any>('document', oid(ctx))).filter((d) => !body.documentId || d.id === body.documentId)
      const atts = ctx.store.list<any>(T_ATTEST, oid(ctx))
      let n = 0
      for (const p of employees(ctx)) {
        const pending = docs.filter((d) => !attestedCurrent(atts, p.id, d))
        if (!pending.length || !p.data.email) continue
        n++
        ctx.mail(p.data.email, `Please read and accept: ${pending.map((d) => d.data.title).join(', ')}`, `Hi ${firstName(p.data.name)},\n\n${pending.length === 1 ? 'A policy needs' : 'Some policies need'} your acceptance:\n\n${pending.map((d) => `- **${d.data.title}** (version ${d.data.version || 1})`).join('\n')}\n\nIt takes a few minutes in the employee portal.\n\n[Open the employee portal](${portalUrl(ctx, 'policies')})\n\nThe ${ctx.org!.data.name} privacy team`, { kind: 'training:attestation', link: portalUrl(ctx, 'policies') })
      }
      return { reminded: n }
    },

    async resolveConcern(ctx, body) {
      const c = ctx.store.get<any>(body.id)
      if (!c || c.type !== T_CONCERN) throw new ApiError(404, 'Concern not found')
      if (c.data.taskId) {
        const t = ctx.store.get<any>(c.data.taskId)
        if (t && t.data.status !== 'done') ctx.store.update(t.id, { status: 'done', completedAt: nowIso(), completedBy: ctx.actor })
      }
      return ctx.store.update(c.id, { status: 'closed', resolution: body.note || '', closedBy: ctx.actor, closedAt: nowIso() })
    },
  },

  employeeActions: {
    /** Accept (attest to) the current version of a published policy. */
    async attest(ctx, body) {
      const doc = ctx.store.get<any>(body.documentId)
      if (!doc || doc.orgId !== oid(ctx) || doc.data.status !== 'published') throw new ApiError(404, 'Policy not found')
      const person = ctx.person!
      const version = Number(doc.data.version || 1)
      const existing = ctx.store.find<any>(T_ATTEST, oid(ctx), (d: any) => d.personId === person.id && d.documentId === doc.id && Number(d.version) === version)
      if (existing) return existing
      return ctx.store.create(T_ATTEST, oid(ctx), { personId: person.id, personName: person.data.name, documentId: doc.id, documentKey: doc.data.key || null, title: doc.data.title, version, attestedAt: nowIso(), contentHash: doc.data.contentHash || ctx.hash(doc.data.bodyMd || '') })
    },

    /** Grade the quiz on the server; ≥ 80% completes the assignment and issues a certificate. */
    async completeTraining(ctx, body) {
      const person = ctx.person!
      const m = findModule(ctx, body.moduleRef)
      const g = gradeQuiz(m.quiz, body.answers || [])
      let a = ctx.store.find<any>(T_ASSIGN, oid(ctx), (d: any) => d.personId === person.id && d.moduleRef === m.ref)
      if (!g.passed) {
        if (a) ctx.store.update(a.id, { attempts: (a.data.attempts || 0) + 1, lastScore: g.score }, { silent: true })
        return { ...g, certificate: null }
      }
      const at = nowIso()
      const cert = certificateFor(ctx, person, m, g.score, at)
      if (a && a.data.status === 'completed') return { ...g, certificate: { ...cert, certificateId: a.data.certificateId, certificateHash: a.data.certificateHash, completedAt: a.data.completedAt, score: a.data.score, title: m.title, name: person.data.name }, already: true }
      const patch = { status: 'completed', score: g.score, completedAt: at, attempts: (a?.data?.attempts || 0) + 1, ...cert }
      if (a) a = ctx.store.update<any>(a.id, patch)
      else a = ctx.store.create<any>(T_ASSIGN, oid(ctx), { personId: person.id, departmentId: person.data.departmentId || null, moduleRef: m.ref, moduleTitle: m.title, dueAt: at, remindersSent: 0, selfEnrolled: true, ...patch })
      return { ...g, certificate: { ...cert, completedAt: at, score: g.score, title: m.title, name: person.data.name } }
    },

    /** "Raise a privacy concern" → a record + a task for the privacy team. */
    async raiseConcern(ctx, body) {
      const person = ctx.person!
      if (!String(body.description || '').trim()) throw new ApiError(400, 'Tell us what happened')
      const n = ctx.store.list(T_CONCERN, oid(ctx)).length + 1
      const ref = `PC-${String(n).padStart(3, '0')}`
      const anon = !!body.anonymous
      const pm = privacyManager(ctx)
      const urgent = body.category === 'possible_breach'
      const c = ctx.store.create<any>(T_CONCERN, oid(ctx), { ref, category: body.category || 'other', description: body.description, where: body.where || '', anonymous: anon, personId: anon ? null : person.id, personName: anon ? null : person.data.name, departmentId: person.data.departmentId || null, status: 'open' })
      const t = ctx.task({ title: `${urgent ? 'Possible breach reported' : 'Privacy concern'} ${ref}: ${concernLabel(body.category || 'other')}`, detail: `${String(body.description).slice(0, 300)}${body.where ? ` (Where: ${body.where})` : ''} — raised ${anon ? 'anonymously' : `by ${person.data.name}`} in the employee portal.`, module: 'training', refType: 'training.concern', refId: c.id, assigneePersonId: pm.personId || undefined, assigneeUserId: pm.userId || undefined, dueAt: daysFromNow(urgent ? 1 : 5), priority: urgent ? 'urgent' : 'normal' })
      ctx.store.update(c.id, { taskId: t.id }, { silent: true })
      const inbox = privacyInbox(ctx)
      if (inbox) ctx.mail(inbox, `${urgent ? 'URGENT — ' : ''}New privacy concern ${ref}`, `A ${anon ? 'colleague (anonymous)' : person.data.name} raised a privacy concern in the employee portal.\n\n**${concernLabel(body.category || 'other')}**\n\n> ${body.description}\n\n${urgent ? 'This may be a personal data breach — the breach clocks may already be running.' : ''}`, { kind: 'training:concern' })
      return { ref, id: c.id }
    },
  },

  gates: (ctx) => {
    const O = oid(ctx)
    const s = stats(ctx)
    const tops = topDepartments(ctx)
    const champs = ctx.store.list<any>(T_CHAMP, O)
    const covered = tops.filter((d) => champs.some((c) => c.data.departmentId === d.id)).length
    return [
      { phase: 4, label: `Training completion at target (${TARGET}%)`, ok: s.assigns.length > 0 && s.completionPct >= TARGET, detail: s.assigns.length ? `${s.completionPct}% of ${s.assigns.length} assignments done` : 'No training assigned yet', href: `/o/${O}/training/assignments` },
      { phase: 4, label: 'A privacy champion in every department', ok: tops.length > 0 && covered === tops.length, detail: `${covered} of ${tops.length} departments`, href: `/o/${O}/training/champions` },
      { phase: 4, label: `Staff have accepted the published policies (${TARGET}%)`, ok: s.required > 0 && s.attestationPct >= TARGET, detail: s.required ? `${s.attestationPct}% of ${s.required} acceptances (${s.docs.length} ${s.docs.length === 1 ? 'policy' : 'policies'})` : 'No published policy needs acceptance yet', href: `/o/${O}/training/portal` },
    ]
  },

  workItems: (ctx) => {
    const O = oid(ctx)
    const s = stats(ctx)
    const items: any[] = []
    if (s.overdue.length) items.push({ title: `${s.overdue.length} training assignment${s.overdue.length === 1 ? '' : 's'} overdue`, severity: s.overdue.length > 10 ? 'high' : 'medium', href: `/o/${O}/training/assignments`, module: 'training' })
    const champs = ctx.store.list<any>(T_CHAMP, O)
    for (const d of topDepartments(ctx)) if (!champs.some((c) => c.data.departmentId === d.id)) items.push({ title: `No privacy champion in ${d.data.name}`, severity: 'low', href: `/o/${O}/training/champions`, module: 'training' })
    for (const m of ctx.store.list<any>(T_MOD, O, { status: 'proposed' } as any)) items.push({ title: `AI training module waiting for approval: ${m.data.title}`, severity: 'low', href: `/o/${O}/training/${m.id}`, module: 'training' })
    for (const c of ctx.store.list<any>(T_CONCERN, O, { status: 'open' } as any)) items.push({ title: `Privacy concern ${c.data.ref} from an employee: ${concernLabel(c.data.category)}`, severity: c.data.category === 'possible_breach' ? 'high' : 'medium', href: `/o/${O}/training/portal`, module: 'training' })
    for (const { doc, pending } of s.pendingByDoc) if (pending) items.push({ title: `${pending} ${pending === 1 ? 'person' : 'people'} still to accept ${doc.data.title} v${doc.data.version || 1}`, severity: 'low', href: `/o/${O}/training/portal`, module: 'training' })
    return items
  },

  metrics: (ctx) => {
    const s = stats(ctx)
    return [
      { key: 'training_completion', label: 'Training completion', value: s.completionPct, unit: '%', good: 'up' },
      { key: 'policy_attestation', label: 'Policies accepted by staff', value: s.attestationPct, unit: '%', good: 'up' },
      { key: 'training_overdue', label: 'Overdue training', value: s.overdue.length, good: 'down' },
    ]
  },

  seed(ctx) {
    const O = oid(ctx)
    ensureAttestationDoc(ctx)
    if (O === 'org_nirvaya') seedNirvaya(ctx)
    else if (O === 'org_kaveri') seedLight(ctx, { completeShare: 0.6, champions: [['dep_kv_it', 'per_kv_farhan'], ['dep_kv_clinical', 'per_kv_sneha']], dueDaysAgo: 10, attestShare: 0.6 })
    else seedLight(ctx, { completeShare: 0.4, champions: [], dueDaysAgo: -20, attestShare: 0.3 })
  },
})

// ------------------------------------------------------------------ seeds
/** If no published policy needs acceptance yet (policies module not seeded), add one employee guideline so the portal has something to accept. */
function ensureAttestationDoc(ctx: Ctx) {
  const O = oid(ctx)
  if (O === 'org_peridot') return
  if (attestationDocs(ctx.store.list<any>('document', O)).length) return
  const t = (ctx.catalog.policyTemplates || []).find((p: any) => p.key === 'acceptable_use_standard')
  const dpo = ctx.store.find<any>('contact', O, { kind: 'dpo' } as any)
  const body = String(t?.body || '# Employee privacy guidelines\n\n- Use approved tools only.\n- Report anything worrying to the privacy team.')
    .replace(/\{\{org\.legalName\}\}/g, ctx.org!.data.legalName || ctx.org!.data.name)
    .replace(/\{\{org\.name\}\}/g, ctx.org!.data.name)
    .replace(/\{\{date\}\}/g, new Date(daysAgo(60)).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }))
    .replace(/\{\{contacts\.dpo\}\}/g, dpo ? `${dpo.data.name} (${dpo.data.email})` : 'the privacy team')
    .replace(/\{\{[^}]+\}\}/g, '')
    .replace(/^# .*$/m, '# Employee privacy guidelines')
  ctx.store.create('document', O, { kind: 'standard', key: 'employee_privacy_guidelines', version: 1, title: 'Employee privacy guidelines', language: 'en', audience: 'employees', bodyMd: body, status: 'published', publishedAt: daysAgo(60), requiresAttestation: true, contentHash: ctx.hash(body) }, { at: daysAgo(60) })
}

const NV_RULES: Array<{ ref: string; scope: string; departmentIds?: string[]; titleKeywords?: string; assignedDaysAgo: number; dueDays: number; incomplete: string[] }> = [
  { ref: 'privacy_basics', scope: 'all', assignedDaysAgo: 45, dueDays: 30, incomplete: ['per_gaurav', 'per_ishaan', 'per_neelam'] },
  { ref: 'dpdp_essentials', scope: 'all', assignedDaysAgo: 12, dueDays: 30, incomplete: ['per_meera', 'per_tanvi', 'per_sahil', 'per_arjun', 'per_gaurav', 'per_karan', 'per_ishaan', 'per_neelam', 'per_kunal', 'per_lavanya', 'per_harsh', 'per_vikram'] },
  { ref: 'privacy_by_design', scope: 'departments', departmentIds: ['dep_product', 'dep_engineering'], assignedDaysAgo: 30, dueDays: 28, incomplete: ['per_meera', 'per_tanvi', 'per_harsh', 'per_kunal'] },
  { ref: 'handling_requests', scope: 'departments', departmentIds: ['dep_cx', 'dep_legal'], assignedDaysAgo: 40, dueDays: 30, incomplete: [] },
  { ref: '__ai__', scope: 'departments', departmentIds: ['dep_growth', 'dep_insights', 'dep_platform'], assignedDaysAgo: 8, dueDays: 30, incomplete: ['per_tanvi', 'per_sahil', 'per_neelam', 'per_kunal', 'per_arjun'] },
]

function hashNum(s: string) {
  let h = 0
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return h
}

function seedNirvaya(ctx: Ctx) {
  const O = oid(ctx)
  const docs = attestationDocs(ctx.store.list<any>('document', O)).sort((a, b) => String(a.data.publishedAt || a.createdAt).localeCompare(String(b.data.publishedAt || b.createdAt)))
  const dpp = docs.find((d) => d.data.key === 'data_protection_policy') || docs[docs.length - 1]

  // An AI-written module from our own policy + the custom "no health data to analytics" rule, approved by Ananya.
  const draft = draftModule(ctx, { title: 'Health data and analytics at Nirvaya', audience: 'data', docs: dpp ? [dpp] : [], focus: 'Cycle and health data never goes to analytics or crash-reporting SDKs. That is our own rule, on top of the law.' })
  const aiMod = ctx.store.create<any>(T_MOD, O, { ...draft, minutes: 12, origin: 'ai', status: 'approved', version: 1, language: 'en', sourceDocIds: dpp ? [dpp.id] : [], sourceTitles: dpp ? [`${dpp.data.title} v${dpp.data.version || 1}`] : [], generatedBy: 'Ananya Iyer', approvedBy: 'Ananya Iyer', approvedAt: daysAgo(9) }, { at: daysAgo(10) })

  for (const r of NV_RULES) {
    const moduleRef = r.ref === '__ai__' ? aiMod.id : r.ref
    const at = daysAgo(r.assignedDaysAgo)
    const rule = ctx.store.create<any>(T_RULE, O, { moduleRef, scope: r.scope, departmentIds: r.departmentIds || [], titleKeywords: r.titleKeywords || '', dueDays: r.dueDays, createdBy: 'Ananya Iyer' }, { at })
    const res = assignTo(ctx, { moduleRef, scope: r.scope, departmentIds: r.departmentIds, dueDays: r.dueDays, at, quiet: true, ruleId: rule.id })
    ctx.store.update(rule.id, { moduleTitle: res.module.title, assignedCount: res.created.length }, { silent: true })
    const m = res.module
    for (const a of res.created) {
      const pid = a.data.personId
      const p = ctx.store.get<any>(pid)!
      if (r.incomplete.includes(pid)) {
        const od = daysOverdue(a.data)
        const patch: any = {}
        if (od > 0) patch.remindersSent = od > 7 ? 2 : 1
        if (od > 0) patch.lastReminderAt = daysAgo(Math.min(3, od))
        if (pid === 'per_gaurav' && r.ref === 'privacy_basics') Object.assign(patch, { escalatedAt: daysAgo(6), escalatedTo: 'per_karan' })
        if (Object.keys(patch).length) ctx.store.update(a.id, patch, { silent: true })
        continue
      }
      const h = hashNum(pid + moduleRef)
      const span = Math.max(1, Math.min(r.assignedDaysAgo - 1, r.dueDays))
      const completedAt = daysAgo(r.assignedDaysAgo - 1 - (h % span))
      const score = [80, 100, 100, 80, 100][h % 5]
      const cert = certificateFor(ctx, p, m, score, completedAt)
      ctx.store.update(a.id, { status: 'completed', score, completedAt, attempts: score === 80 && h % 3 === 0 ? 2 : 1, ...cert }, { silent: true })
    }
  }

  // Champions in 5 of the 7 top-level departments (Data Science and Customer Experience still need one).
  const champs: Array<[string, string, number]> = [
    ['dep_product', 'per_divya', 70],
    ['dep_engineering', 'per_priya', 70],
    ['dep_people', 'per_shreya', 62],
    ['dep_partnerships', 'per_lavanya', 55],
    ['dep_legal', 'per_rhea', 70],
  ]
  for (const [dep, pid, d] of champs) ctx.store.create(T_CHAMP, O, { departmentId: dep, personId: pid, since: daysAgo(d) }, { at: daysAgo(d) })
  const priyaChamp = ctx.store.find<any>(T_CHAMP, O, { departmentId: 'dep_engineering' } as any)
  if (priyaChamp) {
    const month = new Date(daysAgo(30)).toLocaleString('en-GB', { month: 'long', year: 'numeric' })
    ctx.store.create(T_DIGEST, O, { championId: priyaChamp.id, personId: 'per_priya', departmentId: 'dep_engineering', month, body: `## ${month} privacy digest — Engineering\nHi Priya, here is what is due in your area this month.\n\n**Training:** 14 of 19 assignments done (74%). Overdue: Kunal Shah.\n**Register:** NV-02 In-app analytics is still in flow mapping.\n**Privacy screenings waiting:** none.\n\n**One thing to share this month:** the CrashLens SDK must not log email addresses — see finding in nirvaya/cycle-app#312.`, status: 'sent', sentAt: daysAgo(21), sentBy: 'Ananya Iyer', origin: 'ai' }, { at: daysAgo(21) })
  }

  // Workshops: one held, one planned.
  ctx.store.create(T_WORKSHOP, O, { title: 'Privacy by design clinic — Cycle App team', scheduledFor: daysAgo(24), facilitatorPersonId: 'per_ananya', departmentIds: ['dep_cycle_app', 'dep_platform'], attendeeIds: ['per_meera', 'per_harsh', 'per_divya', 'per_rohan', 'per_vivek', 'per_aakash', 'per_siddharth', 'per_priya'], notes: 'Walked through the five-question screen using the symptom-photo feature (NV-1423). Agreed: photos stay in the clinic portal, links expire after 7 days, no analytics SDK on the upload screen.', status: 'held' }, { at: daysAgo(30) })
  ctx.store.create(T_WORKSHOP, O, { title: 'Consent and WhatsApp marketing — Growth team', scheduledFor: daysFromNow(9), facilitatorPersonId: 'per_rhea', departmentIds: ['dep_growth'], attendeeIds: ['per_arjun', 'per_sahil', 'per_tanvi'], notes: 'Before the ChatReach purchase goes ahead: opt-in wording, withdrawal, and what the vendor may do with phone numbers.', status: 'planned' }, { at: daysAgo(3) })

  // Policy acceptance: older policies mostly accepted; the newest version still being rolled out.
  const pendingByIndex: string[][] = [
    ['per_gaurav', 'per_ishaan', 'per_neelam'],
    ['per_gaurav', 'per_ishaan', 'per_neelam', 'per_tanvi', 'per_harsh', 'per_kunal'],
    ['per_meera', 'per_tanvi', 'per_sahil', 'per_arjun', 'per_gaurav', 'per_karan', 'per_ishaan', 'per_neelam', 'per_kunal', 'per_lavanya', 'per_harsh', 'per_vikram', 'per_farah'],
  ]
  const olderOnly = new Set(['per_meera', 'per_tanvi', 'per_sahil', 'per_arjun', 'per_karan', 'per_lavanya', 'per_harsh', 'per_vikram', 'per_farah'])
  docs.forEach((doc, i) => {
    const pending = new Set(pendingByIndex[Math.min(i, pendingByIndex.length - 1)] || [])
    const isLast = i === docs.length - 1 && docs.length > 1
    const pub = new Date(doc.data.publishedAt || doc.createdAt).getTime()
    for (const p of employees(ctx)) {
      const version = Number(doc.data.version || 1)
      if (pending.has(p.id)) {
        if (isLast && version > 1 && olderOnly.has(p.id)) ctx.store.create(T_ATTEST, O, { personId: p.id, personName: p.data.name, documentId: doc.id, documentKey: doc.data.key || null, title: doc.data.title, version: version - 1, attestedAt: daysAgo(120 + (hashNum(p.id) % 30)), contentHash: null }, { at: daysAgo(120) })
        continue
      }
      const daysSince = Math.max(1, Math.floor((Date.now() - pub) / 86400000))
      const at = daysAgo(Math.max(0, daysSince - 1 - (hashNum(p.id + doc.id) % Math.min(20, daysSince))))
      ctx.store.create(T_ATTEST, O, { personId: p.id, personName: p.data.name, documentId: doc.id, documentKey: doc.data.key || null, title: doc.data.title, version, attestedAt: at, contentHash: doc.data.contentHash || null }, { at })
    }
  })

  // A concern raised in the portal.
  const pm = privacyManager(ctx)
  const c = ctx.store.create<any>(T_CONCERN, O, { ref: 'PC-001', category: 'misuse', description: 'Support agents share screenshots of user chats in a WhatsApp group to ask each other for help. Some show cycle details.', where: 'Support desk (HelpHub chats)', anonymous: true, personId: null, personName: null, departmentId: 'dep_support', status: 'open' }, { at: daysAgo(2) })
  const t = ctx.store.create<any>('task', O, { title: 'Privacy concern PC-001: Personal data used in a way that feels wrong', detail: 'Support agents share screenshots of user chats in a WhatsApp group — raised anonymously in the employee portal.', module: 'training', refType: 'training.concern', refId: c.id, assigneePersonId: pm.personId, assigneeUserId: pm.userId, dueAt: daysFromNow(3), priority: 'high', status: 'open' }, { at: daysAgo(2) })
  ctx.store.update(c.id, { taskId: t.id }, { silent: true })
}

function seedLight(ctx: Ctx, o: { completeShare: number; champions: Array<[string, string]>; dueDaysAgo: number; attestShare: number }) {
  const O = oid(ctx)
  const staff = employees(ctx)
  if (!staff.length) return
  const assignedDaysAgo = 30 + Math.max(0, o.dueDaysAgo)
  const at = daysAgo(assignedDaysAgo)
  const dueDays = assignedDaysAgo - o.dueDaysAgo
  const rule = ctx.store.create<any>(T_RULE, O, { moduleRef: 'privacy_basics', scope: 'all', departmentIds: [], titleKeywords: '', dueDays, createdBy: ctx.actor }, { at })
  const res = assignTo(ctx, { moduleRef: 'privacy_basics', scope: 'all', dueDays, at, quiet: true, ruleId: rule.id })
  ctx.store.update(rule.id, { moduleTitle: res.module.title, assignedCount: res.created.length }, { silent: true })
  const nDone = Math.round(res.created.length * o.completeShare)
  res.created.slice(0, nDone).forEach((a, i) => {
    const p = ctx.store.get<any>(a.data.personId)!
    const completedAt = daysAgo(Math.max(1, assignedDaysAgo - 2 - i))
    const score = i % 3 === 0 ? 80 : 100
    ctx.store.update(a.id, { status: 'completed', score, completedAt, attempts: 1, ...certificateFor(ctx, p, res.module, score, completedAt) }, { silent: true })
  })
  for (const [dep, pid] of o.champions) if (ctx.store.get(dep) && ctx.store.get(pid)) ctx.store.create(T_CHAMP, O, { departmentId: dep, personId: pid, since: daysAgo(40) }, { at: daysAgo(40) })
  for (const doc of attestationDocs(ctx.store.list<any>('document', O))) {
    const n = Math.round(staff.length * o.attestShare)
    for (const p of staff.slice(0, n)) ctx.store.create(T_ATTEST, O, { personId: p.id, personName: p.data.name, documentId: doc.id, documentKey: doc.data.key || null, title: doc.data.title, version: Number(doc.data.version || 1), attestedAt: daysAgo(5 + (hashNum(p.id) % 20)), contentHash: doc.data.contentHash || null }, { at: daysAgo(5) })
  }
}
