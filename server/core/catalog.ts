// Loads the law library from server/catalog (built by the catalog builder).
// If it is missing or broken, an empty catalog is used so the server still runs.
import type { Catalog } from './types'

export const EMPTY_CATALOG: Catalog = {
  version: '2026.10',
  frameworks: [],
  domains: [],
  controls: [],
  applicabilityQuestions: [],
  countries: [],
  localisationRules: [],
  dataCategories: [],
  subjectCategories: [],
  lawfulBases: [],
  dpiaCriteria: [],
  notificationRules: [],
  dsrRules: [],
  retentionRules: [],
  languages: [],
  deadlines: [],
  sectors: [],
  policyTemplates: [],
  noticeSections: [],
  vendorQuestionnaires: { tier1: [], tier2: [], tier3: [] },
  dpaClauses: [],
  sccModules: [],
  cookies: [],
  trainingModules: [],
  regulatorySources: [],
  ropaQuestions: [],
}

/** Live binding: always the loaded catalog (empty until loadCatalog() finishes). */
export let catalog: Catalog = EMPTY_CATALOG

export async function loadCatalog(): Promise<Catalog> {
  try {
    const m: any = await import('../catalog/index.ts')
    const c = m.catalog || m.default
    if (c && typeof c === 'object') {
      catalog = { ...EMPTY_CATALOG, ...c }
      return catalog
    }
    console.warn('[catalog] server/catalog/index.ts has no `catalog` export — using an empty catalog')
  } catch (e: any) {
    console.warn('[catalog] could not load server/catalog — using an empty catalog:', e?.message || e)
  }
  catalog = EMPTY_CATALOG
  return catalog
}
