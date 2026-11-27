// bun run seed — wipe the database and recreate the demo data (same as POST /api/dev/reset).
import { loadCatalog } from '../core/catalog'
import { setModules } from '../core/registry'
import { DB_PATH } from '../core/store'
import { loadModules } from '../modules/index'
import { seedAll } from './index'

await loadCatalog()
setModules(await loadModules())
const r = await seedAll()
console.log(`Seeded ${DB_PATH} in ${r.ms} ms — ${r.total} records.`)
console.log(
  Object.entries(r.counts)
    .sort((a, b) => b[1] - a[1])
    .map(([t, n]) => `  ${t}: ${n}`)
    .join('\n'),
)
if (r.errors.length) {
  console.log(`\n${r.errors.length} module seed error(s):`)
  for (const e of r.errors) console.log(`  ${e.module} (${e.org}): ${e.error}`)
}
process.exit(0)
