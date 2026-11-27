// Web module: firm — the managed-services console: client overview (firm home), work queue across clients,
// time tracking with CSV export, and per-client service settings.
import { Clock, LayoutDashboard, ListChecks } from 'lucide-react'
import type { WebModule } from '../../shell/types'
import { FirmHome } from './home'
import { QueuePage } from './queue'
import { ClientSettingsPage } from './settings'
import { TimePage } from './time'

export const module: WebModule = {
  id: 'firm',
  firmNav: [
    { label: 'Overview', path: '', icon: LayoutDashboard, order: 0 },
    { label: 'Work queue', path: 'queue', icon: ListChecks, order: 10 },
    { label: 'Time', path: 'time', icon: Clock, order: 30 },
  ],
  firmRoutes: [
    { path: '', element: <FirmHome /> },
    { path: 'queue', element: <QueuePage /> },
    { path: 'time', element: <TimePage /> },
    { path: 'clients/:orgId', element: <ClientSettingsPage /> },
  ],
}
