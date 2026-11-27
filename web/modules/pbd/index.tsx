// Web module: pbd — privacy by design in everyday tools (feature screens, purchase requests, Jira/GitHub/CI).
import { Lightbulb } from 'lucide-react'
import type { WebModule } from '../../shell/types'
import { IntegrationsPage } from './Integrations'
import { NewScreeningPage } from './NewScreening'
import { ProcurementPage, PurchasePage } from './Procurement'
import { ScreeningPage } from './ScreeningPage'
import { ScreeningsPage } from './Screenings'

export const module: WebModule = {
  id: 'pbd',
  nav: [{ label: 'Privacy by design', path: 'pbd', group: 'phase4', icon: Lightbulb, order: 50 }],
  routes: [
    { path: 'pbd', element: <ScreeningsPage /> },
    { path: 'pbd/new', element: <NewScreeningPage /> },
    { path: 'pbd/procurement', element: <ProcurementPage /> },
    { path: 'pbd/procurement/:id', element: <PurchasePage /> },
    { path: 'pbd/integrations', element: <IntegrationsPage /> },
    { path: 'pbd/:id', element: <ScreeningPage /> },
  ],
}
