// Web module: discovery — the system inventory, scan reports, AI clustering and the detector (Phase 2, track C).
import { Radar, Server } from 'lucide-react'
import type { WebModule } from '../../shell/types'
import { DiscoveryPage } from './Discovery'
import { InventoryPage } from './Inventory'
import { ScanPage } from './ScanPage'

export const module: WebModule = {
  id: 'discovery',
  nav: [
    { label: 'Inventory', path: 'inventory', group: 'phase2', icon: Server, order: 12 },
    { label: 'Discovery', path: 'discovery', group: 'phase2', icon: Radar, order: 14 },
  ],
  routes: [
    { path: 'inventory', element: <InventoryPage /> },
    { path: 'discovery', element: <DiscoveryPage /> },
    { path: 'discovery/:scanId', element: <ScanPage /> },
  ],
}
