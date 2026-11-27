// Web module: consent — purposes, cookie scan, banner designer, ledger, webhooks, DPDP Consent Manager, demo website.
import { Cookie } from 'lucide-react'
import type { WebModule } from '../../shell/types'
import { BannerPage } from './Banner'
import { ConsentManagerPage } from './ConsentManager'
import { CookiesPage } from './Cookies'
import { ConsentDemoSite } from './DemoSite'
import { LedgerPage } from './Ledger'
import { PurposesPage } from './Purposes'
import { WebhooksPage } from './Webhooks'

export const module: WebModule = {
  id: 'consent',
  nav: [{ label: 'Consent & cookies', path: 'consent', group: 'phase4', icon: Cookie, order: 20 }],
  routes: [
    { path: 'consent', element: <PurposesPage /> },
    { path: 'consent/cookies', element: <CookiesPage /> },
    { path: 'consent/banner', element: <BannerPage /> },
    { path: 'consent/ledger', element: <LedgerPage /> },
    { path: 'consent/webhooks', element: <WebhooksPage /> },
    { path: 'consent/manager', element: <ConsentManagerPage /> },
  ],
  publicPages: { 'consent-demo': ConsentDemoSite },
  publicLinks: [{ page: 'consent-demo', label: 'Our website and cookie choices (demo)', description: 'A sample page with the live cookie banner. Your choice is recorded with a receipt.' }],
}
