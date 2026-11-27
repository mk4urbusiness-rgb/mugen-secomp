// Web module registry: the 20 modules, imported statically (docs/DEMO.md §4.1).
// Each folder exports `module: WebModule` from its index.tsx.
import type { WebModule } from '../shell/types'
import { module as onboarding } from './onboarding'
import { module as governance } from './governance'
import { module as gap } from './gap'
import { module as discovery } from './discovery'
import { module as ropa } from './ropa'
import { module as flows } from './flows'
import { module as dpia } from './dpia'
import { module as vendors } from './vendors'
import { module as policies } from './policies'
import { module as notices } from './notices'
import { module as contracts } from './contracts'
import { module as rights } from './rights'
import { module as incidents } from './incidents'
import { module as consent } from './consent'
import { module as retention } from './retention'
import { module as pbd } from './pbd'
import { module as training } from './training'
import { module as assurance } from './assurance'
import { module as regwatch } from './regwatch'
import { module as firm } from './firm'

export const modules: WebModule[] = [
  onboarding,
  governance,
  gap,
  discovery,
  ropa,
  flows,
  dpia,
  vendors,
  policies,
  notices,
  contracts,
  rights,
  incidents,
  consent,
  retention,
  pbd,
  training,
  assurance,
  regwatch,
  firm,
].filter((m): m is WebModule => !!m && typeof m === 'object' && typeof m.id === 'string')
