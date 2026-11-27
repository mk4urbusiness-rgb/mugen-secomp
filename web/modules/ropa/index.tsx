// Web module: ropa — the register of processing activities, the activity page and the HOD / owner / signer link pages.
import { BookOpen } from 'lucide-react'
import type { WebModule } from '../../shell/types'
import { ActivityPage } from './Activity'
import { HodPage, ProcessOwnerPage, SignerPage } from './LinkPages'
import { Register } from './Register'

export const module: WebModule = {
  id: 'ropa',
  nav: [{ label: 'Register (ROPA)', path: 'ropa', group: 'phase2', icon: BookOpen, order: 20 }],
  routes: [
    { path: 'ropa', element: <Register /> },
    { path: 'ropa/:activityId', element: <ActivityPage /> },
  ],
  linkPages: { hod: HodPage, process_owner: ProcessOwnerPage, signer: SignerPage },
}
