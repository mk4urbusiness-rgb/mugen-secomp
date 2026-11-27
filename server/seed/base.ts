// Base demo data: the firm, demo users, three client orgs and their "spine" records
// (entities, contacts, departments, people, systems, vendors, activities, flows, risks, tasks, findings).
// Ids are readable on purpose (org_nirvaya, act_nv01, per_ananya, sys_analytics, ven_amplio …) — see docs/FOUNDATION-NOTES.md.
import { store } from '../core/store'
import { hashValue } from '../core/util'

const DAY = 86400000
let T0 = Date.now()
export const ago = (days: number, hours = 0) => new Date(T0 - days * DAY - hours * 3600000).toISOString()
export const ahead = (days: number, hours = 0) => new Date(T0 + days * DAY + hours * 3600000).toISOString()

/** Who module seeds act as, per org (the client's privacy manager). */
export const ORG_ACTORS: Record<string, { userId: string; role: string }> = {
  org_nirvaya: { userId: 'usr_ananya', role: 'privacy_manager' },
  org_kaveri: { userId: 'usr_lakshmi', role: 'privacy_manager' },
  org_peridot: { userId: 'usr_neha', role: 'privacy_manager' },
}

function put(type: string, orgId: string | null, id: string, data: any, at?: string) {
  return store.create(type, orgId, data, { id, at: at || ago(30), silent: true })
}

function audit(orgId: string | null, at: string, actor: string, action: string, recType: string, recId: string, summary: string) {
  store.create('audit', orgId, { action, recType, recId, actor, summary }, { at, silent: true })
}

// ------------------------------------------------------------------ firm and users
function seedFirm() {
  put('firm', null, 'firm_secomp', { name: 'Secomp Advisory', city: 'Pune', website: 'https://secomp.demo' }, ago(400))
  const users: Array<[string, string, string, 'admin' | 'consultant' | null, string, number]> = [
    ['usr_midhun', 'Midhun', 'admin@secomp.demo', 'admin', 'Founder · firm admin', 300],
    ['usr_anil', 'Anil Kumar', 'anil@secomp.demo', 'consultant', 'Senior privacy consultant', 299],
    ['usr_ananya', 'Ananya Iyer', 'ananya@nirvaya.demo', null, 'Data Protection Officer', 90],
    ['usr_rhea', 'Rhea Dsouza', 'rhea@nirvaya.demo', null, 'Privacy analyst', 89],
    ['usr_imran', 'Imran Qureshi', 'imran@nirvaya.demo', null, 'Internal auditor', 88],
    ['usr_vikram', 'Vikram Sethi', 'vikram@nirvaya.demo', null, 'Chief Executive Officer', 87],
    ['usr_lakshmi', 'Dr. Lakshmi Rao', 'lakshmi@kaveri.demo', null, 'Chief Privacy Officer', 60],
    ['usr_neha', 'Neha Sharma', 'neha@peridot.demo', null, 'Head of Compliance', 30],
  ]
  for (const [id, name, email, firmRole, title, days] of users) put('user', null, id, { name, email, password: 'demo', firmRole, title }, ago(days))
}

// ------------------------------------------------------------------ helpers for org spine
type PersonRow = [id: string, name: string, title: string, departmentId: string | null, isEmployee?: boolean, extra?: any]

function people(orgId: string, domain: string, rows: PersonRow[], at: string) {
  let i = 0
  for (const [id, name, title, departmentId, isEmployee = true, extra = {}] of rows) {
    const first = name.replace(/^Dr\.\s+/, '').split(' ')[0].toLowerCase()
    const last = name.replace(/^Dr\.\s+/, '').split(' ').slice(-1)[0].toLowerCase()
    const email = extra.email || (isEmployee ? `${first}.${last}@${domain}` : `${first}@example.demo`)
    const phone = extra.phone || `+91 98${String(45000000 + (hashCode(id) % 9999999)).padStart(8, '0')}`
    put('person', orgId, id, { name, email, phone, departmentId, title, isEmployee, managerId: extra.managerId || null, userId: extra.userId || null, company: extra.company || null, country: extra.country || 'IN' }, new Date(new Date(at).getTime() + i++ * 60000).toISOString())
  }
}

function hashCode(s: string) {
  let h = 0
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return h
}

function signed<T extends Record<string, any>>(data: T, at: string, by: string): T {
  const base = { ...data, signedAt: at, signedBy: by }
  return { ...base, signedHash: hashValue({ ...base, signedHash: undefined, status: undefined }) }
}

// ------------------------------------------------------------------ Nirvaya Health
function seedNirvaya() {
  const O = 'org_nirvaya'
  put(
    'org',
    null,
    O,
    {
      name: 'Nirvaya Health',
      slug: 'nirvaya',
      legalName: 'Nirvaya Health Technologies Private Limited',
      country: 'IN',
      city: 'Pune',
      region: 'in',
      sector: 'digital_health',
      size: '150-250',
      employees: 180,
      website: 'https://nirvaya.demo',
      address: 'WorkNest Co-working, Baner Road, Pune 411045, Maharashtra, India',
      description:
        "Women's-health app company in Pune. The Nirvaya Cycle app helps about 780,000 people track periods, fertility and pregnancy — about 620,000 in India and 160,000 in the EU (Germany, France and Spain).",
      serviceLevel: 'managed',
      primaryConsultantId: 'usr_anil',
      dsrPublishedDays: 30,
      catalogVersion: '2026.10',
      setupComplete: true,
      frameworks: ['gdpr', 'dpdp', 'cert_in', 'iso27001', 'soc2'],
      euEstablishment: false,
      brandColor: '#db2777',
      products: [
        { key: 'cycle', name: 'Nirvaya Cycle', text: 'Period, fertility and pregnancy tracking app (iOS and Android). Minimum age 13.' },
        { key: 'insights', name: 'Nirvaya Insights', text: 'ML feature that flags cycle patterns that may suggest PCOS — built with Pune University Hospital.' },
        { key: 'employers', name: 'Nirvaya for Employers', text: 'Premium access for about 38,000 staff at employer customers, with aggregate dashboards.' },
        { key: 'clinics', name: 'Clinic report sharing', text: 'Users can share a cycle report with one of 40 partner fertility clinics.' },
      ],
      facts: {
        usersIndia: 620000,
        usersEu: 160000,
        euCountries: ['DE', 'FR', 'ES'],
        minimumAge: 13,
        staff: 180,
        employerStaff: 38000,
        partnerClinics: 40,
        hosting: 'Google Cloud Mumbai (asia-south1) and Frankfurt (europe-west3)',
        appAgency: 'Pixelcraft Studios LLP (outside agency builds the apps)',
        payments: 'App stores only (Apple App Store, Google Play)',
        certifications: 'ISO 27001 since March 2025; employer customers ask for SOC 2',
      },
    },
    ago(75),
  )

  put('membership', O, 'mem_ananya', { userId: 'usr_ananya', role: 'privacy_manager' }, ago(74, 6))
  put('membership', O, 'mem_rhea', { userId: 'usr_rhea', role: 'privacy_analyst' }, ago(73, 8))
  put('membership', O, 'mem_imran', { userId: 'usr_imran', role: 'auditor' }, ago(72))
  put('membership', O, 'mem_vikram', { userId: 'usr_vikram', role: 'executive' }, ago(71))

  put('entity', O, 'ent_nv_india', { name: 'Nirvaya Health Technologies Private Limited', country: 'IN', kind: 'parent', city: 'Pune', registration: 'CIN U72900PN2019PTC181234' }, ago(75))

  put('contact', O, 'con_nv_dpo', { kind: 'dpo', name: 'Ananya Iyer', email: 'dpo@nirvaya.demo', phone: '+91 20 4000 1100' }, ago(75))
  put('contact', O, 'con_nv_grievance', { kind: 'grievance_officer', name: 'Ananya Iyer', email: 'grievance@nirvaya.demo', phone: '+91 20 4000 1101' }, ago(75))
  put('contact', O, 'con_nv_eurep', { kind: 'eu_representative', name: 'EuroRep Privacy GmbH (Jonas Weber)', email: 'nirvaya@eurorep.demo', phone: '+49 30 5550 2200' }, ago(74))
  put('contact', O, 'con_nv_privacy', { kind: 'privacy_contact', name: 'Nirvaya privacy team', email: 'privacy@nirvaya.demo', phone: '' }, ago(74))

  const deps: Array<[string, string, string | null, string | null]> = [
    ['dep_product', 'Product', null, 'per_rohan'],
    ['dep_cycle_app', 'Cycle App', 'dep_product', 'per_meera'],
    ['dep_growth', 'Growth & Analytics', 'dep_product', 'per_arjun'],
    ['dep_data_science', 'Data Science', null, 'per_nandini'],
    ['dep_insights', 'Insights & ML', 'dep_data_science', 'per_nandini'],
    ['dep_partnerships', 'Partnerships', null, 'per_aditi'],
    ['dep_employer', 'Employer Programmes', 'dep_partnerships', 'per_karan'],
    ['dep_clinic', 'Clinic Partnerships', 'dep_partnerships', 'per_farah'],
    ['dep_engineering', 'Engineering', null, 'per_siddharth'],
    ['dep_platform', 'Platform & Security', 'dep_engineering', 'per_vivek'],
    ['dep_people', 'People', null, 'per_sunita'],
    ['dep_people_ops', 'People Operations', 'dep_people', 'per_sunita'],
    ['dep_cx', 'Customer Experience', null, 'per_pooja'],
    ['dep_support', 'Support Desk', 'dep_cx', 'per_pooja'],
    ['dep_legal', 'Legal & Privacy', null, 'per_ananya'],
  ]
  deps.forEach(([id, name, parentId, headPersonId], i) => put('department', O, id, { name, parentId, headPersonId }, ago(70, 10 - i * 0.5)))

  people(
    O,
    'nirvaya.demo',
    [
      ['per_vikram', 'Vikram Sethi', 'Chief Executive Officer', null, true, { userId: 'usr_vikram', email: 'vikram@nirvaya.demo' }],
      ['per_ananya', 'Ananya Iyer', 'Data Protection Officer', 'dep_legal', true, { userId: 'usr_ananya', email: 'ananya@nirvaya.demo', managerId: 'per_vikram' }],
      ['per_rhea', 'Rhea Dsouza', 'Privacy Analyst', 'dep_legal', true, { userId: 'usr_rhea', email: 'rhea@nirvaya.demo', managerId: 'per_ananya' }],
      ['per_imran', 'Imran Qureshi', 'Internal Auditor', 'dep_legal', true, { userId: 'usr_imran', email: 'imran@nirvaya.demo', managerId: 'per_vikram' }],
      ['per_rohan', 'Rohan Gupta', 'Chief Product Officer', 'dep_product', true, { managerId: 'per_vikram' }],
      ['per_meera', 'Meera Kulkarni', 'Head of Cycle App', 'dep_cycle_app', true, { managerId: 'per_rohan' }],
      ['per_arjun', 'Arjun Deshpande', 'Head of Growth & Analytics', 'dep_growth', true, { managerId: 'per_rohan' }],
      ['per_sahil', 'Sahil Mehra', 'Analytics Lead', 'dep_growth', true, { managerId: 'per_arjun' }],
      ['per_tanvi', 'Tanvi Kulkarni', 'Lifecycle Marketing Manager', 'dep_growth', true, { managerId: 'per_arjun' }],
      ['per_nandini', 'Dr. Nandini Rao', 'Head of Insights & ML', 'dep_insights', true, { managerId: 'per_vikram' }],
      ['per_neelam', 'Neelam Chawla', 'Data Scientist', 'dep_insights', true, { managerId: 'per_nandini' }],
      ['per_aditi', 'Aditi Nair', 'VP Partnerships', 'dep_partnerships', true, { managerId: 'per_vikram' }],
      ['per_karan', 'Karan Bhatia', 'Head of Employer Programmes', 'dep_employer', true, { managerId: 'per_aditi' }],
      ['per_gaurav', 'Gaurav Malhotra', 'Employer Success Manager', 'dep_employer', true, { managerId: 'per_karan' }],
      ['per_farah', 'Dr. Farah Siddiqui', 'Head of Clinic Partnerships', 'dep_clinic', true, { managerId: 'per_aditi' }],
      ['per_lavanya', 'Lavanya Reddy', 'Clinic Partner Manager', 'dep_clinic', true, { managerId: 'per_farah' }],
      ['per_siddharth', 'Siddharth Menon', 'Chief Technology Officer', 'dep_engineering', true, { managerId: 'per_vikram' }],
      ['per_vivek', 'Vivek Joshi', 'Head of Platform & Security', 'dep_platform', true, { managerId: 'per_siddharth' }],
      ['per_aakash', 'Aakash Verma', 'Senior Backend Engineer', 'dep_platform', true, { managerId: 'per_vivek' }],
      ['per_kunal', 'Kunal Shah', 'Data Engineer', 'dep_platform', true, { managerId: 'per_vivek' }],
      ['per_priya', 'Priya Nambiar', 'Security Analyst', 'dep_platform', true, { managerId: 'per_vivek' }],
      ['per_harsh', 'Harsh Patil', 'Mobile Engineer', 'dep_cycle_app', true, { managerId: 'per_meera' }],
      ['per_divya', 'Divya Menon', 'Product Designer', 'dep_cycle_app', true, { managerId: 'per_meera' }],
      ['per_sunita', 'Sunita Pawar', 'Head of People Operations', 'dep_people_ops', true, { managerId: 'per_vikram' }],
      ['per_shreya', 'Shreya Bose', 'HR Business Partner', 'dep_people_ops', true, { managerId: 'per_sunita' }],
      ['per_pooja', 'Pooja Shetty', 'Support Lead', 'dep_support', true, { managerId: 'per_rohan' }],
      ['per_ishaan', 'Ishaan Kapoor', 'Support Agent', 'dep_support', true, { managerId: 'per_pooja' }],
      ['per_anand', 'Dr. Anand Kulkarni', 'Research lead, Pune University Hospital (joint controller for Insights)', null, false, { email: 'anand.kulkarni@puneuniversityhospital.demo', company: 'Pune University Hospital' }],
      ['per_rahul_px', 'Rahul Nair', 'Delivery manager, Pixelcraft Studios (app agency)', null, false, { email: 'rahul@pixelcraft.demo', company: 'Pixelcraft Studios LLP' }],
      ['per_jonas', 'Jonas Weber', 'EU representative, EuroRep Privacy GmbH', null, false, { email: 'jonas.weber@eurorep.demo', company: 'EuroRep Privacy GmbH', country: 'DE', phone: '+49 30 5550 2200' }],
    ],
    ago(69),
  )

  const sys: Array<[string, any]> = [
    ['sys_cycle_backend', { name: 'Cycle app backend', kind: 'application', provider: 'Google Cloud', country: 'IN', region: 'Mumbai (asia-south1)', ownerPersonId: 'per_vivek', hosting: 'cloud', source: 'manual', vendorId: 'ven_gcp', dataCategories: ['identity', 'contact', 'device', 'reproductive_health', 'health'], description: 'API and database behind the Nirvaya Cycle app for users in India. Stores cycle logs, symptoms and predictions.' }],
    ['sys_eu_cluster', { name: 'EU cluster (Frankfurt)', kind: 'application', provider: 'Google Cloud', country: 'DE', region: 'Frankfurt (europe-west3)', ownerPersonId: 'per_vivek', hosting: 'cloud', source: 'manual', vendorId: 'ven_gcp', dataCategories: ['identity', 'contact', 'device', 'reproductive_health', 'health'], description: 'Separate deployment of the Cycle app backend for EU users. Encryption keys are held in the EU.' }],
    ['sys_analytics', { name: 'Amplio Analytics SDK', kind: 'saas', provider: 'Amplio Analytics Inc.', country: 'US', region: 'US (Virginia)', ownerPersonId: 'per_sahil', hosting: 'saas', source: 'discovery', vendorId: 'ven_amplio', dataCategories: ['device', 'behavioural', 'location'], description: 'Product analytics SDK inside the iOS and Android apps. Sends screen views and feature events to Amplio in the US.' }],
    ['sys_crash', { name: 'CrashLens crash reporting SDK', kind: 'saas', provider: 'CrashLens Inc.', country: 'US', region: 'US (Oregon)', ownerPersonId: 'per_harsh', hosting: 'saas', source: 'discovery', vendorId: 'ven_crashlens', dataCategories: ['device', 'system_logs'], description: 'Crash and error reporting SDK in the apps. Crash logs include device model, OS version and an install ID.' }],
    ['sys_support', { name: 'HelpHub support desk', kind: 'saas', provider: 'HelpHub Ltd', country: 'IE', region: 'Dublin, Ireland', ownerPersonId: 'per_pooja', hosting: 'saas', source: 'discovery', vendorId: 'ven_helphub', dataCategories: ['identity', 'contact', 'communications', 'health'], description: 'Ireland-hosted help desk for email and in-app chat tickets. Users sometimes share health details in tickets.' }],
    ['sys_keka', { name: 'Keka HRMS', kind: 'saas', provider: 'Keka Technologies', country: 'IN', region: 'India', ownerPersonId: 'per_sunita', hosting: 'saas', source: 'manual', vendorId: 'ven_keka', dataCategories: ['identity', 'contact', 'employment', 'financial', 'government_id'], description: 'HR, payroll and leave management for Nirvaya staff.' }],
    ['sys_workspace', { name: 'Google Workspace', kind: 'saas', provider: 'Google', country: 'US', region: 'Global', ownerPersonId: 'per_vivek', hosting: 'saas', source: 'manual', vendorId: 'ven_gcp', dataCategories: ['identity', 'contact', 'communications'], description: 'Email, calendar, Drive and Docs for all staff.' }],
    ['sys_bigquery', { name: 'BigQuery warehouse', kind: 'data_warehouse', provider: 'Google Cloud', country: 'IN', region: 'Mumbai (asia-south1)', ownerPersonId: 'per_kunal', hosting: 'cloud', source: 'manual', vendorId: 'ven_gcp', dataCategories: ['device', 'behavioural', 'reproductive_health'], description: 'Analytics warehouse. Nightly export of app events and pseudonymised cycle statistics.' }],
    ['sys_clinic_portal', { name: 'Clinic sharing portal', kind: 'application', provider: 'Google Cloud', country: 'IN', region: 'Mumbai (asia-south1)', ownerPersonId: 'per_farah', hosting: 'cloud', source: 'manual', vendorId: 'ven_gcp', dataCategories: ['identity', 'reproductive_health', 'health'], description: 'Web portal where partner fertility clinics open cycle reports that users chose to share. Links expire after 7 days.' }],
    ['sys_employer_dashboard', { name: 'Employer dashboard', kind: 'application', provider: 'Google Cloud', country: 'IN', region: 'Mumbai (asia-south1)', ownerPersonId: 'per_karan', hosting: 'cloud', source: 'manual', vendorId: 'ven_gcp', dataCategories: ['employment', 'health'], description: 'Aggregate wellbeing dashboards for employer customers. Minimum group size of 50; no individual data.' }],
    ['sys_insights_ml', { name: 'Insights ML pipeline', kind: 'application', provider: 'Google Cloud (Vertex AI)', country: 'IN', region: 'Mumbai (asia-south1)', ownerPersonId: 'per_nandini', hosting: 'cloud', source: 'manual', vendorId: 'ven_gcp', dataCategories: ['reproductive_health', 'health'], description: 'Training and scoring pipeline for the Nirvaya Insights PCOS pattern flag.' }],
    ['sys_newsletter', { name: 'Postwave email platform', kind: 'saas', provider: 'Postwave Communications', country: 'IN', region: 'India', ownerPersonId: 'per_tanvi', hosting: 'saas', source: 'manual', vendorId: 'ven_postwave', dataCategories: ['identity', 'contact'], description: 'Sends the monthly India newsletter to opted-in subscribers.' }],
  ]
  sys.forEach(([id, d], i) => put('system', O, id, d, ago(65, i)))

  const ven: Array<[string, any]> = [
    ['ven_gcp', { name: 'Google Cloud', website: 'https://cloud.google.com', country: 'US', services: 'Cloud hosting (Mumbai and Frankfurt regions), BigQuery, Vertex AI, Google Workspace', role: 'processor', tier: '1', dpaStatus: 'signed', status: 'active', contactName: 'Google Cloud account team', contactEmail: 'cloud-privacy@google.demo', systemIds: ['sys_cycle_backend', 'sys_eu_cluster', 'sys_bigquery', 'sys_clinic_portal', 'sys_employer_dashboard', 'sys_insights_ml', 'sys_workspace'] }],
    ['ven_amplio', { name: 'Amplio Analytics Inc.', website: 'https://amplio.demo', country: 'US', services: 'Product analytics SDK and dashboards', role: 'processor', tier: '1', dpaStatus: 'in_review', status: 'active', contactName: 'Jordan Ellis', contactEmail: 'privacy@amplio.demo', systemIds: ['sys_analytics'] }],
    ['ven_crashlens', { name: 'CrashLens Inc.', website: 'https://crashlens.demo', country: 'US', services: 'Crash and error reporting SDK', role: 'processor', tier: '2', dpaStatus: 'requested', status: 'active', contactName: 'Sam Porter', contactEmail: 'legal@crashlens.demo', systemIds: ['sys_crash'] }],
    ['ven_helphub', { name: 'HelpHub Ltd', website: 'https://helphub.demo', country: 'IE', services: 'Customer support desk (email and chat)', role: 'processor', tier: '2', dpaStatus: 'signed', status: 'active', contactName: 'Aoife Byrne', contactEmail: 'dpo@helphub.demo', systemIds: ['sys_support'] }],
    ['ven_keka', { name: 'Keka Technologies Pvt Ltd', website: 'https://keka.demo', country: 'IN', services: 'HRMS and payroll', role: 'processor', tier: '2', dpaStatus: 'signed', status: 'active', contactName: 'Customer success', contactEmail: 'privacy@keka.demo', systemIds: ['sys_keka'] }],
    ['ven_pixelcraft', { name: 'Pixelcraft Studios LLP', website: 'https://pixelcraft.demo', country: 'IN', services: 'Builds and maintains the iOS and Android apps', role: 'processor', tier: '2', dpaStatus: 'none', status: 'active', contactName: 'Rahul Nair', contactEmail: 'rahul@pixelcraft.demo', systemIds: [] }],
    ['ven_hospital', { name: 'Pune University Hospital', website: 'https://puneuniversityhospital.demo', country: 'IN', services: 'Clinical research partner for Nirvaya Insights', role: 'joint_controller', tier: '1', dpaStatus: 'in_review', status: 'active', contactName: 'Dr. Anand Kulkarni', contactEmail: 'anand.kulkarni@puneuniversityhospital.demo', systemIds: ['sys_insights_ml'] }],
    ['ven_postwave', { name: 'Postwave Communications Pvt Ltd', website: 'https://postwave.demo', country: 'IN', services: 'Email newsletter platform', role: 'processor', tier: '3', dpaStatus: 'signed', status: 'active', contactName: 'Support', contactEmail: 'support@postwave.demo', systemIds: ['sys_newsletter'] }],
  ]
  ven.forEach(([id, d], i) => put('vendor', O, id, d, ago(64, i)))

  // ---- activities NV-01 … NV-07
  const nv01 = signed(
    {
      ref: 'NV-01',
      name: 'Cycle tracking',
      departmentId: 'dep_cycle_app',
      entityId: 'ent_nv_india',
      recordType: 'controller',
      roleConfirmed: true,
      purpose: 'Let users log periods, symptoms, moods and fertility signs so the app can predict their next period and fertile window.',
      description:
        'The core of the Nirvaya Cycle app. Users log cycle data on their phone; it syncs to the Cycle app backend — Google Cloud Mumbai for users in India, Frankfurt for users in the EU. Predictions run on the server. Pune support engineers can open a pseudonymised support console for EU accounts.',
      lawfulBasisGdpr: 'consent',
      lawfulBasisDpdp: 'consent',
      subjectCategories: ['app_users', 'children'],
      dataCategories: ['identity', 'contact', 'device', 'reproductive_health', 'health', 'sex_life'],
      specialCategories: true,
      children: true,
      volumeBand: '100k_1m',
      sources: ['directly_from_subject', 'generated_by_us', 'devices'],
      automatedDecisions: false,
      profiling: true,
      retentionPeriod: 'While the account is active, then 30 days',
      retentionDays: 30,
      retentionTrigger: 'from_last_interaction',
      deletionMethod: 'Deleting the account in the app removes cycle data from the Mumbai and Frankfurt databases within 30 days; backups roll off after 35 days.',
      securityMeasures: 'Encryption at rest and in transit; EU data stays in Frankfurt with EU-held keys; pseudonymised support console; role-based access; ISO 27001 controls.',
      status: 'signed',
      processOwnerPersonId: 'per_meera',
      signingAuthorityPersonId: 'per_vikram',
      systemIds: ['sys_cycle_backend', 'sys_eu_cluster'],
      vendorIds: ['ven_gcp'],
      answers: {
        purpose_category: ['service_delivery'],
        special_condition: 'art9_explicit_consent',
        consent_withdrawal: 'Settings → Privacy → Withdraw consent stops processing and offers deletion.',
        frequency: 'continuous',
        recipient_categories: ['processors'],
        internal_recipients: 'Cycle App team; Platform & Security (pseudonymised support console only)',
        cross_border: true,
        destination_countries: ['IN', 'DE'],
        transfer_mechanism: ['scc'],
        retention_justification: 'Needed to show history and predictions; nothing is kept after the account is closed.',
        systems_note: 'Cycle app backend (Mumbai), EU cluster (Frankfurt)',
        dpia_status: 'completed',
      },
      inferredFields: ['retentionPeriod'],
      version: 2,
      dpiaScore: 5,
    },
    ago(12),
    'Vikram Sethi',
  )

  const acts: Array<[string, any, string]> = [
    ['act_nv01', nv01, ago(62)],
    [
      'act_nv02',
      {
        ref: 'NV-02',
        name: 'In-app analytics',
        departmentId: 'dep_growth',
        entityId: 'ent_nv_india',
        recordType: 'controller',
        roleConfirmed: true,
        purpose: 'Understand how people use the app — screens, features and funnels — so the product team can improve it.',
        description:
          'The Amplio Analytics SDK (US) inside the iOS and Android apps sends usage events straight from phones to Amplio. The CrashLens SDK (US) sends crash reports with device details. Events are also exported nightly to the BigQuery warehouse in Mumbai.',
        lawfulBasisGdpr: 'consent',
        lawfulBasisDpdp: 'consent',
        subjectCategories: ['app_users'],
        dataCategories: ['device', 'behavioural', 'system_logs', 'location'],
        specialCategories: false,
        children: true,
        volumeBand: '100k_1m',
        sources: ['devices', 'generated_by_us'],
        automatedDecisions: false,
        profiling: true,
        retentionPeriod: '25 months in Amplio; 13 months in BigQuery',
        retentionDays: 760,
        retentionTrigger: 'from_collection',
        deletionMethod: 'Amplio deletes events older than 25 months automatically; BigQuery partitions expire after 13 months.',
        securityMeasures: 'SDK set to drop IP addresses; user IDs pseudonymised; access limited to the analytics team.',
        status: 'flow_mapping',
        processOwnerPersonId: 'per_sahil',
        signingAuthorityPersonId: 'per_rohan',
        systemIds: ['sys_analytics', 'sys_crash', 'sys_bigquery'],
        vendorIds: ['ven_amplio', 'ven_crashlens', 'ven_gcp'],
        answers: {
          purpose_category: ['analytics'],
          frequency: 'continuous',
          recipient_categories: ['processors'],
          processors_note: 'Amplio Analytics Inc. (US) and CrashLens Inc. (US) act as processors.',
          cross_border: true,
          destination_countries: ['US'],
          transfer_mechanism: ['scc', 'dpdp_permitted'],
          retention_justification: 'Year-on-year comparison of feature use.',
          dpia_status: 'in_progress',
        },
        inferredFields: ['dataCategories', 'retentionPeriod'],
        version: 1,
        signedAt: null,
        signedBy: null,
        signedHash: null,
        dpiaScore: 5,
      },
      ago(61),
    ],
    [
      'act_nv03',
      {
        ref: 'NV-03',
        name: 'Nirvaya Insights (PCOS pattern flag)',
        departmentId: 'dep_insights',
        entityId: 'ent_nv_india',
        recordType: 'joint_controller',
        roleConfirmed: true,
        roleHistory: [
          { at: ago(40), from: null, to: 'unknown', by: 'Dr. Nandini Rao', note: 'Not sure who decides — the hospital designs the study with us.' },
          { at: ago(20), from: 'unknown', to: 'joint_controller', by: 'Ananya Iyer', note: 'Pune University Hospital decides the research questions and model design with us: joint controllers (GDPR Art. 26). Arrangement drafted.' },
        ],
        purpose: 'Flag cycle patterns that may suggest PCOS so the user can talk to a doctor, and improve the model with the hospital research team.',
        description:
          'Machine-learning feature built with Pune University Hospital. Uses cycle length, symptoms and optional weight to show a "talk to a doctor" prompt. The hospital research team receives pseudonymised training data under a joint-controller arrangement.',
        lawfulBasisGdpr: 'consent',
        lawfulBasisDpdp: 'consent',
        subjectCategories: ['app_users', 'research_participants'],
        dataCategories: ['reproductive_health', 'health', 'device', 'behavioural'],
        specialCategories: true,
        children: false,
        volumeBand: '100k_1m',
        sources: ['directly_from_subject', 'generated_by_us'],
        automatedDecisions: false,
        profiling: true,
        retentionPeriod: 'Training snapshots kept for 3 years for model validation',
        retentionDays: 1095,
        retentionTrigger: 'from_collection',
        deletionMethod: 'Snapshots are deleted at the end of the 3-year research period; users who withdraw consent are left out of the next snapshot.',
        securityMeasures: 'Pseudonymised training data; hospital access only through a secure research enclave; model output wording reviewed by clinicians.',
        status: 'evaluation',
        processOwnerPersonId: 'per_nandini',
        signingAuthorityPersonId: 'per_vikram',
        systemIds: ['sys_insights_ml', 'sys_bigquery'],
        vendorIds: ['ven_hospital', 'ven_gcp'],
        answers: {
          purpose_category: ['service_delivery', 'research'],
          special_condition: 'art9_explicit_consent',
          controller_names: 'Pune University Hospital (joint controller)',
          frequency: 'monthly',
          recipient_categories: ['joint_controllers', 'processors'],
          cross_border: true,
          destination_countries: ['IN'],
          transfer_mechanism: ['scc'],
          dpia_status: 'in_progress',
        },
        inferredFields: ['recordType'],
        version: 1,
        signedAt: null,
        signedBy: null,
        signedHash: null,
        dpiaScore: 5,
      },
      ago(58),
    ],
    [
      'act_nv04',
      {
        ref: 'NV-04',
        name: 'Nirvaya for Employers',
        departmentId: 'dep_employer',
        entityId: 'ent_nv_india',
        recordType: 'controller',
        roleConfirmed: true,
        purpose: 'Offer the app to staff of employer customers and give employers aggregate wellbeing dashboards.',
        description:
          'About 38,000 staff at partner employers get premium access. Employers only see aggregate dashboards (minimum group of 50, no individual data). Pune account managers also support EU employers from India.',
        lawfulBasisGdpr: 'consent',
        lawfulBasisDpdp: 'consent',
        subjectCategories: ['app_users', 'employees'],
        dataCategories: ['identity', 'contact', 'employment', 'reproductive_health', 'health'],
        specialCategories: true,
        children: false,
        volumeBand: '10k_100k',
        sources: ['directly_from_subject', 'another_controller'],
        automatedDecisions: false,
        profiling: false,
        retentionPeriod: 'For the length of the employer contract plus 90 days',
        retentionDays: 90,
        retentionTrigger: 'from_contract_end',
        deletionMethod: 'Employer eligibility lists are deleted 90 days after the contract ends; staff keep their own accounts unless they delete them.',
        securityMeasures: 'Aggregation with a minimum group size of 50; no row-level exports; employer admins sign in with SSO.',
        status: 'submitted',
        submittedAt: ago(1, 3),
        processOwnerPersonId: 'per_karan',
        signingAuthorityPersonId: 'per_aditi',
        systemIds: ['sys_employer_dashboard', 'sys_cycle_backend', 'sys_eu_cluster'],
        vendorIds: ['ven_gcp'],
        answers: {
          purpose_category: ['service_delivery'],
          frequency: 'continuous',
          recipient_categories: ['processors'],
          cross_border: true,
          destination_countries: ['IN'],
          transfer_mechanism: ['none_yet'],
          dpia_status: 'required',
        },
        inferredFields: [],
        version: 1,
        signedAt: null,
        signedBy: null,
        signedHash: null,
        dpiaScore: 3,
        dpiaScoreAi: 5,
        dpiaScoreNote: 'AI suggested 5 (health data about employees). Ananya Iyer corrected it to 3: employers only ever see aggregates of 50 or more people.',
      },
      ago(55),
    ],
    [
      'act_nv05',
      {
        ref: 'NV-05',
        name: 'India newsletter',
        departmentId: 'dep_growth',
        entityId: 'ent_nv_india',
        recordType: 'controller',
        roleConfirmed: true,
        purpose: 'Send a monthly wellbeing newsletter and product news to subscribers in India.',
        description: 'Opt-in newsletter for users in India. Email address and first name only; sent through Postwave.',
        lawfulBasisGdpr: 'not_applicable',
        lawfulBasisDpdp: 'consent',
        subjectCategories: ['app_users', 'prospects'],
        dataCategories: ['identity', 'contact'],
        specialCategories: false,
        children: false,
        volumeBand: '100k_1m',
        sources: ['directly_from_subject'],
        automatedDecisions: false,
        profiling: false,
        retentionPeriod: 'Until the person unsubscribes, then 30 days',
        retentionDays: 30,
        retentionTrigger: 'from_last_interaction',
        deletionMethod: 'Unsubscribed contacts are deleted from Postwave after 30 days.',
        securityMeasures: 'Double opt-in; consent records kept; access limited to the lifecycle marketing team.',
        status: 'approved',
        approvedAt: ago(2),
        approvedBy: 'Ananya Iyer',
        processOwnerPersonId: 'per_tanvi',
        signingAuthorityPersonId: 'per_vikram',
        systemIds: ['sys_newsletter'],
        vendorIds: ['ven_postwave'],
        answers: {
          purpose_category: ['marketing'],
          consent_withdrawal: 'Unsubscribe link in every email, and a toggle in the app.',
          frequency: 'monthly',
          recipient_categories: ['processors'],
          cross_border: false,
          dpia_status: 'not_required',
        },
        inferredFields: [],
        version: 1,
        signedAt: null,
        signedBy: null,
        signedHash: null,
        dpiaScore: 1,
      },
      ago(50),
    ],
    [
      'act_nv06',
      {
        ref: 'NV-06',
        name: 'Clinic report sharing',
        departmentId: 'dep_clinic',
        entityId: 'ent_nv_india',
        recordType: 'controller',
        roleConfirmed: true,
        purpose: 'Let users share a cycle report with their fertility clinic when they choose to.',
        description: 'Users can send a cycle report to one of 40 partner fertility clinics through the clinic sharing portal. Each share is a one-off choice by the user.',
        lawfulBasisGdpr: 'consent',
        lawfulBasisDpdp: 'consent',
        subjectCategories: ['app_users', 'patients', 'clinicians'],
        dataCategories: ['identity', 'contact', 'reproductive_health', 'health'],
        specialCategories: true,
        children: false,
        volumeBand: '10k_100k',
        sources: ['directly_from_subject'],
        automatedDecisions: false,
        profiling: false,
        retentionPeriod: '',
        retentionDays: null,
        retentionTrigger: '',
        deletionMethod: '',
        securityMeasures: 'Share links expire after 7 days; clinics sign a data-sharing agreement.',
        status: 'in_progress',
        processOwnerPersonId: 'per_farah',
        signingAuthorityPersonId: 'per_aditi',
        systemIds: ['sys_clinic_portal'],
        vendorIds: ['ven_gcp'],
        answers: { purpose_category: ['service_delivery'], recipient_categories: ['healthcare_providers'], cross_border: false, dpia_status: 'in_progress' },
        inferredFields: [],
        version: 1,
        signedAt: null,
        signedBy: null,
        signedHash: null,
        dpiaScore: 2,
        dpiaChosen: true,
        dpiaScoreNote: 'Score 2 means a DPIA is optional. Ananya chose to do one because clinics receive reproductive-health data.',
      },
      ago(45),
    ],
    [
      'act_nv07',
      {
        ref: 'NV-07',
        name: 'Customer support desk',
        departmentId: 'dep_support',
        entityId: 'ent_nv_india',
        recordType: 'controller',
        roleConfirmed: false,
        purpose: 'Answer questions and complaints from app users by email and in-app chat.',
        description: 'Added later, after discovery found the HelpHub support desk (hosted in Ireland). Tickets can contain health details that users choose to share.',
        lawfulBasisGdpr: 'contract',
        lawfulBasisDpdp: 'voluntary_disclosure',
        subjectCategories: ['app_users', 'customers'],
        dataCategories: ['identity', 'contact', 'communications', 'health'],
        specialCategories: true,
        children: false,
        volumeBand: '10k_100k',
        sources: ['directly_from_subject'],
        automatedDecisions: false,
        profiling: false,
        retentionPeriod: '',
        retentionDays: null,
        retentionTrigger: '',
        deletionMethod: '',
        securityMeasures: '',
        status: 'draft',
        processOwnerPersonId: 'per_pooja',
        signingAuthorityPersonId: 'per_rohan',
        systemIds: ['sys_support'],
        vendorIds: ['ven_helphub'],
        answers: {},
        inferredFields: ['dataCategories', 'lawfulBasisGdpr', 'lawfulBasisDpdp'],
        version: 1,
        signedAt: null,
        signedBy: null,
        signedHash: null,
        origin: 'discovery',
      },
      ago(9),
    ],
  ]
  for (const [id, d, at] of acts) put('activity', O, id, d, at)

  // ---- flows
  const flows: Array<[string, any]> = [
    [
      'flow_nv01_fra_pune',
      {
        activityId: 'act_nv01',
        sourceType: 'system',
        sourceId: 'sys_eu_cluster',
        sourceLabel: 'EU cluster (Frankfurt)',
        destType: 'entity',
        destId: 'ent_nv_india',
        destLabel: 'Support engineers in Pune',
        sourceCountry: 'DE',
        destCountry: 'IN',
        dataCategories: ['identity', 'reproductive_health', 'health'],
        mechanism: 'scc',
        regime: 'gdpr',
        description: 'Pune support engineers open a pseudonymised support console for EU accounts. The data stays in Frankfurt; access is remote.',
        transferStatus: 'tia_concluded',
        tia: {
          status: 'concluded',
          conclusion: 'The transfer can continue with supplementary measures.',
          measures: ['Pseudonymised support console', 'Encryption keys held in the EU', 'Access logged and reviewed monthly'],
          residualRisk: 'medium',
          concludedAt: ago(15),
          concludedBy: 'Ananya Iyer',
        },
      },
    ],
    [
      'flow_nv02_eu_us',
      {
        activityId: 'act_nv02',
        sourceType: 'external',
        sourceId: null,
        sourceLabel: "App on EU users' phones",
        destType: 'vendor',
        destId: 'ven_amplio',
        destLabel: 'Amplio Analytics Inc. (US)',
        sourceCountry: 'DE',
        destCountry: 'US',
        dataCategories: ['device', 'behavioural', 'location'],
        mechanism: 'scc',
        regime: 'gdpr',
        description: "Usage events go straight from EU users' phones to Amplio in the US.",
        transferStatus: 'tia_required',
        tia: { status: 'draft', startedAt: ago(4), startedBy: 'Rhea Dsouza' },
      },
    ],
    [
      'flow_nv02_in_us',
      {
        activityId: 'act_nv02',
        sourceType: 'external',
        sourceId: null,
        sourceLabel: "App on Indian users' phones",
        destType: 'vendor',
        destId: 'ven_amplio',
        destLabel: 'Amplio Analytics Inc. (US)',
        sourceCountry: 'IN',
        destCountry: 'US',
        dataCategories: ['device', 'behavioural', 'location'],
        mechanism: 'dpdp_permitted',
        regime: 'dpdp',
        description: "Usage events from Indian users' phones to Amplio in the US.",
        transferStatus: 'allowed',
        note: "DPDP allows transfers to any country the government has not restricted (s.16). The US is not restricted.",
      },
    ],
    [
      'flow_nv02_crash_us',
      {
        activityId: 'act_nv02',
        sourceType: 'external',
        sourceId: null,
        sourceLabel: "App on Indian users' phones",
        destType: 'vendor',
        destId: 'ven_crashlens',
        destLabel: 'CrashLens Inc. (US)',
        sourceCountry: 'IN',
        destCountry: 'US',
        dataCategories: ['device', 'system_logs'],
        mechanism: 'dpdp_permitted',
        regime: 'dpdp',
        description: 'Crash logs with device model, OS version and install ID go to CrashLens servers in the US.',
        transferStatus: 'restricted',
        restrictionReason: 'CERT-In Directions (April 2022) require ICT system logs to be kept in India for 180 days. Crash logs are only stored by CrashLens in the US.',
        localisationRule: 'cert_in_logs',
      },
    ],
    [
      'flow_nv04_fra_pune',
      {
        activityId: 'act_nv04',
        sourceType: 'system',
        sourceId: 'sys_eu_cluster',
        sourceLabel: 'EU cluster (Frankfurt)',
        destType: 'entity',
        destId: 'ent_nv_india',
        destLabel: 'Employer account managers in Pune',
        sourceCountry: 'DE',
        destCountry: 'IN',
        dataCategories: ['identity', 'contact', 'employment'],
        mechanism: 'none',
        regime: 'gdpr',
        description: 'Pune account managers open eligibility lists and support tickets of EU employer customers.',
        transferStatus: 'restricted',
        restrictionReason: 'No transfer mechanism is in place. India has no EU adequacy decision, so SCCs (or another Art. 46 tool) are needed before Pune staff can access this data.',
      },
    ],
    [
      'flow_nv07_in_ie',
      {
        activityId: 'act_nv07',
        sourceType: 'external',
        sourceId: null,
        sourceLabel: 'Users in India (email and in-app chat)',
        destType: 'vendor',
        destId: 'ven_helphub',
        destLabel: 'HelpHub support desk (Ireland)',
        sourceCountry: 'IN',
        destCountry: 'IE',
        dataCategories: ['identity', 'contact', 'communications', 'health'],
        mechanism: 'dpdp_permitted',
        regime: 'dpdp',
        description: 'Support tickets from Indian users are stored by HelpHub in Ireland.',
        transferStatus: 'allowed',
      },
    ],
    [
      'flow_nv07_ie_in',
      {
        activityId: 'act_nv07',
        sourceType: 'vendor',
        sourceId: 'ven_helphub',
        sourceLabel: 'HelpHub support desk (Ireland)',
        destType: 'entity',
        destId: 'ent_nv_india',
        destLabel: 'Support agents in Pune',
        sourceCountry: 'IE',
        destCountry: 'IN',
        dataCategories: ['identity', 'contact', 'communications', 'health'],
        mechanism: 'scc',
        regime: 'gdpr',
        description: "Pune support agents read EU users' tickets stored in Ireland.",
        transferStatus: 'tia_required',
        tia: { status: 'required' },
      },
    ],
  ]
  flows.forEach(([id, d], i) => put('flow', O, id, d, ago(30 - i)))

  // ---- risks
  const risks: Array<[string, any]> = [
    ['risk_nv_under18', { sourceModule: 'dpia', sourceType: 'activity', sourceId: 'act_nv01', title: 'Under-18 users onboard without verifiable parental consent', description: "The app accepts users from age 13 but only asks for a birth year. DPDP s.9 needs verifiable consent from a parent for anyone under 18, and Germany sets the GDPR age of consent at 16.", likelihood: 5, impact: 4, score: 20, treatment: 'Add an age gate and a verifiable parental-consent flow before under-18 users can log health data.', ownerPersonId: 'per_meera', status: 'open', origin: 'human' }],
    ['risk_nv_health_analytics', { sourceModule: 'assurance', sourceType: 'finding', sourceId: 'fnd_nv02_health', title: 'Health events reach the US analytics SDK', description: 'Event names and properties such as "period_logged" and "symptom_added: cramps" are sent to Amplio Analytics, breaking the rule that no health data goes to analytics SDKs.', likelihood: 4, impact: 5, score: 20, treatment: 'Strip health event names and properties in the app before they reach Amplio; switch to an allow-list of events.', ownerPersonId: 'per_sahil', status: 'open', origin: 'human' }],
    ['risk_nv_eu_us', { sourceModule: 'flows', sourceType: 'flow', sourceId: 'flow_nv02_eu_us', title: "EU users' usage data goes to the US without a finished transfer assessment", description: 'SCCs are signed with Amplio but the transfer impact assessment is still a draft.', likelihood: 3, impact: 4, score: 12, treatment: 'Finish the TIA; check whether Amplio is certified under the EU–US Data Privacy Framework.', ownerPersonId: 'per_rhea', status: 'open', origin: 'human' }],
    ['risk_nv_crash_logs', { sourceModule: 'flows', sourceType: 'flow', sourceId: 'flow_nv02_crash_us', title: 'Crash logs leave India despite the CERT-In log-keeping rule', description: 'CERT-In requires logs to be kept in India for 180 days; CrashLens stores them only in the US.', likelihood: 3, impact: 3, score: 9, treatment: 'Turn on CrashLens India data residency, or mirror crash logs to the Mumbai log store for 180 days.', ownerPersonId: 'per_vivek', status: 'open', origin: 'human' }],
    ['risk_nv_insights_wrong', { sourceModule: 'dpia', sourceType: 'activity', sourceId: 'act_nv03', title: 'A wrong PCOS flag could worry users or delay care', description: 'False positives may cause anxiety; false negatives may give false comfort.', likelihood: 3, impact: 4, score: 12, treatment: 'Clinician-reviewed wording, a clear "this is not a diagnosis" message and an easy route to a doctor.', ownerPersonId: 'per_nandini', status: 'open', origin: 'human' }],
    ['risk_nv_employer_reid', { sourceModule: 'dpia', sourceType: 'activity', sourceId: 'act_nv04', title: 'Employer dashboards could identify staff in small teams', description: 'Filters by team or location could narrow a group below a safe size.', likelihood: 2, impact: 4, score: 8, treatment: 'Keep the minimum group size of 50 and block filters that go below it.', ownerPersonId: 'per_karan', status: 'mitigated', origin: 'human' }],
    ['risk_nv_agency_access', { sourceModule: 'vendors', sourceType: 'vendor', sourceId: 'ven_pixelcraft', title: 'App agency has production access without a signed DPA', description: 'Pixelcraft Studios engineers can reach the production backend, but no data processing agreement is signed.', likelihood: 3, impact: 3, score: 9, treatment: 'Sign a DPA with Pixelcraft Studios and remove standing production access.', ownerPersonId: 'per_siddharth', status: 'proposed', origin: 'ai' }],
  ]
  risks.forEach(([id, d], i) => put('risk', O, id, d, ago(25 - i * 2)))

  put('requirement', O, 'req_nv_no_health_analytics', {
    title: 'No health data may go to analytics SDKs',
    text: 'Health, cycle, symptom, pregnancy or fertility information must never be sent to third-party analytics or crash-reporting SDKs — not in event names, event properties or user attributes.',
    source: 'custom',
    domain: 'security',
    ownerPersonId: 'per_ananya',
    status: 'active',
    appliesTo: ['act_nv02'],
    addedBy: 'Ananya Iyer',
    reason: 'Board decision after the 2025 femtech privacy reports.',
  }, ago(40))

  put('finding', O, 'fnd_nv02_health', {
    title: 'Health events found in the analytics data',
    entityType: 'activity',
    entityId: 'act_nv02',
    severity: 'high',
    text: 'Sample of 2,000 Amplio events from 1–7 October: 312 carried health details, in event names such as "period_logged", "symptom_added: cramps" and "pregnancy_mode_on". The NV-02 record says no health data goes to analytics, and the custom requirement forbids it.',
    status: 'open',
    raisedBy: 'Imran Qureshi',
    raisedByUserId: 'usr_imran',
    requirementId: 'req_nv_no_health_analytics',
    response: '',
    dueAt: ahead(5),
  }, ago(3))

  const tasks: Array<[string, any, string]> = [
    ['task_nv_review_nv04', { title: 'Review the Employer programme record (NV-04)', detail: 'Karan Bhatia submitted NV-04. Check the answers, then move it on to flow mapping.', module: 'ropa', refType: 'activity', refId: 'act_nv04', assigneeUserId: 'usr_ananya', assigneePersonId: 'per_ananya', dueAt: ahead(2), priority: 'high', status: 'open' }, ago(1, 3)],
    ['task_nv_finding', { title: 'Respond to the audit finding on in-app analytics', detail: 'Imran found health events in the Amplio data. Agree a fix with Sahil Mehra and reply to the finding.', module: 'assurance', refType: 'finding', refId: 'fnd_nv02_health', assigneeUserId: 'usr_ananya', assigneePersonId: 'per_sahil', dueAt: ahead(5), priority: 'urgent', status: 'open' }, ago(3)],
    ['task_nv_tia', { title: 'Finish the transfer assessment for EU → US analytics', detail: 'The TIA for flow_nv02_eu_us is a draft. Complete the questions on US surveillance law and supplementary measures.', module: 'flows', refType: 'flow', refId: 'flow_nv02_eu_us', assigneeUserId: 'usr_rhea', assigneePersonId: 'per_rhea', dueAt: ahead(7), priority: 'high', status: 'open' }, ago(4)],
    ['task_nv_nv06', { title: 'Finish the questions for Clinic report sharing (NV-06)', detail: 'Retention and deletion answers are still empty.', module: 'ropa', refType: 'activity', refId: 'act_nv06', assigneePersonId: 'per_farah', dueAt: ahead(3), priority: 'normal', status: 'open' }, ago(6)],
    ['task_nv_sign_nv05', { title: 'Sign the India newsletter record (NV-05)', detail: 'Approved by Ananya Iyer. Your signature makes it final.', module: 'ropa', refType: 'activity', refId: 'act_nv05', assigneeUserId: 'usr_vikram', assigneePersonId: 'per_vikram', dueAt: ahead(4), priority: 'normal', status: 'open' }, ago(2)],
    ['task_nv_agegate', { title: 'Plan the age gate and parental-consent flow', detail: 'Treatment for the risk "Under-18 users onboard without verifiable parental consent" (score 20).', module: 'dpia', refType: 'risk', refId: 'risk_nv_under18', assigneePersonId: 'per_meera', dueAt: ahead(14), priority: 'high', status: 'open' }, ago(8)],
    ['task_nv_crash', { title: 'Ask CrashLens about India data residency', detail: 'Needed to meet the CERT-In 180-day log rule.', module: 'vendors', refType: 'vendor', refId: 'ven_crashlens', assigneeUserId: 'usr_rhea', assigneePersonId: 'per_rhea', dueAt: ago(1), priority: 'normal', status: 'open' }, ago(10)],
    ['task_nv_nv07', { title: 'Send the Customer support desk record (NV-07) to its process owner', detail: 'Discovery found HelpHub. Ask Pooja Shetty to complete the record.', module: 'ropa', refType: 'activity', refId: 'act_nv07', assigneeUserId: 'usr_rhea', assigneePersonId: 'per_rhea', dueAt: ahead(6), priority: 'normal', status: 'open' }, ago(9)],
    ['task_nv_joint', { title: 'Confirm the joint-controller role with Pune University Hospital', detail: 'Resolved: joint controllers. Arrangement drafted.', module: 'ropa', refType: 'activity', refId: 'act_nv03', assigneeUserId: 'usr_ananya', assigneePersonId: 'per_ananya', dueAt: ago(18), priority: 'high', status: 'done', completedAt: ago(20), completedBy: 'Ananya Iyer' }, ago(30)],
  ]
  for (const [id, d, at] of tasks) put('task', O, id, d, at)

  // Curated history for the activity log (automatic audit records are switched off while seeding).
  const H: Array<[number, number, string, string, string, string, string]> = [
    [75, 2, 'Anil Kumar', 'create', 'org', O, 'Created client "Nirvaya Health"'],
    [74, 5, 'Anil Kumar', 'create', 'membership', 'mem_ananya', 'Added Ananya Iyer as privacy manager'],
    [73, 4, 'Ananya Iyer', 'create', 'membership', 'mem_rhea', 'Added Rhea Dsouza as privacy analyst'],
    [70, 6, 'Ananya Iyer', 'import', 'department', 'dep_product', 'Imported 15 departments and their heads'],
    [69, 3, 'Rhea Dsouza', 'import', 'person', 'per_meera', 'Imported 30 people from the HR export'],
    [65, 2, 'Rhea Dsouza', 'create', 'system', 'sys_cycle_backend', 'Added 12 systems to the inventory'],
    [62, 1, 'Meera Kulkarni', 'update', 'activity', 'act_nv01', 'Submitted "NV-01 Cycle tracking" through her private link'],
    [40, 4, 'Dr. Nandini Rao', 'update', 'activity', 'act_nv03', 'Marked the role of "NV-03 Nirvaya Insights" as "not sure"'],
    [20, 2, 'Ananya Iyer', 'update', 'activity', 'act_nv03', 'Resolved the role of NV-03 as joint controller with Pune University Hospital'],
    [15, 6, 'Ananya Iyer', 'update', 'flow', 'flow_nv01_fra_pune', 'Concluded the transfer assessment Frankfurt → Pune (residual risk medium)'],
    [12, 3, 'Vikram Sethi', 'sign', 'activity', 'act_nv01', 'Signed "NV-01 Cycle tracking" (version 2)'],
    [9, 5, 'Rhea Dsouza', 'create', 'activity', 'act_nv07', 'Added "NV-07 Customer support desk" after discovery found HelpHub'],
    [8, 2, 'Ananya Iyer', 'create', 'risk', 'risk_nv_under18', 'Raised risk "Under-18 users onboard without verifiable parental consent" (score 20)'],
    [4, 6, 'Rhea Dsouza', 'update', 'flow', 'flow_nv02_eu_us', 'Started the transfer assessment EU → US (Amplio Analytics)'],
    [3, 1, 'Imran Qureshi', 'create', 'finding', 'fnd_nv02_health', 'Raised a high finding on NV-02: health events found in the analytics data'],
    [2, 4, 'Ananya Iyer', 'update', 'activity', 'act_nv05', 'Approved "NV-05 India newsletter" — waiting for Vikram Sethi to sign'],
    [1, 3, 'Karan Bhatia', 'update', 'activity', 'act_nv04', 'Submitted "NV-04 Nirvaya for Employers" through his private link'],
    [1, 2, 'Ananya Iyer', 'update', 'activity', 'act_nv04', 'Corrected the DPIA score of NV-04 from 5 (AI suggestion) to 3'],
  ]
  for (const [d, h, actor, action, recType, recId, summary] of H) audit(O, ago(d, h), actor, action, recType, recId, summary)

  store.create('outbox', O, { to: 'ananya@nirvaya.demo', subject: 'Welcome to Secomp — your Nirvaya Health workspace is ready', body: "Hi Ananya,\n\nI've set up **Nirvaya Health** on Secomp. You can sign in with this email address (demo password **demo**).\n\nFirst steps:\n\n1. Check the client profile and contacts\n2. Import your departments and people\n3. Start the gap assessment\n\nAnil Kumar\nSecomp Advisory", kind: 'invite', link: '/login', orgName: 'Nirvaya Health' }, { at: ago(74, 4), silent: true })
  store.create('outbox', O, { to: 'vikram@nirvaya.demo', subject: 'Nirvaya Health: NV-05 India newsletter is ready for your signature', body: 'Hi Vikram,\n\nAnanya Iyer approved the record **NV-05 India newsletter**. As the signing authority, please review and sign it.\n\n[Open the record](/o/org_nirvaya/ropa/act_nv05)\n\nThe Nirvaya Health privacy team', kind: 'notice', link: '/o/org_nirvaya/ropa/act_nv05', orgName: 'Nirvaya Health' }, { at: ago(2, 3), silent: true })
}

// ------------------------------------------------------------------ Kaveri Lifeline Hospitals
function seedKaveri() {
  const O = 'org_kaveri'
  put('org', null, O, {
    name: 'Kaveri Lifeline Hospitals',
    slug: 'kaveri',
    legalName: 'Kaveri Lifeline Hospitals Limited',
    country: 'IN',
    city: 'Bengaluru',
    region: 'in',
    sector: 'healthcare',
    size: '1000+',
    employees: 2400,
    website: 'https://kaveri.demo',
    address: '14 Cunningham Road, Bengaluru 560052, Karnataka, India',
    description: 'Hospital group in Bengaluru with four hospitals and a liaison office in Frankfurt that looks after patients travelling from Germany.',
    serviceLevel: 'managed',
    primaryConsultantId: 'usr_anil',
    dsrPublishedDays: 30,
    catalogVersion: '2026.10',
    setupComplete: true,
    frameworks: ['gdpr', 'dpdp', 'cert_in', 'iso27001', 'soc2'],
    otherFrameworks: ['PCI DSS (card terminals)'],
    euEstablishment: true,
    brandColor: '#0d9488',
    facts: { hospitals: 4, beds: 1150, staff: 2400, frankfurtOffice: 'Liaison office for patients from Germany', cardTerminals: 38 },
  }, ago(55))
  put('membership', O, 'mem_lakshmi', { userId: 'usr_lakshmi', role: 'privacy_manager' }, ago(54))

  put('entity', O, 'ent_kv_india', { name: 'Kaveri Lifeline Hospitals Limited', country: 'IN', kind: 'parent', city: 'Bengaluru' }, ago(55))
  put('entity', O, 'ent_kv_frankfurt', { name: 'Kaveri Lifeline Hospitals — Frankfurt Liaison Office', country: 'DE', kind: 'liaison_office', city: 'Frankfurt am Main' }, ago(55))
  put('contact', O, 'con_kv_dpo', { kind: 'dpo', name: 'Dr. Lakshmi Rao', email: 'dpo@kaveri.demo', phone: '+91 80 4100 2200' }, ago(55))
  put('contact', O, 'con_kv_grievance', { kind: 'grievance_officer', name: 'Kavya Raman', email: 'grievance@kaveri.demo', phone: '+91 80 4100 2201' }, ago(55))
  put('contact', O, 'con_kv_privacy', { kind: 'privacy_contact', name: 'Privacy Office', email: 'privacy@kaveri.demo', phone: '' }, ago(55))

  const deps: Array<[string, string, string | null, string | null]> = [
    ['dep_kv_clinical', 'Clinical Services', null, 'per_kv_suresh'],
    ['dep_kv_critical', 'Critical Care', 'dep_kv_clinical', 'per_kv_deepa'],
    ['dep_kv_trials', 'Clinical Trials Unit', 'dep_kv_clinical', 'per_kv_vinay'],
    ['dep_kv_patient', 'Patient Services', 'dep_kv_clinical', 'per_kv_kavya'],
    ['dep_kv_ops', 'Operations', null, 'per_kv_ramesh'],
    ['dep_kv_security', 'Security & Facilities', 'dep_kv_ops', 'per_kv_ramesh'],
    ['dep_kv_billing', 'Billing & Payments', 'dep_kv_ops', 'per_kv_naveen'],
    ['dep_kv_it', 'Information Technology', null, 'per_kv_anjali'],
    ['dep_kv_infosec', 'IT Security', 'dep_kv_it', 'per_kv_farhan'],
    ['dep_kv_hr', 'Human Resources', null, 'per_kv_shalini'],
    ['dep_kv_privacy', 'Privacy Office', null, 'per_kv_lakshmi'],
    ['dep_kv_frankfurt', 'Frankfurt Liaison Office', null, 'per_kv_thomas'],
  ]
  deps.forEach(([id, name, parentId, headPersonId], i) => put('department', O, id, { name, parentId, headPersonId }, ago(52, 10 - i * 0.5)))

  people(O, 'kaveri.demo', [
    ['per_kv_lakshmi', 'Dr. Lakshmi Rao', 'Chief Privacy Officer', 'dep_kv_privacy', true, { userId: 'usr_lakshmi', email: 'lakshmi@kaveri.demo' }],
    ['per_kv_meghana', 'Meghana Bhat', 'Privacy Analyst', 'dep_kv_privacy', true, { managerId: 'per_kv_lakshmi' }],
    ['per_kv_prakash', 'Prakash Rao', 'Internal Auditor', 'dep_kv_privacy', true],
    ['per_kv_suresh', 'Dr. Suresh Hegde', 'Medical Director', 'dep_kv_clinical', true],
    ['per_kv_deepa', 'Dr. Deepa Shenoy', 'Head of Critical Care', 'dep_kv_critical', true, { managerId: 'per_kv_suresh' }],
    ['per_kv_sneha', 'Sneha Kulkarni', 'Nursing Informatics Lead', 'dep_kv_critical', true, { managerId: 'per_kv_deepa' }],
    ['per_kv_vinay', 'Vinay Kumar', 'Clinical Trials Unit Manager', 'dep_kv_trials', true, { managerId: 'per_kv_suresh' }],
    ['per_kv_kavya', 'Kavya Raman', 'Patient Services Lead', 'dep_kv_patient', true, { managerId: 'per_kv_suresh' }],
    ['per_kv_ramesh', 'Ramesh Gowda', 'Head of Security & Facilities', 'dep_kv_security', true],
    ['per_kv_naveen', 'Naveen Prasad', 'Billing & Payments Manager', 'dep_kv_billing', true, { managerId: 'per_kv_ramesh' }],
    ['per_kv_anjali', 'Anjali Krishnan', 'Head of IT', 'dep_kv_it', true],
    ['per_kv_farhan', 'Farhan Ali', 'IT Security Engineer', 'dep_kv_infosec', true, { managerId: 'per_kv_anjali' }],
    ['per_kv_arun', 'Arun Iyengar', 'Data Engineer', 'dep_kv_it', true, { managerId: 'per_kv_anjali' }],
    ['per_kv_shalini', 'Shalini Murthy', 'Head of HR', 'dep_kv_hr', true],
    ['per_kv_thomas', 'Thomas Becker', 'Liaison Office Manager, Frankfurt', 'dep_kv_frankfurt', true, { country: 'DE', phone: '+49 69 2000 4410' }],
  ], ago(50))

  const sys: Array<[string, any]> = [
    ['sys_kv_his', { name: 'Hospital information system (HIS)', kind: 'application', provider: 'In-house (on-premises)', country: 'IN', region: 'Bengaluru data centre', ownerPersonId: 'per_kv_anjali', hosting: 'on_premise', source: 'manual', dataCategories: ['identity', 'contact', 'health', 'government_id', 'insurance_policy'], description: 'Patient registration, admissions, electronic health records and discharge summaries for all four hospitals.' }],
    ['sys_kv_cctv', { name: 'CCTV video management system', kind: 'application', provider: 'SecureSight Systems', country: 'IN', region: 'On-premises (each hospital)', ownerPersonId: 'per_kv_ramesh', hosting: 'on_premise', source: 'manual', vendorId: 'ven_kv_cctv', dataCategories: ['images', 'location'], description: '420 cameras across corridors, wards, car parks and pharmacy counters. Footage kept 30 days.' }],
    ['sys_kv_sepsis', { name: 'SepsisWatch early-warning model', kind: 'application', provider: 'In-house (Azure Central India)', country: 'IN', region: 'Pune (Central India)', ownerPersonId: 'per_kv_deepa', hosting: 'cloud', source: 'manual', dataCategories: ['health', 'identity'], description: 'AI model that scores ICU patients every 15 minutes for sepsis risk and alerts nurses.' }],
    ['sys_kv_ctms', { name: 'Clinical trials management system', kind: 'saas', provider: 'TrialDesk', country: 'IN', region: 'India', ownerPersonId: 'per_kv_vinay', hosting: 'saas', source: 'manual', dataCategories: ['health', 'genetic', 'identity'], description: 'Manages trial participants, visits and case report forms for sponsor-run trials.' }],
    ['sys_kv_pos', { name: 'Card payment terminals', kind: 'other', provider: 'PayNest Payment Services', country: 'IN', region: 'Billing counters', ownerPersonId: 'per_kv_naveen', hosting: 'on_premise', source: 'manual', vendorId: 'ven_kv_payments', dataCategories: ['payment_card', 'payment_transaction'], description: '38 card terminals at billing counters (PCI DSS scope).' }],
    ['sys_kv_m365', { name: 'Microsoft 365 (Frankfurt office)', kind: 'saas', provider: 'Microsoft', country: 'IE', region: 'EU Data Boundary', ownerPersonId: 'per_kv_thomas', hosting: 'saas', source: 'manual', vendorId: 'ven_kv_microsoft', dataCategories: ['identity', 'contact', 'communications', 'health'], description: 'Email and files of the Frankfurt liaison office, including patient enquiries.' }],
  ]
  sys.forEach(([id, d], i) => put('system', O, id, d, ago(48, i)))

  const ven: Array<[string, any]> = [
    ['ven_kv_sponsor', { name: 'Helixa Pharma GmbH', website: 'https://helixa.demo', country: 'DE', services: 'Sponsor of oncology trials run by the Clinical Trials Unit (Kaveri acts as processor)', role: 'controller', tier: '1', dpaStatus: 'signed', status: 'active', contactName: 'Dr. Katrin Vogel', contactEmail: 'privacy@helixa.demo' }],
    ['ven_kv_payments', { name: 'PayNest Payment Services Pvt Ltd', website: 'https://paynest.demo', country: 'IN', services: 'Card acquiring and payment terminals', role: 'processor', tier: '1', dpaStatus: 'signed', status: 'active', contactName: 'Merchant support', contactEmail: 'compliance@paynest.demo' }],
    ['ven_kv_cctv', { name: 'SecureSight Systems Pvt Ltd', website: 'https://securesight.demo', country: 'IN', services: 'CCTV installation and maintenance', role: 'processor', tier: '2', dpaStatus: 'requested', status: 'active', contactName: 'Manjunath S', contactEmail: 'service@securesight.demo' }],
    ['ven_kv_microsoft', { name: 'Microsoft Ireland Operations Ltd', website: 'https://microsoft.com', country: 'IE', services: 'Microsoft 365 for the Frankfurt office', role: 'processor', tier: '2', dpaStatus: 'signed', status: 'active', contactName: 'Microsoft privacy', contactEmail: 'privacy@microsoft.demo' }],
  ]
  ven.forEach(([id, d], i) => put('vendor', O, id, d, ago(47, i)))

  const base = { entityId: 'ent_kv_india', roleConfirmed: true, automatedDecisions: false, answers: {}, inferredFields: [], version: 1, signedAt: null, signedBy: null, signedHash: null }
  const acts: Array<[string, any, string]> = [
    ['act_kv01', signed({ ...base, ref: 'KV-01', name: 'Patient registration and health records', departmentId: 'dep_kv_patient', recordType: 'controller', purpose: 'Register patients, keep their health records and provide care.', description: 'Registration desks and the Frankfurt liaison office collect patient details; clinicians record care in the HIS.', lawfulBasisGdpr: 'contract', lawfulBasisDpdp: 'medical_emergency', subjectCategories: ['patients', 'dependants'], dataCategories: ['identity', 'contact', 'health', 'government_id', 'insurance_policy'], specialCategories: true, children: true, volumeBand: 'gt_1m', sources: ['directly_from_subject', 'another_controller'], profiling: false, retentionPeriod: 'At least 3 years after the last visit (Indian Medical Council rules); 10 years for in-patients', retentionDays: 3650, retentionTrigger: 'from_last_interaction', deletionMethod: 'Records archived after 3 years and deleted after 10 years unless needed for legal claims.', securityMeasures: 'Role-based access by ward; audit trail of every chart view; encrypted backups.', status: 'signed', processOwnerPersonId: 'per_kv_kavya', signingAuthorityPersonId: 'per_kv_suresh', systemIds: ['sys_kv_his', 'sys_kv_m365'], vendorIds: ['ven_kv_microsoft'], answers: { special_condition: 'art9_health_care', cross_border: true, destination_countries: ['IN'], transfer_mechanism: ['scc'], dpia_status: 'completed' }, version: 3, dpiaScore: 3 }, ago(20), 'Dr. Suresh Hegde'), ago(45)],
    ['act_kv02', { ...base, ref: 'KV-02', name: 'CCTV surveillance', departmentId: 'dep_kv_security', recordType: 'controller', purpose: 'Keep patients, visitors and staff safe and prevent theft of drugs and equipment.', description: '420 cameras across corridors, ward entrances, car parks and pharmacy counters. Some cameras cover ICU bays.', lawfulBasisGdpr: 'legitimate_interests', lawfulBasisDpdp: 'not_applicable', subjectCategories: ['patients', 'employees', 'website_visitors'], dataCategories: ['images', 'location'], specialCategories: true, children: true, volumeBand: 'gt_1m', sources: ['devices'], profiling: false, retentionPeriod: '30 days, unless needed for an incident', retentionDays: 30, retentionTrigger: 'from_collection', deletionMethod: 'Footage overwritten automatically after 30 days.', securityMeasures: 'Viewing only in the security control room; exports need the Head of Security\'s approval.', status: 'evaluation', processOwnerPersonId: 'per_kv_ramesh', signingAuthorityPersonId: 'per_kv_suresh', systemIds: ['sys_kv_cctv'], vendorIds: ['ven_kv_cctv'], answers: { dpia_status: 'in_progress' }, dpiaScore: 5 }, ago(44)],
    ['act_kv03', { ...base, ref: 'KV-03', name: 'Sepsis early-warning score (AI)', departmentId: 'dep_kv_critical', recordType: 'controller', purpose: 'Spot patients at risk of sepsis early so nurses and doctors can act faster.', description: 'SepsisWatch scores every ICU patient every 15 minutes from vital signs and lab results and alerts the nurse in charge. A doctor always decides on treatment.', lawfulBasisGdpr: 'vital_interests', lawfulBasisDpdp: 'medical_emergency', subjectCategories: ['patients'], dataCategories: ['health', 'identity'], specialCategories: true, children: false, volumeBand: '10k_100k', sources: ['generated_by_us', 'devices'], automatedDecisions: false, profiling: true, retentionPeriod: 'Scores kept with the health record', retentionDays: 3650, retentionTrigger: 'from_last_interaction', deletionMethod: 'Follows the health record.', securityMeasures: 'Model access limited to ICU staff; monthly bias review by the clinical safety team.', status: 'flow_mapping', processOwnerPersonId: 'per_kv_deepa', signingAuthorityPersonId: 'per_kv_suresh', systemIds: ['sys_kv_sepsis', 'sys_kv_his'], vendorIds: [], answers: { dpia_status: 'in_progress' }, dpiaScore: 5 }, ago(40)],
    ['act_kv04', { ...base, ref: 'KV-04', name: 'Clinical trials data (for sponsors)', departmentId: 'dep_kv_trials', recordType: 'processor', purpose: 'Run sponsor trials and send pseudonymised trial data to the sponsor.', description: 'The Clinical Trials Unit runs oncology trials for Helixa Pharma GmbH. Kaveri acts as processor for the sponsor; participants sign trial consent forms.', lawfulBasisGdpr: 'not_applicable', lawfulBasisDpdp: 'consent', subjectCategories: ['research_participants', 'patients'], dataCategories: ['health', 'genetic', 'identity'], specialCategories: true, children: false, volumeBand: 'lt_1k', sources: ['directly_from_subject'], profiling: false, retentionPeriod: '25 years after the trial ends (sponsor instruction)', retentionDays: 9125, retentionTrigger: 'statutory', deletionMethod: 'Returned to the sponsor at the end of the retention period.', securityMeasures: 'Pseudonymised before export; key held only by the trials unit.', status: 'approved', processOwnerPersonId: 'per_kv_vinay', signingAuthorityPersonId: 'per_kv_suresh', systemIds: ['sys_kv_ctms'], vendorIds: ['ven_kv_sponsor'], answers: { controller_names: 'Helixa Pharma GmbH', cross_border: true, destination_countries: ['DE'], transfer_mechanism: ['dpdp_permitted'], dpia_status: 'not_required' }, dpiaScore: 2 }, ago(35)],
    ['act_kv05', { ...base, ref: 'KV-05', name: 'Card payments at billing counters', departmentId: 'dep_kv_billing', recordType: 'controller', purpose: 'Take card payments for hospital bills.', description: 'Patients and relatives pay by card at 38 terminals. Card data goes straight to PayNest; receipts are kept in the billing system.', lawfulBasisGdpr: 'contract', lawfulBasisDpdp: 'voluntary_disclosure', subjectCategories: ['patients', 'customers'], dataCategories: ['payment_card', 'payment_transaction', 'identity'], specialCategories: false, children: false, volumeBand: '100k_1m', sources: ['directly_from_subject'], profiling: false, retentionPeriod: '8 years (tax law)', retentionDays: 2920, retentionTrigger: 'from_transaction', deletionMethod: 'Receipts purged after 8 years.', securityMeasures: 'Point-to-point encrypted terminals; no card numbers stored by Kaveri.', status: 'submitted', processOwnerPersonId: 'per_kv_naveen', signingAuthorityPersonId: 'per_kv_ramesh', systemIds: ['sys_kv_pos'], vendorIds: ['ven_kv_payments'], dpiaScore: 1 }, ago(30)],
  ]
  for (const [id, d, at] of acts) put('activity', O, id, d, at)

  put('flow', O, 'flow_kv01_fra_blr', { activityId: 'act_kv01', sourceType: 'entity', sourceId: 'ent_kv_frankfurt', sourceLabel: 'Frankfurt liaison office', destType: 'system', destId: 'sys_kv_his', destLabel: 'HIS (Bengaluru)', sourceCountry: 'DE', destCountry: 'IN', dataCategories: ['identity', 'contact', 'health', 'government_id'], mechanism: 'scc', regime: 'gdpr', description: 'Patient enquiries and medical reports from German patients are sent to Bengaluru before travel.', transferStatus: 'tia_concluded', tia: { status: 'concluded', conclusion: 'Transfer can continue: SCCs plus encryption in transit and strict access rules.', measures: ['Encrypted upload portal', 'Access limited to the international patients desk'], residualRisk: 'low', concludedAt: ago(22), concludedBy: 'Dr. Lakshmi Rao' } }, ago(28))
  put('flow', O, 'flow_kv04_blr_de', { activityId: 'act_kv04', sourceType: 'system', sourceId: 'sys_kv_ctms', sourceLabel: 'Clinical trials management system', destType: 'vendor', destId: 'ven_kv_sponsor', destLabel: 'Helixa Pharma GmbH (Germany)', sourceCountry: 'IN', destCountry: 'DE', dataCategories: ['health', 'genetic'], mechanism: 'dpdp_permitted', regime: 'dpdp', description: 'Pseudonymised case report forms sent to the sponsor.', transferStatus: 'allowed' }, ago(27))
  put('flow', O, 'flow_kv05_pos', { activityId: 'act_kv05', sourceType: 'system', sourceId: 'sys_kv_pos', sourceLabel: 'Card terminals', destType: 'vendor', destId: 'ven_kv_payments', destLabel: 'PayNest (India)', sourceCountry: 'IN', destCountry: 'IN', dataCategories: ['payment_card', 'payment_transaction'], mechanism: 'intra_country', regime: 'dpdp', description: 'Encrypted card data from terminals to the acquirer.', transferStatus: 'allowed' }, ago(26))

  put('risk', O, 'risk_kv_cctv_wards', { sourceModule: 'dpia', sourceType: 'activity', sourceId: 'act_kv02', title: 'CCTV in ICU bays captures patients in vulnerable moments', description: 'Some cameras cover ICU bays and ward entrances where patients may be undressed or distressed.', likelihood: 3, impact: 4, score: 12, treatment: 'Re-angle or mask ICU cameras; add privacy screens; limit live viewing.', ownerPersonId: 'per_kv_ramesh', status: 'open', origin: 'human' }, ago(20))
  put('risk', O, 'risk_kv_sepsis_bias', { sourceModule: 'dpia', sourceType: 'activity', sourceId: 'act_kv03', title: 'Sepsis score may under-alert for some patient groups', description: 'The model was trained mostly on adult male ICU patients.', likelihood: 3, impact: 5, score: 15, treatment: 'Monthly bias review by age and sex; nurses can always escalate without an alert.', ownerPersonId: 'per_kv_deepa', status: 'open', origin: 'human' }, ago(18))
  put('risk', O, 'risk_kv_card_data', { sourceModule: 'dpia', sourceType: 'activity', sourceId: 'act_kv05', title: 'Card numbers written on paper receipts', description: 'Older terminals printed full card numbers on merchant copies.', likelihood: 2, impact: 4, score: 8, treatment: 'Terminals replaced with P2PE models; old receipts shredded.', ownerPersonId: 'per_kv_naveen', status: 'mitigated', origin: 'human' }, ago(16))
  put('finding', O, 'fnd_kv02_signage', { title: 'CCTV signs missing at two ward entrances', entityType: 'activity', entityId: 'act_kv02', severity: 'medium', text: 'No CCTV notice at the entrances of Block B, floors 3 and 4.', status: 'responded', raisedBy: 'Prakash Rao', response: 'New signs ordered; they will be installed by the end of the month.' }, ago(10))
  put('task', O, 'task_kv_cctv_dpia', { title: 'Finish the CCTV DPIA (KV-02)', detail: 'Score 5: a DPIA is required before new cameras go live in Block C.', module: 'dpia', refType: 'activity', refId: 'act_kv02', assigneeUserId: 'usr_lakshmi', assigneePersonId: 'per_kv_lakshmi', dueAt: ahead(6), priority: 'high', status: 'open' }, ago(7))
  put('task', O, 'task_kv_review_kv05', { title: 'Review the card payments record (KV-05)', detail: 'Submitted by Naveen Prasad.', module: 'ropa', refType: 'activity', refId: 'act_kv05', assigneeUserId: 'usr_lakshmi', assigneePersonId: 'per_kv_lakshmi', dueAt: ahead(3), priority: 'normal', status: 'open' }, ago(2))

  const H: Array<[number, number, string, string, string, string, string]> = [
    [55, 2, 'Anil Kumar', 'create', 'org', O, 'Created client "Kaveri Lifeline Hospitals"'],
    [50, 3, 'Dr. Lakshmi Rao', 'import', 'person', 'per_kv_suresh', 'Imported 15 people'],
    [22, 4, 'Dr. Lakshmi Rao', 'update', 'flow', 'flow_kv01_fra_blr', 'Concluded the transfer assessment Frankfurt → Bengaluru (residual risk low)'],
    [20, 1, 'Dr. Suresh Hegde', 'sign', 'activity', 'act_kv01', 'Signed "KV-01 Patient registration and health records" (version 3)'],
    [10, 5, 'Prakash Rao', 'create', 'finding', 'fnd_kv02_signage', 'Raised a finding: CCTV signs missing at two ward entrances'],
    [2, 2, 'Naveen Prasad', 'update', 'activity', 'act_kv05', 'Submitted "KV-05 Card payments at billing counters"'],
  ]
  for (const [d, h, actor, action, recType, recId, summary] of H) audit(O, ago(d, h), actor, action, recType, recId, summary)
}

// ------------------------------------------------------------------ Peridot Credit
function seedPeridot() {
  const O = 'org_peridot'
  put('org', null, O, {
    name: 'Peridot Credit',
    slug: 'peridot',
    legalName: 'Peridot Credit Private Limited',
    country: 'IN',
    city: 'Bengaluru',
    region: 'in',
    sector: 'nbfc',
    size: '50-150',
    employees: 85,
    website: 'https://peridot.demo',
    address: '3rd Floor, Prestige Atrium, Central Street, Bengaluru 560001, India',
    description: 'Cloud-only digital lender in Bengaluru offering small personal loans through its app. Uses Secomp on its own (self-serve).',
    serviceLevel: 'self_serve',
    primaryConsultantId: null,
    dsrPublishedDays: 30,
    catalogVersion: '2026.10',
    setupComplete: false,
    frameworks: ['dpdp', 'rbi', 'cert_in'],
    euEstablishment: false,
    brandColor: '#16a34a',
    facts: { borrowers: 210000, staff: 85, hosting: 'AWS Mumbai (ap-south-1)', regulatedEntity: 'NBFC registered with RBI' },
  }, ago(35))
  put('membership', O, 'mem_neha', { userId: 'usr_neha', role: 'privacy_manager' }, ago(34))
  put('entity', O, 'ent_pc_india', { name: 'Peridot Credit Private Limited', country: 'IN', kind: 'parent', city: 'Bengaluru' }, ago(35))
  put('contact', O, 'con_pc_grievance', { kind: 'grievance_officer', name: 'Neha Sharma', email: 'grievance@peridot.demo', phone: '+91 80 4900 3300' }, ago(35))
  put('contact', O, 'con_pc_privacy', { kind: 'privacy_contact', name: 'Peridot compliance', email: 'privacy@peridot.demo', phone: '' }, ago(35))

  const deps: Array<[string, string, string | null, string | null]> = [
    ['dep_pc_credit', 'Credit & Risk', null, 'per_pc_ayesha'],
    ['dep_pc_underwriting', 'Underwriting', 'dep_pc_credit', 'per_pc_abhishek'],
    ['dep_pc_collections', 'Collections', 'dep_pc_credit', 'per_pc_sonal'],
    ['dep_pc_tech', 'Technology', null, 'per_pc_rahul'],
    ['dep_pc_compliance', 'Compliance', null, 'per_pc_neha'],
  ]
  deps.forEach(([id, name, parentId, headPersonId], i) => put('department', O, id, { name, parentId, headPersonId }, ago(33, 10 - i)))
  people(O, 'peridot.demo', [
    ['per_pc_neha', 'Neha Sharma', 'Head of Compliance', 'dep_pc_compliance', true, { userId: 'usr_neha', email: 'neha@peridot.demo' }],
    ['per_pc_rahul', 'Rahul Jain', 'Chief Technology Officer', 'dep_pc_tech', true],
    ['per_pc_varun', 'Varun Iyer', 'Backend Engineer', 'dep_pc_tech', true, { managerId: 'per_pc_rahul' }],
    ['per_pc_ayesha', 'Ayesha Khan', 'Head of Credit', 'dep_pc_credit', true],
    ['per_pc_abhishek', 'Abhishek Rao', 'Underwriting Lead', 'dep_pc_underwriting', true, { managerId: 'per_pc_ayesha' }],
    ['per_pc_sonal', 'Sonal Desai', 'Collections Lead', 'dep_pc_collections', true, { managerId: 'per_pc_ayesha' }],
    ['per_pc_maya', 'Maya Pillai', 'Customer Support Lead', 'dep_pc_compliance', true, { managerId: 'per_pc_neha' }],
    ['per_pc_kiran', 'Kiran Shetty', 'Product Manager', 'dep_pc_tech', true, { managerId: 'per_pc_rahul' }],
  ], ago(32))

  const sys: Array<[string, any]> = [
    ['sys_pc_lms', { name: 'Loan management system', kind: 'application', provider: 'Amazon Web Services', country: 'IN', region: 'Mumbai (ap-south-1)', ownerPersonId: 'per_pc_rahul', hosting: 'cloud', source: 'manual', vendorId: 'ven_pc_aws', dataCategories: ['identity', 'contact', 'financial', 'credit', 'government_id'], description: 'Loan applications, disbursals, repayments and the borrower app backend.' }],
    ['sys_pc_kyc', { name: 'Video KYC service', kind: 'saas', provider: 'VerifyNow KYC', country: 'IN', region: 'India', ownerPersonId: 'per_pc_abhishek', hosting: 'saas', source: 'manual', vendorId: 'ven_pc_kyc', dataCategories: ['identity', 'government_id', 'images', 'biometric'], description: 'Video KYC and Aadhaar/PAN verification for new borrowers.' }],
    ['sys_pc_bureau', { name: 'Credit bureau connector', kind: 'application', provider: 'In-house', country: 'IN', region: 'Mumbai (ap-south-1)', ownerPersonId: 'per_pc_varun', hosting: 'cloud', source: 'manual', vendorId: 'ven_pc_bureau', dataCategories: ['credit', 'identity'], description: 'Pulls credit reports and reports repayments to the credit bureau.' }],
    ['sys_pc_crm', { name: 'Support CRM', kind: 'saas', provider: 'Freshdesk', country: 'IN', region: 'India', ownerPersonId: 'per_pc_maya', hosting: 'saas', source: 'manual', dataCategories: ['identity', 'contact', 'communications'], description: 'Borrower support tickets and call notes.' }],
  ]
  sys.forEach(([id, d], i) => put('system', O, id, d, ago(31, i)))
  put('vendor', O, 'ven_pc_aws', { name: 'Amazon Web Services (Mumbai region)', website: 'https://aws.amazon.com', country: 'IN', services: 'Cloud hosting', role: 'processor', tier: '1', dpaStatus: 'signed', status: 'active', contactName: 'AWS account team', contactEmail: 'aws-privacy@amazon.demo' }, ago(30))
  put('vendor', O, 'ven_pc_kyc', { name: 'VerifyNow KYC Pvt Ltd', website: 'https://verifynow.demo', country: 'IN', services: 'Video KYC and ID verification', role: 'processor', tier: '1', dpaStatus: 'in_review', status: 'active', contactName: 'Ritu Saxena', contactEmail: 'legal@verifynow.demo' }, ago(30))
  put('vendor', O, 'ven_pc_bureau', { name: 'BharatScore Credit Information Co.', website: 'https://bharatscore.demo', country: 'IN', services: 'Credit reports and repayment reporting', role: 'controller', tier: '2', dpaStatus: 'not_required', status: 'active', contactName: 'Member services', contactEmail: 'members@bharatscore.demo' }, ago(30))

  const base = { entityId: 'ent_pc_india', roleConfirmed: true, automatedDecisions: false, profiling: false, specialCategories: false, children: false, answers: {}, inferredFields: [], version: 1, signedAt: null, signedBy: null, signedHash: null, lawfulBasisGdpr: 'not_applicable' }
  put('activity', O, 'act_pc01', { ...base, ref: 'PC-01', name: 'Loan applications and KYC', departmentId: 'dep_pc_underwriting', recordType: 'controller', purpose: 'Check identity and eligibility of people applying for a loan.', description: 'Borrowers apply in the app, complete video KYC and share bank statements.', lawfulBasisDpdp: 'consent', subjectCategories: ['borrowers', 'customers'], dataCategories: ['identity', 'contact', 'government_id', 'financial', 'images', 'biometric'], volumeBand: '100k_1m', sources: ['directly_from_subject', 'third_party'], retentionPeriod: '5 years after the loan closes (RBI KYC rules)', retentionDays: 1825, retentionTrigger: 'from_contract_end', deletionMethod: '', securityMeasures: 'Encrypted storage in AWS Mumbai; KYC videos access-logged.', status: 'in_progress', processOwnerPersonId: 'per_pc_abhishek', signingAuthorityPersonId: 'per_pc_ayesha', systemIds: ['sys_pc_lms', 'sys_pc_kyc'], vendorIds: ['ven_pc_aws', 'ven_pc_kyc'] }, ago(28))
  put('activity', O, 'act_pc02', { ...base, ref: 'PC-02', name: 'Credit scoring and bureau checks', departmentId: 'dep_pc_underwriting', recordType: 'controller', purpose: 'Decide whether to lend and at what limit.', description: 'An automated scorecard uses bureau data and bank statements to approve or decline small loans.', lawfulBasisDpdp: 'consent', subjectCategories: ['borrowers'], dataCategories: ['credit', 'financial', 'identity'], volumeBand: '100k_1m', sources: ['third_party', 'generated_by_us'], automatedDecisions: true, profiling: true, retentionPeriod: '', retentionDays: null, retentionTrigger: '', deletionMethod: '', securityMeasures: '', status: 'draft', processOwnerPersonId: 'per_pc_abhishek', signingAuthorityPersonId: 'per_pc_ayesha', systemIds: ['sys_pc_bureau', 'sys_pc_lms'], vendorIds: ['ven_pc_bureau'] }, ago(27))
  put('activity', O, 'act_pc03', { ...base, ref: 'PC-03', name: 'Collections and recovery', departmentId: 'dep_pc_collections', recordType: 'controller', purpose: 'Remind borrowers about due payments and recover overdue loans.', description: 'App notifications, SMS and calls by the in-house collections team. No recovery agents.', lawfulBasisDpdp: 'consent', subjectCategories: ['borrowers', 'guarantors'], dataCategories: ['identity', 'contact', 'financial', 'communications'], volumeBand: '10k_100k', sources: ['generated_by_us'], retentionPeriod: '', retentionDays: null, retentionTrigger: '', deletionMethod: '', securityMeasures: '', status: 'assigned', processOwnerPersonId: 'per_pc_sonal', signingAuthorityPersonId: 'per_pc_ayesha', systemIds: ['sys_pc_lms', 'sys_pc_crm'], vendorIds: [] }, ago(26))
  put('flow', O, 'flow_pc02_bureau', { activityId: 'act_pc02', sourceType: 'system', sourceId: 'sys_pc_bureau', sourceLabel: 'Credit bureau connector', destType: 'vendor', destId: 'ven_pc_bureau', destLabel: 'BharatScore (India)', sourceCountry: 'IN', destCountry: 'IN', dataCategories: ['credit', 'identity'], mechanism: 'intra_country', regime: 'dpdp', description: 'Credit report requests and monthly repayment reporting.', transferStatus: 'allowed' }, ago(25))
  put('risk', O, 'risk_pc_contacts', { sourceModule: 'dpia', sourceType: 'activity', sourceId: 'act_pc01', title: 'Borrower app asks for access to the phone contact list', description: 'An old Android build still requests the contacts permission. RBI digital lending rules forbid access to contacts.', likelihood: 4, impact: 4, score: 16, treatment: 'Remove the permission in the next release and force-update old builds.', ownerPersonId: 'per_pc_rahul', status: 'open', origin: 'human' }, ago(12))
  put('task', O, 'task_pc_setup', { title: 'Finish setting up Peridot Credit', detail: 'Answer the applicability questions and invite your team.', module: 'onboarding', refType: 'org', refId: O, assigneeUserId: 'usr_neha', assigneePersonId: 'per_pc_neha', dueAt: ahead(5), priority: 'high', status: 'open' }, ago(5))

  const H: Array<[number, number, string, string, string, string, string]> = [
    [35, 1, 'Neha Sharma', 'create', 'org', O, 'Signed up and created "Peridot Credit" (self-serve)'],
    [32, 2, 'Neha Sharma', 'import', 'person', 'per_pc_rahul', 'Imported 8 people'],
    [28, 3, 'Neha Sharma', 'create', 'activity', 'act_pc01', 'Added 3 processing activities'],
    [12, 4, 'Neha Sharma', 'create', 'risk', 'risk_pc_contacts', 'Raised risk "Borrower app asks for access to the phone contact list"'],
  ]
  for (const [d, h, actor, action, recType, recId, summary] of H) audit(O, ago(d, h), actor, action, recType, recId, summary)
}

export function seedBase() {
  T0 = Date.now()
  seedFirm()
  seedNirvaya()
  seedKaveri()
  seedPeridot()
}
