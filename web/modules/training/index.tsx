// Web module: training — library, assignments, employee portal (policies, training player, concerns), champions & workshops.
import { FileCheck2, GraduationCap, ListChecks, MessageSquareWarning } from 'lucide-react'
import type { WebModule } from '../../shell/types'
import { AssignmentsPage } from './Assignments'
import { ChampionsPage } from './Champions'
import { ConcernPage, MyTasksPage, PoliciesPage, TrainingPage } from './Employee'
import { LibraryPage } from './Library'
import { ModulePage } from './ModulePage'
import { PortalPage } from './Portal'

export const module: WebModule = {
  id: 'training',
  nav: [{ label: 'Training & awareness', path: 'training', group: 'phase4', icon: GraduationCap, order: 60 }],
  routes: [
    { path: 'training', element: <LibraryPage /> },
    { path: 'training/assignments', element: <AssignmentsPage /> },
    { path: 'training/portal', element: <PortalPage /> },
    { path: 'training/champions', element: <ChampionsPage /> },
    { path: 'training/:id', element: <ModulePage /> },
  ],
  employeePages: [
    { path: 'tasks', label: 'My tasks', icon: ListChecks, element: <MyTasksPage />, description: 'Everything waiting for you, in one list' },
    { path: 'training', label: 'Training', icon: GraduationCap, element: <TrainingPage />, description: 'Short courses with a quiz and a certificate' },
    { path: 'policies', label: 'Policies', icon: FileCheck2, element: <PoliciesPage />, description: 'Read and accept the policies that apply to you' },
    { path: 'concern', label: 'Raise a concern', icon: MessageSquareWarning, element: <ConcernPage />, description: 'Tell the privacy team about a problem, anonymously if you like' },
  ],
}
