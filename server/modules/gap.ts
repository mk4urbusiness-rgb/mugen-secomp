// Server module: gap — the combined control checklist and gap assessment (docs/MODULES.md §3).
// Record types: gap.assessment, gap.result (one per control), gap.exclusion, gap.snapshot.
import { ApiError, daysAgo, daysFromNow, defineServerModule } from '../core/module'
import type { Ctx, Rec } from '../core/module'
import {
  buildView,
  citeByLaw,
  clampScore,
  controlsInScope,
  groupByLaw,
  maturityLabel,
  requirementIndex,
} from '../../web/modules/gap/logic'
import type { GapAction, GapAssessment, GapExclusion, GapProposal, GapResult, GapSnapshot, Impl, Priority, ScopedControl } from '../../web/modules/gap/logic'

const TA = 'gap.assessment'
const TR = 'gap.result'
const TE = 'gap.exclusion'
const TS = 'gap.snapshot'

// ------------------------------------------------------------------ knowledge used by the demo AI drafts
type KB = { gaps: string[]; actions: string[]; evidence: string[]; questions: string[]; operate: string }
const DOMAIN_KB: Record<string, KB> = {
  governance: {
    gaps: ['The policy or role exists, but there is no record that management approved it or reviews it each year.', 'Owners are named informally — nobody has accepted the responsibility in writing.'],
    actions: ['Get the leadership team to approve the document and record the date and version.', 'Name an owner for each privacy duty in the RACI and get them to accept it.'],
    evidence: ['Signed approval or board minutes with the date', 'Version history of the document'],
    questions: ['Who approves changes, and when was the last review?', 'Where is the RACI kept and who can change it?'],
    operate: 'dated approval minutes or review records',
  },
  records: {
    gaps: ['Some business processes are missing from the register, and entries are not reviewed on a schedule.', 'Systems and data flows are listed, but not linked to the register entries that use them.'],
    actions: ['Finish the register entries for every department and get each one signed by its owner.', 'Set a six-monthly review of the register and the system inventory.'],
    evidence: ['Export of the register with sign-off dates', 'System inventory with owners and countries'],
    questions: ['Which departments have not been interviewed yet?', 'How do new systems get added to the inventory?'],
    operate: 'signed register entries and review dates',
  },
  lawful_basis: {
    gaps: ['The lawful basis is chosen per activity, but the reasoning is not written down.', 'Legitimate-interests and special-category conditions have no documented assessment.'],
    actions: ['Record the lawful basis and the reason for every purpose in the register.', 'Write a short legitimate-interests assessment where that basis is used.'],
    evidence: ['Register extract showing the basis per purpose', 'Completed legitimate-interests assessments'],
    questions: ['Is any purpose relying on consent where another basis would fit better?', 'Who signs off a new purpose before launch?'],
    operate: 'completed assessments with dates',
  },
  transparency: {
    gaps: ['The notice does not yet cover every purpose, recipient and country listed in the register.', 'The notice is only in English; DPDP lets people ask for any Eighth Schedule language.'],
    actions: ['Update the privacy notice from the register so every purpose, recipient and transfer is listed.', 'Publish the notice in Hindi and Marathi and keep the versions in step.'],
    evidence: ['Current published notice with version and date', 'Screenshots of where the notice appears in the app'],
    questions: ['Who updates the notice when a new feature launches?', 'Which languages do users choose in the app?'],
    operate: 'published versions and change history',
  },
  consent: {
    gaps: ['Consent is collected, but the exact wording and time are not stored as proof for each person.', 'Withdrawing consent takes more steps than giving it.'],
    actions: ['Store a consent receipt (who, what wording, when, which version) for every consent given.', 'Add a one-tap withdraw option in the app settings and honour it within 24 hours.'],
    evidence: ['Sample consent receipts from the database', 'Screenshots of the consent and withdrawal screens'],
    questions: ['Can you show the consent text a user saw six months ago?', 'What happens downstream when someone withdraws consent?'],
    operate: 'consent records and withdrawal logs',
  },
  children: {
    gaps: ['The app is open to users from 13, but there is no age check and no verifiable parental consent for under-18s.', 'Tracking and analytics run the same way for teenagers as for adults.'],
    actions: ['Add an age gate at sign-up and a verifiable parental consent flow for users under 18 (DPDP s.9, Rule 10).', 'Switch off analytics and marketing tracking for accounts flagged as under 18.'],
    evidence: ['Sign-up flow screenshots', 'Count of active users aged 13–17'],
    questions: ['How many users say they are under 18?', 'Is DigiLocker or a guardian token planned for parental consent?'],
    operate: 'age-check and parental-consent records',
  },
  rights: {
    gaps: ['Requests arrive by email and are tracked in a spreadsheet; deadlines are not monitored.', 'There is no written procedure for checking the identity of the person asking.'],
    actions: ['Set up one request channel with an automatic deadline per law (GDPR one month, DPDP as published).', 'Write a short identity-check procedure and train the support team on it.'],
    evidence: ['Request log for the last six months with response dates', 'Identity-check procedure'],
    questions: ['How many requests came in last quarter and how many were late?', 'Who decides when a request can be refused?'],
    operate: 'request logs with response dates',
  },
  security: {
    gaps: ['Controls are in place, but reviews are not always recorded.', 'Some systems sit outside the ISMS scope.'],
    actions: ['Record quarterly access reviews and keep the sign-off.', 'Bring every system that holds personal data into the ISMS scope.'],
    evidence: ['Latest ISO 27001 surveillance audit report', 'Access review records for production systems'],
    questions: ['Which systems are outside the ISMS scope?', 'When was the last penetration test and were the findings closed?'],
    operate: 'review logs, tickets and audit reports',
  },
  breach: {
    gaps: ['The incident process follows ISO 27001 but does not include the GDPR 72-hour and DPDP Board deadlines.', 'No tabletop exercise has tested the notification steps.'],
    actions: ['Add a notification matrix (Data Protection Board, CERT-In 6 hours, EU authority 72 hours, users) to the incident runbook.', 'Run a tabletop exercise with legal, security and support and record the lessons.'],
    evidence: ['Incident runbook', 'Record of the last tabletop or real incident'],
    questions: ['Who decides whether an incident is notifiable?', 'Can you reach the EU representative out of hours?'],
    operate: 'incident records and exercise reports',
  },
  vendors: {
    gaps: ['Not every processor has a signed data processing agreement.', 'Vendor reviews happen at onboarding only, not on a schedule.'],
    actions: ['Chase the missing data processing agreements and block renewals without one.', 'Tier vendors by risk and review tier-1 vendors every year.'],
    evidence: ['List of vendors with DPA status', 'Completed vendor questionnaires'],
    questions: ['Which vendors receive health data?', 'Who approves a new vendor before data is shared?'],
    operate: 'signed agreements and review records',
  },
  transfers: {
    gaps: ['Transfers to the US rely on standard clauses, but the transfer impact assessment is still a draft.', 'The transfer register is not linked to the register of processing.'],
    actions: ['Conclude the transfer impact assessment for EU → US analytics and record the measures.', 'Keep one transfer register that lists mechanism, countries and data for each flow.'],
    evidence: ['Signed SCCs', 'Concluded transfer impact assessments'],
    questions: ['Do any vendors access EU data from India or the US for support?', 'Has the CERT-In log rule been checked for crash logs?'],
    operate: 'concluded assessments and signed clauses',
  },
  retention: {
    gaps: ['There is no retention schedule; data is kept until someone deletes it by hand.', 'Inactive accounts are never deleted.'],
    actions: ['Write a retention schedule per data category with legal minimums (for example tax records 8 years).', 'Build an automatic deletion job for accounts inactive for 3 years, with the DPDP 48-hour warning.'],
    evidence: ['Retention schedule', 'Logs from the last deletion run'],
    questions: ['Which systems cannot delete individual records?', 'Are backups covered by the schedule?'],
    operate: 'deletion logs',
  },
  dpia: {
    gaps: ['DPIAs exist for some activities, but there is no screening step for new features.', 'Completed DPIAs have no review date.'],
    actions: ['Add a DPIA screening question to the product launch checklist.', 'Set a 12-month review date on every completed DPIA.'],
    evidence: ['Completed DPIAs with approval', 'Launch checklist'],
    questions: ['Which features launched this year without a screening?', 'Did the DPO advise on each DPIA?'],
    operate: 'screening records and approved DPIAs',
  },
  training: {
    gaps: ['Training happens at induction only; there is no yearly refresher.', 'Completion is not tracked.'],
    actions: ['Run a yearly privacy refresher with a short quiz and track completion.', 'Add role-based modules for support, engineering and marketing.'],
    evidence: ['Training completion report', 'Signed confidentiality undertakings'],
    questions: ['What share of staff completed training this year?', 'Do contractors and the app agency get the same training?'],
    operate: 'completion records',
  },
  monitoring: {
    gaps: ['There is no internal privacy audit plan.', 'Privacy metrics are not reported to the leadership team.'],
    actions: ['Agree a yearly internal audit plan that covers the riskiest activities first.', 'Report five privacy metrics to the leadership team every quarter.'],
    evidence: ['Internal audit plan and reports', 'Board or leadership pack with privacy metrics'],
    questions: ['Who audits the privacy programme independently?', 'Which metrics does the board see today?'],
    operate: 'audit reports and board packs',
  },
  ai: {
    gaps: ['There is no inventory of AI systems and their risk class.', 'Human oversight of model outputs is not documented.'],
    actions: ['List every AI system with its purpose, data and risk class.', 'Document who reviews model outputs and how errors are reported.'],
    evidence: ['AI system inventory', 'Model cards and monitoring reports'],
    questions: ['Which features use machine learning on personal data?', 'Who can switch a model off?'],
    operate: 'monitoring reports',
  },
}

// Sharper wording for the controls people open most often (overrides the domain defaults).
const CONTROL_KB: Record<string, Partial<KB>> = {
  'ctl.consent.withdrawal': {
    gaps: ['Withdrawing consent for health data means deleting the whole account, and vendors keep events already sent — so withdrawal is harder than giving consent.', 'No check that processors such as the analytics vendor stop using the data after withdrawal.'],
    actions: ['Add a “withdraw health-data consent” switch that keeps the account, and pass withdrawals to every processor within 24 hours.', 'Ask the analytics vendor to delete events of users who withdraw, and record their confirmation.'],
    evidence: ['Screenshots of the withdrawal flow', 'Log showing a withdrawal reaching each processor'],
    questions: ['How many steps does it take to give consent, and how many to withdraw it?', 'What happens to data already sent to vendors?'],
  },
  'ctl.transfers.tia': {
    gaps: ['The transfer impact assessment for EU → US analytics is a draft without a written conclusion.', 'Crash logs sent to the US have no transfer assessment at all.'],
    actions: ['Conclude the EU → US analytics TIA: write the conclusion and the extra measures (pseudonymisation, no health events).', 'Start a TIA for crash logs, and check the CERT-In rule that ICT logs stay in India.'],
    evidence: ['Concluded TIA signed by the DPO', 'Vendor answers on government access requests'],
    questions: ['Does the analytics vendor receive any health events today?', 'Who is allowed to write the TIA conclusion?'],
  },
  'ctl.breach.individual_notice': {
    gaps: ['There is no template or decision rule for telling users about a breach.', 'DPDP Rule 7 requires telling every affected user without delay, in plain language — there is no plan for 780,000 users.'],
    actions: ['Write user-notice templates (in-app and email) in English and Hindi, with what happened, the likely impact and what users can do.', 'Agree who decides to notify users and test sending to a sample segment.'],
    evidence: ['Approved user-notice templates', 'Record of a test send'],
    questions: ['Can you message all users in-app within 24 hours?', 'Who signs off the wording?'],
  },
  'ctl.children.age_assurance': {
    gaps: ['Users only type a birth year at sign-up and the app accepts anyone from 13.', 'No verifiable parental consent for users under 18, which DPDP s.9 and Rule 10 require from 13 May 2027.'],
    actions: ['Add an age gate and a verifiable parental-consent flow (for example a DigiLocker age token or a guardian check) for Indian users under 18.', 'Decide whether to raise the minimum age to 18 in India if parental consent is not workable.'],
    evidence: ['Count of active users who declared an age of 13–17', 'Design of the parental-consent flow'],
    questions: ['How many users are 13–17 today?', 'Would raising the minimum age to 18 in India be acceptable to the business?'],
  },
  'ctl.retention.schedule': {
    gaps: ['No retention schedule: cycle data is kept while the account exists and support tickets are kept forever.', 'DPDP Rule 8 deems the purpose served after a period of inactivity, which needs a deletion rule and a 48-hour warning.'],
    actions: ['Write a retention schedule per data category (cycle logs, tickets, analytics events, HR records) with the legal minimums.', 'Set the inactivity period after which accounts are deleted, with the 48-hour warning email.'],
    evidence: ['Approved retention schedule', 'Inventory of where each data category is stored'],
    questions: ['Which records must be kept by law, and for how long?', 'Can backups honour the schedule?'],
  },
  'ctl.rights.intake': {
    gaps: ['Requests arrive by email and are tracked in a spreadsheet; the one-month GDPR deadline is not monitored.', 'No identity check is written down, so support agents decide case by case.'],
    actions: ['Move requests into one tracked channel with a deadline per law and reminders before it runs out.', 'Write a short identity-check procedure (match the registered email; never ask for Aadhaar).'],
  },
  'ctl.breach.regulator_notice': {
    gaps: ['No decision log or templates for notifying the EU authority (72 hours), the Data Protection Board or CERT-In (6 hours).', 'Nobody is named to decide whether an incident is notifiable out of hours.'],
    actions: ['Add a notification matrix and templates for the EU authority, the Data Protection Board and CERT-In to the incident runbook.', 'Name a decision-maker and a deputy for notifications, with out-of-hours contacts.'],
  },
  'ctl.vendors.dpa': {
    gaps: ['The analytics vendor’s agreement is still in review and the crash-reporting vendor has none, although both receive personal data.'],
    actions: ['Sign the analytics and crash-reporting data processing agreements, or switch the SDKs off for EU users until they are signed.'],
  },
  'ctl.transparency.notice_languages': {
    gaps: ['The notice is only in English, while about a third of Indian users use the app in Hindi or Marathi.'],
    actions: ['Publish the notice in Hindi and Marathi and show it in the app language the user chose.'],
  },
  'ctl.security.logging': {
    gaps: ['Application logs are kept 30 days; CERT-In directions require 180 days of ICT logs kept in India.'],
    actions: ['Extend application log retention to 180 days in the Mumbai region and document it.'],
  },
}

const DOMAIN_OWNER_NV: Record<string, string> = {
  governance: 'per_ananya',
  records: 'per_rhea',
  lawful_basis: 'per_ananya',
  transparency: 'per_ananya',
  consent: 'per_meera',
  children: 'per_meera',
  rights: 'per_pooja',
  security: 'per_vivek',
  breach: 'per_vivek',
  vendors: 'per_rhea',
  transfers: 'per_rhea',
  retention: 'per_kunal',
  dpia: 'per_rhea',
  training: 'per_sunita',
  monitoring: 'per_imran',
  ai: 'per_nandini',
}

function orgName(ctx: Ctx) {
  return ctx.org?.data?.name || 'The organisation'
}

function fmtDay(iso: string) {
  const d = new Date(iso.length === 10 ? iso + 'T00:00:00Z' : iso)
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
}

function daysUntil(iso: string, now: Date) {
  return Math.ceil((new Date(iso + 'T00:00:00Z').getTime() - now.getTime()) / 86400000)
}

// ------------------------------------------------------------------ scoring (the demo AI's reasoning, deterministic)
interface ScoreInput {
  currentPractice: string
  evidenceNote: string
  evidenceFiles: Array<{ name: string }>
  implementation: Impl
}

const POS = /\b(approved|documented|written|policy|procedure|standard|register|defined|template|signed|owner|runbook|isms|certified)\b/g
const STRONG = /\b(automated|automatic|automatically|tested|audited|monitored|quarterly|annually|every year|each year|every quarter|monthly|enforced|reviewed)\b/g
const NEG = /\b(no|not|none|never|informal|informally|ad hoc|ad-hoc|planned|draft|manual|manually|spreadsheet|whatsapp|unclear|missing|pending|yet|only english|by hand)\b/g
const OPS = /\b(logs?|records?|tickets?|minutes|dated|exports?|screenshots?|samples?|reports?|completion|attendance|results|receipts?|history)\b/

const NEGATED = /\b(no|not|without|never|lacks?|missing|isn't|aren't|don't|doesn't|nor)\b[^.;]{0,24}$/

/** Counts matches of re in text, but a match right after a negation ("no written procedure") counts as negative. */
function countSignals(text: string, re: RegExp) {
  let hits = 0
  let negated = 0
  re.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    if (NEGATED.test(text.slice(Math.max(0, m.index - 30), m.index))) negated++
    else hits++
  }
  return { hits, negated }
}

function scoreFromText(i: ScoreInput) {
  const text = `${i.currentPractice || ''} ${i.evidenceNote || ''}`.toLowerCase()
  const p1 = countSignals(text, POS)
  const p2 = countSignals(text, STRONG)
  const pos = p1.hits
  const strong = p2.hits
  const neg = (text.match(NEG) || []).length + p1.negated + p2.negated
  let design = i.implementation === 'implemented' ? 3 : i.implementation === 'partial' ? 2 : 0
  if (i.implementation === 'not_started' && pos >= 2) design = 1
  if (pos >= 2) design += 1
  if (strong >= 2) design += 1
  if (neg >= 3) design -= 1
  if (neg >= 5) design -= 1
  design = Math.max(0, Math.min(5, design))
  if (i.implementation === 'implemented' && design < 2) design = 2
  const files = i.evidenceFiles || []
  const opsText = `${i.evidenceNote || ''} ${files.map((f) => f.name).join(' ')}`.toLowerCase()
  let operating: number
  if (files.length && OPS.test(opsText)) operating = design
  else if (files.length || (i.evidenceNote || '').trim().length > 20) operating = design - 1
  else operating = design - 2
  operating = Math.max(0, Math.min(5, operating))
  const maturity = Math.round((design + operating) / 2)
  const confidence = Math.min(0.9, 0.55 + Math.min(files.length, 3) * 0.08 + ((i.currentPractice || '').length > 120 ? 0.1 : 0))
  return { design, operating, maturity, confidence, signals: { pos, strong, neg, files: files.length, ops: OPS.test(opsText) } }
}

function priorityFor(maturity: number, domain: string): Priority {
  if (maturity <= 1) return 'high'
  if (maturity === 2) return ['children', 'breach', 'transfers', 'consent', 'security'].includes(domain) ? 'high' : 'medium'
  return 'low'
}

/** Gaps, actions, evidence to request and questions for one control, from its scores and requirements. */
function buildFindings(ctx: Ctx, sc: ScopedControl, design: number, operating: number, input: ScoreInput) {
  // The control-specific wording quotes Nirvaya's facts, so it is only used for that demo client.
  const special = ctx.org?.id === 'org_nirvaya' ? CONTROL_KB[sc.control.id] : undefined
  const dom = DOMAIN_KB[sc.control.domain] || DOMAIN_KB.governance
  // Control-specific lines come first; the domain lines fill any slots they leave empty.
  const base: KB = {
    gaps: [...(special?.gaps || []), ...dom.gaps],
    actions: [...(special?.actions || []), ...dom.actions],
    evidence: [...(special?.evidence || []), ...dom.evidence],
    questions: [...(special?.questions || []), ...dom.questions],
    operate: special?.operate || dom.operate,
  }
  // The domain wording fits the domain's main control; other controls get wording built from their own target.
  const primary = (ctx.catalog.controls || []).find((c: any) => c.domain === sc.control.domain)?.id === sc.control.id
  const target = sc.control.description.replace(/\.$/, '')
  const lc = target.charAt(0).toLowerCase() + target.slice(1)
  const kb: KB =
    special || primary
      ? base
      : {
          ...base,
          gaps: [`Not yet true everywhere: ${lc}.`, `No owner or written procedure makes sure that ${lc}.`],
          actions: [`Agree with the owner how to make sure that ${lc} — and write it down.`, `Name an owner for “${sc.control.title}” and set a yearly review.`],
        }
  const maturity = Math.round((design + operating) / 2)
  const cite = citeByLaw(sc.reqs)
  const gaps: string[] = []
  const actions: GapAction[] = []
  const evidence: string[] = []
  const questions: string[] = []
  const org = orgName(ctx)
  const minAge = ctx.org?.data?.facts?.minimumAge

  if (design <= 2) gaps.push(`${kb.gaps[0]} (${cite})`)
  else if (design === 3) gaps.push(`In place, but not yet proven everywhere it should be: ${sc.control.description.charAt(0).toLowerCase()}${sc.control.description.slice(1).replace(/\.$/, '')} (${cite}).`)
  if (design <= 1) gaps.push(kb.gaps[1])
  if (operating < design || operating <= 2) gaps.push(`No ${kb.operate} show that "${sc.control.title.toLowerCase()}" works in practice — a policy proves the design, dated records prove it operates.`)
  if (sc.control.domain === 'children' && minAge && minAge < 18 && !special) gaps.unshift(`${org} accepts users from age ${minAge}; DPDP treats everyone under 18 as a child.`)

  const upcoming = sc.reqs.filter((r) => r.req.effectiveFrom && r.req.effectiveFrom > ctx.now.toISOString().slice(0, 10))
  if (design <= 2) actions.push({ text: kb.actions[0], priority: priorityFor(maturity, sc.control.domain), ownerPersonId: null, status: 'open' })
  else if (design === 3) actions.push({ text: `Close the remaining gaps in “${sc.control.title}” and review it once a year.`, priority: 'low', ownerPersonId: null, status: 'open' })
  if (design <= 1) actions.push({ text: kb.actions[1], priority: 'medium', ownerPersonId: null, status: 'open' })
  if (operating < design) actions.push({ text: `Keep ${kb.operate} for "${sc.control.title}" and add them as evidence.`, priority: 'low', ownerPersonId: null, status: 'open' })
  if (upcoming.length && maturity < 4) {
    const first = upcoming.map((r) => r.req.effectiveFrom!).sort()[0]
    const left = daysUntil(first, ctx.now)
    actions.push({ text: `Be ready for ${upcoming[0].fw.shortName} ${upcoming.map((r) => r.req.ref).slice(0, 2).join(', ')} before ${fmtDay(first)} (${left} days left).`, priority: left < 120 || maturity <= 1 ? 'high' : 'medium', ownerPersonId: null, status: 'open' })
  }
  if (!actions.length) actions.push({ text: `Keep the current practice and review it once a year; nothing urgent.`, priority: 'low', ownerPersonId: null, status: 'open' })

  if (!input.evidenceFiles?.length) evidence.push(kb.evidence[0])
  if (operating < 4) evidence.push(kb.evidence[1])
  if (design < 3 && !evidence.includes(kb.evidence[0])) evidence.push(kb.evidence[0])
  questions.push(kb.questions[0])
  if (maturity <= 2) questions.push(kb.questions[1])

  const summary = `**${sc.control.title}** — design ${design}/5, operating ${operating}/5, maturity **${maturity} (${maturityLabel(maturity)})**. ${maturity >= 3 ? 'The control is in place; keep the records that prove it.' : maturity === 2 ? 'Partly in place — the gaps below need closing.' : 'Largely missing — this needs a plan before the next review.'} It covers ${sc.reqs.length} requirement${sc.reqs.length === 1 ? '' : 's'}: ${cite}.`
  return { maturity, gaps: gaps.slice(0, 4), actions: actions.slice(0, 4), evidenceToRequest: evidence.slice(0, 3), questions: questions.slice(0, 3), summary }
}

function scopedFor(ctx: Ctx, a: Rec<GapAssessment>, controlId: string): ScopedControl {
  const sc = controlsInScope(ctx.catalog as any, a.data.frameworks).find((c) => c.control.id === controlId)
  if (!sc) throw new ApiError(404, 'This control is not part of the assessment')
  return sc
}

async function aiScore(ctx: Ctx, a: Rec<GapAssessment>, sc: ScopedControl, input: ScoreInput): Promise<GapProposal> {
  const s = scoreFromText(input)
  const fallback = (): GapProposal => {
    const f = buildFindings(ctx, sc, s.design, s.operating, input)
    const why: string[] = []
    why.push(input.implementation === 'implemented' ? 'you say it is in place' : input.implementation === 'partial' ? 'you say it is partly in place' : 'you say it has not started')
    if (s.signals.pos) why.push('the practice mentions written, approved documents')
    if (s.signals.strong) why.push('it describes regular reviews or automation')
    if (s.signals.neg >= 3) why.push('it also mentions several things that are missing or informal')
    why.push(s.signals.files ? `${s.signals.files} evidence file${s.signals.files === 1 ? '' : 's'} attached${s.signals.ops ? ', including dated records' : ' (documents, not dated records)'}` : 'no evidence files attached yet')
    return {
      designScore: s.design,
      operatingScore: s.operating,
      maturity: f.maturity,
      summary: f.summary,
      gaps: f.gaps,
      actions: f.actions,
      evidenceToRequest: f.evidenceToRequest,
      questions: f.questions,
      confidence: Math.round(s.confidence * 100) / 100,
      reason: `Read against ${sc.reqs.length} requirement${sc.reqs.length === 1 ? '' : 's'} (${citeByLaw(sc.reqs, 2)}): ${why.join('; ')}.`,
      createdAt: new Date().toISOString(),
    }
  }
  const reqText = groupByLaw(sc.reqs)
    .map((g) => `${g.fw.name}:\n${g.reqs.map((r) => `- ${r.ref} ${r.title}: ${r.text}`).join('\n')}`)
    .join('\n\n')
  const out = await ctx.ai.json<GapProposal>({
    task: 'gap.scoreControl',
    prompt:
      `Assess one privacy control for ${orgName(ctx)}.\nControl: ${sc.control.title} — ${sc.control.description}\n\nRequirements it must satisfy:\n${reqText}\n\n` +
      `Current practice: ${input.currentPractice || '(none given)'}\nImplementation: ${input.implementation}\nEvidence note: ${input.evidenceNote || '(none)'}\nEvidence files: ${(input.evidenceFiles || []).map((f) => f.name).join(', ') || '(none)'}\n\n` +
      `Return JSON {designScore 0-5, operatingScore 0-5, maturity 0-5, summary (markdown, 2 sentences), gaps: string[], actions: [{text, priority: high|medium|low}], evidenceToRequest: string[], questions: string[], confidence 0-1, reason}. ` +
      `A policy proves design; dated records and logs prove operation.`,
    fallback,
  })
  // Normalise whatever came back (live mode may return slightly different shapes).
  const fb = fallback()
  return {
    designScore: clampScore(out?.designScore) ?? fb.designScore,
    operatingScore: clampScore(out?.operatingScore) ?? fb.operatingScore,
    maturity: clampScore(out?.maturity) ?? fb.maturity,
    summary: String(out?.summary || fb.summary),
    gaps: Array.isArray(out?.gaps) ? out.gaps.map(String) : fb.gaps,
    actions: Array.isArray(out?.actions)
      ? out.actions.map((x: any) => ({ text: String(x?.text || x), priority: (['high', 'medium', 'low'].includes(x?.priority) ? x.priority : 'medium') as Priority, ownerPersonId: null, status: 'open' as const }))
      : fb.actions,
    evidenceToRequest: Array.isArray(out?.evidenceToRequest) ? out.evidenceToRequest.map(String) : fb.evidenceToRequest,
    questions: Array.isArray(out?.questions) ? out.questions.map(String) : fb.questions,
    confidence: typeof out?.confidence === 'number' ? out.confidence : fb.confidence,
    reason: String(out?.reason || fb.reason),
    createdAt: new Date().toISOString(),
  }
}

// ------------------------------------------------------------------ exclusion judgement (the demo AI's reasoning)
const ALWAYS_APPLIES = ['security', 'breach']

function judgeExclusion(ctx: Ctx, fw: any, req: any, justification: string, reviewDate: string, approverName: string) {
  const t = justification.trim()
  const low = t.toLowerCase()
  const org = orgName(ctx)
  const facts = ctx.org?.data?.facts || {}
  const nAct = ctx.store.count('activity', ctx.org!.id)
  const nSys = ctx.store.count('system', ctx.org!.id)
  let verdict: 'acceptable' | 'weak' | 'reject'
  let reason: string
  const hasFacts = /\d|\b(only|no |never|not been|does not|do not|don't|doesn't|none|single|sole)\b/.test(low)
  const hasEvidence = /\b(confirmed|verified|checked|contract|register|ropa|inventory|notification|notified|certificate|certified|audit|records? show|nv-\d+)\b/.test(low)
  const hasReview = /\b(review|reassess|re-assess|revisit|monitor|track|if .{3,40} change|within \d+ days|before (any|launch))\b/.test(low)
  const score = (t.length >= 140 ? 1 : 0) + (hasFacts ? 1 : 0) + (hasEvidence ? 1 : 0) + (hasReview ? 1 : 0)
  if (fw.kind === 'law' && ALWAYS_APPLIES.includes(req.domain)) {
    verdict = 'reject'
    reason = `${fw.shortName} ${req.ref} applies to every organisation that handles personal data — security and breach duties cannot be scoped out. Assess the control instead and record any compensating measures.`
  } else if (req.domain === 'children' && typeof facts.minimumAge === 'number' && facts.minimumAge < (fw.id === 'dpdp' ? 18 : 16)) {
    verdict = 'reject'
    reason = `${org}'s minimum age is ${facts.minimumAge}, so it does process children's data (${fw.id === 'dpdp' ? 'DPDP treats everyone under 18 as a child' : 'GDPR Art. 8 sets 16, or lower where a country chooses'}). The justification contradicts the organisation's own facts.`
  } else if (score >= 3) {
    verdict = 'acceptable'
    reason = `The justification states a specific fact, ${hasEvidence ? 'says how it was checked' : 'is specific enough to verify'}${hasReview ? ' and says when it will be looked at again' : ''}. An auditor could verify it.`
  } else if (score === 2) {
    verdict = 'weak'
    reason = `The reasoning is plausible but ${!hasEvidence ? 'does not say how the fact was confirmed' : 'is thin'}${!hasReview ? ' and gives no trigger for re-assessing it' : ''}. Add the evidence and a review trigger.`
  } else {
    verdict = 'reject'
    reason = 'This reads as an opinion rather than a fact an auditor could check. Say what the organisation does not do, how that was confirmed, and when it will be re-assessed.'
  }
  const hardReject = verdict === 'reject' && (ALWAYS_APPLIES.includes(req.domain) || req.domain === 'children')
  const suggestion = hardReject
    ? `Keep ${fw.shortName} ${req.ref} in scope. Assess the controls that cover it instead, and record any compensating measures in their current practice.`
    : `${org} does not currently carry out the processing that ${fw.shortName} ${req.ref} ("${req.title}") governs. ` +
    `This was confirmed by ${approverName || 'the approver'} on ${fmtDay(ctx.now.toISOString())} against the register of processing (${nAct} activities) and the system inventory (${nSys} systems). ` +
    `We will re-assess before launching any feature that could bring this requirement into scope, and at the latest on ${fmtDay(reviewDate)}.`
  return { verdict, reason, suggestion }
}

function validateExclusion(ctx: Ctx, body: any) {
  const justification = String(body.justification || '').trim()
  if (justification.length < 80) throw new ApiError(400, `The justification needs at least 80 characters (it has ${justification.length}). Explain the fact that makes this requirement not apply.`)
  if (/\bn\s*\/\s*a\b/i.test(justification) || /^not applicable\.?$/i.test(justification)) throw new ApiError(400, "Write the reason in full sentences — 'N/A' is not accepted as a justification.")
  const approver = body.approverPersonId ? ctx.store.get(body.approverPersonId) : null
  if (!approver || approver.orgId !== ctx.org!.id) throw new ApiError(400, 'Choose the person who will approve this exclusion.')
  if (ctx.user && approver.data.userId === ctx.user.id) throw new ApiError(400, 'The approver must be someone other than the person recording the exclusion.')
  const reviewDate = String(body.reviewDate || '').slice(0, 10) || daysFromNow(365).slice(0, 10)
  return { justification, approver, reviewDate }
}

// ------------------------------------------------------------------ helpers
function getAssessment(ctx: Ctx, id: string): Rec<GapAssessment> {
  const a = ctx.store.get<GapAssessment>(id)
  if (!a || a.orgId !== ctx.org!.id || a.type !== TA) throw new ApiError(404, 'Assessment not found')
  return a
}

function getResult(ctx: Ctx, id: string): Rec<GapResult> {
  const r = ctx.store.get<GapResult>(id)
  if (!r || r.orgId !== ctx.org!.id || r.type !== TR) throw new ApiError(404, 'Result not found')
  return r
}

function emptyResult(assessmentId: string, controlId: string): GapResult {
  return {
    assessmentId,
    controlId,
    currentPractice: '',
    evidenceNote: '',
    evidenceFiles: [],
    implementation: 'not_started',
    designScore: null,
    operatingScore: null,
    maturity: null,
    gaps: [],
    actions: [],
    evidenceToRequest: [],
    questions: [],
    aiState: 'none',
    proposal: null,
  }
}

function upsertResult(ctx: Ctx, assessmentId: string, controlId: string, patch: Partial<GapResult>): Rec<GapResult> {
  const cur = ctx.store.find<GapResult>(TR, ctx.org!.id, { assessmentId, controlId })
  if (cur) return ctx.store.update<GapResult>(cur.id, patch)
  return ctx.store.create<GapResult>(TR, ctx.org!.id, { ...emptyResult(assessmentId, controlId), ...patch })
}

function pickInput(body: any): Partial<GapResult> {
  const p: Partial<GapResult> = {}
  if (body.currentPractice !== undefined) p.currentPractice = String(body.currentPractice || '')
  if (body.evidenceNote !== undefined) p.evidenceNote = String(body.evidenceNote || '')
  if (body.implementation !== undefined && ['not_started', 'partial', 'implemented', 'not_applicable'].includes(body.implementation)) p.implementation = body.implementation
  return p
}

function latestAssessment(ctx: Ctx): Rec<GapAssessment> | null {
  const list = ctx.store.list<GapAssessment>(TA, ctx.org!.id)
  return list.find((a) => a.data.status !== 'complete') || list[0] || null
}

function viewFor(ctx: Ctx, a: Rec<GapAssessment>) {
  const results = ctx.store.list<GapResult>(TR, ctx.org!.id, { assessmentId: a.id })
  const exclusions = ctx.store.list<GapExclusion>(TE, ctx.org!.id, { assessmentId: a.id })
  return buildView(ctx.catalog as any, a.data, results, exclusions, ctx.now)
}

function audit(ctx: Ctx, rec: Rec, summary: string, at?: string) {
  ctx.store.create('audit', ctx.org!.id, { action: 'update', recType: rec.type, recId: rec.id, actor: ctx.actor, summary }, { at, silent: true })
}

// ------------------------------------------------------------------ module
export default defineServerModule({
  id: 'gap',
  actions: {
    createAssessment(ctx, body) {
      const fws: string[] = (Array.isArray(body.frameworks) ? body.frameworks : []).filter((f: string) => ctx.catalog.frameworks.some((x: any) => x.id === f))
      if (!fws.length) throw new ApiError(400, 'Choose at least one law or standard to assess against.')
      const name = String(body.name || '').trim() || `Gap assessment ${ctx.now.getFullYear()}`
      return ctx.store.create<GapAssessment>(TA, ctx.org!.id, {
        name,
        frameworks: fws,
        status: 'in_progress',
        catalogVersion: ctx.catalog.version,
        ownerName: ctx.actor,
        targetMaturity: clampScore(body.targetMaturity) ?? 3,
        startedAt: ctx.now.toISOString(),
        completedAt: null,
        description: String(body.description || ''),
      })
    },
    updateAssessment(ctx, body) {
      const a = getAssessment(ctx, body.id)
      const patch: Partial<GapAssessment> = {}
      if (body.name !== undefined) patch.name = String(body.name)
      if (Array.isArray(body.frameworks) && body.frameworks.length) patch.frameworks = body.frameworks
      if (body.targetMaturity !== undefined) patch.targetMaturity = clampScore(body.targetMaturity) ?? 3
      if (body.status === 'complete' || body.status === 'in_progress') {
        patch.status = body.status
        patch.completedAt = body.status === 'complete' ? ctx.now.toISOString() : null
      }
      return ctx.store.update<GapAssessment>(a.id, patch)
    },
    saveControl(ctx, body) {
      const a = getAssessment(ctx, body.assessmentId)
      scopedFor(ctx, a, body.controlId)
      return upsertResult(ctx, a.id, body.controlId, pickInput(body))
    },
    async assessControl(ctx, body) {
      const a = getAssessment(ctx, body.assessmentId)
      const sc = scopedFor(ctx, a, body.controlId)
      const saved = upsertResult(ctx, a.id, body.controlId, pickInput(body))
      if (saved.data.implementation === 'not_applicable') {
        return ctx.store.update<GapResult>(saved.id, { maturity: null, designScore: null, operatingScore: null, aiState: 'none', proposal: null, assessedBy: ctx.actor, assessedAt: ctx.now.toISOString() })
      }
      const proposal = await aiScore(ctx, a, sc, saved.data)
      return ctx.store.update<GapResult>(saved.id, { proposal, aiState: 'proposed', origin: 'ai' })
    },
    acceptProposal(ctx, body) {
      const r = getResult(ctx, body.resultId)
      const p = r.data.proposal
      if (!p) throw new ApiError(400, 'There is no AI result to accept.')
      return ctx.store.update<GapResult>(r.id, {
        designScore: p.designScore,
        operatingScore: p.operatingScore,
        maturity: p.maturity,
        aiScores: { designScore: p.designScore, operatingScore: p.operatingScore, maturity: p.maturity },
        summary: p.summary,
        gaps: p.gaps,
        actions: p.actions,
        evidenceToRequest: p.evidenceToRequest,
        questions: p.questions,
        proposal: null,
        aiState: 'accepted',
        overridden: false,
        assessedBy: ctx.actor,
        assessedAt: ctx.now.toISOString(),
      })
    },
    dismissProposal(ctx, body) {
      const r = getResult(ctx, body.resultId)
      return ctx.store.update<GapResult>(r.id, { proposal: null, aiState: r.data.maturity == null ? 'none' : r.data.overridden ? 'overridden' : 'accepted' })
    },
    overrideScores(ctx, body) {
      const r = getResult(ctx, body.resultId)
      const design = clampScore(body.designScore)
      const operating = clampScore(body.operatingScore)
      if (design === null || operating === null) throw new ApiError(400, 'Give both a design score and an operating score (0–5).')
      const maturity = clampScore(body.maturity) ?? Math.round((design + operating) / 2)
      const notes = String(body.consultantNotes ?? r.data.consultantNotes ?? '')
      const updated = ctx.store.update<GapResult>(r.id, {
        designScore: design,
        operatingScore: operating,
        maturity,
        consultantNotes: notes,
        overridden: true,
        aiState: 'overridden',
        assessedBy: ctx.actor,
        assessedAt: ctx.now.toISOString(),
        gaps: r.data.gaps?.length ? r.data.gaps : [],
        summary: r.data.summary || `Scored by ${ctx.actor}: design ${design}/5, operating ${operating}/5, maturity ${maturity}.`,
      })
      return updated
    },
    attachEvidence(ctx, body) {
      const a = getAssessment(ctx, body.assessmentId)
      scopedFor(ctx, a, body.controlId)
      const name = String(body.name || '').trim()
      if (!name) throw new ApiError(400, 'Give the file a name.')
      const cur = ctx.store.find<GapResult>(TR, ctx.org!.id, { assessmentId: a.id, controlId: body.controlId })
      const files = [...(cur?.data.evidenceFiles || [])]
      if (!files.some((f) => f.name === name)) files.push({ name, addedAt: ctx.now.toISOString(), addedBy: ctx.actor })
      return upsertResult(ctx, a.id, body.controlId, { evidenceFiles: files })
    },
    removeEvidence(ctx, body) {
      const r = getResult(ctx, body.resultId)
      return ctx.store.update<GapResult>(r.id, { evidenceFiles: (r.data.evidenceFiles || []).filter((f) => f.name !== body.name) })
    },
    updateAction(ctx, body) {
      const r = getResult(ctx, body.resultId)
      const actions = [...(r.data.actions || [])]
      const i = Number(body.index)
      if (!actions[i]) throw new ApiError(404, 'Action not found')
      const a = { ...actions[i] }
      if (body.ownerPersonId !== undefined) a.ownerPersonId = body.ownerPersonId || null
      if (body.status === 'open' || body.status === 'done') a.status = body.status
      if (body.priority && ['high', 'medium', 'low'].includes(body.priority)) a.priority = body.priority
      if (body.dueAt !== undefined) a.dueAt = body.dueAt || null
      actions[i] = a
      return ctx.store.update<GapResult>(r.id, { actions })
    },
    actionToTask(ctx, body) {
      const r = getResult(ctx, body.resultId)
      const actions = [...(r.data.actions || [])]
      const i = Number(body.index)
      const a = actions[i]
      if (!a) throw new ApiError(404, 'Action not found')
      if (a.taskId) return { result: r, taskId: a.taskId }
      const control = ctx.catalog.controls.find((c: any) => c.id === r.data.controlId)
      const owner = a.ownerPersonId ? ctx.store.get(a.ownerPersonId) : null
      const task = ctx.task({
        title: a.text.length > 90 ? a.text.slice(0, 88) + '…' : a.text,
        detail: `From the gap assessment, control "${control?.title || r.data.controlId}".\n\n${a.text}`,
        module: 'gap',
        refType: TR,
        refId: r.id,
        assigneePersonId: a.ownerPersonId || undefined,
        assigneeUserId: owner?.data?.userId || undefined,
        dueAt: a.dueAt || daysFromNow(a.priority === 'high' ? 21 : a.priority === 'medium' ? 45 : 90),
        priority: a.priority === 'high' ? 'high' : 'normal',
      })
      actions[i] = { ...a, taskId: task.id, dueAt: task.data.dueAt }
      return { result: ctx.store.update<GapResult>(r.id, { actions }), taskId: task.id }
    },
    checkExclusion(ctx, body) {
      const a = getAssessment(ctx, body.assessmentId)
      const hit = requirementIndex(ctx.catalog as any).get(body.requirementId)
      if (!hit || !a.data.frameworks.includes(hit.fw.id)) throw new ApiError(404, 'Requirement not found in this assessment')
      const justification = String(body.justification || '')
      const approver = body.approverPersonId ? ctx.store.get(body.approverPersonId) : null
      const reviewDate = String(body.reviewDate || '').slice(0, 10) || daysFromNow(365).slice(0, 10)
      return ctx.ai.json({
        task: 'gap.checkExclusion',
        prompt: `Judge this "not applicable" justification for ${hit.fw.name} ${hit.req.ref} (${hit.req.title}: ${hit.req.text}) at ${orgName(ctx)} (${ctx.org?.data?.description || ''}).\nJustification: ${justification}\nReturn JSON {verdict: acceptable|weak|reject, reason, suggestion}.`,
        fallback: () => judgeExclusion(ctx, hit.fw, hit.req, justification, reviewDate, approver?.data?.name || ''),
      })
    },
    async proposeExclusion(ctx, body) {
      const a = getAssessment(ctx, body.assessmentId)
      const hit = requirementIndex(ctx.catalog as any).get(body.requirementId)
      if (!hit || !a.data.frameworks.includes(hit.fw.id)) throw new ApiError(404, 'Requirement not found in this assessment')
      const { justification, approver, reviewDate } = validateExclusion(ctx, body)
      const open = ctx.store.find<GapExclusion>(TE, ctx.org!.id, (d) => d.assessmentId === a.id && d.requirementId === hit.req.id && d.status !== 'rejected')
      if (open) throw new ApiError(409, 'This requirement already has an exclusion. Withdraw it first to record a new one.')
      const j = await ctx.ai.json<{ verdict: 'acceptable' | 'weak' | 'reject'; reason: string; suggestion: string }>({
        task: 'gap.checkExclusion',
        prompt: `Judge this "not applicable" justification for ${hit.fw.name} ${hit.req.ref} (${hit.req.title}: ${hit.req.text}) at ${orgName(ctx)}.\nJustification: ${justification}\nReturn JSON {verdict: acceptable|weak|reject, reason, suggestion}.`,
        fallback: () => judgeExclusion(ctx, hit.fw, hit.req, justification, reviewDate, approver.data.name),
      })
      const rec = ctx.store.create<GapExclusion>(TE, ctx.org!.id, {
        assessmentId: a.id,
        requirementId: hit.req.id,
        frameworkId: hit.fw.id,
        justification,
        approverPersonId: approver.id,
        approverName: approver.data.name,
        recordedBy: ctx.actor,
        reviewDate,
        aiVerdict: ['acceptable', 'weak', 'reject'].includes(j?.verdict) ? j.verdict : 'weak',
        aiReason: String(j?.reason || ''),
        aiSuggestion: String(j?.suggestion || ''),
        status: 'pending',
        decidedAt: null,
        decidedBy: null,
        origin: 'human',
      })
      if (approver.data.email) {
        ctx.mail(
          approver.data.email,
          `${orgName(ctx)}: please approve an exclusion (${hit.fw.shortName} ${hit.req.ref})`,
          `Hi ${String(approver.data.name).replace(/^(Dr|Mr|Mrs|Ms|Prof)\.?\s+/i, '').split(' ')[0]},\n\n${ctx.actor} has marked **${hit.fw.shortName} ${hit.req.ref} — ${hit.req.title}** as not applicable and named you as the approver.\n\n> ${justification}\n\nThe AI check rated the justification **${rec.data.aiVerdict}**. Please review it in the gap assessment.\n\nThank you,\nThe ${orgName(ctx)} privacy team`,
          { kind: 'gap:exclusion' },
        )
      }
      return rec
    },
    decideExclusion(ctx, body) {
      const e = ctx.store.get<GapExclusion>(body.id)
      if (!e || e.orgId !== ctx.org!.id || e.type !== TE) throw new ApiError(404, 'Exclusion not found')
      if (!['approved', 'rejected'].includes(body.decision)) throw new ApiError(400, 'Decision must be approved or rejected')
      if (e.data.recordedBy === ctx.actor) throw new ApiError(403, `You recorded this exclusion, so someone else must decide on it — ${e.data.approverName} is the named approver.`)
      return ctx.store.update<GapExclusion>(e.id, { status: body.decision, decidedAt: ctx.now.toISOString(), decidedBy: ctx.actor, decisionNote: String(body.note || '') })
    },
    remindApprover(ctx, body) {
      const e = ctx.store.get<GapExclusion>(body.id)
      if (!e || e.orgId !== ctx.org!.id || e.type !== TE) throw new ApiError(404, 'Exclusion not found')
      const approver = ctx.store.get<any>(e.data.approverPersonId)
      if (!approver?.data?.email) throw new ApiError(400, 'The approver has no email address.')
      const hit = requirementIndex(ctx.catalog as any).get(e.data.requirementId)
      ctx.mail(
        approver.data.email,
        `Reminder: an exclusion is waiting for your approval (${hit ? `${hit.fw.shortName} ${hit.req.ref}` : e.data.requirementId})`,
        `Hi ${String(approver.data.name).replace(/^(Dr|Mr|Mrs|Ms|Prof)\.?\s+/i, '').split(' ')[0]},\n\n${ctx.actor} is waiting for your decision on marking **${hit ? `${hit.fw.shortName} ${hit.req.ref} — ${hit.req.title}` : e.data.requirementId}** as not applicable.\n\n> ${e.data.justification}\n\nThe AI check rated it **${e.data.aiVerdict}**. Please approve or reject it in the gap assessment.\n\nThank you,\nThe ${orgName(ctx)} privacy team`,
        { kind: 'gap:exclusion' },
      )
      return { ok: true, to: approver.data.email }
    },
    withdrawExclusion(ctx, body) {
      const e = ctx.store.get<GapExclusion>(body.id)
      if (!e || e.orgId !== ctx.org!.id || e.type !== TE) throw new ApiError(404, 'Exclusion not found')
      ctx.store.remove(e.id)
      return { ok: true }
    },
    takeSnapshot(ctx, body) {
      const a = getAssessment(ctx, body.assessmentId)
      const v = viewFor(ctx, a)
      const byFramework: Record<string, number> = {}
      for (const f of v.perFramework) byFramework[f.fw.id] = f.avgMaturity ?? 0
      return ctx.store.create<GapSnapshot>(TS, ctx.org!.id, {
        assessmentId: a.id,
        takenAt: ctx.now.toISOString(),
        avgMaturity: v.totals.avgMaturity ?? 0,
        assessed: v.totals.assessed,
        total: v.totals.controls,
        implemented: v.totals.implemented,
        byFramework,
        takenBy: ctx.actor,
      })
    },
  },

  gates(ctx) {
    const a = latestAssessment(ctx)
    const href = a ? `/o/${ctx.org!.id}/gap/${a.id}` : `/o/${ctx.org!.id}/gap`
    if (!a) return [{ phase: 2, label: 'Gap assessment complete', ok: false, detail: 'No gap assessment started yet', href }]
    const v = viewFor(ctx, a)
    const live = v.totals.controls - v.totals.notApplicable
    return [
      { phase: 2, label: 'Gap assessment complete', ok: v.totals.assessed >= live && live > 0, detail: `${v.totals.assessed} of ${live} controls assessed`, href },
      { phase: 2, label: 'Exclusions approved', ok: v.totals.pendingExclusions === 0, detail: v.totals.pendingExclusions ? `${v.totals.pendingExclusions} exclusion${v.totals.pendingExclusions === 1 ? '' : 's'} waiting for approval` : `${v.totals.approvedExclusions} approved`, href: `${href}?tab=exclusions` },
    ]
  },

  workItems(ctx) {
    const items: any[] = []
    for (const a of ctx.store.list<GapAssessment>(TA, ctx.org!.id, (d) => d.status !== 'complete')) {
      const v = viewFor(ctx, a)
      const href = `/o/${ctx.org!.id}/gap/${a.id}`
      const left = v.totals.controls - v.totals.notApplicable - v.totals.assessed
      if (left > 0) items.push({ title: `${left} controls not assessed yet in "${a.data.name}"`, severity: left > 30 ? 'medium' : 'low', href, module: 'gap' })
      if (v.totals.highActionsNoOwner) items.push({ title: `${v.totals.highActionsNoOwner} high-priority gap actions have no owner`, severity: 'high', href: `${href}?tab=actions`, module: 'gap' })
      if (v.totals.proposals) items.push({ title: `${v.totals.proposals} AI control scores waiting for review`, severity: 'low', href: `${href}?status=proposed`, module: 'gap' })
      if (v.totals.pendingExclusions) items.push({ title: `${v.totals.pendingExclusions} exclusions waiting for approval`, severity: 'medium', href: `${href}?tab=exclusions`, module: 'gap' })
    }
    return items
  },

  metrics(ctx) {
    const a = latestAssessment(ctx)
    if (!a) return []
    const v = viewFor(ctx, a)
    const out: any[] = []
    for (const f of v.perFramework) {
      if (!['gdpr', 'dpdp', 'uk_gdpr'].includes(f.fw.id)) continue
      if (f.avgMaturity !== null) out.push({ key: `gap.maturity.${f.fw.id}`, label: `${f.fw.shortName} maturity`, value: f.avgMaturity, unit: '/5', good: 'up' })
    }
    out.push({ key: 'gap.implemented', label: 'Controls in place', value: v.totals.pctImplemented, unit: '%', good: 'up' })
    out.push({ key: 'gap.assessed', label: 'Controls assessed', value: v.totals.pctAssessed, unit: '%', good: 'up' })
    out.push({ key: 'gap.highActions', label: 'High-priority gap actions', value: v.totals.highActions, good: 'down' })
    return out
  },

  seed(ctx) {
    if (ctx.org!.id === 'org_nirvaya') seedNirvaya(ctx)
    else if (ctx.org!.id === 'org_kaveri') seedKaveri(ctx)
  },
})

// ------------------------------------------------------------------ seed
type SeedRow = [Impl, number, number, string, string, string[], ('accepted' | 'overridden' | 'proposed')?, string?]

// controlId → [implementation, design, operating, current practice, evidence note, evidence files, state, consultant note]
const NV_RESULTS: Record<string, SeedRow> = {
  'ctl.governance.privacy_policy': ['implemented', 3, 2, 'A data protection policy (v1.2) was written by Ananya in January 2026 and is on the intranet. It covers GDPR and DPDP principles. The leadership team saw it in February but did not formally approve it.', 'Policy PDF on the intranet; no approval minutes.', ['data-protection-policy-v1.2.pdf']],
  'ctl.governance.roles': ['implemented', 3, 3, 'Ananya Iyer is DPO and grievance officer; Vivek Joshi owns security; each department head owns their register entries. A RACI was agreed in the August steering meeting.', 'RACI sheet and steering minutes from 14 Aug 2026.', ['privacy-raci-2026.xlsx', 'steering-minutes-2026-08-14.pdf']],
  'ctl.governance.dpo': ['implemented', 4, 3, 'Ananya Iyer was appointed DPO in March 2025 and reports to the CEO. Her contact details are published. She is also the DPDP grievance officer. Independence and conflicts are documented in her appointment letter.', 'Appointment letter and the published contact page.', ['dpo-appointment-letter.pdf']],
  'ctl.governance.contact_published': ['implemented', 3, 3, 'dpo@nirvaya.demo and grievance@nirvaya.demo are on the website footer, in the app settings screen and in the privacy notice.', 'Screenshots of the website footer and app settings.', ['contact-screenshots-2026-09.png']],
  'ctl.governance.representatives': ['partial', 2, 1, 'EuroRep Privacy GmbH (Jonas Weber, Berlin) sent the best proposal on 2 October and is already listed as the EU contact, but the written Art. 27 mandate is not signed yet. The steering committee asked Ananya to sign it before the end of the year.', 'EuroRep proposal; no signed mandate yet.', ['eurorep-proposal-2026-10.pdf']],
  'ctl.governance.applicability': ['implemented', 3, 2, 'Applicability was assessed during onboarding with Secomp in August 2026: GDPR (EU users), DPDP, CERT-In directions and ISO 27001. Not yet documented which entity is controller for the Insights study.', 'Applicability matrix from the onboarding questionnaire.', []],
  'ctl.governance.steering': ['partial', 2, 1, 'A privacy steering group (CEO, CTO, DPO, Head of Product) was set up in August 2026. It has met once. There is no fixed schedule or management review yet.', 'Minutes of the first meeting only.', ['steering-minutes-2026-08-14.pdf']],
  'ctl.records.ropa': ['partial', 3, 2, 'The register of processing is kept in Secomp: 7 activities, NV-01 to NV-07. NV-01 is signed; the others are in progress. HR and finance processing is not yet recorded.', 'Register export from Secomp.', ['ropa-export-2026-10.csv'], 'overridden', 'AI gave 3/3. Lowered operating to 2: only one of seven records is signed and HR payroll is missing entirely. — Anil'],
  'ctl.records.inventory': ['implemented', 3, 3, 'System inventory of 12 systems with owners and hosting countries, built from the ISO 27001 asset register and the discovery scan in October 2026.', 'Asset register and discovery scan report.', ['iso-asset-register-2026.xlsx', 'discovery-scan-2026-10-07.json']],
  'ctl.records.data_flows': ['partial', 2, 1, 'Flows are mapped for NV-01 and NV-02 only (Frankfurt → Pune, EU → US analytics, India → US crash logs). Other activities are not mapped yet.', 'Flow maps in Secomp for two activities.', []],
  'ctl.lawful_basis.assessment': ['partial', 3, 2, 'Each register entry records a GDPR and a DPDP basis. Cycle tracking relies on explicit consent (GDPR Art. 9(2)(a)) and DPDP consent. The reasoning is not written down for analytics or the newsletter.', 'Register entries show the basis; no reasoning documents.', []],
  'ctl.lawful_basis.lia': ['not_started', 1, 0, 'No legitimate-interests assessments exist. Crash reporting and fraud checks probably rely on legitimate interests but this has not been written down.', '', []],
  'ctl.lawful_basis.special_category': ['implemented', 2, 2, 'Health and reproductive data is processed only with explicit consent captured at sign-up. The consent screen names health data. No condition is documented for the employer programme dashboards.', 'Consent screen screenshot.', ['signup-consent-screen.png']],
  'ctl.lawful_basis.purpose_limitation': ['partial', 2, 1, 'Product reviews new uses of data informally in sprint planning. In 2025 cycle data was used to test an ad feature, which was stopped by the DPO. No written check exists.', 'Slack thread about the stopped ad test.', []],
  'ctl.transparency.privacy_notice': ['implemented', 3, 3, 'A layered privacy notice is published on the website and inside the app, last updated July 2026. It lists purposes and vendors but not the US transfers for crash logs.', 'Published notice v4 and the change log.', ['privacy-notice-v4-2026-07.pdf', 'notice-change-log.xlsx']],
  'ctl.transparency.notice_languages': ['not_started', 1, 1, 'The notice is only in English. About 30% of Indian users use the app in Hindi or Marathi.', 'App language statistics from analytics.', ['app-language-stats-2026-q3.png']],
  'ctl.consent.capture': ['partial', 2, 2, 'Consent is asked at sign-up with separate toggles for health data, analytics and marketing. The app stores the toggle state but not the wording or version shown.', 'Database schema for the consent table.', ['consent-table-schema.png']],
  'ctl.consent.cookies': ['implemented', 3, 3, 'The website has a cookie banner with reject-all on the first layer for EU visitors. Indian visitors see the same banner.', 'Banner screenshots and cookie scan.', ['cookie-banner-eu.png', 'cookie-scan-2026-09.csv'], 'overridden', 'Lowered to 2/2: the EU banner pre-ticks the analytics box on the second layer. Fix before the EDPB transparency sweep. — Anil'],
  'ctl.consent.marketing': ['implemented', 3, 3, 'The India newsletter (NV-05) is opt-in only, with an unsubscribe link in every email handled by Postwave. Suppression list synced daily.', 'Postwave unsubscribe logs for September.', ['postwave-unsubscribes-2026-09.csv']],
  'ctl.children.age_assurance': ['not_started', 1, 0, 'Users self-declare their birth year at sign-up; the minimum age is 13. There is no age check and no parental consent for under-18s.', '', []],
  'ctl.children.no_tracking': ['not_started', 1, 1, 'Analytics and crash SDKs run the same way for every user, including those who declared they are 13–17.', 'Analytics configuration export.', ['amplio-config-export.json']],
  'ctl.rights.intake': ['partial', 3, 2, 'Requests come to dpo@nirvaya.demo and through the in-app "Download my data" button. Support logs them in a spreadsheet with the received date.', 'Request spreadsheet for 2026.', ['dsr-log-2026.xlsx']],
  'ctl.rights.access': ['implemented', 2, 2, 'The in-app export gives cycle logs as CSV within minutes. Data held by vendors (support tickets, analytics) is not included.', 'Sample export file.', ['sample-export-redacted.csv']],
  'ctl.rights.correction_erasure': ['partial', 2, 1, 'Users can delete their account in the app; the backend deletes cycle data within 30 days. Analytics and support data are not deleted; backups keep data for 35 days.', 'Deletion job description; no deletion logs.', []],
  'ctl.rights.grievance': ['partial', 2, 1, 'Ananya is named grievance officer. Complaints arrive by email; there is no tracker or response timeline yet.', '', []],
  'ctl.security.programme': ['implemented', 4, 4, 'ISO 27001 certified since March 2025 (certificate valid to 2028). The ISMS covers the app, cloud and offices. Surveillance audit in March 2026 had two minor findings, both closed.', 'ISO certificate and surveillance audit report.', ['iso27001-certificate.pdf', 'surveillance-audit-2026-03.pdf']],
  'ctl.security.access_control': ['implemented', 4, 3, 'Google Cloud IAM with role-based groups; production access via break-glass with approval. Quarterly access reviews are run by Vivek and recorded in Jira.', 'Access review tickets for Q2 and Q3.', ['access-review-q2.pdf', 'access-review-q3.pdf'], 'overridden', 'Changed design 4→3: BigQuery admin access has not been reviewed since July and 9 people hold it. — Anil'],
  'ctl.security.mfa': ['implemented', 4, 4, 'MFA is enforced for Google Workspace, Google Cloud and HelpHub with security keys for admins. Enforcement is monitored automatically every day.', 'Admin console report showing 100% MFA enrolment.', ['mfa-enrolment-report-2026-10.png']],
  'ctl.security.encryption': ['implemented', 4, 3, 'All data encrypted at rest (Google-managed keys in India, customer-managed keys in the EU cluster) and in transit (TLS 1.2+). Cycle notes are encrypted at field level. Key rotation is not logged.', 'Cloud KMS configuration export.', ['kms-config.json']],
  'ctl.security.logging': ['implemented', 3, 2, 'Cloud audit logs are kept for 400 days in India. Application logs are kept 30 days. CERT-In requires 180 days of ICT logs in India — app logs fall short.', 'Log retention settings.', ['log-retention-settings.png']],
  'ctl.security.backup': ['implemented', 4, 3, 'Daily backups with 35-day retention, stored in the same region. A restore test was done in January 2026 and documented.', 'Restore test report January 2026.', ['restore-test-2026-01.pdf']],
  'ctl.security.vulnerability': ['implemented', 3, 3, 'Dependency scanning on every pull request; external penetration test by CyberShield in May 2026; critical findings fixed within 14 days.', 'Pen test report and remediation tracker.', ['pentest-2026-05.pdf', 'pentest-remediation.xlsx']],
  'ctl.security.secure_development': ['implemented', 3, 2, 'Code review is required for every change. The app agency Pixelcraft follows the same process. Test environments sometimes use copies of production data.', 'Pull request settings; staging data note.', []],
  'ctl.breach.response_plan': ['implemented', 3, 2, 'An ISO 27001 incident procedure exists with an on-call rota. It does not mention the GDPR 72-hour deadline, DPDP Board intimation or CERT-In 6-hour reporting.', 'Incident procedure v2.', ['incident-procedure-v2.pdf']],
  'ctl.breach.regulator_notice': ['partial', 2, 1, 'Ananya knows the deadlines, but there is no template or decision log for notifying the German authority, the Data Protection Board or CERT-In.', '', []],
  'ctl.breach.register': ['implemented', 3, 2, 'Security incidents are logged in Jira with severity. Privacy impact is not recorded for each incident.', 'Jira incident log export.', ['incident-log-2026.csv']],
  'ctl.vendors.inventory': ['implemented', 3, 2, '8 vendors listed with services and countries. Tiering was introduced in October 2026 for tier-1 vendors only.', 'Vendor list in Secomp.', []],
  'ctl.vendors.due_diligence': ['partial', 2, 1, 'Security questionnaires are sent to new vendors, but answers are not scored and the analytics vendor Amplio was onboarded before the process existed.', 'Questionnaire answers for HelpHub.', ['helphub-questionnaire.pdf']],
  'ctl.vendors.dpa': ['partial', 3, 2, 'DPAs are signed with Google Cloud, HelpHub, Keka and Postwave. Amplio is in review; CrashLens has only been requested.', 'Signed DPAs.', ['dpa-google-cloud.pdf', 'dpa-helphub.pdf', 'dpa-keka.pdf']],
  'ctl.transfers.register': ['partial', 2, 2, 'Transfers are recorded as flows in Secomp for NV-01 and NV-02. The support desk transfer to Ireland and back is not mapped.', 'Flow register export.', ['flows-export-2026-10.csv']],
  'ctl.transfers.mechanisms': ['partial', 2, 1, 'SCCs are in place with Google Cloud (EU data in Frankfurt, support access from Pune). The Amplio SCCs are part of the unsigned DPA.', 'Google Cloud SCC annex.', ['gcp-scc-annex.pdf']],
  'ctl.retention.schedule': ['not_started', 1, 0, 'There is no retention schedule. Cycle data is kept as long as the account exists; support tickets are kept indefinitely.', '', []],
  'ctl.retention.deletion': ['partial', 1, 1, 'Account deletion removes cycle data within 30 days. Nothing deletes inactive accounts or old support tickets.', 'Deletion job runbook.', ['deletion-job-runbook.md']],
  'ctl.dpia.screening': ['implemented', 3, 2, 'A DPIA screening question was added to the product launch checklist in September 2026. Used for two launches so far.', 'Launch checklist template.', ['launch-checklist-v3.pdf']],
  'ctl.dpia.assessment': ['partial', 2, 2, 'DPIAs exist for cycle tracking (NV-01) and Insights (NV-03, draft). Analytics (NV-02) needs one after the auditor finding.', 'NV-01 DPIA approved July 2026.', ['dpia-nv01-cycle-tracking.pdf']],
  'ctl.dpia.risk_register': ['implemented', 3, 2, 'Privacy risks are recorded in Secomp (7 risks, 5×5 scoring) and linked to activities. Owners are named for 5 of 7.', 'Risk register export.', []],
  'ctl.training.awareness': ['implemented', 3, 2, 'All staff complete a privacy and security module at induction. A yearly refresher was planned for 2026 but has not run yet.', 'Induction completion report.', ['induction-completion-2026.csv']],
  'ctl.training.confidentiality': ['implemented', 4, 4, 'Every employee and contractor signs a confidentiality clause in their contract; Pixelcraft staff sign an NDA. HR checks this at onboarding and records it in Keka.', 'Keka onboarding checklist export.', ['keka-onboarding-checklist.csv']],
  'ctl.monitoring.internal_audit': ['partial', 2, 1, 'Imran Qureshi was hired as internal auditor in 2026 and has raised one finding (NV-02 health events in analytics). No audit plan is written yet.', 'Finding on NV-02.', []],
  'ctl.monitoring.metrics': ['not_started', 1, 1, 'Privacy is reported to the board informally by the CEO. No metrics are tracked.', '', []],
  // AI results waiting for review (proposals)
  'ctl.consent.withdrawal': ['partial', 0, 0, 'Users can switch off analytics and marketing toggles in settings. Withdrawing health-data consent means deleting the account. Changes take effect immediately in the app but Amplio keeps old events.', 'Settings screen screenshot.', ['settings-privacy-toggles.png'], 'proposed'],
  'ctl.transfers.tia': ['partial', 0, 0, 'A transfer impact assessment for EU → US analytics (Amplio) was drafted by Rhea in September; the conclusion is not written. No TIA exists for crash logs.', 'Draft TIA in Secomp.', [], 'proposed'],
  'ctl.breach.individual_notice': ['not_started', 0, 0, 'No template for telling users about a breach. The plan is to use in-app messages and email through Postwave.', '', [], 'proposed'],
}

const NV_SAVED_ONLY: Record<string, [Impl, string]> = {
  'ctl.governance.data_quality': ['partial', 'Users can edit their own cycle logs. Employer dashboards use aggregated data refreshed nightly; there is no accuracy check on the Insights model inputs.'],
  'ctl.rights.nomination': ['not_started', 'DPDP lets a user nominate someone to act for them after death or incapacity. Nothing is built for this yet.'],
}

function seedResults(ctx: Ctx, a: Rec<GapAssessment>, rows: Record<string, SeedRow>, owners: Record<string, string>, assessors: string[], startAgo: number) {
  const scoped = controlsInScope(ctx.catalog as any, a.data.frameworks)
  let n = 0
  for (const [controlId, row] of Object.entries(rows)) {
    const sc = scoped.find((s) => s.control.id === controlId)
    if (!sc) continue
    const [impl, d, o, practice, evidenceNote, files, state = 'accepted', note] = row
    const at = daysAgo(Math.max(1, startAgo - Math.round((n * startAgo) / Object.keys(rows).length)))
    const who = assessors[n % assessors.length]
    const evidenceFiles = files.map((name) => ({ name, addedAt: at, addedBy: who }))
    const input: ScoreInput = { currentPractice: practice, evidenceNote, evidenceFiles, implementation: impl }
    n++
    if (state === 'proposed') {
      const s = scoreFromText(input)
      const f = buildFindings(ctx, sc, s.design, s.operating, input)
      ctx.store.create<GapResult>(TR, ctx.org!.id, {
        ...emptyResult(a.id, controlId),
        currentPractice: practice,
        evidenceNote,
        evidenceFiles,
        implementation: impl,
        aiState: 'proposed',
        origin: 'ai',
        proposal: { designScore: s.design, operatingScore: s.operating, maturity: f.maturity, summary: f.summary, gaps: f.gaps, actions: f.actions, evidenceToRequest: f.evidenceToRequest, questions: f.questions, confidence: Math.round(s.confidence * 100) / 100, reason: `Read against ${sc.reqs.length} requirement${sc.reqs.length === 1 ? '' : 's'} (${citeByLaw(sc.reqs, 2)}), the practice description and ${evidenceFiles.length ? `${evidenceFiles.length} evidence file${evidenceFiles.length === 1 ? '' : 's'}` : 'no evidence files yet'}.`, createdAt: at },
      }, { at })
      continue
    }
    let design = d
    let operating = o
    let aiScores = { designScore: d, operatingScore: o, maturity: Math.round((d + o) / 2) }
    if (state === 'overridden') {
      // the consultant changed the AI's scores: d/o are the AI's, the note says what changed
      if (controlId === 'ctl.records.ropa') { aiScores = { designScore: 3, operatingScore: 3, maturity: 3 }; design = 3; operating = 2 }
      if (controlId === 'ctl.consent.cookies') { design = 2; operating = 2 }
      if (controlId === 'ctl.security.access_control') { design = 3; operating = 3 }
    }
    const f = buildFindings(ctx, sc, design, operating, input)
    const maturity = Math.round((design + operating) / 2)
    const owner = owners[sc.control.domain]
    const actions = f.actions.map((x, i) => ({ ...x, ownerPersonId: owner && (i > 0 || n % 3 !== 0) ? owner : null, dueAt: x.priority === 'high' ? daysFromNow(14 + (n % 20)) : x.priority === 'medium' ? daysFromNow(45 + (n % 30)) : null }))
    ctx.store.create<GapResult>(TR, ctx.org!.id, {
      assessmentId: a.id,
      controlId,
      currentPractice: practice,
      evidenceNote,
      evidenceFiles,
      implementation: impl,
      designScore: design,
      operatingScore: operating,
      maturity,
      aiScores,
      summary: f.summary,
      gaps: f.gaps,
      actions,
      evidenceToRequest: f.evidenceToRequest,
      questions: f.questions,
      aiState: state === 'overridden' ? 'overridden' : 'accepted',
      overridden: state === 'overridden',
      consultantNotes: note || '',
      proposal: null,
      assessedBy: state === 'overridden' ? 'Anil Kumar' : who,
      assessedAt: at,
      origin: 'ai',
    }, { at })
  }
}

function seedNirvaya(ctx: Ctx) {
  const O = ctx.org!.id
  const a = ctx.store.create<GapAssessment>(TA, O, {
    name: 'Privacy gap assessment 2026',
    frameworks: ['gdpr', 'dpdp', 'iso27001'],
    status: 'in_progress',
    catalogVersion: ctx.catalog.version,
    ownerName: 'Anil Kumar',
    targetMaturity: 3,
    startedAt: daysAgo(42),
    completedAt: null,
    description: 'One combined checklist for GDPR, the DPDP Act and Rules, and ISO 27001, run with Secomp Advisory ahead of the DPDP deadline in May 2027.',
  }, { id: 'gap_nv_2026', at: daysAgo(42) })
  seedResults(ctx, a, NV_RESULTS, DOMAIN_OWNER_NV, ['Rhea Dsouza', 'Anil Kumar', 'Ananya Iyer'], 38)
  for (const [controlId, [impl, practice]] of Object.entries(NV_SAVED_ONLY)) {
    ctx.store.create<GapResult>(TR, O, { ...emptyResult(a.id, controlId), currentPractice: practice, implementation: impl, origin: 'human' }, { at: daysAgo(3) })
  }

  // Exclusions — one per verdict, plus approved ones.
  const ex = (id: string, requirementId: string, frameworkId: string, justification: string, approver: [string, string], verdict: GapExclusion['aiVerdict'], reason: string, suggestion: string, status: GapExclusion['status'], ago: number, decidedBy?: string) =>
    ctx.store.create<GapExclusion>(TE, O, { assessmentId: a.id, requirementId, frameworkId, justification, approverPersonId: approver[0], approverName: approver[1], recordedBy: 'Ananya Iyer', reviewDate: daysFromNow(300 - ago).slice(0, 10), aiVerdict: verdict, aiReason: reason, aiSuggestion: suggestion, status, decidedAt: status === 'pending' ? null : daysAgo(ago - 2), decidedBy: status === 'pending' ? null : decidedBy || 'Vikram Sethi', origin: 'human' }, { id, at: daysAgo(ago) })
  const vikram: [string, string] = ['per_vikram', 'Vikram Sethi']
  ex('gapx_nv_s10_auditor', 'dpdp.s10_auditor', 'dpdp',
    'Nirvaya Health has not been notified as a Significant Data Fiduciary under DPDP s.10(1); the independent data auditor duty only applies after notification. We track MeitY notifications monthly through regulatory watch and will re-assess within 30 days of any notification that covers health apps.',
    vikram, 'acceptable', 'States a verifiable fact (no SDF notification), how it is monitored and a clear re-assessment trigger.', '', 'approved', 30)
  ex('gapx_nv_art47', 'gdpr.art47', 'gdpr',
    'Nirvaya is a single Indian company with no group companies or branches in the EU or elsewhere, so binding corporate rules for intra-group transfers cannot apply. Confirmed against the entity list in the client profile; re-assess if a subsidiary is set up.',
    vikram, 'acceptable', 'Specific, checked against the entity list, with a review trigger.', '', 'approved', 28)
  ex('gapx_nv_a74', 'iso27001.a.7.4', 'iso27001',
    'Nirvaya has no server rooms or data centres: all production systems run on Google Cloud in Mumbai and Frankfurt. Staff work from a co-working space whose operator runs CCTV and entry control; we rely on the operator\'s ISO 27001 certificate, which we review every year.',
    vikram, 'acceptable', 'States the fact (no own facilities), names the evidence relied on (operator certificate) and the yearly review.', '', 'pending', 6)
  ex('gapx_nv_s6_7', 'dpdp.s6_7', 'dpdp',
    'We do not plan to integrate with consent managers at the moment because no consent managers are registered yet in India.',
    ['per_siddharth', 'Siddharth Menon'], 'weak',
    'Plausible, but users will be able to give and withdraw consent through a registered Consent Manager from 13 Nov 2026, and Nirvaya must honour it. The text gives no evidence and no trigger for re-assessing.',
    'Nirvaya does not offer consent through Consent Managers today, and none was registered with the Data Protection Board as of 21 Oct 2026 (checked on the Board\'s register). We will check the register monthly and, within 60 days of the first registration, either integrate or document how consent given through a Consent Manager will be honoured.',
    'pending', 4)
  ex('gapx_nv_art8', 'gdpr.art8', 'gdpr',
    'Our app is not aimed at children. Most of our users are adult women tracking periods, fertility or pregnancy, so Article 8 does not apply to Nirvaya.',
    vikram, 'reject',
    "Nirvaya's own minimum age is 13, and Germany sets 16 as the age of digital consent, so EU users aged 13–15 are children under Art. 8. The justification contradicts the organisation's facts.",
    'Keep GDPR Art. 8 in scope. Record that the app is offered to users from 13, and assess the age-check and parental-consent control instead.',
    'rejected', 20, 'Anil Kumar')

  // Monthly snapshots for the trend line.
  const snaps: Array<[number, number, number, number, Record<string, number>]> = [
    [92, 1.2, 9, 3, { gdpr: 1.3, dpdp: 1.0, iso27001: 2.6 }],
    [61, 1.6, 22, 8, { gdpr: 1.7, dpdp: 1.4, iso27001: 2.9 }],
    [31, 2.0, 38, 15, { gdpr: 2.0, dpdp: 1.8, iso27001: 3.0 }],
  ]
  for (const [ago, m, assessed, implemented, byFramework] of snaps) {
    ctx.store.create<GapSnapshot>(TS, O, { assessmentId: a.id, takenAt: daysAgo(ago), avgMaturity: m, assessed, total: 87, implemented, byFramework, takenBy: 'Anil Kumar' }, { at: daysAgo(ago) })
  }
  ctx.store.create('audit', O, { action: 'create', recType: TA, recId: a.id, actor: 'Anil Kumar', summary: 'Started the gap assessment "Privacy gap assessment 2026" (GDPR, DPDP, ISO 27001)' }, { at: daysAgo(42), silent: true })
  ctx.store.create('audit', O, { action: 'update', recType: TA, recId: a.id, actor: 'Rhea Dsouza', summary: 'Assessed 18 controls in the combined checklist with AI scoring' }, { at: daysAgo(20), silent: true })
  ctx.store.create('audit', O, { action: 'update', recType: TE, recId: 'gapx_nv_art8', actor: 'Anil Kumar', summary: 'Rejected the exclusion of GDPR Art. 8 (AI judged it "reject": the minimum age is 13)' }, { at: daysAgo(18), silent: true })
}

const KV_RESULTS: Record<string, SeedRow> = {
  'ctl.governance.privacy_policy': ['implemented', 3, 3, 'Hospital data protection policy approved by the board in 2025, reviewed annually by the Chief Privacy Officer.', 'Board minutes and the policy.', ['kaveri-data-protection-policy-2025.pdf', 'board-minutes-2025-11.pdf']],
  'ctl.governance.dpo': ['implemented', 4, 3, 'Dr. Lakshmi Rao is Chief Privacy Officer and DPO for the Frankfurt liaison office; appointment letter on file.', 'Appointment letter.', ['cpo-appointment.pdf']],
  'ctl.governance.representatives': ['not_applicable', 0, 0, 'The Frankfurt liaison office is an EU establishment, so no separate EU representative is needed.', '', []],
  'ctl.records.ropa': ['partial', 3, 2, 'Five register entries KV-01 to KV-05 in Secomp; KV-01 signed. Pharmacy, radiology and HR are not yet recorded.', 'Register export.', ['kaveri-ropa-export.csv']],
  'ctl.lawful_basis.special_category': ['implemented', 3, 2, 'Health data is processed for care (GDPR Art. 9(2)(h)) and documented per activity. Clinical trials rely on the sponsor\'s basis.', 'Register entries.', []],
  'ctl.transparency.privacy_notice': ['partial', 2, 2, 'Patient notice at registration desks in English and Kannada; the website notice is from 2022 and does not cover the Frankfurt office.', 'Desk notice photo.', ['registration-desk-notice.jpg']],
  'ctl.rights.intake': ['partial', 2, 1, 'Requests for medical records go to the medical records department on paper forms; no tracker for deadlines.', '', []],
  'ctl.security.access_control': ['implemented', 3, 3, 'Role-based access by ward in the HIS with an audit trail of every chart view, reviewed monthly by IT Security.', 'Monthly access review reports.', ['his-access-review-2026-09.pdf']],
  'ctl.security.encryption': ['partial', 2, 2, 'HIS database encrypted at rest; CCTV footage and the trials system are not encrypted.', 'HIS encryption settings.', []],
  'ctl.breach.response_plan': ['partial', 2, 1, 'IT has an incident procedure; no privacy notification steps for the Board, CERT-In or the Hessen authority.', 'IT incident procedure.', ['it-incident-procedure.pdf']],
  'ctl.vendors.dpa': ['partial', 2, 2, 'DPA signed with Microsoft; CCTV vendor and payment provider contracts have no data protection clauses.', 'Microsoft DPA.', ['microsoft-dpa.pdf']],
  'ctl.transfers.mechanisms': ['implemented', 3, 3, 'Frankfurt → Bengaluru patient transfers use SCCs with a concluded TIA.', 'SCCs and TIA.', ['kaveri-scc-frankfurt.pdf', 'tia-frankfurt-bengaluru.pdf']],
  'ctl.retention.schedule': ['partial', 2, 1, 'Medical records kept per Indian Medical Council rules (3 years after last visit, 10 for in-patients); no schedule for CCTV beyond 30-day overwrite or HR records.', '', []],
  'ctl.dpia.assessment': ['partial', 2, 1, 'DPIAs started for CCTV (KV-02) and the sepsis AI model (KV-03); neither is complete.', '', [], 'proposed'],
  'ctl.training.awareness': ['implemented', 3, 2, 'Annual patient-confidentiality training for clinical staff; 74% completion this year.', 'Completion report.', ['training-completion-2026.csv']],
}

function seedKaveri(ctx: Ctx) {
  const O = ctx.org!.id
  const a = ctx.store.create<GapAssessment>(TA, O, {
    name: 'DPDP readiness and GDPR (Frankfurt office)',
    frameworks: ['gdpr', 'dpdp'],
    status: 'in_progress',
    catalogVersion: ctx.catalog.version,
    ownerName: 'Anil Kumar',
    targetMaturity: 3,
    startedAt: daysAgo(21),
    completedAt: null,
    description: 'Readiness check for the four Bengaluru hospitals under DPDP, and GDPR for the Frankfurt liaison office.',
  }, { id: 'gap_kv_2026', at: daysAgo(21) })
  seedResults(ctx, a, KV_RESULTS, { governance: 'per_kv_lakshmi', records: 'per_kv_meghana', security: 'per_kv_farhan', breach: 'per_kv_farhan', vendors: 'per_kv_meghana', retention: 'per_kv_anjali' }, ['Meghana Bhat', 'Anil Kumar'], 18)
  // the not-applicable control: store it as N/A without scores
  const na = ctx.store.find<GapResult>(TR, O, { assessmentId: a.id, controlId: 'ctl.governance.representatives' })
  if (na) ctx.store.update<GapResult>(na.id, { designScore: null, operatingScore: null, maturity: null, gaps: [], actions: [], evidenceToRequest: [], questions: [], summary: 'Not applicable: the Frankfurt liaison office is an EU establishment.' }, { silent: true })
}
