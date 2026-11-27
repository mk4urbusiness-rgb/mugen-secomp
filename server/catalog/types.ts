/**
 * The law library ("catalog") shape — exactly docs/DEMO.md §7.
 * Pure types: safe to import from both server and web code.
 */

export type Jurisdiction = 'EU' | 'UK' | 'IN' | 'GLOBAL'
export type FrameworkKind = 'law' | 'standard' | 'directions'

export interface Requirement {
  id: string // e.g. 'gdpr.art33', 'dpdp.r7', 'iso27001.a.5.34'
  ref: string // as cited: 'Art. 33', 'Rule 7', 'A.5.34'
  title: string
  text: string // plain-language summary of the duty
  domain: string // a Domain id
  effectiveFrom?: string // ISO date, when the duty starts to apply
}

export interface Framework {
  id: string
  name: string
  shortName: string
  jurisdiction: Jurisdiction
  kind: FrameworkKind
  description: string
  requirements: Requirement[]
}

export interface Domain {
  id: string
  title: string
}

export interface Control {
  id: string // ctl.<domain>.<name>
  title: string
  domain: string
  description: string
  mappings: string[] // requirement ids
}

export interface Option {
  value: string
  label: string
}

export interface ApplicabilityQuestion {
  key: string
  section: 'entity' | 'regulated' | 'data' | 'technical'
  text: string
  help?: string
  type: 'boolean' | 'single' | 'multi' | 'text'
  options?: Option[]
  showIf?: { key: string; equals: any }
}

export type AdequacyLevel = 'full' | 'partial' | 'none'

export interface Country {
  code: string
  name: string
  eea: boolean
  euAdequacy: AdequacyLevel
  ukAdequacy: AdequacyLevel
  lawNotes?: string
}

export interface LocalisationRule {
  key: string
  regime: string
  title: string
  dataCategories: string[]
  effect: string
  detail: string
}

export interface DataCategory {
  key: string
  label: string
  special: boolean
}

export interface SubjectCategory {
  key: string
  label: string
}

export interface LawfulBasis {
  key: string
  regime: 'gdpr' | 'uk_gdpr' | 'dpdp'
  label: string
  ref: string
}

export interface DpiaCriterion {
  key: string
  list: 'screening' | 'high_risk'
  label: string
  help?: string
  combinationOnly?: boolean
  suggestedBy?: string[] // activity field names that hint this criterion applies
}

export interface NotificationRule {
  key: string
  regime: string
  recipient: string
  deadlineHours: number | null
  deadlineText: string
  followUpHours?: number
  threshold: 'all' | 'risk' | 'high_risk' | 'cyber'
  effectiveFrom?: string
  content: string[]
}

export interface DsrRule {
  regime: 'gdpr' | 'uk_gdpr' | 'dpdp'
  rights: Array<{ code: string; label: string; ref: string }>
  deadlineDays: number
  extensionDays?: number
  note: string
}

export interface RetentionRule {
  key: string
  law: string
  recordType: string
  minimum: string
  minimumDays?: number
  note?: string
}

export interface Language {
  code: string
  name: string
  native: string
  eighthSchedule: boolean
}

export interface Deadline {
  key: string
  title: string
  date: string
  status: 'in_force' | 'upcoming' | 'proposed'
}

export interface Sector {
  key: string
  label: string
  regulators: string[]
}

export interface PolicyTemplate {
  key: string
  title: string
  kind: 'policy' | 'standard' | 'procedure'
  summary: string
  body: string // markdown with {{placeholders}}
}

export interface NoticeSection {
  key: string
  title: string
  gdpr: boolean
  dpdp: boolean
  help: string
}

export interface VendorQuestion {
  key: string
  text: string
  type: 'boolean' | 'text' | 'single'
  options?: string[]
  riskIf?: any // the answer (or list of answers) that signals risk
}

export interface DpaClause {
  key: string
  title: string
  requirement: string
  ref: string
  signals: string[] // phrases that suggest the clause is present in a contract
  fallback: string // suggested wording when it is missing
}

export interface SccModule {
  module: string
  title: string
  exporter: 'controller' | 'processor'
  importer: 'controller' | 'processor'
}

export interface Cookie {
  name: string
  provider: string
  category: 'necessary' | 'functional' | 'analytics' | 'marketing'
  purpose: string
  duration: string
}

export interface TrainingModule {
  key: string
  title: string
  audience: string[]
  minutes: number
  summary: string
  body: string // markdown
  quiz: Array<{ q: string; options: string[]; answer: number }>
}

export interface RegulatorySource {
  key: string
  name: string
  url: string
  jurisdiction: string
}

export interface RopaQuestion {
  key: string
  section: string
  text: string
  type: 'text' | 'textarea' | 'single' | 'multi' | 'boolean'
  options?: Option[]
  field?: string // activity field it fills (docs/DEMO.md §5); otherwise stored in activity.answers[key]
  required?: boolean
  help?: string
}

export interface Catalog {
  version: string
  frameworks: Framework[]
  domains: Domain[]
  controls: Control[]
  applicabilityQuestions: ApplicabilityQuestion[]
  countries: Country[]
  localisationRules: LocalisationRule[]
  dataCategories: DataCategory[]
  subjectCategories: SubjectCategory[]
  lawfulBases: LawfulBasis[]
  dpiaCriteria: DpiaCriterion[]
  notificationRules: NotificationRule[]
  dsrRules: DsrRule[]
  retentionRules: RetentionRule[]
  languages: Language[]
  deadlines: Deadline[]
  sectors: Sector[]
  policyTemplates: PolicyTemplate[]
  noticeSections: NoticeSection[]
  vendorQuestionnaires: Record<'tier1' | 'tier2' | 'tier3', VendorQuestion[]>
  dpaClauses: DpaClause[]
  sccModules: SccModule[]
  cookies: Cookie[]
  trainingModules: TrainingModule[]
  regulatorySources: RegulatorySource[]
  ropaQuestions: RopaQuestion[]
}
