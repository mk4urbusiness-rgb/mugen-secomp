/** Converts the archived standards to the simple demo shape {id, ref, title, text, domain}. */
import type { Framework } from '../types'
import type { Framework as ArchiveFramework } from './archive-types'
import { iso27001 } from './iso27001'
import { iso27701 } from './iso27701'
import { iso42001 } from './iso42001'
import { soc2 } from './soc2'

function convert(f: ArchiveFramework): Framework {
  return {
    id: f.id,
    name: f.name,
    shortName: f.shortName,
    jurisdiction: 'GLOBAL',
    kind: 'standard',
    description: `${f.description} (Version: ${f.version}.)`,
    requirements: f.requirements.map((r) => ({ id: r.id, ref: r.ref, title: r.title, text: r.text, domain: r.domain })),
  }
}

export const standards: Framework[] = [iso27001, iso27701, iso42001, soc2].map(convert)
