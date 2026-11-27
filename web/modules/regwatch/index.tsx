// Web module: regwatch — the firm's law-update desk (/firm/regwatch) and each client's "Law updates" page.
import { Newspaper, Scale } from 'lucide-react'
import type { WebModule } from '../../shell/types'
import { LawDesk, LawItemPage } from './desk'
import { LawUpdatesPage } from './updates'

export const module: WebModule = {
  id: 'regwatch',
  nav: [{ label: 'Law updates', path: 'law-updates', group: 'phase5', icon: Newspaper, order: 60 }],
  routes: [{ path: 'law-updates', element: <LawUpdatesPage /> }],
  firmNav: [{ label: 'Law updates', path: 'regwatch', icon: Scale, order: 20 }],
  firmRoutes: [
    { path: 'regwatch', element: <LawDesk /> },
    { path: 'regwatch/:itemId', element: <LawItemPage /> },
  ],
}
