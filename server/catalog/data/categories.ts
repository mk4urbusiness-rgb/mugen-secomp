import type { DataCategory, DpiaCriterion, LawfulBasis, SubjectCategory } from '../types'

export const dataCategories: DataCategory[] = [
  { key: 'identity', label: 'Identity (name, date of birth, gender)', special: false },
  { key: 'contact', label: 'Contact details (email, phone, address)', special: false },
  { key: 'government_id', label: 'Government IDs (Aadhaar, PAN, passport)', special: false },
  { key: 'financial', label: 'Financial (bank account, income, transactions)', special: false },
  { key: 'credit', label: 'Credit history and bureau scores', special: false },
  { key: 'payment_card', label: 'Payment card data', special: false },
  { key: 'payment_transaction', label: 'Payment transaction data', special: false },
  { key: 'employment', label: 'Employment (role, salary, performance)', special: false },
  { key: 'education', label: 'Education and qualifications', special: false },
  { key: 'family', label: 'Family and dependants', special: false },
  { key: 'location', label: 'Location data', special: false },
  { key: 'device', label: 'Device and online identifiers (IP, device ID, cookies)', special: false },
  { key: 'behavioural', label: 'Usage and behavioural data', special: false },
  { key: 'communications', label: 'Communications content (messages, call recordings)', special: false },
  { key: 'images', label: 'Photos, video and voice', special: false },
  { key: 'credentials', label: 'Passwords and security credentials', special: false },
  { key: 'insurance_policy', label: 'Insurance policies and claims', special: false },
  { key: 'system_logs', label: 'System and access logs', special: false },
  { key: 'health', label: 'Health and medical data', special: true },
  { key: 'reproductive_health', label: 'Reproductive and sexual health (cycles, fertility, pregnancy)', special: true },
  { key: 'genetic', label: 'Genetic data', special: true },
  { key: 'biometric', label: 'Biometric data (for identification)', special: true },
  { key: 'sex_life', label: 'Sex life or sexual orientation', special: true },
  { key: 'racial_ethnic', label: 'Racial or ethnic origin', special: true },
  { key: 'religious', label: 'Religious or philosophical beliefs', special: true },
  { key: 'political', label: 'Political opinions', special: true },
  { key: 'trade_union', label: 'Trade union membership', special: true },
  { key: 'criminal', label: 'Criminal convictions and offences', special: true },
]

export const subjectCategories: SubjectCategory[] = [
  { key: 'customers', label: 'Customers' },
  { key: 'app_users', label: 'App and website users' },
  { key: 'patients', label: 'Patients' },
  { key: 'prospects', label: 'Prospects and leads' },
  { key: 'website_visitors', label: 'Website visitors' },
  { key: 'employees', label: 'Employees' },
  { key: 'contractors', label: 'Contractors and consultants' },
  { key: 'job_applicants', label: 'Job applicants' },
  { key: 'dependants', label: 'Family members and dependants' },
  { key: 'children', label: 'Children' },
  { key: 'borrowers', label: 'Borrowers and loan applicants' },
  { key: 'guarantors', label: 'Guarantors and co-applicants' },
  { key: 'clinicians', label: 'Doctors and healthcare professionals' },
  { key: 'vendor_contacts', label: 'Vendor and partner contacts' },
  { key: 'research_participants', label: 'Research and survey participants' },
]

const g = (key: string, label: string, ref: string): LawfulBasis => ({ key, regime: 'gdpr', label, ref })
const u = (key: string, label: string, ref: string): LawfulBasis => ({ key, regime: 'uk_gdpr', label, ref })
const d = (key: string, label: string, ref: string): LawfulBasis => ({ key, regime: 'dpdp', label, ref })

export const lawfulBases: LawfulBasis[] = [
  // GDPR Art. 6(1)
  g('consent', 'Consent', 'Art. 6(1)(a)'),
  g('contract', 'Performance of a contract', 'Art. 6(1)(b)'),
  g('legal_obligation', 'Legal obligation', 'Art. 6(1)(c)'),
  g('vital_interests', 'Vital interests', 'Art. 6(1)(d)'),
  g('public_task', 'Public task', 'Art. 6(1)(e)'),
  g('legitimate_interests', 'Legitimate interests', 'Art. 6(1)(f)'),
  // GDPR Art. 9(2) conditions for special category data
  g('art9_explicit_consent', 'Explicit consent (special category data)', 'Art. 9(2)(a)'),
  g('art9_employment', 'Employment and social security law', 'Art. 9(2)(b)'),
  g('art9_vital_interests', 'Vital interests where consent is impossible', 'Art. 9(2)(c)'),
  g('art9_not_for_profit', 'Not-for-profit body, members only', 'Art. 9(2)(d)'),
  g('art9_made_public', 'Data made public by the person', 'Art. 9(2)(e)'),
  g('art9_legal_claims', 'Legal claims', 'Art. 9(2)(f)'),
  g('art9_public_interest', 'Substantial public interest', 'Art. 9(2)(g)'),
  g('art9_health_care', 'Health or social care', 'Art. 9(2)(h)'),
  g('art9_public_health', 'Public health', 'Art. 9(2)(i)'),
  g('art9_research', 'Archiving, research or statistics', 'Art. 9(2)(j)'),
  // UK GDPR
  u('consent', 'Consent', 'Art. 6(1)(a)'),
  u('contract', 'Performance of a contract', 'Art. 6(1)(b)'),
  u('legal_obligation', 'Legal obligation', 'Art. 6(1)(c)'),
  u('vital_interests', 'Vital interests', 'Art. 6(1)(d)'),
  u('public_task', 'Public task', 'Art. 6(1)(e)'),
  u('recognised_legitimate_interests', 'Recognised legitimate interests (DUAA)', 'Art. 6(1)(ea), Annex 1'),
  u('legitimate_interests', 'Legitimate interests', 'Art. 6(1)(f)'),
  // DPDP
  d('consent', 'Consent', 's.6'),
  d('voluntary_disclosure', 'Data volunteered for a specified purpose', 's.7(a)'),
  d('state_benefit', 'State subsidy, benefit, service or licence', 's.7(b)'),
  d('state_function', 'State function under law', 's.7(c)'),
  d('legal_obligation', 'Legal obligation to disclose to the State', 's.7(d)'),
  d('court_order', 'Court judgment, decree or order', 's.7(e)'),
  d('medical_emergency', 'Medical emergency', 's.7(f)'),
  d('public_health', 'Epidemic or threat to public health', 's.7(g)'),
  d('disaster', 'Disaster or breakdown of public order', 's.7(h)'),
  d('employment', 'Employment purposes', 's.7(i)'),
]

/**
 * DPIA criteria. Screening = EDPB (WP248) nine-criteria list as kept in gap-suggestions item 26;
 * high_risk = the ICO "always do a DPIA" list (item 27).
 * Default formula (item 31): personal data only → score 1 (low, no DPIA); any one screening criterion → 2;
 * two or more → 3 (medium) and a DPIA is required with an 18-month review; any high_risk item → DPIA required.
 */
export const dpiaCriteria: DpiaCriterion[] = [
  { key: 'evaluation_scoring', list: 'screening', label: 'Evaluation or scoring',
    help: 'Profiling or predicting things like health, creditworthiness, behaviour or location.', suggestedBy: ['profiling'] },
  { key: 'automated_decisions', list: 'screening', label: 'Automated decision-making with significant effects',
    help: 'Decisions made without a human that have legal or similarly significant effects.', suggestedBy: ['automatedDecisions'] },
  { key: 'systematic_monitoring', list: 'screening', label: 'Systematic monitoring',
    help: 'Observing, tracking or monitoring people, including online tracking and location. Suggested when the activity profiles people or uses location or behavioural data.', suggestedBy: ['profiling', 'dataCategories'] },
  { key: 'sensitive_data', list: 'screening', label: 'Sensitive or highly personal data',
    help: 'Special category data, criminal data, or highly personal data such as financial or location data. Suggested when sensitive data is recorded or a special category is listed.', suggestedBy: ['specialCategories', 'dataCategories'] },
  { key: 'large_scale', list: 'screening', label: 'Processing on a large scale',
    help: 'Many people, a large volume of data, a long duration or a wide geographical area. Suggested for 100,000 people or more.', suggestedBy: ['volumeBand'] },
  { key: 'vulnerable_subjects', list: 'screening', label: 'Vulnerable people',
    help: 'Children, patients, employees, elderly people or anyone with less power than you. Suggested for children, patients or employees.', suggestedBy: ['children', 'subjectCategories'] },
  { key: 'innovative_technology', list: 'screening', label: 'Innovative technology or new ways of processing',
    help: 'AI, biometrics, IoT or wearables, or a new combination of known technologies.' },
  { key: 'prevents_rights', list: 'screening', label: 'Stops people using a service or exercising a right',
    help: 'For example, deciding whether someone gets a loan, a service or a contract.', suggestedBy: ['automatedDecisions'] },

  { key: 'extensive_profiling', list: 'high_risk', label: 'Systematic and extensive profiling or automated decisions with significant effects',
    suggestedBy: ['profiling', 'automatedDecisions'] },
  { key: 'large_scale_special', list: 'high_risk', label: 'Special category or criminal offence data on a large scale',
    suggestedBy: ['specialCategories', 'volumeBand'] },
  { key: 'public_monitoring', list: 'high_risk', label: 'Systematic monitoring of a publicly accessible place on a large scale',
    help: 'For example CCTV in hospitals, stores or public spaces.' },
  { key: 'innovative_tech_combo', list: 'high_risk', label: 'Innovative technology combined with another screening criterion',
    help: 'AI, wearables, IoT or new combinations of technology.', combinationOnly: true },
  { key: 'access_decisions', list: 'high_risk', label: "Profiling, automated decisions or special data used to decide someone's access to a service, opportunity or benefit",
    suggestedBy: ['automatedDecisions', 'specialCategories'] },
  { key: 'large_scale_profiling', list: 'high_risk', label: 'Profiling on a large scale',
    suggestedBy: ['profiling', 'volumeBand'] },
  { key: 'biometric_genetic', list: 'high_risk', label: 'Biometric or genetic data combined with another screening criterion',
    help: 'Suggested when biometric or genetic data is recorded.', combinationOnly: true, suggestedBy: ['dataCategories'] },
  { key: 'data_matching', list: 'high_risk', label: 'Combining, comparing or matching data from multiple sources',
    help: 'Suggested when data comes from more than one source.', suggestedBy: ['sources'] },
  { key: 'invisible_processing', list: 'high_risk', label: 'No privacy notice given directly to the person, combined with another screening criterion',
    help: 'Suggested when data comes from another organisation or a third party rather than the person.', combinationOnly: true, suggestedBy: ['sources'] },
  { key: 'tracking', list: 'high_risk', label: "Tracking people's online or offline location or behaviour, combined with another screening criterion",
    help: 'Suggested for location or behavioural data, or profiling.', combinationOnly: true, suggestedBy: ['dataCategories', 'profiling'] },
  { key: 'children_profiling', list: 'high_risk', label: "Children's data used for profiling, automated decisions or marketing, or online services offered directly to children",
    suggestedBy: ['children', 'profiling'] },
  { key: 'physical_harm', list: 'high_risk', label: 'A breach could put people at risk of physical harm',
    help: 'For example reproductive health, location of vulnerable people, or domestic-violence records.', suggestedBy: ['specialCategories'] },
]
