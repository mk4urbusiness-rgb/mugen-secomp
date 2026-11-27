// Web module: vendors — vendor list, vendor page and the vendor's questionnaire link page.
import { Truck } from 'lucide-react'
import type { WebModule } from '../../shell/types'
import { VendorQuestionnaireLink } from './VendorLink'
import { VendorList } from './VendorList'
import { VendorPage } from './VendorPage'

export const module: WebModule = {
  id: 'vendors',
  nav: [{ label: 'Vendors', path: 'vendors', group: 'phase2', icon: Truck, order: 40 }],
  routes: [
    { path: 'vendors', element: <VendorList /> },
    { path: 'vendors/:vendorId', element: <VendorPage /> },
  ],
  linkPages: { vendor: VendorQuestionnaireLink },
}
