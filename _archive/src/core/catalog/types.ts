/**
 * Catalog contract — the shape of the law library.
 *
 * Content lives in src/catalog/content/ and is assembled into a base release.
 * Approved regulatory-watch changes are applied on top as overlays (see SPEC 4.15).
 *
 * Rules for content authors:
 *  - Plain-language paraphrase. Never reproduce ISO/IEC text verbatim (copyright); short titles are fine.
 *  - Every framework and dataset carries `lastVerified` and source URLs.
 *  - Anything uncertain gets `verify: true` so the UI can flag it for legal review.
 *  - Ids are stable, lowercase, dot-separated: '<framework>.<ref>' e.g. 'gdpr.art30.1', 'dpdp.rule7.2'.
 */

export type IsoDate = string; // 'YYYY-MM-DD'

export type FrameworkKind = 'law' | 'regulation' | 'directions' | 'standard' | 'contractual';

export type Jurisdiction = 'EU' | 'UK' | 'IN' | 'US' | 'GLOBAL';

/** Who an obligation applies to. 'sdf' = DPDP Significant Data Fiduciary. */
export type Addressee =
  | 'controller'
  | 'processor'
  | 'joint_controller'
  | 'representative'
  | 'data_fiduciary'
  | 'data_processor'
  | 'sdf'
  | 'consent_manager'
  | 'provider' // EU AI Act provider
  | 'deployer' // EU AI Act deployer
  | 'organisation'; // any in-scope organisation (standards)

export type ControlDomainId =
  | 'governance'
  | 'records'
  | 'lawful_basis'
  | 'transparency'
  | 'consent'
  | 'children'
  | 'rights'
  | 'security'
  | 'breach'
  | 'vendors'
  | 'transfers'
  | 'retention'
  | 'dpia'
  | 'ai'
  | 'training'
  | 'monitoring';

export interface ControlDomain {
  id: ControlDomainId;
  title: string;
  description: string;
}

export interface Requirement {
  /** 'gdpr.art30.1' */
  id: string;
  frameworkId: string;
  /** Human reference as printed in the source: 'Art. 30(1)', 'Rule 7(2)', 'A.5.34' */
  ref: string;
  title: string;
  /** Plain-language paraphrase of the obligation. */
  text: string;
  domain: ControlDomainId;
  appliesTo: Addressee[];
  /**
   * Condition keys that must be true for the requirement to be live, e.g.
   * 'processes_children_data', 'is_sdf', 'transfers_outside_eea', 'uses_consent'.
   * Empty/undefined = always live once the framework applies.
   * Keys are defined in the 'condition_keys' dataset.
   */
  conditions?: string[];
  /** When the obligation starts to apply (DPDP: 2027-05-13 for most rules). */
  effectiveFrom?: IsoDate;
  /** Examples of evidence that demonstrate design or operation. */
  evidenceExamples?: string[];
  severity?: 'high' | 'medium' | 'low';
  /** Max penalty band or note, plain text. */
  penaltyNote?: string;
  sourceUrl?: string;
  verify?: boolean;
}

export interface Framework {
  /** 'gdpr', 'uk_gdpr', 'dpdp', 'spdi', 'cert_in', 'rbi', 'eu_ai_act', 'iso27001', 'iso27701', 'iso42001', 'soc2' */
  id: string;
  name: string;
  shortName: string;
  kind: FrameworkKind;
  jurisdiction: Jurisdiction;
  /** e.g. 'Regulation (EU) 2016/679', 'Act 22 of 2023 + Rules 2025', 'ISO/IEC 27701:2025' */
  version: string;
  description: string;
  sourceUrls: string[];
  lastVerified: IsoDate;
  /** Is this a privacy law the platform treats as a primary target (GDPR, UK GDPR, DPDP)? */
  primary?: boolean;
  requirements: Requirement[];
}

export interface Control {
  /** 'ctl.records.ropa' */
  id: string;
  title: string;
  description: string;
  domain: ControlDomainId;
  /** Requirement ids this control satisfies (many-to-many). */
  mappings: string[];
  /** Can a platform check prove it automatically, or does it need a person/evidence? */
  testable: 'automated' | 'manual' | 'hybrid';
  /** Which module typically provides evidence/automation for it. */
  evidenceModule?: string;
  guidance?: string;
}

/** A keyed list of reference data that regulatory watch can update item by item. */
export interface Dataset<T extends { key: string }> {
  id: string;
  title: string;
  version: string;
  lastVerified: IsoDate;
  sourceUrls: string[];
  notes?: string;
  items: T[];
}

// ─── Dataset item types ────────────────────────────────────────────────────

export interface ConditionKeyItem {
  key: string; // 'processes_children_data'
  label: string;
  description: string;
}

export interface CountryItem {
  key: string; // ISO 3166-1 alpha-2, e.g. 'DE'
  name: string;
  eea: boolean;
  /** EU adequacy: 'full', 'partial' (e.g. US only for DPF-certified), 'none'. */
  euAdequacy: 'full' | 'partial' | 'none';
  euAdequacyNote?: string;
  /** UK adequacy regulations ("data bridges"). */
  ukAdequacy: 'full' | 'partial' | 'none';
  ukAdequacyNote?: string;
  /** DPDP s.16 notified restricted country (none as of Oct 2026). */
  dpdpRestricted: boolean;
  /** Plain-language notes on government-access/surveillance law, used to draft TIAs. */
  lawNotes?: string;
  verify?: boolean;
}

export interface SectorItem {
  key: string; // 'bank', 'nbfc', 'payment_aggregator', 'insurer', 'securities', 'healthcare', 'ecommerce', ...
  label: string;
  regulators: string[]; // ['RBI'], ['IRDAI'], ['SEBI'], []
  notes?: string;
}

export interface LocalisationRuleItem {
  key: string; // 'rbi.payment_data', 'cert_in.logs'
  regime: string; // 'RBI', 'CERT-In', 'IRDAI', 'SEBI', 'DPDP-SDF'
  title: string;
  /** Data category codes the rule covers. */
  dataCategories: string[];
  /** Licence / sector keys that trigger it (see applicability answers), or [] for all. */
  appliesToSectors: string[];
  effect: 'must_store_in_india' | 'mirror_allowed' | 'restricted' | 'prohibited';
  detail: string;
  sourceUrl?: string;
  verify?: boolean;
}

export interface NotificationRuleItem {
  key: string; // 'cert_in.incident', 'dpdp.board', 'dpdp.principals', 'gdpr.sa', 'gdpr.subjects', 'uk.ic'
  regime: string;
  recipient: string; // 'CERT-In', 'Data Protection Board of India', 'Lead supervisory authority', 'Affected individuals'
  /** Deadline in hours from awareness; null when the rule says "without delay"/"without undue delay". */
  deadlineHours: number | null;
  deadlineText: string;
  /** Threshold: when the notification is required. */
  threshold: 'all' | 'risk' | 'high_risk' | 'reportable_incident';
  /** Follow-up deadline (DPDP detailed report within 72 h). */
  followUpHours?: number;
  followUpText?: string;
  triggers: {
    /** Jurisdictions of affected individuals that trigger this rule. */
    subjectJurisdictions?: Array<'EU' | 'UK' | 'IN'>;
    /** Sector keys (e.g. 'bank', 'nbfc', 'insurer', 'securities') or 'any'. */
    sectors?: string[];
    /** Incident must be a cyber incident (CERT-In categories). */
    cyberIncident?: boolean;
    effectiveFrom?: IsoDate;
  };
  contentRequired: string[];
  filingChannel?: string; // 'email incident@cert-in.org.in', 'Board portal', ...
  sourceUrl?: string;
  verify?: boolean;
}

export interface DsrRuleItem {
  key: string; // 'gdpr', 'uk_gdpr', 'dpdp'
  regime: string;
  rights: Array<{ code: string; label: string; ref: string }>;
  /** Response deadline. For DPDP the fiduciary publishes its own period, max 90 days. */
  deadlineDays: number;
  deadlineKind: 'calendar_month' | 'days' | 'published_max';
  extensionDays?: number;
  extensionText?: string;
  stopTheClock?: boolean; // UK DUAA
  complaintsAckDays?: number; // UK complaints duty: 30 days
  feeAllowed: string;
  identityNote: string;
  sourceUrl?: string;
  verify?: boolean;
}

export interface DpiaCriterionItem {
  key: string;
  list: 'screening' | 'high_risk';
  label: string;
  help: string;
  /** For high-risk items that count only together with a screening criterion. */
  combinationOnly?: boolean;
  /** Which activity fields suggest it (for pre-ticking): e.g. ['special_categories', 'profiling']. */
  suggestedBy?: string[];
}

export interface RetentionRuleItem {
  key: string;
  jurisdiction: Jurisdiction;
  law: string; // 'Companies Act 2013, s.128(5)'
  recordType: string; // 'Books of account'
  dataCategories: string[];
  minimum?: string; // '8 years'
  minimumDays?: number;
  maximum?: string;
  maximumDays?: number;
  trigger: string; // 'from end of the financial year'
  appliesToSectors?: string[];
  sourceUrl?: string;
  verify?: boolean;
}

export interface LawfulBasisItem {
  key: string; // 'gdpr.6.1.a', 'gdpr.9.2.a', 'dpdp.consent', 'dpdp.7.a'
  regime: 'gdpr' | 'uk_gdpr' | 'dpdp';
  ref: string;
  label: string;
  description: string;
  /** 'special' for Art 9 conditions. */
  kind: 'general' | 'special' | 'criminal';
  needsLia?: boolean;
}

export interface LanguageItem {
  key: string; // ISO 639-1/3 code: 'hi', 'mr', 'ta', ...
  name: string; // 'Hindi'
  nativeName: string;
  eighthSchedule: boolean;
}

export interface DataCategoryItem {
  key: string; // 'contact', 'health', 'financial', 'gov_id', 'biometric', ...
  label: string;
  sensitivity: 'normal' | 'sensitive' | 'special';
  /** GDPR Art 9 special category? */
  gdprSpecial: boolean;
  /** SPDI Rules 'sensitive personal data or information'? */
  spdiSensitive: boolean;
  examples: string[];
}

export interface SubjectCategoryItem {
  key: string; // 'customers', 'app_users', 'employees', 'patients', 'children', ...
  label: string;
  vulnerable?: boolean;
}

export interface ApplicabilityQuestionItem {
  key: string; // 'offers_to_eu'
  section: 'entity' | 'regulated' | 'data' | 'technical';
  text: string;
  help: string;
  type: 'boolean' | 'single' | 'multi' | 'text' | 'number' | 'country' | 'countries';
  options?: Array<{ value: string; label: string }>;
  /** Show only when another answer matches: { key, equals | includes } */
  showIf?: { key: string; equals?: string | boolean; includes?: string };
  /** Condition keys this answer can set (documentation for engines). */
  sets?: string[];
}

export interface AiActCategoryItem {
  key: string;
  kind: 'prohibited' | 'high_risk_annex_iii' | 'high_risk_annex_i' | 'transparency' | 'gpai' | 'minimal';
  label: string;
  description: string;
  ref: string;
  appliesFrom: IsoDate;
  verify?: boolean;
}

export interface DeadlineItem {
  key: string; // 'dpdp.full_commencement'
  regime: string;
  title: string;
  date: IsoDate;
  detail: string;
  sourceUrl?: string;
  status: 'in_force' | 'upcoming' | 'proposed';
}

export interface CookieItem {
  key: string; // cookie name or pattern: '_ga', '_ga_*'
  pattern: boolean;
  provider: string;
  category: 'necessary' | 'functional' | 'analytics' | 'marketing' | 'unknown';
  purpose: string;
  duration: string;
}

export interface TemplateItem {
  key: string; // 'policy.global_privacy'
  kind: 'policy' | 'standard' | 'procedure' | 'notice' | 'cookie_notice' | 'contract' | 'playbook' | 'training';
  title: string;
  description: string;
  /** Laws the template addresses. */
  frameworks: string[];
  /** Markdown with {{placeholders}} (documented in `placeholders`). */
  body: string;
  placeholders: Array<{ key: string; description: string; source?: string }>;
  /** Control ids the approved document evidences. */
  evidences?: string[];
  audience?: string;
}

export interface QuestionnaireItem {
  key: string; // 'vendor.tier1'
  title: string;
  purpose: string;
  questions: Array<{
    key: string;
    text: string;
    type: 'boolean' | 'single' | 'multi' | 'text' | 'file';
    options?: string[];
    required: boolean;
    /** Answer that indicates a gap (for scoring). */
    riskIf?: string | boolean;
    weight?: number;
    maps?: string[]; // requirement ids
  }>;
}

export interface PlaybookClauseItem {
  key: string; // 'dpa.art28_3_a'
  playbook: 'dpa' | 'msa' | 'scc' | 'idta' | 'intra_group';
  title: string;
  requirement: string; // what the clause must say
  ref: string; // 'GDPR Art. 28(3)(a)'
  mustHave: boolean;
  /** Keywords that suggest the clause is present (used by the rule-based pre-check). */
  signals: string[];
  fallback?: string; // suggested wording
}

export interface SccModuleRuleItem {
  key: string; // 'module1'
  module: 'C2C' | 'C2P' | 'P2P' | 'P2C';
  title: string;
  exporterRole: 'controller' | 'processor';
  importerRole: 'controller' | 'processor';
  notes: string;
}

export interface RegulatorySourceItem {
  key: string;
  name: string;
  jurisdiction: Jurisdiction;
  url: string;
  kind: 'rss' | 'html' | 'api';
  topics: string[];
  frameworks: string[];
}

export interface TrainingModuleItem {
  key: string;
  title: string;
  audience: string[]; // role/department keys: 'all', 'hr', 'marketing', 'it', 'procurement', 'leadership', 'support'
  minutes: number;
  summary: string;
  body: string; // markdown
  quiz: Array<{ q: string; options: string[]; answer: number }>;
}

/** Everything the loader exposes for one effective version. */
export interface CatalogDatasets {
  condition_keys: Dataset<ConditionKeyItem>;
  countries: Dataset<CountryItem>;
  localisation_rules: Dataset<LocalisationRuleItem>;
  notification_rules: Dataset<NotificationRuleItem>;
  dsr_rules: Dataset<DsrRuleItem>;
  dpia_criteria: Dataset<DpiaCriterionItem>;
  retention_rules: Dataset<RetentionRuleItem>;
  lawful_bases: Dataset<LawfulBasisItem>;
  languages: Dataset<LanguageItem>;
  data_categories: Dataset<DataCategoryItem>;
  subject_categories: Dataset<SubjectCategoryItem>;
  applicability_questions: Dataset<ApplicabilityQuestionItem>;
  ai_act_categories: Dataset<AiActCategoryItem>;
  deadlines: Dataset<DeadlineItem>;
  cookies: Dataset<CookieItem>;
  templates: Dataset<TemplateItem>;
  questionnaires: Dataset<QuestionnaireItem>;
  playbook_clauses: Dataset<PlaybookClauseItem>;
  scc_modules: Dataset<SccModuleRuleItem>;
  regulatory_sources: Dataset<RegulatorySourceItem>;
  training_modules: Dataset<TrainingModuleItem>;
  sectors: Dataset<SectorItem>;
}

export type DatasetId = keyof CatalogDatasets;

export interface CatalogContent {
  version: string;
  domains: ControlDomain[];
  frameworks: Framework[];
  controls: Control[];
  datasets: CatalogDatasets;
}

/** An approved change applied on top of the base content. */
export type CatalogChangeOp =
  | { op: 'upsert_requirement'; frameworkId: string; value: Requirement }
  | { op: 'remove_requirement'; frameworkId: string; key: string }
  | { op: 'upsert_control'; value: Control }
  | { op: 'remove_control'; key: string }
  | { op: 'upsert_dataset_item'; datasetId: DatasetId; value: { key: string } & Record<string, unknown> }
  | { op: 'remove_dataset_item'; datasetId: DatasetId; key: string }
  | { op: 'update_framework_meta'; frameworkId: string; value: Partial<Omit<Framework, 'requirements' | 'id'>> };

export interface CatalogDiff {
  from: string;
  to: string;
  requirements: { added: string[]; changed: string[]; removed: string[] };
  controls: { added: string[]; changed: string[]; removed: string[] };
  datasets: Partial<Record<DatasetId, { added: string[]; changed: string[]; removed: string[] }>>;
}
