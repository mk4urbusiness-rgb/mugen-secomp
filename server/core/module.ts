// Module definition helper (docs/DEMO.md §3.3 and §3.5).
import type { ServerModule } from './types'

export type { ActionFn, Catalog, Ctx, Gate, Link, Metric, Org, Person, Rec, Role, ServerModule, WorkItem } from './types'
export { ApiError, daysAgo, daysFromNow, hashValue, newId, nowIso } from './util'

export function defineServerModule(m: ServerModule): ServerModule {
  return m
}
