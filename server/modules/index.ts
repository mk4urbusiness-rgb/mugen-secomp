// Server module registry. Each module is loaded with its own dynamic import inside try/catch:
// a broken module logs an error and is skipped — it never takes the server down.
import type { ServerModule } from '../core/types'

export const MODULE_IDS = [
  'onboarding',
  'governance',
  'gap',
  'discovery',
  'ropa',
  'flows',
  'dpia',
  'vendors',
  'policies',
  'notices',
  'contracts',
  'rights',
  'incidents',
  'consent',
  'retention',
  'pbd',
  'training',
  'assurance',
  'regwatch',
  'firm',
] as const

export async function loadModules(): Promise<ServerModule[]> {
  const out: ServerModule[] = []
  for (const id of MODULE_IDS) {
    try {
      const m: any = await import(`./${id}.ts`)
      const mod: ServerModule | undefined = m.default || m.module
      if (!mod || typeof mod !== 'object' || !mod.id) {
        console.error(`[modules] ${id}: no default export from defineServerModule(...) — skipped`)
        continue
      }
      out.push(mod)
    } catch (e: any) {
      console.error(`[modules] ${id} failed to load — skipped:`, e?.message || e)
    }
  }
  return out
}
