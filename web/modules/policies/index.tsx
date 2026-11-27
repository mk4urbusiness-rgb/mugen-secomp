// Web module: policies — policy library, policy editor, retention schedule, lawful basis and LIA.
import { BookOpenCheck } from 'lucide-react'
import type { WebModule } from '../../shell/types'
import { LawfulBasis } from './LawfulBasis'
import { Library } from './Library'
import { Lia } from './Lia'
import { PolicyPage } from './PolicyPage'
import { Retention } from './Retention'

export const module: WebModule = {
  id: 'policies',
  nav: [{ label: 'Policies & standards', path: 'policies', group: 'phase3', icon: BookOpenCheck, order: 10 }],
  routes: [
    { path: 'policies', element: <Library /> },
    { path: 'policies/retention', element: <Retention /> },
    { path: 'policies/lawful-basis', element: <LawfulBasis /> },
    { path: 'policies/lia', element: <Lia /> },
    { path: 'policies/:id', element: <PolicyPage /> },
  ],
}
