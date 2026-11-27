import type { DpaClause, NoticeSection, SccModule, VendorQuestion } from '../types'

// riskIf: the answer (or any answer in the list) that should raise a flag.
const yn = (key: string, text: string, riskIf: boolean = false): VendorQuestion => ({ key, text, type: 'boolean', riskIf })

const LOCATION = ['India', 'EU / EEA', 'UK', 'United States', 'Other']
const CERTS = ['ISO 27001', 'SOC 2 Type II', 'Both', 'Neither']

const tier3: VendorQuestion[] = [
  { key: 'data_location', text: 'Where will our data be stored and processed?', type: 'single', options: LOCATION, riskIf: ['Other'] },
  yn('dpa_signed', 'Will you sign our data processing agreement (or offer your own with the Art. 28 terms)?'),
  yn('breach_notice', 'Will you tell us about a breach affecting our data within 48 hours?'),
  yn('deletion_on_exit', 'Will you delete or return our data when the contract ends?'),
  { key: 'privacy_contact', text: 'Who is your privacy or security contact (name and email)?', type: 'text' },
]

const tier2: VendorQuestion[] = [
  ...tier3,
  { key: 'certifications', text: 'Which security certifications do you hold?', type: 'single', options: CERTS, riskIf: ['Neither'] },
  yn('encryption', 'Is our data encrypted in transit and at rest?'),
  yn('mfa', 'Is multi-factor authentication enforced for staff with access to our data?'),
  yn('sub_processors_listed', 'Do you publish a list of sub-processors and notify changes in advance?'),
  yn('access_logging', 'Do you log and review access to customer data?'),
]

const tier1: VendorQuestion[] = [
  ...tier2,
  yn('pen_test', 'Have you had an independent penetration test in the last 12 months?'),
  yn('incidents_24m', 'Have you had a personal data breach in the last 24 months?', true),
  yn('india_logs', 'Do you keep a copy of system logs in India for 180 days (CERT-In)?'),
  yn('ai_training_on_data', 'Do you use customer data to train AI models?', true),
  { key: 'transfer_mechanism', text: 'If data leaves the EU/UK or India, what transfer mechanism do you use?', type: 'single', options: ['Not applicable', 'Adequacy / DPF', 'SCCs or IDTA', 'None'], riskIf: ['None'] },
  yn('audit_rights', 'Will you allow audits or provide audit reports on request?'),
]

export const vendorQuestionnaires: Record<'tier1' | 'tier2' | 'tier3', VendorQuestion[]> = { tier1, tier2, tier3 }

export const dpaClauses: DpaClause[] = [
  { key: 'subject_matter', title: 'Subject matter, duration, nature and purpose', ref: 'GDPR Art. 28(3)',
    requirement: 'The contract describes the processing: subject matter, duration, nature, purpose, data types and categories of people.',
    signals: ['subject matter', 'nature and purpose', 'categories of data subjects', 'annex 1', 'description of processing'],
    fallback: 'Annex 1 sets out the subject matter, duration, nature and purpose of the processing, the types of personal data and the categories of data subjects.' },
  { key: 'instructions', title: 'Documented instructions', ref: 'GDPR Art. 28(3)(a)',
    requirement: 'The processor acts only on the controller\'s documented instructions, including for transfers.',
    signals: ['documented instructions', 'only on the instructions', 'on behalf of the controller'],
    fallback: 'The Processor shall process Personal Data only on the documented instructions of the Controller, including with regard to international transfers, unless required by law, in which case it shall inform the Controller first.' },
  { key: 'confidentiality', title: 'Confidentiality of staff', ref: 'GDPR Art. 28(3)(b)',
    requirement: 'People authorised to process the data are bound by confidentiality.',
    signals: ['confidentiality', 'duty of confidence', 'non-disclosure'],
    fallback: 'The Processor shall ensure that persons authorised to process the Personal Data are bound by an appropriate obligation of confidentiality.' },
  { key: 'security', title: 'Security measures', ref: 'GDPR Art. 28(3)(c), Art. 32; DPDP Rule 6',
    requirement: 'The processor applies appropriate technical and organisational security measures.',
    signals: ['technical and organisational measures', 'security measures', 'article 32', 'encryption'],
    fallback: 'The Processor shall implement the technical and organisational measures in Annex 2, including encryption, access control, logging and backups, and shall keep them under review.' },
  { key: 'sub_processors', title: 'Sub-processors', ref: 'GDPR Art. 28(2), 28(3)(d), 28(4)',
    requirement: 'Sub-processors only with prior written authorisation (specific or general with notice and a right to object), on the same terms.',
    signals: ['sub-processor', 'subprocessor', 'prior written authorisation', 'right to object'],
    fallback: 'The Processor shall not engage a sub-processor without the Controller\'s prior written authorisation. It shall give 30 days\' notice of any intended change, allowing the Controller to object, and shall impose the same data protection obligations on each sub-processor.' },
  { key: 'rights_assistance', title: 'Help with rights requests', ref: 'GDPR Art. 28(3)(e)',
    requirement: 'The processor helps the controller respond to data subject requests.',
    signals: ['data subject requests', 'assist the controller', 'rights of data subjects'],
    fallback: 'The Processor shall promptly forward any data subject request to the Controller and assist it, by appropriate technical and organisational measures, in responding.' },
  { key: 'compliance_assistance', title: 'Help with security, breaches and DPIAs', ref: 'GDPR Art. 28(3)(f)',
    requirement: 'The processor helps with security, breach notification, DPIAs and prior consultation.',
    signals: ['impact assessment', 'articles 32 to 36', 'prior consultation', 'assist'],
    fallback: 'The Processor shall assist the Controller in meeting its obligations under Articles 32 to 36 GDPR, including DPIAs and consultations with supervisory authorities.' },
  { key: 'breach_notice', title: 'Breach notice timing', ref: 'GDPR Art. 33(2); DPDP s.8(6), Rule 7',
    requirement: 'The processor reports personal data breaches quickly enough for the controller to meet the 72-hour and DPDP deadlines.',
    signals: ['personal data breach', 'without undue delay', 'within 24 hours', 'within 48 hours', 'notify the controller'],
    fallback: 'The Processor shall notify the Controller of any Personal Data Breach without undue delay and in any event within 24 hours of becoming aware of it, with the information needed for the Controller\'s regulatory notifications.' },
  { key: 'deletion_return', title: 'Deletion or return at the end', ref: 'GDPR Art. 28(3)(g); DPDP s.8(7)',
    requirement: 'At the end of the service the processor deletes or returns all personal data, and deletes copies.',
    signals: ['delete or return', 'termination', 'end of the provision of services', 'certify deletion'],
    fallback: 'On termination, the Processor shall, at the Controller\'s choice, delete or return all Personal Data and delete existing copies within 30 days, and certify this in writing.' },
  { key: 'audits', title: 'Audits and information', ref: 'GDPR Art. 28(3)(h)',
    requirement: 'The processor provides the information needed to show compliance and allows audits and inspections.',
    signals: ['audit', 'inspection', 'information necessary to demonstrate compliance'],
    fallback: 'The Processor shall make available all information necessary to demonstrate compliance and allow for and contribute to audits, including inspections, by the Controller or an appointed auditor.' },
  { key: 'transfers', title: 'International transfers', ref: 'GDPR Chapter V; DPDP s.16',
    requirement: 'Transfers outside the EEA/UK or India happen only with a valid mechanism (adequacy, SCCs, IDTA) and respect localisation rules.',
    signals: ['standard contractual clauses', 'international transfer', 'third country', 'idta', 'data privacy framework'],
    fallback: 'The Processor shall not transfer Personal Data outside the country of origin without the Controller\'s prior written consent and an appropriate transfer mechanism; the SCCs (Module 2 or 3) are incorporated by reference.' },
  { key: 'dpdp_contract', title: 'DPDP Data Processor terms', ref: 'DPDP s.8(2), Rule 6(1)(f)',
    requirement: 'For Indian data: a valid contract with the Data Processor that includes reasonable security safeguards.',
    signals: ['data processor', 'digital personal data protection', 'dpdp', 'reasonable security safeguards'],
    fallback: 'Where the Processor processes digital personal data under the DPDP Act, it acts as a Data Processor for the Data Fiduciary, processes only to provide the Services and maintains the reasonable security safeguards required by Rule 6.' },
  { key: 'liability', title: 'Liability and indemnity', ref: 'Commercial',
    requirement: 'Liability for data protection breaches is not capped so low that the contract gives no real protection.',
    signals: ['liability', 'indemnify', 'indemnity', 'limitation of liability'],
    fallback: 'Each party\'s liability for breach of this DPA shall be subject to a separate cap of not less than [3x] the annual fees, and the cap shall not apply to regulatory fines caused by the Processor\'s breach.' },
]

export const sccModules: SccModule[] = [
  { module: '1', title: 'Module 1 — Controller to controller', exporter: 'controller', importer: 'controller' },
  { module: '2', title: 'Module 2 — Controller to processor', exporter: 'controller', importer: 'processor' },
  { module: '3', title: 'Module 3 — Processor to processor', exporter: 'processor', importer: 'processor' },
  { module: '4', title: 'Module 4 — Processor to controller', exporter: 'processor', importer: 'controller' },
]

export const noticeSections: NoticeSection[] = [
  { key: 'identity', title: 'Who we are', gdpr: true, dpdp: true, help: 'Legal name and contact details of the organisation (GDPR Art. 13(1)(a)).' },
  { key: 'contact_dpo', title: 'How to contact our privacy team', gdpr: true, dpdp: true, help: 'DPO contact (GDPR Art. 13(1)(b)); DPO or person who can answer questions (DPDP s.8(9), Rule 9).' },
  { key: 'representative', title: 'Our EU and UK representatives', gdpr: true, dpdp: false, help: 'Name and contact of the Art. 27 representative, if you have one.' },
  { key: 'data_collected', title: 'What personal data we collect', gdpr: true, dpdp: true, help: 'An itemised list of personal data (DPDP Rule 3(b)(i)); categories of data when not collected from the person (GDPR Art. 14(1)(d)).' },
  { key: 'purposes', title: 'Why we use it', gdpr: true, dpdp: true, help: 'Each specified purpose, with the goods or services it enables (DPDP Rule 3(b)(ii)–(iii); GDPR Art. 13(1)(c)).' },
  { key: 'lawful_basis', title: 'Our legal basis', gdpr: true, dpdp: false, help: 'The lawful basis for each purpose, and the legitimate interests where relied on (GDPR Art. 13(1)(c)–(d)).' },
  { key: 'sources', title: 'Where we get your data', gdpr: true, dpdp: false, help: 'Source of the data and whether it came from public sources (GDPR Art. 14(2)(f)).' },
  { key: 'recipients', title: 'Who we share it with', gdpr: true, dpdp: true, help: 'Recipients or categories of recipients, including processors (GDPR Art. 13(1)(e)).' },
  { key: 'transfers', title: 'International transfers', gdpr: true, dpdp: false, help: 'Countries outside the EEA/UK and the safeguard used (GDPR Art. 13(1)(f)).' },
  { key: 'retention', title: 'How long we keep it', gdpr: true, dpdp: false, help: 'The retention period or the criteria used to set it (GDPR Art. 13(2)(a)).' },
  { key: 'rights', title: 'Your rights and how to use them', gdpr: true, dpdp: true, help: 'Access, correction, erasure, objection, portability; DPDP: link to exercise rights, grievance and nomination (Rule 3(c)(ii)).' },
  { key: 'withdraw_consent', title: 'Withdrawing consent', gdpr: true, dpdp: true, help: 'That consent can be withdrawn at any time, as easily as it was given, with a link (GDPR Art. 13(2)(c); DPDP Rule 3(c)(i)).' },
  { key: 'complaints', title: 'Complaints', gdpr: true, dpdp: true, help: 'Right to complain to a supervisory authority (GDPR Art. 13(2)(d)); how to complain to the Data Protection Board (DPDP s.5(1)(iii), Rule 3(c)(iii)).' },
  { key: 'grievance_officer', title: 'Grievance redressal', gdpr: false, dpdp: true, help: 'How to raise a grievance with us first and the period we take to respond (DPDP s.8(10), s.13, Rule 14).' },
  { key: 'statutory_requirement', title: 'Do you have to give us the data?', gdpr: true, dpdp: false, help: 'Whether providing the data is a legal or contractual requirement and what happens if not (GDPR Art. 13(2)(e)).' },
  { key: 'automated_decisions', title: 'Automated decisions and profiling', gdpr: true, dpdp: false, help: 'Existence of automated decisions, the logic involved and the consequences (GDPR Art. 13(2)(f)).' },
  { key: 'children', title: "Children's data", gdpr: true, dpdp: true, help: 'How you obtain verifiable parental consent and that you do not track or target ads at children (DPDP s.9; GDPR Art. 8).' },
  { key: 'languages', title: 'Language of this notice', gdpr: false, dpdp: true, help: 'Offer the notice in English or any Eighth Schedule language (DPDP s.5(3)).' },
  { key: 'changes', title: 'Changes to this notice', gdpr: true, dpdp: true, help: 'Version, date and how people will be told about changes.' },
]
