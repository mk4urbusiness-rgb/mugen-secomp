// Web module: assurance (phase 5) — checks, board report, audits and findings, regulator pack, certification.
import { Award, ClipboardCheck, Package, Presentation, ShieldCheck } from 'lucide-react'
import type { WebModule } from '../../shell/types'
import { AuditPage, AuditsPage } from './audits'
import { BoardPage } from './board'
import { ChecksPage } from './checks'
import { PackPage } from './pack'
import { SoaPage } from './soa'

export const module: WebModule = {
  id: 'assurance',
  nav: [
    { label: 'Checks', path: 'assurance', group: 'phase5', icon: ShieldCheck, order: 10 },
    { label: 'Board report', path: 'assurance/board', group: 'phase5', icon: Presentation, order: 20 },
    { label: 'Audits', path: 'assurance/audits', group: 'phase5', icon: ClipboardCheck, order: 30 },
    { label: 'Regulator pack', path: 'assurance/pack', group: 'phase5', icon: Package, order: 40 },
    { label: 'Certification', path: 'assurance/soa', group: 'phase5', icon: Award, order: 50 },
  ],
  routes: [
    { path: 'assurance', element: <ChecksPage /> },
    { path: 'assurance/board', element: <BoardPage /> },
    { path: 'assurance/audits', element: <AuditsPage /> },
    { path: 'assurance/audits/:auditId', element: <AuditPage /> },
    { path: 'assurance/findings', element: <AuditsPage initialTab="findings" /> },
    { path: 'assurance/findings/:findingId', element: <AuditsPage initialTab="findings" /> },
    { path: 'assurance/pack', element: <PackPage /> },
    { path: 'assurance/soa', element: <SoaPage /> },
  ],
}
