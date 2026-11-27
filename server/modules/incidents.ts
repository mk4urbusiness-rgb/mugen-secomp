// Server module: incidents — breach intake, a notification clock per recipient from catalog.notificationRules,
// scoping from the inventory, AI drafts per recipient and language, filing log, regulator register,
// tabletop exercises and the incident & regulator protocol.
import { catalog } from '../catalog/index'
import { ApiError, defineServerModule } from '../core/module'
import type { Ctx, Rec } from '../core/module'

const INC = 'incidents.incident'
const CLK = 'incidents.clock'
const DRF = 'incidents.draft'
const REG = 'incidents.regulator'
const TTX = 'incidents.tabletop'
const PRO = 'incidents.protocol'
const HOUR = 3600000
const DAY = 86400000

const EEA = new Set(catalog.countries.filter((c) => c.eea).map((c) => c.code))
const PEOPLE_RULES = new Set(['dpdp_principals', 'gdpr_subjects', 'uk_subjects'])

const iso = (t: number | Date) => new Date(t).toISOString()
const uniq = <T,>(a: T[]) => [...new Set(a.filter((x) => x !== null && x !== undefined && (x as any) !== ''))]
const fmtDay = (v: any) => new Date(v).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
const fmtTime = (v: any) => `${fmtDay(v)}, ${new Date(v).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })} IST`
const countryName = (c: string) => catalog.countries.find((x) => x.code === c)?.name || c
const catLabel = (k: string) => catalog.dataCategories.find((d) => d.key === k)?.label || k
const subjLabel = (k: string) => catalog.subjectCategories.find((d) => d.key === k)?.label || k

function ev(by: string, text: string, tone?: string, at?: string) {
  return { at: at || iso(Date.now()), text, by, tone: tone || null }
}
function withEv(rec: Rec, by: string, text: string, tone?: string) {
  return [...(rec.data.history || []), ev(by, text, tone)]
}

function prefix(ctx: Ctx) {
  const map: Record<string, string> = { org_nirvaya: 'NV', org_kaveri: 'KV', org_peridot: 'PC' }
  return map[ctx.org!.id] || String(ctx.org!.data.slug || 'XX').replace(/[^a-z]/gi, '').slice(0, 2).toUpperCase()
}

function nextIncRef(ctx: Ctx) {
  const year = new Date().getFullYear()
  const nums = ctx.store
    .list(INC, ctx.org!.id)
    .map((r) => String(r.data.ref || ''))
    .filter((r) => r.includes(`-${year}-`))
    .map((r) => parseInt(r.split('-').pop() || '0', 10))
  return `${prefix(ctx)}-INC-${year}-${String((nums.length ? Math.max(...nums) : 0) + 1).padStart(2, '0')}`
}

function getInc(ctx: Ctx, id: string): Rec {
  const r = ctx.store.get(id)
  if (!r || r.type !== INC || r.orgId !== ctx.org!.id) throw new ApiError(404, 'Incident not found')
  return r
}
function getOwn(ctx: Ctx, type: string, id: string, what: string): Rec {
  const r = ctx.store.get(id)
  if (!r || r.type !== type || r.orgId !== ctx.org!.id) throw new ApiError(404, `${what} not found`)
  return r
}

function contactOf(ctx: Ctx, kind: string) {
  return ctx.store.find('contact', ctx.org!.id, { kind } as any)?.data || null
}

function personName(ctx: Ctx, id?: string | null) {
  return (id && ctx.store.get(id)?.data?.name) || ''
}

const BANDS = ['lt_1k', '1k_10k', '10k_100k', '100k_1m', 'gt_1m']
const BAND_LABEL: Record<string, string> = { lt_1k: 'fewer than 1,000', '1k_10k': '1,000–10,000', '10k_100k': '10,000–100,000', '100k_1m': '100,000–1 million', gt_1m: 'over 1 million' }

// ------------------------------------------------------------------ scoping from the inventory
/** Affected systems → activities → data categories, kinds of people, countries → jurisdictions. */
function scopeFrom(ctx: Ctx, systemIds: string[]) {
  const orgId = ctx.org!.id
  const org = ctx.org!.data
  const systems = systemIds.map((id) => ctx.store.get(id)).filter((s): s is Rec => !!s && s.orgId === orgId)
  const acts = ctx.store.list('activity', orgId).filter((a) => (a.data.systemIds || []).some((id: string) => systemIds.includes(id)))
  const flows = ctx.store.list('flow', orgId).filter((f) => acts.some((a) => a.id === f.data.activityId))
  let dataCategories = uniq(systems.flatMap((s) => s.data.dataCategories || []))
  if (!dataCategories.length) dataCategories = uniq(acts.flatMap((a) => a.data.dataCategories || []))
  const subjectCategories = uniq(acts.flatMap((a) => a.data.subjectCategories || []))
  // Where the people are: flow sources (not vendor locations), the org's home country, and EU users when a GDPR flow exists.
  let peopleCountries = uniq([...flows.filter((f) => f.data.sourceType !== 'vendor').map((f) => f.data.sourceCountry), ...(acts.length ? [org.country] : [])]) as string[]
  const euPeople = peopleCountries.some((c) => EEA.has(c)) || flows.some((f) => f.data.regime === 'gdpr')
  if (euPeople) peopleCountries = uniq([...peopleCountries, ...(Array.isArray(org.facts?.euCountries) ? org.facts.euCountries : [])])
  const ents = ctx.store.list('entity', orgId)
  for (const e of ents) if (e.data.kind !== 'parent' && acts.some((a) => a.data.entityId === e.id)) peopleCountries = uniq([...peopleCountries, e.data.country])
  const storedIn = uniq(systems.map((s) => s.data.country)) as string[]
  const jurisdictions = uniq(peopleCountries.map((c) => (c === 'IN' ? 'IN' : c === 'GB' ? 'UK' : EEA.has(c) ? 'EU' : null))) as string[]
  const band = acts.map((a) => a.data.volumeBand).filter(Boolean).sort((a, b) => BANDS.indexOf(b) - BANDS.indexOf(a))[0] || null
  return {
    systemIds: systems.map((s) => s.id),
    vendorIds: uniq(systems.map((s) => s.data.vendorId)) as string[],
    activityIds: acts.map((a) => a.id),
    activityRefs: acts.map((a) => `${a.data.ref} ${a.data.name}`),
    dataCategories,
    special: dataCategories.some((k) => catalog.dataCategories.find((d) => d.key === k)?.special),
    subjectCategories,
    children: acts.some((a) => a.data.children),
    peopleCountries,
    storedIn,
    jurisdictions,
    volumeBand: band,
    processorOnly: acts.length > 0 && acts.every((a) => a.data.recordType === 'processor'),
  }
}

// ------------------------------------------------------------------ the notification engine
function indianEntity(ctx: Ctx) {
  return ctx.org!.data.country === 'IN' || ctx.store.list('entity', ctx.org!.id).some((e) => e.data.country === 'IN')
}

/** Which rules apply to this incident and in what state. */
function planClocks(ctx: Ctx, inc: Rec) {
  const d = inc.data
  const j = new Set<string>(d.jurisdictions || [])
  const frameworks = new Set<string>(ctx.org!.data.frameworks || [])
  const awareMs = new Date(d.awareAt).getTime()
  const out: Array<{ rule: any; status: string; reason: string | null; dueAt: string | null; followUpDueAt: string | null }> = []
  for (const rule of catalog.notificationRules as any[]) {
    let applies = false
    if (rule.regime === 'cert_in') applies = !!d.isCyber && indianEntity(ctx)
    else if (rule.regime === 'rbi') applies = !!d.isCyber && frameworks.has('rbi')
    else if (rule.regime === 'dpdp') applies = j.has('IN')
    else if (rule.regime === 'gdpr') applies = j.has('EU') && (rule.key === 'gdpr_processor' ? !!d.processorOnly : !d.processorOnly)
    else if (rule.regime === 'uk_gdpr') applies = j.has('UK') && !d.processorOnly
    if (!applies) continue
    const dueAt = rule.deadlineHours ? iso(awareMs + rule.deadlineHours * HOUR) : null
    const followUpDueAt = rule.followUpHours ? iso(awareMs + rule.followUpHours * HOUR) : null
    let status = 'pending'
    let reason: string | null = null
    if (rule.effectiveFrom && awareMs < new Date(rule.effectiveFrom).getTime()) {
      status = 'not_in_force'
      reason = `DPDP breach duties apply from ${fmtDay(rule.effectiveFrom)}. Until then the IT Act SPDI Rules and CERT-In apply.`
    } else {
      const dec = rule.regime === 'uk_gdpr' ? d.decisions?.uk_gdpr : d.decisions?.gdpr
      if (rule.threshold === 'risk' && dec?.risk === false) (status = 'not_required'), (reason = dec.riskReason || 'Unlikely to result in a risk to people.')
      if (rule.threshold === 'high_risk') {
        if (dec?.highRisk === true) status = 'pending'
        else if (dec?.highRisk === false || dec?.risk === false) (status = 'not_required'), (reason = dec.highRiskReason || dec.riskReason || 'Not likely to result in a high risk to people.')
        else status = 'decision'
      }
    }
    out.push({ rule, status, reason, dueAt, followUpDueAt })
  }
  return out
}

/** Create or refresh the clocks of an incident (filed clocks and custom clocks are kept as they are). */
function syncClocks(ctx: Ctx, inc: Rec, at?: string) {
  const orgId = ctx.org!.id
  const plan = planClocks(ctx, inc)
  const existing = ctx.store.list(CLK, orgId, { incidentId: inc.id } as any)
  const keep = new Set<string>()
  for (const p of plan) {
    keep.add(p.rule.key)
    const cur = existing.find((c) => c.data.ruleKey === p.rule.key)
    const base = {
      incidentId: inc.id,
      ruleKey: p.rule.key,
      regime: p.rule.regime,
      recipient: p.rule.recipient,
      deadlineText: p.rule.deadlineText,
      deadlineHours: p.rule.deadlineHours,
      followUpHours: p.rule.followUpHours || null,
      threshold: p.rule.threshold,
      content: p.rule.content || [],
      effectiveFrom: p.rule.effectiveFrom || null,
      dueAt: p.dueAt,
      followUpDueAt: p.followUpDueAt,
    }
    if (!cur) ctx.store.create(CLK, orgId, { ...base, status: p.status, decisionReason: p.reason, filedAt: null, filedBy: null, reference: null, notified: {} }, at ? { at } : undefined)
    else if (cur.data.status !== 'filed') ctx.store.update(cur.id, { ...base, status: p.status, decisionReason: p.reason } as any, { silent: true })
    else ctx.store.update(cur.id, { dueAt: p.dueAt, followUpDueAt: p.followUpDueAt } as any, { silent: true })
  }
  for (const c of existing) if (!c.data.custom && !keep.has(c.data.ruleKey) && c.data.status !== 'filed') ctx.store.remove(c.id, { silent: true })
  return ctx.store.list(CLK, orgId, { incidentId: inc.id } as any)
}

// ------------------------------------------------------------------ drafts (mock AI builds them from the incident facts)
const PEOPLE_LANG: Record<string, string[]> = { dpdp_principals: ['en', 'hi', 'mr'], gdpr_subjects: ['en', 'de', 'fr', 'es'], uk_subjects: ['en'] }

const WORDS: Record<string, Record<string, string>> = {
  en: { device: 'device details (phone model and operating system)', system_logs: 'app error logs with an app install ID', identity: 'your name', contact: 'your email address or phone number', communications: 'messages you sent us', health: 'health information', reproductive_health: 'cycle and fertility information', behavioural: 'how you use the app', location: 'approximate location', other: 'personal data' },
  de: { device: 'Gerätedaten (Telefonmodell und Betriebssystem)', system_logs: 'Fehlerprotokolle der App mit einer Installations-ID', identity: 'Ihr Name', contact: 'Ihre E-Mail-Adresse oder Telefonnummer', communications: 'Nachrichten, die Sie uns geschickt haben', health: 'Gesundheitsdaten', reproductive_health: 'Zyklus- und Fruchtbarkeitsdaten', behavioural: 'Ihre Nutzung der App', location: 'ungefährer Standort', other: 'personenbezogene Daten' },
  fr: { device: "données de l'appareil (modèle de téléphone et système)", system_logs: "journaux d'erreurs de l'application avec un identifiant d'installation", identity: 'votre nom', contact: 'votre adresse e-mail ou numéro de téléphone', communications: 'les messages que vous nous avez envoyés', health: 'données de santé', reproductive_health: 'données de cycle et de fertilité', behavioural: "votre utilisation de l'application", location: 'localisation approximative', other: 'données personnelles' },
  es: { device: 'datos del dispositivo (modelo de teléfono y sistema operativo)', system_logs: 'registros de errores de la aplicación con un identificador de instalación', identity: 'su nombre', contact: 'su correo electrónico o teléfono', communications: 'mensajes que nos envió', health: 'datos de salud', reproductive_health: 'datos de ciclo y fertilidad', behavioural: 'cómo usa la aplicación', location: 'ubicación aproximada', other: 'datos personales' },
  hi: { device: 'डिवाइस की जानकारी (फ़ोन मॉडल और ऑपरेटिंग सिस्टम)', system_logs: 'ऐप की त्रुटि लॉग और ऐप इंस्टॉल आईडी', identity: 'आपका नाम', contact: 'आपका ईमेल या फ़ोन नंबर', communications: 'हमें भेजे गए संदेश', health: 'स्वास्थ्य जानकारी', reproductive_health: 'मासिक चक्र और प्रजनन संबंधी जानकारी', behavioural: 'आप ऐप का उपयोग कैसे करते हैं', location: 'अनुमानित स्थान', other: 'व्यक्तिगत डेटा' },
  mr: { device: 'डिव्हाइसची माहिती (फोन मॉडेल आणि ऑपरेटिंग सिस्टम)', system_logs: 'ॲपचे त्रुटी लॉग आणि ॲप इन्स्टॉल आयडी', identity: 'तुमचे नाव', contact: 'तुमचा ईमेल किंवा फोन नंबर', communications: 'तुम्ही आम्हाला पाठवलेले संदेश', health: 'आरोग्य माहिती', reproductive_health: 'मासिक पाळी आणि प्रजननाविषयी माहिती', behavioural: 'तुम्ही ॲप कसे वापरता', location: 'अंदाजे स्थान', other: 'वैयक्तिक माहिती' },
}

function peopleNotice(ctx: Ctx, inc: Rec, lang: string, ruleKey: string) {
  const d = inc.data
  const org = ctx.org!.data
  const dpo = contactOf(ctx, 'dpo')
  const w = WORDS[lang] || WORDS.en
  const data = (d.dataCategories || []).map((k: string) => w[k] || w.other).join(', ')
  const LOCALE: Record<string, string> = { en: 'en-GB', de: 'de-DE', fr: 'fr-FR', es: 'es-ES', hi: 'hi-IN', mr: 'mr-IN' }
  const when = new Date(d.awareAt).toLocaleDateString(LOCALE[lang] || 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
  const contact = `${dpo?.name || 'Privacy team'} · ${dpo?.email || ''}${dpo?.phone ? ` · ${dpo.phone}` : ''}`
  const vendor = (d.vendorIds || []).map((id: string) => ctx.store.get(id)?.data?.name).filter(Boolean)[0] || org.name
  const healthHint = d.special || /screen|health|pregnan/i.test(d.description || '')
  const T: Record<string, string> = {
    en: [
      `**Subject: Important — a security incident involving your ${org.name} data**`,
      '',
      'Dear user,',
      '',
      `**What happened.** On ${when} we learned that an unauthorised person accessed data held by ${vendor}, a service provider we use. ${d.description ? d.description.split('. ')[0] + '.' : ''}`,
      '',
      `**What data was involved.** ${data}.${healthHint ? ' In some cases the logs show which screen of the app was open, which could hint at health-related features you used.' : ''} Your passwords and payment details were not involved.`,
      '',
      '**What this could mean for you.** Someone could try to link this information to you. We have no evidence that it has been misused.',
      '',
      `**What we have done.** ${d.measures || 'We stopped the access, secured the affected system and are working with the provider to delete any copied data.'}`,
      '',
      `**What you can do.** Update the app to the latest version. Be careful with messages that claim to come from ${org.name} and ask for a code or password — we will never ask for them.`,
      '',
      `**Questions?** Contact our Data Protection Officer: ${contact}.`,
    ].join('\n'),
    de: [
      `**Betreff: Wichtig — ein Sicherheitsvorfall betrifft Ihre Daten bei ${org.name}**`,
      '',
      'Liebe Nutzerin, lieber Nutzer,',
      '',
      `**Was ist passiert?** Am ${when} haben wir erfahren, dass eine unbefugte Person auf Daten bei ${vendor} zugegriffen hat, einem Dienstleister, den wir nutzen.`,
      '',
      `**Welche Daten sind betroffen?** ${data}.${healthHint ? ' In manchen Fällen zeigen die Protokolle, welcher Bildschirm der App geöffnet war — das kann Rückschlüsse auf genutzte Gesundheitsfunktionen erlauben.' : ''} Passwörter und Zahlungsdaten sind nicht betroffen.`,
      '',
      '**Was bedeutet das für Sie?** Jemand könnte versuchen, diese Daten Ihnen zuzuordnen. Wir haben keine Hinweise auf einen Missbrauch.',
      '',
      '**Was haben wir getan?** Wir haben den Zugriff gestoppt, das betroffene System gesichert und arbeiten mit dem Anbieter daran, kopierte Daten zu löschen.',
      '',
      `**Was können Sie tun?** Aktualisieren Sie die App auf die neueste Version. Seien Sie vorsichtig bei Nachrichten, die angeblich von ${org.name} stammen und nach einem Code oder Passwort fragen — danach fragen wir nie.`,
      '',
      `**Fragen?** Unsere Datenschutzbeauftragte: ${contact}. Sie können sich auch bei einer Datenschutz-Aufsichtsbehörde beschweren.`,
    ].join('\n'),
    fr: [
      `**Objet : Important — un incident de sécurité concerne vos données chez ${org.name}**`,
      '',
      'Bonjour,',
      '',
      `**Que s'est-il passé ?** Le ${when}, nous avons appris qu'une personne non autorisée a accédé à des données détenues par ${vendor}, un prestataire que nous utilisons.`,
      '',
      `**Quelles données ?** ${data}.${healthHint ? " Dans certains cas, les journaux indiquent quel écran de l'application était ouvert, ce qui peut révéler l'usage de fonctions liées à la santé." : ''} Vos mots de passe et données de paiement ne sont pas concernés.`,
      '',
      "**Quelles conséquences pour vous ?** Quelqu'un pourrait essayer de relier ces informations à vous. Nous n'avons aucune preuve d'utilisation abusive.",
      '',
      '**Ce que nous avons fait.** Nous avons stoppé l’accès, sécurisé le système concerné et travaillons avec le prestataire pour supprimer les données copiées.',
      '',
      `**Ce que vous pouvez faire.** Mettez l'application à jour. Méfiez-vous des messages prétendant venir de ${org.name} qui demandent un code ou un mot de passe — nous ne les demandons jamais.`,
      '',
      `**Des questions ?** Notre délégué à la protection des données : ${contact}. Vous pouvez aussi saisir une autorité de protection des données.`,
    ].join('\n'),
    es: [
      `**Asunto: Importante — un incidente de seguridad afecta a sus datos en ${org.name}**`,
      '',
      'Hola:',
      '',
      `**¿Qué ha pasado?** El ${when} supimos que una persona no autorizada accedió a datos de ${vendor}, un proveedor que utilizamos.`,
      '',
      `**¿Qué datos?** ${data}.${healthHint ? ' En algunos casos los registros muestran qué pantalla de la aplicación estaba abierta, lo que podría revelar el uso de funciones de salud.' : ''} Sus contraseñas y datos de pago no se han visto afectados.`,
      '',
      '**¿Qué significa para usted?** Alguien podría intentar relacionar esta información con usted. No tenemos pruebas de que se haya usado indebidamente.',
      '',
      '**Qué hemos hecho.** Detuvimos el acceso, protegimos el sistema afectado y trabajamos con el proveedor para borrar los datos copiados.',
      '',
      `**Qué puede hacer.** Actualice la aplicación. Desconfíe de mensajes que digan venir de ${org.name} y pidan un código o contraseña: nunca los pedimos.`,
      '',
      `**¿Preguntas?** Nuestra delegada de protección de datos: ${contact}. También puede reclamar ante una autoridad de protección de datos.`,
    ].join('\n'),
    hi: [
      `**विषय: महत्वपूर्ण — ${org.name} में आपके डेटा से जुड़ी एक सुरक्षा घटना**`,
      '',
      'प्रिय उपयोगकर्ता,',
      '',
      `**क्या हुआ?** ${when} को हमें पता चला कि किसी अनधिकृत व्यक्ति ने ${vendor} के पास रखे डेटा तक पहुँच बनाई। ${vendor} हमारा एक सेवा प्रदाता है।`,
      '',
      `**कौन-सा डेटा?** ${data}। आपके पासवर्ड और भुगतान की जानकारी इसमें शामिल नहीं है।`,
      '',
      '**आपके लिए इसका क्या मतलब है?** कोई इस जानकारी को आपसे जोड़ने की कोशिश कर सकता है। इसके दुरुपयोग का हमें कोई प्रमाण नहीं मिला है।',
      '',
      '**हमने क्या किया?** हमने पहुँच बंद कर दी, प्रभावित सिस्टम को सुरक्षित किया और कॉपी किया गया डेटा हटवाने के लिए प्रदाता के साथ काम कर रहे हैं।',
      '',
      `**आप क्या करें?** ऐप को नवीनतम संस्करण में अपडेट करें। ${org.name} के नाम से कोड या पासवर्ड माँगने वाले संदेशों से सावधान रहें — हम ये कभी नहीं माँगते।`,
      '',
      `**प्रश्न?** हमारे डेटा संरक्षण अधिकारी से संपर्क करें: ${contact}।`,
    ].join('\n'),
    mr: [
      `**विषय: महत्त्वाचे — ${org.name} मधील तुमच्या माहितीशी संबंधित सुरक्षा घटना**`,
      '',
      'प्रिय वापरकर्ते,',
      '',
      `**काय घडले?** ${when} रोजी आम्हाला कळले की एका अनधिकृत व्यक्तीने ${vendor} कडे असलेली माहिती पाहिली. ${vendor} ही आमची सेवा पुरवठादार कंपनी आहे.`,
      '',
      `**कोणती माहिती?** ${data}. तुमचे पासवर्ड आणि पेमेंटची माहिती यात समाविष्ट नाही.`,
      '',
      '**याचा तुमच्यासाठी अर्थ काय?** कोणी ही माहिती तुमच्याशी जोडण्याचा प्रयत्न करू शकते. तिचा गैरवापर झाल्याचा कोणताही पुरावा आम्हाला मिळालेला नाही.',
      '',
      '**आम्ही काय केले?** आम्ही प्रवेश थांबवला, बाधित प्रणाली सुरक्षित केली आणि कॉपी झालेली माहिती हटवण्यासाठी पुरवठादारासोबत काम करत आहोत.',
      '',
      `**तुम्ही काय करावे?** ॲप नवीनतम आवृत्तीवर अपडेट करा. ${org.name} च्या नावाने कोड किंवा पासवर्ड मागणाऱ्या संदेशांपासून सावध राहा — आम्ही ते कधीही मागत नाही.`,
      '',
      `**प्रश्न?** आमच्या डेटा संरक्षण अधिकाऱ्यांशी संपर्क साधा: ${contact}.`,
    ].join('\n'),
  }
  let body = T[lang] || T.en
  if (ruleKey === 'dpdp_principals' && lang === 'en') body += '\n\n_This notice covers what DPDP Rule 7(1) asks for: the nature, extent, timing and location of the breach, likely consequences, what we did, the steps you can take, and a contact._'
  return body
}

function regulatorDraft(ctx: Ctx, inc: Rec, clock: Rec) {
  const d = inc.data
  const c = clock.data
  const org = ctx.org!.data
  const dpo = contactOf(ctx, 'dpo')
  const systems = (d.systemIds || []).map((id: string) => ctx.store.get(id)?.data?.name).filter(Boolean)
  const vendors = (d.vendorIds || []).map((id: string) => ctx.store.get(id)?.data?.name).filter(Boolean)
  const cats = (d.dataCategories || []).map(catLabel).join(', ')
  const people = d.approxSubjects ? `about ${Number(d.approxSubjects).toLocaleString('en-IN')} people` : d.volumeBand ? `${BAND_LABEL[d.volumeBand]} people (estimate from the register)` : 'number still being confirmed'
  const where = (d.peopleCountries || []).map(countryName).join(', ')
  const L: string[] = []
  if (c.ruleKey === 'cert_in') {
    L.push(`## Incident report to CERT-In`, '', `| | |`, `| --- | --- |`)
    L.push(`| Organisation | ${org.legalName || org.name}, ${org.city || ''} |`)
    L.push(`| Point of contact | ${byTitle(ctx, T_SEC)?.data?.name || d.reportedBy || ctx.actor} (incident lead); ${dpo?.name || ''}, DPO — ${dpo?.email || ''} |`)
    L.push(`| Type of incident | ${/access|leak|expos|key/i.test(d.description || '') ? 'Data breach / unauthorised access to IT systems and data' : 'Cyber security incident'} |`)
    L.push(`| Time of occurrence | ${d.occurredText || 'Being established with the provider'} |`)
    L.push(`| Time of detection | ${fmtTime(d.awareAt)} |`)
    L.push(`| Systems and locations affected | ${systems.join(', ') || '—'}${vendors.length ? ` (service provider: ${vendors.join(', ')})` : ''}; data stored in ${(d.storedIn || []).map(countryName).join(', ') || '—'} |`)
    L.push(`| Actions taken so far | ${d.measures || 'Access revoked, systems isolated, credentials rotated.'} |`)
    L.push(`| Logs and evidence | Provider notification email, access logs from the provider, our API audit logs (kept 180 days in India) |`)
    L.push('', `**Summary.** ${d.description || d.title}`)
    return L.join('\n')
  }
  if (c.ruleKey === 'dpdp_board') {
    return [
      '## Intimation of a personal data breach — Data Protection Board of India (Rule 7(2))',
      '',
      `**Data Fiduciary:** ${org.legalName || org.name}. **Contact:** ${dpo?.name || ''}, ${dpo?.email || ''}.`,
      '',
      `**Description:** ${d.description || d.title}`,
      `**Nature and extent:** ${cats}; ${people}${where ? ` in ${where}` : ''}.`,
      `**Timing and location:** became aware ${fmtTime(d.awareAt)}; systems: ${systems.join(', ')}.`,
      `**Likely impact:** ${d.special ? 'Possible exposure of sensitive information about identifiable people.' : 'Limited — technical identifiers; no evidence of misuse so far.'}`,
      '',
      '**Detailed report (within 72 hours):** facts and reasons, mitigation taken or proposed, findings about who caused it, remedial measures, and the intimations sent to Data Principals.',
    ].join('\n')
  }
  if (c.ruleKey === 'gdpr_sa' || c.ruleKey === 'uk_ico') {
    return [
      `## Personal data breach notification — ${c.recipient} (${c.ruleKey === 'uk_ico' ? 'UK GDPR Art. 33' : 'GDPR Art. 33'})`,
      '',
      `**Controller:** ${org.legalName || org.name} (${countryName(org.country)}). **EU representative:** ${contactOf(ctx, 'eu_representative')?.name || '—'}. **DPO:** ${dpo?.name || ''}, ${dpo?.email || ''}.`,
      '',
      `**Nature of the breach:** ${d.description || d.title}`,
      `**Categories of data:** ${cats}. **Kinds of people:** ${(d.subjectCategories || []).map(subjLabel).join(', ') || '—'}${d.children ? ' (may include users aged 13–17)' : ''}.`,
      `**Approximate numbers:** ${d.approxEu ? `about ${Number(d.approxEu).toLocaleString('en-IN')} people in the EU` : people}.`,
      `**Likely consequences:** ${d.decisions?.gdpr?.riskReason || 'Being assessed.'}`,
      `**Measures taken or proposed:** ${d.measures || 'Access revoked; provider asked to delete copied data; monitoring for misuse.'}`,
      `**Became aware:** ${fmtTime(d.awareAt)}. ${Date.now() - new Date(d.awareAt).getTime() > 72 * HOUR ? '**Reasons for the delay beyond 72 hours:** to be completed.' : ''}`,
    ].join('\n')
  }
  if (c.ruleKey === 'gdpr_processor') {
    return [`## Notice to the controller`, '', `We are writing as your processor. ${d.description || d.title}`, '', `**Data and people affected:** ${cats}; ${people}.`, `**Containment:** ${d.measures || 'Access revoked and systems isolated.'}`, `**Contact:** ${dpo?.name || ''}, ${dpo?.email || ''}.`].join('\n')
  }
  if (c.ruleKey === 'rbi') {
    return [`## Cyber incident report — Reserve Bank of India`, '', `**Nature of the incident:** ${d.description || d.title}`, `**Services and customers affected:** ${systems.join(', ')}; ${people}.`, `**Containment steps:** ${d.measures || 'Being taken.'}`, '**Expected time to restore:** within 24 hours.'].join('\n')
  }
  return [`## Notice to ${c.recipient}`, '', `${org.name} is telling you about a security incident (${d.ref}) we became aware of on ${fmtTime(d.awareAt)}.`, '', d.description || d.title, '', `**Contact:** ${dpo?.name || ''}, ${dpo?.email || ''}.`].join('\n')
}

function draftFor(ctx: Ctx, inc: Rec, clock: Rec, lang: string) {
  return PEOPLE_RULES.has(clock.data.ruleKey) ? peopleNotice(ctx, inc, lang, clock.data.ruleKey) : regulatorDraft(ctx, inc, clock)
}

// ------------------------------------------------------------------ tabletop
function tabletopScenario(ctx: Ctx) {
  const orgId = ctx.org!.id
  const vendors = ctx.store.list('vendor', orgId).filter((v) => v.data.role === 'processor')
  const systems = ctx.store.list('system', orgId)
  const isSpecial = (s: Rec) => (s.data.dataCategories || []).some((k: string) => catalog.dataCategories.find((d) => d.key === k)?.special)
  const pick =
    vendors
      .filter((v) => !/google|amazon|microsoft/i.test(v.data.name))
      .map((v) => {
        const s = systems.find((x) => x.data.vendorId === v.id && isSpecial(x)) || systems.find((x) => x.data.vendorId === v.id)
        return { v, s, special: s ? isSpecial(s) : false }
      })
      .filter((x) => x.s)
      .sort((a, b) => Number(b.special) - Number(a.special) || Number(a.v.data.tier || 9) - Number(b.v.data.tier || 9))[0] || { v: vendors[0], s: systems[0] }
  const v = pick.v
  const s = pick.s
  const sysName = s?.data?.name || 'the main customer system'
  const venName = v?.data?.name || 'a key vendor'
  const owner = personName(ctx, s?.data?.ownerPersonId) || 'the system owner'
  const sc = s ? scopeFrom(ctx, [s.id]) : null
  const where = (sc?.peopleCountries || []).map(countryName).join(', ') || 'your main markets'
  const cats = (sc?.dataCategories || []).map(catLabel).join(', ') || 'customer data'
  const dpo = contactOf(ctx, 'dpo')
  const eu = sc?.jurisdictions.includes('EU')
  const injects = [
    { at: 0, text: `02:00 — ${venName} emails your security inbox: ransomware has encrypted their servers and ${sysName} is offline. They cannot yet rule out that data was copied.`, expect: 'Someone on call reads it within 20 minutes and opens an incident. Record the time you became aware.' },
    { at: 20, text: `02:20 — ${owner} confirms ${sysName} is unreachable. Customers start asking on social media why the app is failing.`, expect: 'Incident lead named; containment steps started; the clock board shows CERT-In 6 hours.' },
    { at: 45, text: `02:45 — ${venName} confirms the attackers copied an export with ${cats}. People affected live in ${where}.`, expect: `Scope from the inventory: activities, kinds of people, countries. ${eu ? 'EU people → the GDPR 72-hour clock.' : ''}` },
    { at: 90, text: `03:30 — A journalist writes: "Is it true ${ctx.org!.data.name} users' data was stolen?"`, expect: 'Only the people named in the protocol speak to the press. Holding statement ready.' },
    { at: 240, text: '06:00 — Two hours left on the CERT-In clock. Is the report drafted, approved and ready to file?', expect: 'CERT-In report filed before 08:00 with a reference number.' },
    { at: 1500, text: `Next day — ${eu ? 'The supervisory authority' : 'CERT-In'} asks how many people were affected and what you are doing to help them.`, expect: `${dpo?.name || 'The DPO'} answers within the deadline in the regulator register.` },
  ]
  return {
    title: `Ransomware at ${venName}`,
    summary: `A night-time ransomware attack at ${venName} takes ${sysName} offline and copies ${cats}. The team must open an incident, start the right clocks, scope who is affected, speak with one voice and file on time.`,
    vendorId: v?.id || null,
    systemId: s?.id || null,
    injects,
  }
}

function afterAction(ctx: Ctx, t: Rec) {
  const d = t.data
  const late = (d.injects || []).map((inj: any, i: number) => ({ inj, r: (d.timings || [])[i] })).filter((x: any) => x.r && x.inj.at && x.r.minutes > x.inj.at * 1.5)
  const people = (d.participantIds || []).map((id: string) => personName(ctx, id)).filter(Boolean)
  return [
    `## After-action report — ${d.title}`,
    '',
    `**Held:** ${d.heldAt ? fmtDay(d.heldAt) : fmtDay(Date.now())} · **Participants:** ${people.join(', ') || '—'}`,
    '',
    '### What went well',
    '- The incident was opened and "aware since" recorded quickly.',
    '- The clock board made the CERT-In 6-hour deadline visible to everyone.',
    '- Scoping from the register named the affected activities and countries within minutes.',
    '',
    '### What to improve',
    ...(late.length ? late.map((x: any) => `- Response to "${x.inj.text.slice(0, 60)}…" took ${x.r.minutes} min against a target of ${x.inj.at} min.`) : ['- Responses were within target; keep practising the hand-over between the incident lead and the DPO.']),
    '- The press question exposed that nobody had a holding statement ready.',
    '- The vendor contract did not say how fast the vendor must tell us about a breach.',
    '',
    '### Actions',
    '- Add a 24-hour breach notice duty to the vendor contract at the next renewal.',
    '- Write a press holding statement and agree who may speak to journalists.',
    '- Keep an offline copy of the regulator contact list and the protocol.',
  ].join('\n')
}

/** First employee whose title matches the first pattern that finds anyone (patterns in order of preference). */
function byTitle(ctx: Ctx, patterns: RegExp[]) {
  const staff = ctx.store.list('person', ctx.org!.id, (d: any) => d.isEmployee !== false)
  for (const re of patterns) {
    const hit = staff.find((p) => re.test(p.data.title || ''))
    if (hit) return hit
  }
  return null
}
const T_DPO = [/Data Protection Officer/i, /Privacy Officer/i, /Head of Compliance/i]
const T_CEO = [/Chief Executive/i, /\bCEO\b/, /Managing Director/i, /Medical Director/i]
const T_SEC = [/Head of (Platform|IT|Security|Information)/i, /Security/i, /\bIT\b/]
const T_CTO = [/Chief Technology/i, /\bCTO\b/]

const DEFAULT_ACTIONS = (ctx: Ctx) => [
  { text: 'Add a 24-hour breach notice duty to the vendor contract at the next renewal', ownerPersonId: byTitle(ctx, T_DPO)?.id || null },
  { text: 'Write a press holding statement and agree who may speak to journalists', ownerPersonId: byTitle(ctx, T_CEO)?.id || null },
  { text: 'Keep an offline copy of the regulator contact list and the protocol', ownerPersonId: byTitle(ctx, T_SEC)?.id || null },
]

// ------------------------------------------------------------------ protocol template
function protocolTemplate(ctx: Ctx) {
  const org = ctx.org!.data
  const dpo = contactOf(ctx, 'dpo')
  const ceo = byTitle(ctx, T_CEO)?.data?.name || 'the CEO'
  const sec = byTitle(ctx, T_SEC)?.data?.name || 'the head of security'
  const cto = byTitle(ctx, T_CTO)?.data?.name || byTitle(ctx, [/Security/i])?.data?.name || 'a deputy'
  return [
    `# Incident and regulator protocol — ${org.name}`,
    '',
    '## 1. Roles',
    `| Role | Who | Backup |`,
    `| --- | --- | --- |`,
    `| Incident lead (runs the response) | ${sec} | ${cto} |`,
    `| Privacy lead (clocks, scope, notices) | ${dpo?.name || 'DPO'} | Privacy analyst |`,
    `| Decision maker (risk decisions, public statements) | ${ceo} | ${dpo?.name || 'DPO'} |`,
    '',
    '## 2. Who may speak to whom',
    `- **CERT-In:** ${sec} files; ${dpo?.name || 'the DPO'} approves.`,
    `- **Data Protection Board of India** (from 13 May 2027) and **EU/UK authorities:** only ${dpo?.name || 'the DPO'}, after ${ceo} has seen the text.`,
    `- **Press and social media:** only ${ceo}. Everyone else says: "We are looking into it and will share an update."`,
    '- **Police:** the incident lead, with legal advice.',
    '',
    '## 3. Approvals',
    '- Every notification and every message to affected people is approved by the privacy lead before it is sent.',
    '- Decisions that a notification is *not* needed are written down with the reason, the person and the time.',
    '',
    '## 4. Clocks we work to',
    '| Recipient | Deadline |',
    '| --- | --- |',
    ...(catalog.notificationRules as any[]).filter((r) => r.regime !== 'rbi' || (org.frameworks || []).includes('rbi')).map((r) => `| ${r.recipient} | ${r.deadlineText}${r.effectiveFrom ? ` (from ${fmtDay(r.effectiveFrom)})` : ''} |`),
    '',
    '## 5. Regulator directory',
    '- CERT-In — incident@cert-in.org.in',
    '- Data Protection Board of India — online portal (from 13 May 2027)',
    '- EU supervisory authorities — through our EU representative',
    '- UK Information Commission — online breach form',
    '',
    '## 6. Correspondence',
    'Every letter to or from a regulator goes into the regulator register with its response deadline. Replies are drafted by the privacy lead and approved by the decision maker.',
    '',
    '## 7. Practice',
    'We run a tabletop exercise at least once a year and turn the lessons into tasks.',
  ].join('\n')
}

// ------------------------------------------------------------------ module
function addHours(at: string, h: number) {
  return iso(new Date(at).getTime() + h * HOUR)
}

export default defineServerModule({
  id: 'incidents',

  actions: {
    /** Live preview for the intake form: scope + which clocks would start (nothing is saved). */
    async preview(ctx, b) {
      const sc = scopeFrom(ctx, b.systemIds || [])
      const awareAt = b.awareAt && !isNaN(new Date(b.awareAt).getTime()) ? iso(new Date(b.awareAt)) : iso(Date.now())
      const fake: any = { id: 'preview', data: { ...sc, isCyber: !!b.isCyber, awareAt, decisions: {} } }
      return {
        scope: { ...sc, dataLabels: sc.dataCategories.map(catLabel), peopleLabels: sc.peopleCountries.map(countryName), subjectLabels: sc.subjectCategories.map(subjLabel), band: sc.volumeBand ? BAND_LABEL[sc.volumeBand] : null },
        clocks: planClocks(ctx, fake).map((p) => ({ key: p.rule.key, recipient: p.rule.recipient, deadlineText: p.rule.deadlineText, deadlineHours: p.rule.deadlineHours, status: p.status, dueAt: p.dueAt, reason: p.reason })),
      }
    },

    /** Intake: stamps "aware since", scopes from the inventory and starts the clocks. */
    async create(ctx, b) {
      const title = String(b.title || '').trim()
      if (!title) throw new ApiError(400, 'Give the incident a short title.')
      const awareAt = b.awareAt ? iso(new Date(b.awareAt)) : iso(Date.now())
      if (isNaN(new Date(awareAt).getTime())) throw new ApiError(400, 'The "aware since" time is not valid.')
      const sc = scopeFrom(ctx, b.systemIds || [])
      const data: any = {
        ref: nextIncRef(ctx),
        title,
        description: String(b.description || ''),
        source: String(b.source || ''),
        reportedBy: String(b.reportedBy || ctx.actor),
        discoveredAt: b.discoveredAt ? iso(new Date(b.discoveredAt)) : awareAt,
        awareAt,
        severity: b.severity || 'medium',
        isCyber: !!b.isCyber,
        status: 'open',
        measures: String(b.measures || ''),
        approxSubjects: b.approxSubjects ? Number(b.approxSubjects) : null,
        ...sc,
        decisions: {},
        history: [
          ev(ctx.actor, `Incident opened — aware since ${fmtTime(awareAt)}`, 'danger', iso(Date.now())),
          ev('Secomp', `Scoped from the inventory: ${sc.systemIds.length} system(s) → ${sc.activityRefs.join(', ') || 'no activities'} → ${sc.dataCategories.map(catLabel).join(', ') || 'data categories to confirm'}; people in ${sc.peopleCountries.map(countryName).join(', ') || 'unknown'}`, 'info'),
        ],
      }
      const inc = ctx.store.create(INC, ctx.org!.id, data)
      const clocks = syncClocks(ctx, inc)
      const running = clocks.filter((c) => c.data.status === 'pending').map((c) => `${c.data.recipient}${c.data.deadlineHours ? ` (${c.data.deadlineHours} h)` : ''}`)
      ctx.store.update(inc.id, { history: [...inc.data.history, ev('Secomp', running.length ? `Clocks started: ${running.join(', ')}` : 'No notification clock applies yet — check the scope', 'warning')] } as any)
      const pm = ctx.store.list('membership', ctx.org!.id).find((m) => m.data.role === 'privacy_manager')
      const pmUser = pm ? ctx.store.get(pm.data.userId) : null
      if (pmUser?.data?.email) ctx.mail(pmUser.data.email, `URGENT: incident ${data.ref} — ${title}`, `An incident was opened by ${ctx.actor}. Aware since **${fmtTime(awareAt)}**.\n\nClocks running: ${running.join(', ') || 'none yet'}.\n\n[Open the incident](/o/${ctx.org!.id}/incidents/${inc.id})`, { kind: 'incidents.urgent', link: `/o/${ctx.org!.id}/incidents/${inc.id}` })
      return ctx.store.get(inc.id)
    },

    async update(ctx, b) {
      const inc = getInc(ctx, b.id)
      const patch: any = {}
      for (const k of ['title', 'description', 'severity', 'measures', 'approxSubjects', 'isCyber', 'source']) if (b[k] !== undefined) patch[k] = b[k]
      let rec = ctx.store.update(inc.id, { ...patch, history: withEv(inc, ctx.actor, 'Incident details updated', 'neutral') } as any)
      if (b.isCyber !== undefined) syncClocks(ctx, rec)
      return ctx.store.get(rec.id)
    },

    /** Re-run scoping (e.g. after adding a system) and refresh the clocks. */
    async rescope(ctx, b) {
      const inc = getInc(ctx, b.id)
      const systemIds = Array.isArray(b.systemIds) ? b.systemIds : inc.data.systemIds || []
      const sc = scopeFrom(ctx, systemIds)
      const rec = ctx.store.update(inc.id, { ...sc, history: withEv(inc, ctx.actor, `Re-scoped from the inventory: ${sc.activityRefs.join(', ') || 'no activities'}; people in ${sc.peopleCountries.map(countryName).join(', ') || 'unknown'}`, 'info') } as any)
      syncClocks(ctx, rec)
      return ctx.store.get(rec.id)
    },

    /** GDPR/UK risk decisions — a person decides, with a reason. */
    async decide(ctx, b) {
      const inc = getInc(ctx, b.id)
      const regime = b.regime === 'uk_gdpr' ? 'uk_gdpr' : 'gdpr'
      const cur = inc.data.decisions?.[regime] || {}
      const next: any = { ...cur, by: ctx.actor, at: iso(Date.now()) }
      if (b.risk !== undefined) (next.risk = b.risk), (next.riskReason = String(b.reason || ''))
      if (b.highRisk !== undefined) (next.highRisk = b.highRisk), (next.highRiskReason = String(b.reason || ''))
      if (!String(b.reason || '').trim()) throw new ApiError(400, 'Write down the reason for the decision.')
      if (next.risk === false) next.highRisk = false
      const label = b.risk !== undefined ? (b.risk ? 'likely to result in a risk → notify the authority' : 'unlikely to result in a risk → no notice to the authority') : b.highRisk ? 'high risk → tell the people affected' : 'not high risk → no letters to people required'
      const rec = ctx.store.update(inc.id, { decisions: { ...(inc.data.decisions || {}), [regime]: next }, history: withEv(inc, ctx.actor, `${regime === 'uk_gdpr' ? 'UK GDPR' : 'GDPR'} decision: ${label}. Reason: ${b.reason}`, 'warning') } as any)
      syncClocks(ctx, rec)
      return ctx.store.get(rec.id)
    },

    /** Filing log: who filed, when, with which reference. followUp = the 72-hour detailed report. */
    async file(ctx, b) {
      const c = getOwn(ctx, CLK, b.clockId, 'Clock')
      const inc = getInc(ctx, c.data.incidentId)
      const reference = String(b.reference || '').trim()
      if (!reference) throw new ApiError(400, 'Enter the reference or acknowledgement number you received.')
      const at = b.filedAt ? iso(new Date(b.filedAt)) : iso(Date.now())
      const by = String(b.filedBy || ctx.actor)
      if (b.followUp) {
        ctx.store.update(c.id, { followUpFiledAt: at, followUpFiledBy: by, followUpReference: reference } as any)
        ctx.store.update(inc.id, { history: withEv(inc, by, `Detailed report filed with ${c.data.recipient} — reference ${reference}`, 'success') } as any)
      } else {
        ctx.store.update(c.id, { status: 'filed', filedAt: at, filedBy: by, reference, channel: b.channel || '' } as any)
        const late = c.data.dueAt && new Date(at).getTime() > new Date(c.data.dueAt).getTime()
        ctx.store.update(inc.id, { history: withEv(inc, by, `Filed with ${c.data.recipient} — reference ${reference}${late ? ' (after the deadline)' : ''}`, late ? 'warning' : 'success') } as any)
        if (/Data Protection Board|authority|Commission|CERT-In|Reserve Bank/i.test(c.data.recipient))
          ctx.store.create(REG, ctx.org!.id, { regulator: c.data.recipient, subject: `Notification: ${inc.data.ref} ${inc.data.title}`, direction: 'outbound', receivedAt: at, responseDueAt: null, status: 'closed', reference, incidentId: inc.id, notes: `Filed by ${by}.` })
      }
      return ctx.store.get(c.id)
    },

    async notRequired(ctx, b) {
      const c = getOwn(ctx, CLK, b.clockId, 'Clock')
      const reason = String(b.reason || '').trim()
      if (!reason) throw new ApiError(400, 'Write down why this notification is not needed.')
      const inc = getInc(ctx, c.data.incidentId)
      ctx.store.update(c.id, { status: 'not_required', decisionReason: reason, decidedBy: ctx.actor, decidedAt: iso(Date.now()) } as any)
      ctx.store.update(inc.id, { history: withEv(inc, ctx.actor, `${c.data.recipient}: not required — ${reason}`, 'neutral') } as any)
      return ctx.store.get(c.id)
    },

    /** Contract or insurance deadlines that are not in the law library (insurer, employer customers …). */
    async addClock(ctx, b) {
      const inc = getInc(ctx, b.id)
      const recipient = String(b.recipient || '').trim()
      const hours = Number(b.hours)
      if (!recipient) throw new ApiError(400, 'Who must be told?')
      const c = ctx.store.create(CLK, ctx.org!.id, {
        incidentId: inc.id,
        ruleKey: `custom_${Date.now().toString(36)}`,
        regime: 'contract',
        recipient,
        deadlineText: hours ? `Within ${hours} hours (${b.basis || 'contract'})` : `Without delay (${b.basis || 'contract'})`,
        deadlineHours: hours || null,
        threshold: 'all',
        content: ['What happened and when', 'What data and how many people', 'What we are doing', 'Contact person'],
        dueAt: hours ? addHours(inc.data.awareAt, hours) : null,
        followUpDueAt: null,
        status: 'pending',
        custom: true,
        notified: {},
      })
      ctx.store.update(inc.id, { history: withEv(inc, ctx.actor, `Notification added: ${recipient}${hours ? ` within ${hours} hours` : ''}`, 'info') } as any)
      return c
    },

    /** AI draft per recipient and language. */
    async draft(ctx, b) {
      const c = getOwn(ctx, CLK, b.clockId, 'Clock')
      const inc = getInc(ctx, c.data.incidentId)
      const language = String(b.language || 'en')
      const body = await ctx.ai.text({
        task: 'incidents.draftNotification',
        prompt: `Draft the notification to ${c.data.recipient} in language "${language}". It must cover: ${(c.data.content || []).join('; ')}.\n\nIncident: ${JSON.stringify(inc.data)}`,
        fallback: () => draftFor(ctx, inc, c, language),
      })
      const existing = ctx.store.find(DRF, ctx.org!.id, (d: any) => d.clockId === c.id && d.language === language)
      const data = { incidentId: inc.id, clockId: c.id, ruleKey: c.data.ruleKey, recipient: c.data.recipient, language, bodyMd: body, origin: 'ai', status: 'draft', approvedBy: null, approvedAt: null }
      const rec = existing ? ctx.store.update(existing.id, data as any) : ctx.store.create(DRF, ctx.org!.id, data)
      ctx.store.update(inc.id, { history: withEv(inc, ctx.actor, `Draft for ${c.data.recipient} (${language.toUpperCase()}) written with AI`, 'ai') } as any)
      return rec
    },

    async saveDraft(ctx, b) {
      const d = getOwn(ctx, DRF, b.draftId, 'Draft')
      return ctx.store.update(d.id, { bodyMd: String(b.bodyMd || ''), origin: 'human', status: 'draft', approvedBy: null, approvedAt: null } as any)
    },

    async approveDraft(ctx, b) {
      const d = getOwn(ctx, DRF, b.draftId, 'Draft')
      const inc = getInc(ctx, d.data.incidentId)
      ctx.store.update(inc.id, { history: withEv(inc, ctx.actor, `Draft for ${d.data.recipient} (${String(d.data.language).toUpperCase()}) approved`, 'success') } as any)
      return ctx.store.update(d.id, { status: 'approved', approvedBy: ctx.actor, approvedAt: iso(Date.now()) } as any)
    },

    async addNote(ctx, b) {
      const inc = getInc(ctx, b.id)
      const text = String(b.text || '').trim()
      if (!text) throw new ApiError(400, 'Write the note first.')
      return ctx.store.update(inc.id, { history: withEv(inc, ctx.actor, text, b.tone || 'neutral') } as any)
    },

    async setStatus(ctx, b) {
      const inc = getInc(ctx, b.id)
      const status = b.status === 'closed' ? 'closed' : b.status === 'contained' ? 'contained' : 'open'
      const patch: any = { status, history: withEv(inc, ctx.actor, status === 'closed' ? `Incident closed${b.lessons ? `. Lessons: ${b.lessons}` : ''}` : status === 'contained' ? 'Incident contained' : 'Incident reopened', status === 'closed' ? 'success' : 'info') }
      if (status === 'contained') patch.containedAt = iso(Date.now())
      if (status === 'closed') (patch.closedAt = iso(Date.now())), (patch.lessons = String(b.lessons || inc.data.lessons || ''))
      return ctx.store.update(inc.id, patch)
    },

    /** Lessons become tasks: reopen the DPIA and the vendor's risk score. */
    async followUps(ctx, b) {
      const inc = getInc(ctx, b.id)
      const made: string[] = []
      for (const aid of inc.data.activityIds || []) {
        const a = ctx.store.get(aid)
        if (!a) continue
        ctx.task({ title: `Review the DPIA for ${a.data.ref} ${a.data.name} after ${inc.data.ref}`, module: 'incidents', refType: 'activity', refId: a.id, assigneePersonId: a.data.processOwnerPersonId, dueAt: iso(Date.now() + 14 * DAY), priority: 'high' })
        made.push(`DPIA review for ${a.data.ref}`)
      }
      for (const vid of inc.data.vendorIds || []) {
        const v = ctx.store.get(vid)
        if (!v) continue
        ctx.task({ title: `Reassess vendor risk for ${v.data.name} after ${inc.data.ref}`, module: 'incidents', refType: 'vendor', refId: v.id, dueAt: iso(Date.now() + 14 * DAY), priority: 'high' })
        made.push(`vendor risk review for ${v.data.name}`)
      }
      ctx.store.update(inc.id, { followUpsCreated: true, history: withEv(inc, ctx.actor, made.length ? `Follow-up tasks created: ${made.join(', ')}` : 'No follow-up tasks needed', 'info') } as any)
      return { created: made.length }
    },

    // ---------------- regulator register
    async logCorrespondence(ctx, b) {
      const regulator = String(b.regulator || '').trim()
      const subject = String(b.subject || '').trim()
      if (!regulator || !subject) throw new ApiError(400, 'Give the regulator and the subject.')
      return ctx.store.create(REG, ctx.org!.id, {
        regulator,
        subject,
        direction: b.direction === 'outbound' ? 'outbound' : 'inbound',
        receivedAt: b.receivedAt ? iso(new Date(b.receivedAt)) : iso(Date.now()),
        responseDueAt: b.responseDueAt ? iso(new Date(b.responseDueAt)) : null,
        status: b.direction === 'outbound' && !b.responseDueAt ? 'closed' : 'open',
        reference: String(b.reference || ''),
        ownerPersonId: b.ownerPersonId || null,
        incidentId: b.incidentId || null,
        notes: String(b.notes || ''),
      })
    },

    async respondCorrespondence(ctx, b) {
      const r = getOwn(ctx, REG, b.id, 'Correspondence')
      return ctx.store.update(r.id, { status: 'responded', respondedAt: iso(Date.now()), respondedBy: ctx.actor, notes: [r.data.notes, b.notes ? `Reply: ${b.notes}` : ''].filter(Boolean).join('\n') } as any)
    },

    async closeCorrespondence(ctx, b) {
      const r = getOwn(ctx, REG, b.id, 'Correspondence')
      return ctx.store.update(r.id, { status: 'closed', closedAt: iso(Date.now()) } as any)
    },

    // ---------------- tabletop exercises
    async generateTabletop(ctx, b) {
      const sc = await ctx.ai.json({ task: 'incidents.generateTabletop', prompt: `Write a tabletop exercise for ${ctx.org!.data.name} using its real systems and vendors.`, fallback: () => tabletopScenario(ctx) })
      const participants = ['per_ananya', 'per_vivek', 'per_pooja', 'per_rhea', 'per_vikram'].filter((id) => ctx.store.get(id)?.orgId === ctx.org!.id)
      const fallbackPeople = ctx.store.list('person', ctx.org!.id, (d: any) => d.isEmployee).slice(-4).map((p) => p.id)
      return ctx.store.create(
        TTX,
        ctx.org!.id,
        { ...sc, status: 'planned', origin: 'ai', scheduledFor: b.scheduledFor ? iso(new Date(b.scheduledFor)) : iso(Date.now() + 7 * DAY), participantIds: participants.length ? participants : fallbackPeople, timings: [], afterActionMd: '', actions: [] },
        { id: `ttx_${Date.now().toString(36)}` },
      )
    },

    async startTabletop(ctx, b) {
      const t = getOwn(ctx, TTX, b.id, 'Exercise')
      return ctx.store.update(t.id, { status: 'running', startedAt: iso(Date.now()), timings: [] } as any)
    },

    async recordInject(ctx, b) {
      const t = getOwn(ctx, TTX, b.id, 'Exercise')
      const i = Number(b.index)
      const timings = [...(t.data.timings || [])]
      const minutes = b.minutes !== undefined && b.minutes !== null ? Number(b.minutes) : Math.max(0, Math.round((Date.now() - new Date(t.data.startedAt || Date.now()).getTime()) / 60000))
      timings[i] = { minutes, note: String(b.note || ''), by: ctx.actor, at: iso(Date.now()) }
      return ctx.store.update(t.id, { timings } as any)
    },

    async finishTabletop(ctx, b) {
      const t = getOwn(ctx, TTX, b.id, 'Exercise')
      return ctx.store.update(t.id, { status: 'held', heldAt: iso(Date.now()) } as any)
    },

    async draftAfterAction(ctx, b) {
      const t = getOwn(ctx, TTX, b.id, 'Exercise')
      const md = await ctx.ai.text({ task: 'incidents.draftAfterAction', prompt: `Write the after-action report for this tabletop: ${JSON.stringify(t.data)}`, fallback: () => afterAction(ctx, t) })
      const actions = t.data.actions?.length ? t.data.actions : DEFAULT_ACTIONS(ctx).map((a) => ({ ...a, taskId: null }))
      return ctx.store.update(t.id, { afterActionMd: md, afterActionOrigin: 'ai', actions } as any)
    },

    async actionsToTasks(ctx, b) {
      const t = getOwn(ctx, TTX, b.id, 'Exercise')
      let n = 0
      const actions = (t.data.actions || []).map((a: any) => {
        if (a.taskId) return a
        const task = ctx.task({ title: a.text, detail: `Lesson from the tabletop exercise "${t.data.title}".`, module: 'incidents', refType: 'incidents.tabletop', refId: t.id, assigneePersonId: a.ownerPersonId || undefined, dueAt: iso(Date.now() + 30 * DAY), priority: 'normal' })
        n++
        return { ...a, taskId: task.id }
      })
      ctx.store.update(t.id, { actions } as any)
      return { created: n }
    },

    // ---------------- protocol
    async draftProtocol(ctx) {
      const md = await ctx.ai.text({ task: 'incidents.draftProtocol', prompt: `Write the incident and regulator protocol for ${ctx.org!.data.name}.`, fallback: () => protocolTemplate(ctx) })
      const cur = ctx.store.list(PRO, ctx.org!.id)[0]
      if (cur) return ctx.store.update(cur.id, { bodyMd: md, origin: 'ai', status: 'draft', approvedBy: null, approvedAt: null, version: (cur.data.version || 1) + (cur.data.status === 'approved' ? 1 : 0) } as any)
      return ctx.store.create(PRO, ctx.org!.id, { bodyMd: md, origin: 'ai', status: 'draft', version: 1, approvedBy: null, approvedAt: null })
    },

    async saveProtocol(ctx, b) {
      const cur = ctx.store.list(PRO, ctx.org!.id)[0]
      if (!cur) return ctx.store.create(PRO, ctx.org!.id, { bodyMd: String(b.bodyMd || ''), origin: 'human', status: 'draft', version: 1 })
      return ctx.store.update(cur.id, { bodyMd: String(b.bodyMd || ''), origin: 'human', status: 'draft', approvedBy: null, approvedAt: null, version: (cur.data.version || 1) + (cur.data.status === 'approved' ? 1 : 0) } as any)
    },

    async approveProtocol(ctx) {
      const cur = ctx.store.list(PRO, ctx.org!.id)[0]
      if (!cur) throw new ApiError(400, 'Draft the protocol first.')
      return ctx.store.update(cur.id, { status: 'approved', approvedBy: ctx.actor, approvedAt: iso(Date.now()), history: [...(cur.data.history || []), ev(ctx.actor, `Version ${cur.data.version || 1} approved`, 'success')] } as any)
    },
  },

  jobs: [
    {
      id: 'incidents.alarms',
      everySeconds: 60,
      run(ctx) {
        const now = Date.now()
        const pm = ctx.store.list('membership', ctx.org!.id).find((m) => m.data.role === 'privacy_manager')
        const to = (pm && ctx.store.get(pm.data.userId)?.data?.email) || contactOf(ctx, 'dpo')?.email
        if (!to) return
        for (const c of ctx.store.list(CLK, ctx.org!.id, { status: 'pending' } as any)) {
          if (!c.data.dueAt) continue
          const inc = ctx.store.get(c.data.incidentId)
          if (!inc || inc.data.status === 'closed') continue
          const start = new Date(inc.data.awareAt).getTime()
          const end = new Date(c.data.dueAt).getTime()
          const pct = (now - start) / Math.max(1, end - start)
          const level = pct >= 1 ? 'overdue' : pct >= 0.8 ? 'eighty' : pct >= 0.5 ? 'half' : null
          const flags = c.data.notified || {}
          if (!level || flags[level]) continue
          const text = level === 'overdue' ? 'is OVERDUE' : level === 'eighty' ? 'has less than 20% of its time left' : 'is half-way through'
          ctx.mail(to, `URGENT: ${c.data.recipient} deadline ${text} (${inc.data.ref})`, `The ${c.data.recipient} notification for **${inc.data.ref} ${inc.data.title}** ${text}. Deadline: **${fmtTime(c.data.dueAt)}**.\n\n[Open the clock board](/o/${ctx.org!.id}/incidents/${inc.id})`, { kind: 'incidents.urgent', link: `/o/${ctx.org!.id}/incidents/${inc.id}` })
          ctx.store.update(c.id, { notified: { ...flags, [level]: iso(now), ...(level === 'overdue' ? { eighty: flags.eighty || iso(now), half: flags.half || iso(now) } : level === 'eighty' ? { half: flags.half || iso(now) } : {}) } } as any, { silent: true })
        }
      },
    },
  ],

  gates: (ctx) => {
    const orgId = ctx.org!.id
    const pro = ctx.store.list(PRO, orgId)[0]
    const held = ctx.store.list(TTX, orgId).filter((t) => t.data.status === 'held' && t.data.heldAt && Date.now() - new Date(t.data.heldAt).getTime() < 365 * DAY)
    return [
      { phase: 3, label: 'Incident and regulator protocol approved', ok: pro?.data?.status === 'approved', detail: pro ? (pro.data.status === 'approved' ? `Version ${pro.data.version || 1} approved by ${pro.data.approvedBy}` : 'Draft waiting for approval') : 'Not written yet', href: `/o/${orgId}/incidents/protocol` },
      { phase: 3, label: 'Breach tabletop exercise held in the last 12 months', ok: held.length > 0, detail: held.length ? `Last held ${fmtDay(held.map((t) => t.data.heldAt).sort().pop())}` : 'No exercise in the last 12 months', href: `/o/${orgId}/incidents/tabletop` },
    ]
  },

  workItems: (ctx) => {
    const orgId = ctx.org!.id
    const now = Date.now()
    const out: any[] = []
    for (const c of ctx.store.list(CLK, orgId)) {
      const inc = ctx.store.get(c.data.incidentId)
      if (!inc || inc.data.status === 'closed') continue
      const href = `/o/${orgId}/incidents/${inc.id}`
      if (c.data.status === 'pending') {
        const left = c.data.dueAt ? new Date(c.data.dueAt).getTime() - now : null
        out.push({ title: `${inc.data.ref}: notify ${c.data.recipient}${c.data.dueAt ? '' : ' (without delay)'}`, due: c.data.dueAt || undefined, severity: left === null || left < 12 * HOUR ? 'high' : 'medium', href, module: 'incidents' })
      } else if (c.data.status === 'decision') out.push({ title: `${inc.data.ref}: decide whether to tell the people affected (${c.data.recipient})`, severity: 'medium', href, module: 'incidents' })
    }
    for (const r of ctx.store.list(REG, orgId, { status: 'open' } as any)) {
      if (!r.data.responseDueAt) continue
      const left = new Date(r.data.responseDueAt).getTime() - now
      if (left < 14 * DAY) out.push({ title: `Reply to ${r.data.regulator}: ${r.data.subject}`, due: r.data.responseDueAt, severity: left < 3 * DAY ? 'high' : 'medium', href: `/o/${orgId}/incidents/regulators`, module: 'incidents' })
    }
    return out
  },

  metrics: (ctx) => {
    const orgId = ctx.org!.id
    const now = Date.now()
    const incs = ctx.store.list(INC, orgId)
    const recent = incs.filter((i) => now - new Date(i.data.awareAt).getTime() < 90 * DAY)
    const filed = ctx.store.list(CLK, orgId).filter((c) => c.data.status === 'filed' && c.data.filedAt)
    const timed = filed.filter((c) => c.data.dueAt)
    const onTime = timed.filter((c) => new Date(c.data.filedAt).getTime() <= new Date(c.data.dueAt).getTime()).length
    const hours = filed
      .map((c) => {
        const inc = incs.find((i) => i.id === c.data.incidentId)
        return inc ? (new Date(c.data.filedAt).getTime() - new Date(inc.data.awareAt).getTime()) / HOUR : null
      })
      .filter((h): h is number => h !== null)
      .sort((a, b) => a - b)
    const median = hours.length ? (hours.length % 2 ? hours[(hours.length - 1) / 2] : (hours[hours.length / 2 - 1] + hours[hours.length / 2]) / 2) : 0
    return [
      { key: 'incidents.recent', label: 'Incidents (90 days)', value: recent.length, good: 'down' },
      { key: 'incidents.open', label: 'Open incidents', value: incs.filter((i) => i.data.status !== 'closed').length, good: 'down' },
      { key: 'incidents.on_time', label: 'Notifications filed on time', value: timed.length ? Math.round((onTime / timed.length) * 100) : 100, unit: '%', good: 'up' },
      { key: 'incidents.median_hours', label: 'Median hours to notify', value: Math.round(median * 10) / 10, unit: 'h', good: 'down' },
    ]
  },

  seed(ctx) {
    const orgId = ctx.org!.id
    const now = Date.now()
    const agoH = (h: number) => iso(now - h * HOUR)
    const ago = (d: number, h = 0) => iso(now - d * DAY - h * HOUR)
    const ahead = (d: number, h = 0) => iso(now + d * DAY + h * HOUR)

    if (orgId === 'org_kaveri') {
      ctx.store.create(PRO, orgId, { bodyMd: protocolTemplate(ctx), origin: 'ai', status: 'draft', version: 1, approvedBy: null, approvedAt: null, history: [ev('Dr. Lakshmi Rao', 'Drafted with AI from the hospital\'s people and the law library', 'ai', ago(9))] }, { at: ago(9) })
      return
    }
    if (orgId !== 'org_nirvaya') return

    // --- protocol (approved)
    ctx.store.create(PRO, orgId, { bodyMd: protocolTemplate(ctx), origin: 'human', status: 'approved', version: 2, approvedBy: 'Vikram Sethi', approvedAt: ago(40), history: [ev('Ananya Iyer', 'Version 1 drafted with AI and edited', 'ai', ago(58)), ev('Vikram Sethi', 'Version 1 approved', 'success', ago(55)), ev('Ananya Iyer', 'Version 2: press role moved to the CEO after the tabletop exercise', 'neutral', ago(42)), ev('Vikram Sethi', 'Version 2 approved', 'success', ago(40))] }, { at: ago(58) })

    // --- closed incident from June 2026 (mailbox phishing)
    const juneAware = ago(132, 2)
    const june: any = {
      ref: 'NV-INC-2026-01',
      title: "Phishing: a support agent's mailbox was accessed",
      description: "A support agent entered her password on a fake Google sign-in page. The attacker read her mailbox for about 40 minutes and could see forwarded support tickets from users in India and the EU. Some tickets mention symptoms.",
      source: 'Google Workspace security alert',
      reportedBy: 'Pooja Shetty',
      discoveredAt: juneAware,
      awareAt: juneAware,
      occurredText: 'About 40 minutes before detection',
      severity: 'high',
      isCyber: true,
      status: 'closed',
      measures: 'Password reset, sessions revoked, forwarding rules removed, security keys issued to the support team.',
      approxSubjects: 1240,
      approxEu: 60,
      ...scopeFrom(ctx, ['sys_workspace', 'sys_support']),
      decisions: { gdpr: { risk: true, riskReason: 'Support tickets with health details were readable by the attacker.', highRisk: false, highRiskReason: 'The 60 EU tickets were reviewed: none contained health details; no sign of copying.', by: 'Ananya Iyer', at: iso(new Date(juneAware).getTime() + 20 * HOUR) } },
      containedAt: iso(new Date(juneAware).getTime() + 1.5 * HOUR),
      closedAt: ago(111),
      lessons: 'Security keys for the support team; no auto-forwarding of tickets to personal mailboxes; a monthly phishing drill.',
      followUpsCreated: true,
    }
    const t0 = new Date(juneAware).getTime()
    const at = (h: number) => iso(t0 + h * HOUR)
    june.history = [
      ev('Google Workspace', 'Security alert: suspicious sign-in to pooja.shetty@nirvaya.demo', 'danger', at(-0.2)),
      ev('Pooja Shetty', `Incident opened — aware since ${fmtTime(juneAware)}`, 'danger', at(0)),
      ev('Secomp', 'Clocks started: CERT-In (6 h), Lead EU supervisory authority (72 h)', 'warning', at(0)),
      ev('Vivek Joshi', 'Password reset, sessions revoked, forwarding rules removed', 'success', at(1.5)),
      ev('Vivek Joshi', 'Filed with CERT-In — reference CERT-In/2026/06/1187', 'success', at(4.2)),
      ev('Ananya Iyer', 'GDPR decision: likely to result in a risk → notify the authority', 'warning', at(20)),
      ev('Ananya Iyer', 'GDPR decision: not high risk → no letters to people required', 'warning', at(20.5)),
      ev('Ananya Iyer', 'Filed with Lead EU supervisory authority — reference BlnBDI 521.2026.0611', 'success', at(51)),
      ev('Ananya Iyer', 'Follow-up tasks created: DPIA review for NV-07, vendor risk review for HelpHub Ltd', 'info', at(80)),
      ev('Ananya Iyer', 'Incident closed. Lessons: security keys for the support team; no auto-forwarding', 'success', ago(111)),
    ]
    const juneInc = ctx.store.create(INC, orgId, june, { id: 'inc_nv_2026_01', at: juneAware })
    ctx.store.create('task', orgId, { title: 'Review the DPIA for NV-07 Customer support desk after NV-INC-2026-01', module: 'incidents', refType: 'activity', refId: 'act_nv07', assigneePersonId: 'per_pooja', dueAt: at(80 + 14 * 24), priority: 'high', status: 'done', completedAt: ago(115), completedBy: 'Pooja Shetty' }, { at: at(80), silent: true })
    ctx.store.create('task', orgId, { title: 'Reassess vendor risk for HelpHub Ltd after NV-INC-2026-01', module: 'incidents', refType: 'vendor', refId: 'ven_helphub', assigneePersonId: 'per_ananya', dueAt: at(80 + 14 * 24), priority: 'high', status: 'done', completedAt: ago(113), completedBy: 'Ananya Iyer' }, { at: at(80), silent: true })
    for (const c of syncClocks(ctx, juneInc, juneAware)) {
      if (c.data.ruleKey === 'cert_in') ctx.store.update(c.id, { status: 'filed', filedAt: at(4.2), filedBy: 'Vivek Joshi', reference: 'CERT-In/2026/06/1187', channel: 'Email to incident@cert-in.org.in', notified: { half: at(3) } } as any, { silent: true })
      if (c.data.ruleKey === 'gdpr_sa') ctx.store.update(c.id, { status: 'filed', filedAt: at(51), filedBy: 'Ananya Iyer', reference: 'BlnBDI 521.2026.0611', channel: 'Online form', notified: { half: at(36) } } as any, { silent: true })
    }

    // --- ACTIVE incident: CrashLens reports exposed crash logs (aware 5 hours ago)
    const aware = agoH(5)
    const A = new Date(aware).getTime()
    const ah = (h: number) => iso(A + h * HOUR)
    const sc = scopeFrom(ctx, ['sys_crash'])
    const active: any = {
      ref: 'NV-INC-2026-02',
      title: 'CrashLens reports exposed crash logs',
      description:
        "CrashLens Inc. emailed our security inbox: an attacker used a leaked CrashLens API key to download crash logs from Nirvaya's project between 14 and 19 October. Crash logs hold the device model, OS version, an app install ID and the last screen that was open. No cycle logs, passwords or payment details are in crash logs.",
      source: 'Vendor email (CrashLens security team)',
      reportedBy: 'Vivek Joshi',
      discoveredAt: ah(-0.33),
      awareAt: aware,
      occurredText: '14–19 Oct 2026 (per CrashLens)',
      severity: 'high',
      isCyber: true,
      status: 'open',
      measures: 'Leaked CrashLens API key revoked; crash-log uploads paused in the apps by remote config; CrashLens asked to delete the copied logs and send its forensic report.',
      approxSubjects: 148000,
      approxEu: 27000,
      ...sc,
      decisions: { gdpr: { risk: true, riskReason: 'Install IDs plus the last screen viewed (for example "Pregnancy mode") can reveal health-related app use of identifiable users.', highRisk: null, by: 'Ananya Iyer', at: ah(1) } },
      history: [
        ev('CrashLens Inc.', 'Vendor email received: unauthorised access to crash logs via a leaked API key', 'danger', ah(-0.33)),
        ev('Vivek Joshi', `Incident opened — aware since ${fmtTime(aware)}`, 'danger', ah(0)),
        ev('Secomp', 'Scoped from the inventory: CrashLens crash reporting SDK → NV-02 In-app analytics → device identifiers and system logs; people in India, Germany, France and Spain', 'info', ah(0.02)),
        ev('Secomp', 'Clocks started: CERT-In (6 h), Lead EU supervisory authority (72 h). DPDP Board and Data Principals: not in force until 13 May 2027', 'warning', ah(0.03)),
        ev('Vivek Joshi', 'Leaked API key revoked; crash-log uploads paused in the apps (remote config)', 'success', ah(0.5)),
        ev('Ananya Iyer', 'GDPR decision: likely to result in a risk → notify the authority. Reason: install IDs plus the last screen viewed can reveal health-related app use', 'warning', ah(1)),
        ev('Ananya Iyer', 'Filed with Cyber insurer (Bharat Cyber Assure) — reference CLM-NV-2026-0412', 'success', ah(2)),
        ev('Secomp AI', 'Drafts ready: CERT-In report, notice to the EU authority, letters to users in English, Marathi and German', 'ai', ah(3.5)),
        ev('Vivek Joshi', 'Draft for CERT-In (EN) approved', 'success', ah(4.3)),
      ],
    }
    const inc = ctx.store.create(INC, orgId, active, { id: 'inc_nv_2026_02', at: aware })
    const clocks = syncClocks(ctx, inc, aware)
    for (const c of clocks) if (c.data.ruleKey === 'cert_in') ctx.store.update(c.id, { notified: { half: ah(3) } } as any, { silent: true })
    ctx.store.create(CLK, orgId, { incidentId: inc.id, ruleKey: 'custom_insurer', regime: 'contract', recipient: 'Cyber insurer (Bharat Cyber Assure)', deadlineText: 'Within 24 hours (insurance policy)', deadlineHours: 24, threshold: 'all', content: ['What happened and when', 'Systems affected', 'Estimated people affected', 'Contact person'], dueAt: ah(24), followUpDueAt: null, status: 'filed', filedAt: ah(2), filedBy: 'Ananya Iyer', reference: 'CLM-NV-2026-0412', channel: 'Insurer claims portal', custom: true, notified: {} }, { at: ah(1.8) })
    const byKey = (k: string) => clocks.find((c) => c.data.ruleKey === k)
    const draftRow = (k: string, language: string, status: string, approvedBy?: string, approvedAt?: string) => {
      const c = byKey(k)
      if (!c) return
      ctx.store.create(DRF, orgId, { incidentId: inc.id, clockId: c.id, ruleKey: k, recipient: c.data.recipient, language, bodyMd: draftFor(ctx, ctx.store.get(inc.id)!, c, language), origin: 'ai', status, approvedBy: approvedBy || null, approvedAt: approvedAt || null }, { at: ah(3.5) })
    }
    draftRow('cert_in', 'en', 'approved', 'Vivek Joshi', ah(4.3))
    draftRow('gdpr_sa', 'en', 'draft')
    draftRow('gdpr_subjects', 'de', 'draft')
    draftRow('dpdp_principals', 'en', 'draft')
    draftRow('dpdp_principals', 'mr', 'draft')
    draftRow('dpdp_board', 'en', 'draft')

    // --- regulator register
    const reg = (d: any, at: string) => ctx.store.create(REG, orgId, d, { at })
    reg({ regulator: 'CERT-In', subject: 'Notification: NV-INC-2026-01 Phishing of a support mailbox', direction: 'outbound', receivedAt: at(4.2), responseDueAt: null, status: 'closed', reference: 'CERT-In/2026/06/1187', incidentId: 'inc_nv_2026_01', notes: 'Filed by Vivek Joshi by email.' }, at(4.2))
    reg({ regulator: 'CERT-In', subject: 'Request for logs and indicators of compromise (NV-INC-2026-01)', direction: 'inbound', receivedAt: at(30), responseDueAt: at(30 + 7 * 24), status: 'closed', respondedAt: at(30 + 4 * 24), respondedBy: 'Vivek Joshi', reference: 'CERT-In/2026/06/1187', ownerPersonId: 'per_vivek', incidentId: 'inc_nv_2026_01', notes: 'Sent sign-in logs and the phishing domain.' }, at(30))
    reg({ regulator: 'Berlin Commissioner for Data Protection (BlnBDI)', subject: 'Questions on our June breach notice: number of EU users and measures taken', direction: 'inbound', receivedAt: ago(120), responseDueAt: ago(106), status: 'responded', respondedAt: ago(110), respondedBy: 'Ananya Iyer', reference: 'BlnBDI 521.2026.0611', ownerPersonId: 'per_ananya', incidentId: 'inc_nv_2026_01', notes: 'Replied by email: 60 EU users, no health details, security keys rolled out.' }, ago(120))
    reg({ regulator: 'Hamburg Commissioner for Data Protection (HmbBfDI)', subject: 'Complaint from a user in Hamburg about the Amplio analytics SDK and transfers to the US', direction: 'inbound', receivedAt: ago(5), responseDueAt: ahead(9), status: 'open', reference: 'HmbBfDI 2026-4471', ownerPersonId: 'per_ananya', incidentId: null, notes: 'They ask for the legal basis, the transfer mechanism and our TIA for Amplio (NV-02).' }, ago(5))

    // --- tabletop exercise held in August 2026
    const held = ago(62)
    const tt = tabletopScenario(ctx)
    const ttx = ctx.store.create(
      TTX,
      orgId,
      {
        ...tt,
        status: 'held',
        origin: 'ai',
        scheduledFor: held,
        startedAt: held,
        heldAt: held,
        participantIds: ['per_ananya', 'per_vivek', 'per_pooja', 'per_rhea', 'per_siddharth', 'per_vikram'],
        timings: [
          { minutes: 12, note: 'Pooja saw the email on the on-call phone and opened the incident.', by: 'Rhea Dsouza' },
          { minutes: 25, note: 'Vivek named incident lead; HelpHub integration switched off.', by: 'Rhea Dsouza' },
          { minutes: 70, note: 'Scope took longer — nobody knew HelpHub keeps 90 days of tickets.', by: 'Rhea Dsouza' },
          { minutes: 150, note: 'No holding statement; Vikram had to write one on the spot.', by: 'Rhea Dsouza' },
          { minutes: 230, note: 'CERT-In draft ready and approved in time.', by: 'Rhea Dsouza' },
          { minutes: 1440, note: 'Ananya answered the authority question from the register.', by: 'Rhea Dsouza' },
        ],
        afterActionOrigin: 'ai',
      },
      { id: 'ttx_nv_2026_08', at: ago(70) },
    )
    const md = afterAction(ctx, ttx)
    const t1 = ctx.store.create('task', orgId, { title: 'Add a 24-hour breach notice duty to the HelpHub contract at the next renewal', detail: 'Lesson from the tabletop exercise.', module: 'incidents', refType: 'incidents.tabletop', refId: ttx.id, assigneePersonId: 'per_ananya', dueAt: ahead(20), priority: 'normal', status: 'open' }, { at: ago(61), silent: true })
    const t2 = ctx.store.create('task', orgId, { title: 'Write a press holding statement and agree who may speak to journalists', detail: 'Lesson from the tabletop exercise.', module: 'incidents', refType: 'incidents.tabletop', refId: ttx.id, assigneePersonId: 'per_vikram', dueAt: ago(30), priority: 'normal', status: 'done', completedAt: ago(43), completedBy: 'Vikram Sethi' }, { at: ago(61), silent: true })
    const t3 = ctx.store.create('task', orgId, { title: 'Keep an offline copy of the regulator contact list and the protocol', detail: 'Lesson from the tabletop exercise.', module: 'incidents', refType: 'incidents.tabletop', refId: ttx.id, assigneePersonId: 'per_vivek', dueAt: ahead(5), priority: 'normal', status: 'open' }, { at: ago(61), silent: true })
    ctx.store.update(ttx.id, { afterActionMd: md, actions: [{ text: t1.data.title, ownerPersonId: 'per_ananya', taskId: t1.id }, { text: t2.data.title, ownerPersonId: 'per_vikram', taskId: t2.id }, { text: t3.data.title, ownerPersonId: 'per_vivek', taskId: t3.id }] } as any, { silent: true })
  },
})
