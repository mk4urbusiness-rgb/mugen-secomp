import { ArrowRight, CircleCheck, FileText, Layers, Wand } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAction, useCatalog, useOrg, useOrgPath, useRecords } from '../../api'
import { Badge, Button, Callout, Card, EmptyState, Field, FormRow, LoadingBlock, Markdown, Page, Select, Table, Tabs, toast } from '../../ui'
import { countryName } from '../vendors/rules'
import { Split } from '../vendors/shared'
import { assembleScc, flowCoverage, MODULE_CODE } from './rules'
import type { Role } from './rules'
import { ContractStatus } from './shared'

function section(md: string, heading: string): string {
  const parts = md.split(/\n(?=## )/)
  const hit = parts.find((p) => p.startsWith(`## ${heading}`))
  return hit || ''
}

export function SccAssembler() {
  const [sp] = useSearchParams()
  const { org } = useOrg()
  const catalog = useCatalog()
  const nav = useNavigate()
  const p = useOrgPath()
  const { items: flows, loading } = useRecords('flow')
  const { items: activities } = useRecords('activity')
  const { items: vendors } = useRecords('vendor')
  const { items: entities } = useRecords('entity')
  const { items: systems } = useRecords('system')
  const { items: contacts } = useRecords('contact')
  const { items: subs } = useRecords('vendors.subprocessor')
  const { items: assessments } = useRecords('vendors.assessment')
  const { items: contracts } = useRecords('contracts.contract')
  const generate = useAction('contracts', 'sccGenerate')
  const [sel, setSel] = useState<string | null>(sp.get('flow'))
  const [roles, setRoles] = useState<{ exporter?: Role; importer?: Role }>({})
  const [kind, setKind] = useState<string>('')
  const [view, setView] = useState('a1')

  const rows = useMemo(() => {
    const cross = flows.filter((f) => f.data.sourceCountry && f.data.destCountry && f.data.sourceCountry !== f.data.destCountry)
    const order = (x: any) => (x.cov.needs && !x.cov.coveredBy ? 0 : x.cov.needs ? 1 : 2)
    return cross.map((f) => ({ f, cov: flowCoverage(f, contracts, catalog) })).sort((a, b) => order(a) - order(b))
  }, [flows, contracts, catalog])
  const selected = rows.find((r) => r.f.id === sel) || rows.find((r) => r.cov.needs && !r.cov.coveredBy) || rows[0]
  const activity = selected ? activities.find((a) => a.id === selected.f.data.activityId) || null : null
  const assembled = useMemo(() => {
    if (!selected || !org) return null
    return assembleScc({
      catalog,
      org,
      flow: selected.f,
      activity,
      vendors,
      entities,
      systems,
      contacts,
      subprocessors: subs,
      assessments,
      exporterRole: roles.exporter || null,
      importerRole: roles.importer || null,
      kind: (kind || null) as any,
    })
  }, [selected, org, catalog, activity, vendors, entities, systems, contacts, subs, assessments, roles, kind])

  function pickFlow(id: string) {
    setSel(id)
    setRoles({})
    setKind('')
  }

  if (loading && !flows.length) return <LoadingBlock />

  return (
    <Page
      title="SCC assembler"
      subtitle="Pick a transfer. The rules choose the SCC module from the roles, and the annexes are filled in from the register."
      back={{ to: p('contracts'), label: 'Contracts' }}
      actions={
        assembled && (
          <Button
            variant="primary"
            icon={Wand}
            onClick={async () => {
              const c = await generate({ flowId: selected!.f.id, exporterRole: assembled.roles.exporter, importerRole: assembled.roles.importer, kind: assembled.kind })
              toast(`${assembled.title} created as a draft — send it for signature when ready`, 'success')
              nav(p(`contracts/${c.id}`))
            }}
          >
            Generate document
          </Button>
        )
      }
    >
      {!rows.length ? (
        <Card>
          <EmptyState icon={Layers} title="No cross-border transfers on record" text="Add flows in the data-flow map; transfers that leave a country show up here." />
        </Card>
      ) : (
        <Split narrowFirst>
          <Card title="1. Pick a transfer" subtitle="Transfers that leave a country.">
            {rows.map(({ f, cov }) => (
              <button key={f.id} type="button" className={`vx-flow${selected?.f.id === f.id ? ' is-active' : ''}`} onClick={() => pickFlow(f.id)}>
                <div className="small strong">
                  {f.data.sourceLabel} <ArrowRight size={12} /> {f.data.destLabel}
                </div>
                <div className="muted tiny">
                  {countryName(catalog, f.data.sourceCountry)} → {countryName(catalog, f.data.destCountry)}
                  {activities.find((a) => a.id === f.data.activityId) ? ` · ${activities.find((a) => a.id === f.data.activityId)!.data.ref}` : ''}
                </div>
                <div className="mt-8">
                  {cov.coveredBy ? (
                    <Badge tone="success" size="sm">
                      Covered — signed
                    </Badge>
                  ) : cov.pending ? (
                    <Badge tone="info" size="sm">
                      Draft in progress
                    </Badge>
                  ) : cov.needs ? (
                    <Badge tone="danger" size="sm">
                      Needs {cov.kind === 'idta' ? 'IDTA / UK Addendum' : 'SCCs'}
                    </Badge>
                  ) : (
                    <Badge size="sm">No clauses needed</Badge>
                  )}
                </div>
              </button>
            ))}
          </Card>

          {selected && assembled && (
            <div className="stack">
              <Card title="2. Roles and module" icon={Layers} subtitle={assembled.need.reason}>
                <div className="stack">
                  {!assembled.need.needs && <Callout tone="info">This transfer does not need SCCs. You can still generate clauses if a partner asks for them.</Callout>}
                  {selected.cov.coveredBy && (
                    <Callout tone="success" icon={CircleCheck} action={<Button size="sm" onClick={() => nav(p(`contracts/${selected.cov.coveredBy!.id}`))}>Open</Button>}>
                      Already covered by “{selected.cov.coveredBy.data.title}”, signed {selected.cov.coveredBy.data.signedAt ? new Date(selected.cov.coveredBy.data.signedAt).toLocaleDateString('en-GB') : ''}. Generating again makes a new draft version.
                    </Callout>
                  )}
                  {selected.cov.pending && (
                    <Callout tone="info" action={<Button size="sm" onClick={() => nav(p(`contracts/${selected.cov.pending!.id}`))}>Open draft</Button>}>
                      A draft is already in progress: “{selected.cov.pending.data.title}” (<ContractStatus status={selected.cov.pending.data.status} size="sm" />).
                    </Callout>
                  )}
                  <FormRow cols={2}>
                    <Field label={`Exporter: ${assembled.exporter.name}`} hint={assembled.roles.exporter === assembled.roles.defaultExporter ? assembled.roles.exporterWhy : 'Changed by you.'}>
                      <Select value={assembled.roles.exporter} onChange={(v) => setRoles({ ...roles, exporter: v as Role })} options={[{ value: 'controller', label: 'Controller' }, { value: 'processor', label: 'Processor' }]} allowEmpty={false} />
                    </Field>
                    <Field label={`Importer: ${assembled.importer.name}`} hint={assembled.roles.importer === assembled.roles.defaultImporter ? assembled.roles.importerWhy : 'Changed by you.'}>
                      <Select value={assembled.roles.importer} onChange={(v) => setRoles({ ...roles, importer: v as Role })} options={[{ value: 'controller', label: 'Controller' }, { value: 'processor', label: 'Processor' }]} allowEmpty={false} />
                    </Field>
                  </FormRow>
                  {assembled.need.kind === 'idta' && (
                    <Field label="UK instrument">
                      <Select value={kind || assembled.kind} onChange={setKind} options={[{ value: 'idta', label: 'IDTA (stand-alone UK agreement)' }, { value: 'uk_addendum', label: 'UK Addendum to the EU SCCs' }]} allowEmpty={false} />
                    </Field>
                  )}
                  <Table
                    dense
                    rows={catalog.sccModules || []}
                    rowKey={(m: any) => m.module}
                    rowClassName={(m: any) => (m.module === assembled.module ? 'vx-row-sel' : undefined)}
                    columns={[
                      { key: 'module', label: 'Module', width: 80, render: (m: any) => <span className="strong">{m.module}</span> },
                      { key: 'code', label: '', width: 60, render: (m: any) => <Badge size="sm">{MODULE_CODE[m.module]}</Badge> },
                      { key: 'title', label: 'Use when', render: (m: any) => <span className="small">{m.title.replace(/^Module \d+ — /, '')}</span> },
                      { key: 'pick', label: '', width: 110, render: (m: any) => (m.module === assembled.module ? <Badge tone="success" size="sm">Chosen</Badge> : null) },
                    ]}
                  />
                </div>
              </Card>

              <Card title={`3. ${assembled.title}`} icon={FileText} subtitle="Preview — built from the register. Nothing is saved until you press Generate document.">
                <Tabs
                  variant="pills"
                  value={view}
                  onChange={setView}
                  tabs={[
                    { key: 'a1', label: 'Annex I · parties' },
                    { key: 'a2', label: 'Annex II · security' },
                    { key: 'a3', label: 'Annex III' },
                    { key: 'all', label: 'Whole text' },
                  ]}
                />
                <div className="vx-scroll mt-16">
                  <Markdown
                    text={
                      view === 'a1'
                        ? section(assembled.bodyMd, 'Annex I ')
                        : view === 'a2'
                          ? section(assembled.bodyMd, 'Annex II ')
                          : view === 'a3'
                            ? section(assembled.bodyMd, 'Annex III ')
                            : assembled.bodyMd
                    }
                  />
                </div>
              </Card>
            </div>
          )}
        </Split>
      )}
    </Page>
  )
}
