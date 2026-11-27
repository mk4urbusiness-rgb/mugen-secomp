import { Building, FileText, Network, Wand } from 'lucide-react'
import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAction, useCatalog, useOrg, useOrgPath, useRecords } from '../../api'
import { Badge, Button, Callout, Card, LoadingBlock, Markdown, Page, Table, toast } from '../../ui'
import { countryName } from '../vendors/rules'
import { Split } from '../vendors/shared'
import { assembleIntraGroup, groupFlows } from './rules'
import { ContractStatus } from './shared'

export function IntraGroup() {
  const { org } = useOrg()
  const catalog = useCatalog()
  const nav = useNavigate()
  const p = useOrgPath()
  const { items: entities, loading } = useRecords('entity')
  const { items: flows } = useRecords('flow')
  const { items: activities } = useRecords('activity')
  const { items: vendors } = useRecords('vendor')
  const { items: contacts } = useRecords('contact')
  const { items: contracts } = useRecords('contracts.contract', { kind: 'intra_group' })
  const generate = useAction('contracts', 'intraGroupGenerate')
  const g = useMemo(() => (org ? assembleIntraGroup({ catalog, org, entities, flows, activities, vendors, contacts }) : null), [org, catalog, entities, flows, activities, vendors, contacts])
  const gf = groupFlows(flows)
  const enough = entities.length >= 2
  if (loading && !entities.length) return <LoadingBlock />
  return (
    <Page
      title="Intra-group agreement"
      subtitle="One agreement between the group companies, covering the personal data they share — generated from the entity list and the flows between them."
      back={{ to: p('contracts'), label: 'Contracts' }}
      actions={
        <Button
          variant="primary"
          icon={Wand}
          disabled={!enough}
          onClick={async () => {
            const c = await generate({})
            toast('Intra-group agreement drafted — send it for signature when ready', 'success')
            nav(p(`contracts/${c.id}`))
          }}
        >
          Generate agreement
        </Button>
      }
    >
      <Split narrowFirst>
        <div className="stack">
          <Card title="Group companies" icon={Building} padded={false}>
            <Table
              rows={entities}
              empty="No entities recorded."
              columns={[
                {
                  key: 'name',
                  label: 'Company',
                  render: (e: any) => (
                    <div>
                      <div className="small strong">{e.data.name}</div>
                      <div className="muted tiny">
                        {e.data.city ? `${e.data.city}, ` : ''}
                        {countryName(catalog, e.data.country)}
                      </div>
                    </div>
                  ),
                },
                { key: 'kind', label: 'Type', width: 120, render: (e: any) => <Badge size="sm">{String(e.data.kind || 'company').replace(/_/g, ' ')}</Badge> },
              ]}
            />
          </Card>
          {!enough && (
            <Callout tone="info" title="Only one legal entity">
              {org?.data?.name} is a single company, so there is no group to sign an agreement with. Transfers inside the company that leave the EU are covered by SCCs instead — use the SCC assembler. Kaveri Lifeline Hospitals (two entities) has a signed example.
              <div className="mt-8">
                <Button size="sm" onClick={() => nav(p('contracts/scc'))}>
                  Open the SCC assembler
                </Button>
              </div>
            </Callout>
          )}
          <Card title="Transfers inside the group" icon={Network} subtitle="Flows where a group company sends or receives data from its own systems or another group company.">
            {gf.length === 0 && <div className="muted small">None recorded.</div>}
            <div className="stack-sm">
              {(g?.transfers || []).map((t, i) => (
                <div key={i} className="vx-doc">
                  <div className="small strong">
                    {t.from} → {t.to}
                  </div>
                  <div className="muted tiny">
                    {t.fromCountry} → {t.toCountry} · {t.activity}
                  </div>
                  <div className="mt-8">
                    <Badge size="sm" tone={t.module ? 'info' : 'neutral'}>
                      {t.mechanism}
                      {t.module ? ` · Module ${t.module}` : ''}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          </Card>
          {contracts.length > 0 && (
            <Card title="Agreements on file">
              <div className="stack-sm">
                {contracts.map((c) => (
                  <div key={c.id} className="row row-between clickable" onClick={() => nav(p(`contracts/${c.id}`))}>
                    <span className="small">{c.data.title}</span>
                    <ContractStatus status={c.data.status} size="sm" />
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
        <Card title="Preview" icon={FileText} subtitle={enough ? 'Built from the register. Nothing is saved until you press Generate agreement.' : 'Shown for reference — generation needs at least two group companies.'}>
          <div className="vx-scroll">{g && <Markdown text={g.bodyMd} />}</div>
        </Card>
      </Split>
    </Page>
  )
}
