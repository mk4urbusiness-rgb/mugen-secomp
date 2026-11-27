/**
 * The Secomp law library. Shape: docs/DEMO.md §7 (types in ./types.ts).
 * Everything here is plain data — modules apply simple rules on top of it.
 */
import type { Catalog } from './types'
import { gdpr } from './frameworks/gdpr'
import { ukGdpr } from './frameworks/uk_gdpr'
import { dpdp } from './frameworks/dpdp'
import { spdi, certIn, rbi } from './frameworks/india'
import { euAiAct } from './frameworks/eu_ai_act'
import { standards } from './standards'
import { controls, domains } from './controls'
import { applicabilityQuestions } from './data/applicability'
import { countries, localisationRules } from './data/countries'
import { dataCategories, dpiaCriteria, lawfulBases, subjectCategories } from './data/categories'
import { deadlines, dsrRules, notificationRules, retentionRules } from './data/rules'
import { languages, regulatorySources, sectors } from './data/reference'
import { dpaClauses, noticeSections, sccModules, vendorQuestionnaires } from './data/vendors'
import { cookies } from './data/cookies'
import { policyTemplates } from './data/policies'
import { trainingModules } from './data/training'
import { ropaQuestions } from './data/ropa'

export type { Catalog } from './types'
/** {{placeholder}} → what it means, for the policies module. */
export { policyPlaceholders } from './data/policies'

/** The laws whose every requirement must be covered by at least one control. */
export const PRIMARY_LAWS = ['gdpr', 'uk_gdpr', 'dpdp'] as const

export const catalog: Catalog = {
  version: '2026.10',
  frameworks: [gdpr, ukGdpr, dpdp, spdi, certIn, rbi, euAiAct, ...standards],
  domains,
  controls,
  applicabilityQuestions,
  countries,
  localisationRules,
  dataCategories,
  subjectCategories,
  lawfulBases,
  dpiaCriteria,
  notificationRules,
  dsrRules,
  retentionRules,
  languages,
  deadlines,
  sectors,
  policyTemplates,
  noticeSections,
  vendorQuestionnaires,
  dpaClauses,
  sccModules,
  cookies,
  trainingModules,
  regulatorySources,
  ropaQuestions,
}

export default catalog
