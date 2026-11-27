// Light frame for people without an account: link holders, the public privacy centre, the employee portal.
import { Lock } from 'lucide-react'
import type { ReactNode } from 'react'
import { DemoBadge, OrgMark } from './chrome'

export function ExternalShell({ orgName, brand, subtitle, right, children, narrow, badge, mark }: { orgName?: string; brand?: string; subtitle?: ReactNode; right?: ReactNode; children?: ReactNode; narrow?: boolean; badge?: ReactNode; mark?: ReactNode }) {
  return (
    <div className="ext">
      <header className="ext-head">
        <div className="ext-head-inner">
          <div className="ext-org">
            {mark ?? (orgName ? <OrgMark name={orgName} brand={brand} size={32} /> : null)}
            <div style={{ minWidth: 0 }}>
              <div className="ext-org-name">{orgName || 'Secomp'}</div>
              {subtitle && <div className="ext-org-sub">{subtitle}</div>}
            </div>
          </div>
          <div className="grow" />
          {badge}
          <DemoBadge />
          {right}
        </div>
      </header>
      <main className={`ext-main`}>
        <div className={narrow ? 'ext-narrow' : undefined}>{children}</div>
      </main>
      <footer className="ext-foot">
        <Lock size={11} style={{ verticalAlign: '-1px' }} /> Private and secure · powered by Secomp (demo — no real data, emails go to the{' '}
        <a href="/outbox">demo mailbox</a>)
      </footer>
    </div>
  )
}
