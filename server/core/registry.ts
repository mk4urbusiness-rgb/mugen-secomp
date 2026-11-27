// Holds the loaded server modules so core code can reach them without import cycles.
import type { ServerModule } from './types'

let loaded: ServerModule[] = []

export function setModules(mods: ServerModule[]) {
  loaded = mods
}

export function getModules(): ServerModule[] {
  return loaded
}

export function getModule(id: string): ServerModule | undefined {
  return loaded.find((m) => m.id === id)
}
