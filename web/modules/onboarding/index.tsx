// Web module: onboarding — the org home, the setup wizard and the applicability page (Phase 1 · Scope).
import { LayoutDashboard, Rocket, Scale } from 'lucide-react'
import type { WebModule } from '../../shell/types'
import { ApplicabilityPage } from './Applicability'
import { HomePage } from './Home'
import { SetupPage } from './Setup'

export const module: WebModule = {
  id: 'onboarding',
  nav: [
    { label: 'Home', path: '', group: 'home', icon: LayoutDashboard, order: 0 },
    { label: 'Setup', path: 'setup', group: 'phase1', icon: Rocket, order: 5 },
    { label: 'Which laws apply', path: 'applicability', group: 'phase1', icon: Scale, order: 10 },
  ],
  routes: [
    { path: '', element: <HomePage /> },
    { path: 'setup', element: <SetupPage /> },
    { path: 'applicability', element: <ApplicabilityPage /> },
  ],
}
