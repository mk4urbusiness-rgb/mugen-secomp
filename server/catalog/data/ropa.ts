import type { Option, RopaQuestion } from '../types'
import { countries } from './countries'
import { dataCategories, lawfulBases, subjectCategories } from './categories'

/**
 * ROPA questionnaire, 7 sections. `field` names the activity field it fills (docs/DEMO.md §5);
 * questions without a field are stored in activity.answers[key].
 */

const basisOptions = (regime: 'gdpr' | 'dpdp'): Option[] =>
  lawfulBases
    .filter((b) => b.regime === regime && !b.key.startsWith('art9_'))
    .map((b) => ({ value: b.key, label: `${b.label} (${b.ref})` }))
    .concat([{ value: 'not_applicable', label: regime === 'gdpr' ? 'Not applicable — no EU/UK data' : 'Not applicable — no Indian data' }])

export const ropaQuestions: RopaQuestion[] = [
  // ── Identification ────────────────────────────────────────────────────────
  { key: 'name', section: 'identification', type: 'text', field: 'name', required: true,
    text: 'What is this activity called?', help: 'A name the business recognises, e.g. "Payroll" or "Customer support tickets".' },
  { key: 'description', section: 'identification', type: 'textarea', field: 'description',
    text: 'Describe what happens, in a few sentences.' },
  { key: 'record_type', section: 'identification', type: 'single', field: 'recordType', required: true,
    text: 'What is your role for this activity?', help: 'Controller: you decide why and how. Processor: you act on a customer\'s instructions.',
    options: [
      { value: 'controller', label: 'Controller — we decide the purpose and means' },
      { value: 'processor', label: 'Processor — we act on a customer\'s instructions' },
      { value: 'joint_controller', label: 'Joint controller — decided with another organisation' },
      { value: 'unknown', label: 'Not sure — the privacy team will confirm' },
    ] },
  { key: 'controller_names', section: 'identification', type: 'text',
    text: 'If you are a processor or joint controller, which organisations do you work with?', help: 'GDPR Art. 30(2) requires each controller to be named.' },

  // ── Purpose and lawful basis ──────────────────────────────────────────────
  { key: 'purpose', section: 'purpose', type: 'textarea', field: 'purpose', required: true,
    text: 'Why do you process this data?', help: 'The purpose, not the system: "To pay salaries and file statutory returns", not "stored in the HR system".' },
  { key: 'purpose_category', section: 'purpose', type: 'multi', text: 'Which kinds of purpose is that?',
    options: [
      { value: 'service_delivery', label: 'Delivering our product or service' },
      { value: 'hr_admin', label: 'HR administration' },
      { value: 'payroll', label: 'Payroll and benefits' },
      { value: 'marketing', label: 'Marketing' },
      { value: 'analytics', label: 'Analytics and product improvement' },
      { value: 'fraud_prevention', label: 'Fraud prevention' },
      { value: 'legal_compliance', label: 'Legal and regulatory compliance' },
      { value: 'security', label: 'Information security' },
      { value: 'support', label: 'Customer support' },
      { value: 'research', label: 'Research' },
    ] },
  { key: 'lawful_basis_gdpr', section: 'purpose', type: 'single', field: 'lawfulBasisGdpr',
    text: 'Which GDPR lawful basis applies?', options: basisOptions('gdpr') },
  { key: 'lia_reference', section: 'purpose', type: 'text',
    text: 'If you rely on legitimate interests, where is the balancing test recorded?' },
  { key: 'special_condition', section: 'purpose', type: 'single',
    text: 'If special category data is involved, which Art. 9 condition applies?',
    options: lawfulBases.filter((b) => b.key.startsWith('art9_')).map((b) => ({ value: b.key, label: `${b.label} (${b.ref})` })) },
  { key: 'lawful_basis_dpdp', section: 'purpose', type: 'single', field: 'lawfulBasisDpdp',
    text: 'Under DPDP, do you rely on consent or a legitimate use?', options: basisOptions('dpdp') },
  { key: 'consent_withdrawal', section: 'purpose', type: 'textarea',
    text: 'If you rely on consent, how can people withdraw it, and what happens then?', help: 'Withdrawing must be as easy as giving consent. Say what stops and what is erased.' },

  // ── Data and people ───────────────────────────────────────────────────────
  { key: 'subject_categories', section: 'data', type: 'multi', field: 'subjectCategories', required: true,
    text: 'Whose personal data is it?', options: subjectCategories.map((s) => ({ value: s.key, label: s.label })) },
  { key: 'data_categories', section: 'data', type: 'multi', field: 'dataCategories', required: true,
    text: 'Which kinds of personal data?', options: dataCategories.map((d) => ({ value: d.key, label: d.special ? `${d.label} — sensitive` : d.label })) },
  { key: 'special_categories', section: 'data', type: 'boolean', field: 'specialCategories',
    text: 'Does it include sensitive data — health, biometrics, sex life, religion, ethnicity or criminal records?' },
  { key: 'children', section: 'data', type: 'boolean', field: 'children',
    text: "Does it include children's data?", help: 'Under 18 in India (DPDP s.9); under 13–16 in the EU depending on the country.' },
  { key: 'volume_band', section: 'data', type: 'single', field: 'volumeBand',
    text: 'Roughly how many people does it cover?',
    options: [
      { value: 'lt_1k', label: 'Fewer than 1,000' },
      { value: '1k_10k', label: '1,000 – 10,000' },
      { value: '10k_100k', label: '10,000 – 100,000' },
      { value: '100k_1m', label: '100,000 – 1 million' },
      { value: 'gt_1m', label: 'More than 1 million' },
    ] },
  { key: 'sources', section: 'data', type: 'multi', field: 'sources', text: 'Where does the data come from?',
    options: [
      { value: 'directly_from_subject', label: 'Directly from the person' },
      { value: 'generated_by_us', label: 'Generated by our systems' },
      { value: 'another_controller', label: 'From another organisation (e.g. our customer)' },
      { value: 'third_party', label: 'From a third-party provider (e.g. a bureau)' },
      { value: 'devices', label: 'From devices or wearables' },
      { value: 'public_source', label: 'Public sources' },
    ] },
  { key: 'frequency', section: 'data', type: 'single', text: 'How often does the processing happen?',
    options: [
      { value: 'continuous', label: 'Continuously' },
      { value: 'daily', label: 'Daily' },
      { value: 'monthly', label: 'Monthly' },
      { value: 'ad_hoc', label: 'Now and then' },
    ] },
  { key: 'automated_decisions', section: 'data', type: 'boolean', field: 'automatedDecisions',
    text: 'Are decisions with legal or similar effects made without a human?', help: 'For example, automatic loan rejection. Triggers GDPR Art. 22 safeguards and often a DPIA.' },
  { key: 'profiling', section: 'data', type: 'boolean', field: 'profiling',
    text: 'Do you build profiles or predict things about people (health, behaviour, creditworthiness)?' },

  // ── Recipients ────────────────────────────────────────────────────────────
  { key: 'recipient_categories', section: 'recipients', type: 'multi', text: 'Who receives the data?',
    options: [
      { value: 'internal_only', label: 'Internal teams only' },
      { value: 'processors', label: 'Service providers (processors)' },
      { value: 'group_companies', label: 'Group companies' },
      { value: 'joint_controllers', label: 'Partners deciding jointly with us' },
      { value: 'regulators', label: 'Regulators and authorities' },
      { value: 'banks_insurers', label: 'Banks or insurers' },
      { value: 'credit_bureaus', label: 'Credit bureaus' },
      { value: 'healthcare_providers', label: 'Doctors, labs or hospitals' },
    ] },
  { key: 'internal_recipients', section: 'recipients', type: 'text', text: 'Which internal teams or roles can access it?' },
  { key: 'processors_note', section: 'recipients', type: 'textarea',
    text: 'Name the service providers involved and what each one does.', help: 'Link them as vendors too, so their countries feed the transfer check.' },

  // ── Transfers ─────────────────────────────────────────────────────────────
  { key: 'cross_border', section: 'transfers', type: 'boolean',
    text: 'Does the data leave the country it was collected in?', help: 'Includes remote access from another country and cloud storage in another region.' },
  { key: 'destination_countries', section: 'transfers', type: 'multi', text: 'Which countries does it go to?',
    options: countries.map((c) => ({ value: c.code, label: c.name })) },
  { key: 'transfer_mechanism', section: 'transfers', type: 'multi', text: 'What makes each transfer lawful?',
    options: [
      { value: 'adequacy', label: 'Adequacy decision' },
      { value: 'scc', label: 'EU Standard Contractual Clauses' },
      { value: 'idta', label: 'UK IDTA or Addendum' },
      { value: 'bcr', label: 'Binding Corporate Rules' },
      { value: 'dpdp_permitted', label: 'Permitted under DPDP s.16' },
      { value: 'none_yet', label: 'Nothing in place yet' },
    ] },

  // ── Retention ─────────────────────────────────────────────────────────────
  { key: 'retention_period', section: 'retention', type: 'text', field: 'retentionPeriod', required: true,
    text: 'How long is the data kept?', help: 'A period, not "as long as necessary" — e.g. "8 years after the loan closes".' },
  { key: 'retention_trigger', section: 'retention', type: 'single', field: 'retentionTrigger',
    text: 'When does the retention clock start?',
    options: [
      { value: 'from_collection', label: 'From collection' },
      { value: 'from_last_interaction', label: 'From the last interaction' },
      { value: 'from_contract_end', label: 'From the end of the contract or account' },
      { value: 'from_transaction', label: 'From the transaction' },
      { value: 'statutory', label: 'A legal period applies' },
    ] },
  { key: 'retention_justification', section: 'retention', type: 'text',
    text: 'What justifies that period?', help: 'Name the law or business reason, e.g. Companies Act s.128 (8 years) or PMLA (5 years).' },
  { key: 'deletion_method', section: 'retention', type: 'textarea', field: 'deletionMethod',
    text: 'How is the data deleted or anonymised at the end?', help: 'Include backups and service providers.' },

  // ── Security ──────────────────────────────────────────────────────────────
  { key: 'security_measures', section: 'security', type: 'textarea', field: 'securityMeasures', required: true,
    text: 'Which security measures protect it?', help: 'For example: encryption, role-based access, MFA, logging, backups, masking, staff training.' },
  { key: 'systems_note', section: 'security', type: 'text',
    text: 'Which systems hold the data?', help: 'Link them as systems too — the data flow map is built from them.' },
  { key: 'dpia_status', section: 'security', type: 'single', text: 'What is the DPIA position?',
    options: [
      { value: 'not_screened', label: 'Not screened yet' },
      { value: 'not_required', label: 'Screened — not required' },
      { value: 'required', label: 'Required — not started' },
      { value: 'in_progress', label: 'In progress' },
      { value: 'completed', label: 'Completed' },
    ] },
]
