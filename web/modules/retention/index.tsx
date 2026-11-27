// Web module: retention — retention rules, dry runs and deletion certificates, Rule 8 inactivity, security safeguards.
import { Archive } from 'lucide-react'
import type { WebModule } from '../../shell/types'
import { CertificatePage, CertificatesPage } from './Certificates'
import { InactivityPage } from './Inactivity'
import { RulePage } from './RulePage'
import { RulesPage } from './Rules'
import { SafeguardsPage } from './Safeguards'

export const module: WebModule = {
  id: 'retention',
  nav: [{ label: 'Retention & safeguards', path: 'retention', group: 'phase4', icon: Archive, order: 30 }],
  routes: [
    { path: 'retention', element: <RulesPage /> },
    { path: 'retention/rule/:ruleId', element: <RulePage /> },
    { path: 'retention/certificates', element: <CertificatesPage /> },
    { path: 'retention/certificates/:certId', element: <CertificatePage /> },
    { path: 'retention/inactivity', element: <InactivityPage /> },
    { path: 'retention/safeguards', element: <SafeguardsPage /> },
  ],
}
