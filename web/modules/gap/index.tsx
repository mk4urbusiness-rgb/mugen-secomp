// Web module: gap — the combined control checklist and gap assessment (Phase 2, track A).
import { ClipboardCheck } from 'lucide-react'
import type { WebModule } from '../../shell/types'
import { AssessmentPage, AssessmentsPage } from './pages'
import { ReportPage } from './Report'

export const module: WebModule = {
  id: 'gap',
  nav: [{ label: 'Gap assessment', path: 'gap', group: 'phase2', icon: ClipboardCheck, order: 5 }],
  routes: [
    { path: 'gap', element: <AssessmentsPage /> },
    { path: 'gap/:assessmentId', element: <AssessmentPage /> },
    { path: 'gap/:assessmentId/report', element: <ReportPage /> },
  ],
}
