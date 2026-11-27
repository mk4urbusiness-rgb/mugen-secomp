// Web module: contracts — register, contract page, SCC assembler, intra-group agreement and the signer link page.
import { Layers, Signature } from 'lucide-react'
import type { WebModule } from '../../shell/types'
import { ContractPage } from './ContractPage'
import { ContractRegister } from './ContractRegister'
import { IntraGroup } from './IntraGroup'
import { SccAssembler } from './SccAssembler'
import { SignerLink } from './SignerLink'

export const module: WebModule = {
  id: 'contracts',
  nav: [
    { label: 'Contracts', path: 'contracts', group: 'phase3', icon: Signature, order: 30 },
    { label: 'SCC assembler', path: 'contracts/scc', group: 'phase3', icon: Layers, order: 31 },
  ],
  routes: [
    { path: 'contracts', element: <ContractRegister /> },
    { path: 'contracts/scc', element: <SccAssembler /> },
    { path: 'contracts/intragroup', element: <IntraGroup /> },
    { path: 'contracts/:id', element: <ContractPage /> },
  ],
  linkPages: { contract_signer: SignerLink },
}
