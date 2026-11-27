// Web module: governance — appointments, RACI, steering committee, risk method + register, roadmap (Phase 1 · Scope).
import { Grid3x3, Map as MapIcon, ShieldAlert, UserCheck, Users } from 'lucide-react'
import { Navigate } from 'react-router-dom'
import type { WebModule } from '../../shell/types'
import { AppointmentsPage } from './Appointments'
import { CommitteePage, MeetingPage } from './Committee'
import { RaciPage } from './Raci'
import { RisksPage } from './Risks'
import { RoadmapPage } from './Roadmap'

export const module: WebModule = {
  id: 'governance',
  nav: [
    { label: 'Appointments', path: 'governance/appointments', group: 'phase1', icon: UserCheck, order: 20 },
    { label: 'RACI chart', path: 'governance/raci', group: 'phase1', icon: Grid3x3, order: 30 },
    { label: 'Steering committee', path: 'governance/committee', group: 'phase1', icon: Users, order: 40 },
    { label: 'Risk register', path: 'governance/risks', group: 'phase1', icon: ShieldAlert, order: 50 },
    { label: 'Roadmap', path: 'governance/roadmap', group: 'phase1', icon: MapIcon, order: 60 },
  ],
  routes: [
    { path: 'governance', element: <Navigate to="appointments" replace /> },
    { path: 'governance/appointments', element: <AppointmentsPage /> },
    { path: 'governance/raci', element: <RaciPage /> },
    { path: 'governance/committee', element: <CommitteePage /> },
    { path: 'governance/committee/:meetingId', element: <MeetingPage /> },
    { path: 'governance/risks', element: <RisksPage /> },
    { path: 'governance/roadmap', element: <RoadmapPage /> },
  ],
}
