// Web module: incidents — breach register and clock board, intake, regulator register, tabletop exercises, protocol.
import { Siren } from 'lucide-react'
import type { WebModule } from '../../shell/types'
import { IncidentPage } from './IncidentPage'
import { IncidentsPage, NewIncidentPage } from './IncidentsPage'
import { ProtocolPage, RegulatorsPage, TabletopPage } from './OtherPages'

export const module: WebModule = {
  id: 'incidents',
  nav: [{ label: 'Incidents and breaches', path: 'incidents', group: 'phase4', icon: Siren, order: 30 }],
  routes: [
    { path: 'incidents', element: <IncidentsPage /> },
    { path: 'incidents/new', element: <NewIncidentPage /> },
    { path: 'incidents/regulators', element: <RegulatorsPage /> },
    { path: 'incidents/tabletop', element: <TabletopPage /> },
    { path: 'incidents/protocol', element: <ProtocolPage /> },
    { path: 'incidents/:id', element: <IncidentPage /> },
  ],
}
