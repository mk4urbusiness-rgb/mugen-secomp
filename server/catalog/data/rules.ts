import type { Deadline, DsrRule, NotificationRule, RetentionRule } from '../types'

export const notificationRules: NotificationRule[] = [
  {
    key: 'cert_in', regime: 'cert_in', recipient: 'CERT-In', deadlineHours: 6,
    deadlineText: 'Within 6 hours of noticing the incident', threshold: 'cyber',
    content: ['Organisation and point of contact', 'Type of incident (from the CERT-In list)', 'Time of occurrence and of detection', 'Systems and locations affected', 'Actions taken so far', 'Logs and evidence available'],
  },
  {
    key: 'rbi', regime: 'rbi', recipient: 'Reserve Bank of India', deadlineHours: 6,
    deadlineText: 'Within 6 hours of detection (RBI-regulated entities)', threshold: 'cyber',
    content: ['Nature of the incident', 'Business services and customers affected', 'Containment steps', 'Expected time to restore'],
  },
  {
    key: 'dpdp_board', regime: 'dpdp', recipient: 'Data Protection Board of India', deadlineHours: null,
    deadlineText: 'Without delay, then a detailed report within 72 hours', followUpHours: 72, threshold: 'all', effectiveFrom: '2027-05-13',
    content: ['Description of the breach: nature, extent, timing and location', 'Likely impact', 'Broad facts about the events, circumstances and reasons (72-hour report)', 'Measures taken or proposed to mitigate risk', 'Findings about the person who caused it', 'Remedial measures to prevent recurrence', 'Report of intimations given to affected Data Principals'],
  },
  {
    key: 'dpdp_principals', regime: 'dpdp', recipient: 'Each affected Data Principal', deadlineHours: null,
    deadlineText: 'Without delay, in plain language, through their account or registered contact', threshold: 'all', effectiveFrom: '2027-05-13',
    content: ['What happened: nature, extent, timing and location', 'Likely consequences for them', 'What you have done and are doing to reduce the risk', 'Safety steps they can take', 'Contact details of a person who can answer their questions'],
  },
  {
    key: 'gdpr_sa', regime: 'gdpr', recipient: 'Lead EU supervisory authority', deadlineHours: 72,
    deadlineText: 'Within 72 hours of becoming aware, unless the breach is unlikely to result in a risk', threshold: 'risk',
    content: ['Nature of the breach, categories and approximate numbers of people and records', 'Name and contact details of the DPO', 'Likely consequences', 'Measures taken or proposed', 'Reasons for any delay beyond 72 hours'],
  },
  {
    key: 'gdpr_subjects', regime: 'gdpr', recipient: 'Affected data subjects', deadlineHours: null,
    deadlineText: 'Without undue delay, when the breach is likely to result in a high risk', threshold: 'high_risk',
    content: ['Plain-language description of the breach', 'DPO or contact point', 'Likely consequences', 'Measures taken and steps they can take'],
  },
  {
    key: 'gdpr_processor', regime: 'gdpr', recipient: 'The controller (when you are the processor)', deadlineHours: null,
    deadlineText: 'Without undue delay after becoming aware (contracts often say 24–48 hours)', threshold: 'all',
    content: ['What happened and when', 'Data and people affected', 'Containment steps', 'Contact person'],
  },
  {
    key: 'uk_ico', regime: 'uk_gdpr', recipient: 'Information Commission (UK)', deadlineHours: 72,
    deadlineText: 'Within 72 hours of becoming aware, unless unlikely to result in a risk', threshold: 'risk',
    content: ['Nature of the breach and numbers affected', 'Contact details', 'Likely consequences', 'Measures taken or proposed'],
  },
  {
    key: 'uk_subjects', regime: 'uk_gdpr', recipient: 'Affected individuals (UK)', deadlineHours: null,
    deadlineText: 'Without undue delay, when likely to result in a high risk', threshold: 'high_risk',
    content: ['Plain-language description', 'Contact point', 'Likely consequences', 'Measures taken and advice'],
  },
]

export const dsrRules: DsrRule[] = [
  {
    regime: 'gdpr', deadlineDays: 30, extensionDays: 60,
    note: 'Answer within one month of receipt. You can extend by two more months for complex or numerous requests if you tell the person within the first month. Free of charge unless manifestly unfounded or excessive.',
    rights: [
      { code: 'access', label: 'Access a copy of their data', ref: 'Art. 15' },
      { code: 'rectification', label: 'Correct inaccurate data', ref: 'Art. 16' },
      { code: 'erasure', label: 'Erase data', ref: 'Art. 17' },
      { code: 'restriction', label: 'Restrict processing', ref: 'Art. 18' },
      { code: 'portability', label: 'Data portability', ref: 'Art. 20' },
      { code: 'objection', label: 'Object to processing', ref: 'Art. 21' },
      { code: 'automated_decision', label: 'Human review of an automated decision', ref: 'Art. 22' },
      { code: 'withdraw_consent', label: 'Withdraw consent', ref: 'Art. 7(3)' },
    ],
  },
  {
    regime: 'uk_gdpr', deadlineDays: 30, extensionDays: 60,
    note: 'One month, extendable by two. The clock stops while you wait for ID or clarification, and searches need only be reasonable and proportionate (DUAA). Complaints must be acknowledged within 30 days (from 19 Jun 2026).',
    rights: [
      { code: 'access', label: 'Access a copy of their data', ref: 'Art. 15' },
      { code: 'rectification', label: 'Correct inaccurate data', ref: 'Art. 16' },
      { code: 'erasure', label: 'Erase data', ref: 'Art. 17' },
      { code: 'restriction', label: 'Restrict processing', ref: 'Art. 18' },
      { code: 'portability', label: 'Data portability', ref: 'Art. 20' },
      { code: 'objection', label: 'Object to processing', ref: 'Art. 21' },
      { code: 'automated_decision', label: 'Contest an automated decision', ref: 'Arts. 22A–22D' },
      { code: 'complaint', label: 'Complain to the organisation', ref: 'DPA 2018 s.164A' },
    ],
  },
  {
    regime: 'dpdp', deadlineDays: 90,
    note: 'Respond within the period you publish — no more than 90 days (Rule 14). Publish how to make a request and which identifiers you need, and include your DPO or contact details in every response (Rule 9).',
    rights: [
      { code: 'access', label: 'Summary of data and processing', ref: 's.11' },
      { code: 'correction', label: 'Correct, complete or update data', ref: 's.12' },
      { code: 'erasure', label: 'Erase data', ref: 's.12(3)' },
      { code: 'grievance', label: 'Raise a grievance', ref: 's.13' },
      { code: 'nomination', label: 'Nominate someone to act for them', ref: 's.14' },
      { code: 'withdraw_consent', label: 'Withdraw consent', ref: 's.6(4)' },
    ],
  },
]

export const retentionRules: RetentionRule[] = [
  { key: 'in_companies_act', law: 'Companies Act 2013, s.128(5)', recordType: 'Books of account and vouchers', minimum: '8 years', minimumDays: 2922 },
  { key: 'in_gst', law: 'CGST Act 2017, s.36', recordType: 'GST records and invoices', minimum: '72 months from the annual return due date', minimumDays: 2190 },
  { key: 'in_income_tax', law: 'Income-tax Act, Rule 6F', recordType: 'Tax records of professionals', minimum: '6 years from the end of the assessment year', minimumDays: 2190 },
  { key: 'in_pmla', law: 'PMLA 2002, s.12; RBI KYC Master Direction', recordType: 'KYC and transaction records', minimum: '5 years after the relationship ends', minimumDays: 1826 },
  { key: 'in_cert_in_logs', law: 'CERT-In Directions 2022', recordType: 'ICT system logs', minimum: '180 days, in India', minimumDays: 180 },
  { key: 'in_dpdp_logs', law: 'DPDP Rules 2025, Rule 8(3)', recordType: 'Processing logs and traffic data', minimum: '1 year', minimumDays: 365, note: 'Applies from 13 May 2027.' },
  { key: 'in_dpdp_inactive', law: 'DPDP Rules 2025, Third Schedule', recordType: 'Accounts on large e-commerce, gaming and social media platforms', minimum: 'Erase after 3 years of inactivity (a maximum, not a minimum)', minimumDays: 1095, note: 'Warn the person 48 hours before erasure.' },
  { key: 'in_medical_records', law: 'Indian Medical Council Regulations 2002, reg. 1.3', recordType: 'In-patient medical records', minimum: '3 years from the start of treatment', minimumDays: 1095, note: 'Indicative — many hospitals keep longer for medico-legal cases; state rules may differ.' },
  { key: 'in_labour', law: 'Labour codes and state rules', recordType: 'Wage, attendance and leave registers', minimum: '3–5 years depending on the code', minimumDays: 1095, note: 'Indicative.' },
  { key: 'de_hgb', law: 'Germany HGB §257 / AO §147', recordType: 'Commercial books and accounting records', minimum: '10 years for books and annual accounts (vouchers 8 years since 2025; business letters 6 years)', minimumDays: 3652 },
  { key: 'fr_commerce', law: 'France Code de commerce L123-22', recordType: 'Accounting documents', minimum: '10 years', minimumDays: 3652 },
  { key: 'eu_amld', law: 'EU AML Directive 2015/849, Art. 40', recordType: 'Customer due diligence records', minimum: '5 years after the relationship ends', minimumDays: 1826 },
  { key: 'uk_company_records', law: 'UK Companies Act 2006, s.388', recordType: 'Accounting records', minimum: '3 years (private) or 6 years (public companies)', minimumDays: 1095 },
  { key: 'gdpr_recruitment', law: 'GDPR Art. 5(1)(e) — regulator guidance', recordType: 'Unsuccessful job applications', minimum: 'No minimum; usually deleted after about 6 months', note: 'Storage limitation: keep only as long as needed to handle claims.' },
]

export const deadlines: Deadline[] = [
  { key: 'eu_ai_prohibited', title: 'EU AI Act: prohibited practices and AI literacy apply', date: '2025-02-02', status: 'in_force' },
  { key: 'eu_ai_gpai', title: 'EU AI Act: general-purpose AI model rules apply', date: '2025-08-02', status: 'in_force' },
  { key: 'dpdp_rules_notified', title: 'DPDP Rules 2025 notified; Data Protection Board established', date: '2025-11-13', status: 'in_force' },
  { key: 'digital_omnibus', title: 'EU Digital Omnibus proposed (96-hour breach notices, EU-wide DPIA lists, cookie changes)', date: '2025-11-19', status: 'proposed' },
  { key: 'uk_duaa_main', title: 'UK Data (Use and Access) Act: main changes in force', date: '2026-02-05', status: 'in_force' },
  { key: 'edpb_transparency', title: 'EDPB coordinated enforcement on transparency (Arts. 12–14) starts', date: '2026-03-19', status: 'in_force' },
  { key: 'edpb_dpia_template', title: 'EDPB DPIA template v1.0 adopted', date: '2026-04-14', status: 'in_force' },
  { key: 'uk_complaints_duty', title: 'UK duty to handle data protection complaints', date: '2026-06-19', status: 'in_force' },
  { key: 'uk_information_commission', title: 'ICO becomes the Information Commission', date: '2026-09-30', status: 'in_force' },
  { key: 'dpdp_consent_managers', title: 'DPDP: Consent Manager registration opens (Rule 4)', date: '2026-11-13', status: 'upcoming' },
  { key: 'dpdp_12_month', title: 'MeitY proposal to shorten the DPDP transition from 18 to 12 months (not notified)', date: '2026-11-13', status: 'proposed' },
  { key: 'dpb_functional', title: 'Data Protection Board expected to be functional (Kerala High Court)', date: '2026-12-02', status: 'upcoming' },
  { key: 'gdpr_procedural', title: 'GDPR Procedural Regulation (EU) 2025/2518 applies to new cross-border cases', date: '2027-04-02', status: 'upcoming' },
  { key: 'dpdp_full', title: 'DPDP duties apply: notices, security, breach intimation, erasure, children, SDFs, rights', date: '2027-05-13', status: 'upcoming' },
  { key: 'spdi_sunset', title: 'IT Act s.43A and SPDI Rules stop applying', date: '2027-05-13', status: 'upcoming' },
  { key: 'eu_ai_high_risk', title: 'EU AI Act: Annex III high-risk duties apply (Regulation (EU) 2026/1744)', date: '2027-12-02', status: 'upcoming' },
  { key: 'eu_ai_annex_i', title: 'EU AI Act: AI in regulated products (Annex I) duties apply', date: '2028-08-02', status: 'upcoming' },
]
