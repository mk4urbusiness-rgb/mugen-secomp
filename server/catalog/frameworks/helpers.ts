import type { Requirement } from '../types'

/** Builds requirements whose id is `<framework>.<slug>`. */
export const reqBuilder =
  (fw: string) =>
  (slug: string, ref: string, title: string, domain: string, text: string, effectiveFrom?: string): Requirement => ({
    id: `${fw}.${slug}`,
    ref,
    title,
    text,
    domain,
    ...(effectiveFrom ? { effectiveFrom } : {}),
  })
