// Inventory: every system that holds personal data, with where it came from (manual, discovery, import,
// AI-proposed), its owner, country and hosting. Add/edit in a drawer, CSV paste import with a report,
// and AI proposals from a software list.
import { AlertTriangle, CheckCircle2, FileUp, Globe2, Plus, Radar, Server, Sparkles, Trash2, Wand2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { records, useAction, useCatalog, useOrg, useOrgPath, useRecords } from '../../api'
import { AiCard, Badge, Button, Callout, Card, Checkbox, ConfirmButton, Drawer, Field, FormRow, Grid, Modal, MultiSelect, Page, PersonName, PersonSelect, SearchInput, Select, Stat, Table, Tag, TextArea, TextInput, toast, Toolbar } from '../../ui'
import { fmtDate, hostingLabel, HOSTING_OPTIONS, KIND_OPTIONS, kindLabel, SOURCE_LABELS, SourceBadge } from './shared'

const EMPTY = { name: '', kind: 'saas', provider: '', country: '', region: '', ownerPersonId: '', hosting: 'saas', description: '', dataCategories: [] as string[] }

const EXAMPLE_CSV = `name,kind,provider,country,owner,hosting,description
Razorpay dashboard,saas,Razorpay,IN,tanvi.kulkarni@nirvaya.demo,saas,Payment links for paid clinic webinars
Typeform,saas,Typeform,Spain,sahil.mehra@nirvaya.demo,saas,User research surveys
Google Workspace,saas,Google,US,vivek.joshi@nirvaya.demo,saas,Email and Drive
Canva,saas,Canva,Australia,divya.menon@nirvaya.demo,saas,Design tool for marketing
,saas,Unknown tool,US,,saas,
"Miro boards,saas,Miro,NL,divya.menon@nirvaya.demo,saas,Workshop boards`

export function InventoryPage() {
  const { items: systems, loading } = useRecords<any>('system')
  const { items: activities } = useRecords<any>('activity')
  const { items: imports } = useRecords<any>('discovery.import')
  const catalog = useCatalog()
  const { org } = useOrg()
  const p = useOrgPath()
  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState('')
  const [source, setSource] = useState('')
  const filter = params.get('filter') || ''
  const [editing, setEditing] = useState<any | null>(null)
  const [importing, setImporting] = useState(false)
  const [suggesting, setSuggesting] = useState(false)
  const countryName = (c: string) => catalog.countries.find((x: any) => x.code === c)?.name || c
  const usedBy = (id: string) => activities.filter((a) => (a.data.systemIds || []).includes(id))
  const home = org?.data?.country || 'IN'

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase()
    return systems
      .filter((s) => !source || (s.data.source || 'manual') === source)
      .filter((s) => (filter === 'no_owner' ? !s.data.ownerPersonId : filter === 'no_country' ? !s.data.country : filter === 'ai_proposed' ? s.data.source === 'ai_proposed' && !s.data.confirmed : true))
      .filter((s) => !term || `${s.data.name} ${s.data.provider} ${s.data.description}`.toLowerCase().includes(term))
      .sort((a, b) => String(a.data.name).localeCompare(String(b.data.name)))
  }, [systems, q, source, filter])

  const setFilter = (f: string) => {
    const next = new URLSearchParams(params)
    if (f) next.set('filter', f)
    else next.delete('filter')
    setParams(next, { replace: true })
  }
  const noOwner = systems.filter((s) => !s.data.ownerPersonId).length
  const abroad = systems.filter((s) => s.data.country && s.data.country !== home).length
  const fromDiscovery = systems.filter((s) => s.data.source === 'discovery').length
  const toConfirm = systems.filter((s) => s.data.source === 'ai_proposed' && !s.data.confirmed).length

  return (
    <Page
      title="Inventory"
      subtitle="Every system, tool and file store that holds personal data — who owns it, where it is hosted and how we found it. The register of processing and the transfer map build on this list."
      actions={
        <>
          <Button icon={Wand2} onClick={() => setSuggesting(true)}>
            Suggest from a software list
          </Button>
          <Button icon={FileUp} onClick={() => setImporting(true)}>
            Import CSV
          </Button>
          <Button variant="primary" icon={Plus} onClick={() => setEditing({ id: null, data: { ...EMPTY, country: home } })}>
            Add system
          </Button>
        </>
      }
    >
      <div className="stack-lg">
        <Grid cols={4}>
          <Stat label="Systems" value={systems.length} icon={Server} hint={`${fromDiscovery} found by discovery`} />
          <Stat label="Without an owner" value={noOwner} tone={noOwner ? 'warning' : 'success'} onClick={() => setFilter(filter === 'no_owner' ? '' : 'no_owner')} hint={noOwner ? 'click to show them' : 'all owned'} />
          <Stat label="Hosted outside the home country" value={abroad} icon={Globe2} hint={`home country: ${countryName(home)}`} />
          <Stat label="AI proposals to confirm" value={toConfirm} tone={toConfirm ? 'ai' : undefined} onClick={() => setFilter(filter === 'ai_proposed' ? '' : 'ai_proposed')} hint="from the software list" />
        </Grid>
        {filter && (
          <Callout tone="info" action={<Button size="sm" variant="ghost" onClick={() => setFilter('')}>Show all</Button>}>
            Showing {filter === 'no_owner' ? 'systems without an owner' : filter === 'no_country' ? 'systems without a hosting country' : 'AI-proposed systems waiting for confirmation'}.
          </Callout>
        )}
        <Toolbar right={<span className="small muted">{rows.length} of {systems.length}</span>}>
          <SearchInput value={q} onChange={setQ} placeholder="Search systems, providers…" />
          <Select value={source} onChange={setSource} options={[{ value: '', label: 'All sources' }, ...Object.entries(SOURCE_LABELS).map(([k, v]) => ({ value: k, label: v.label }))]} allowEmpty={false} style={{ width: 170 }} />
        </Toolbar>
        <Table
          loading={loading}
          rows={rows}
          onRowClick={(r) => setEditing(r)}
          empty="No systems match."
          columns={[
            {
              key: 'name',
              label: 'System',
              render: (s: any) => (
                <div>
                  <div className="row" style={{ gap: 6 }}>
                    <span className="small strong">{s.data.name}</span>
                    {s.data.source === 'ai_proposed' && !s.data.confirmed && (
                      <Badge tone="ai" size="sm">
                        to confirm
                      </Badge>
                    )}
                  </div>
                  <div className="tiny muted truncate" style={{ maxWidth: 380 }}>
                    {s.data.provider ? `${s.data.provider} · ` : ''}
                    {s.data.description}
                  </div>
                </div>
              ),
              sort: (s: any) => s.data.name,
            },
            { key: 'source', label: 'Source', width: 110, render: (s: any) => <SourceBadge source={s.data.source} />, sort: (s: any) => s.data.source || 'manual' },
            { key: 'kind', label: 'Kind', width: 120, render: (s: any) => <span className="small">{kindLabel(s.data.kind)}</span> },
            { key: 'owner', label: 'Owner', width: 180, render: (s: any) => (s.data.ownerPersonId ? <PersonName id={s.data.ownerPersonId} /> : <Badge tone="warning" size="sm" icon={AlertTriangle}>No owner</Badge>), sort: (s: any) => (s.data.ownerPersonId ? 1 : 0) },
            {
              key: 'country',
              label: 'Country',
              width: 150,
              render: (s: any) =>
                s.data.country ? (
                  <div className="small" title={s.data.region || ''}>
                    <div className="nowrap">{countryName(s.data.country)}</div>
                    {s.data.country !== home && <div className="tiny muted">outside {countryName(home)}</div>}
                  </div>
                ) : (
                  <Badge tone="warning" size="sm">
                    Unknown
                  </Badge>
                ),
              sort: (s: any) => s.data.country || '',
            },
            { key: 'hosting', label: 'Hosting', width: 110, render: (s: any) => <span className="small">{hostingLabel(s.data.hosting)}</span> },
            { key: 'used', label: 'Used by', width: 90, align: 'center', render: (s: any) => <span className="small">{usedBy(s.id).length || '—'}</span>, sort: (s: any) => usedBy(s.id).length },
          ]}
        />
        {imports.length > 0 && (
          <Card title="Import history" subtitle="CSV imports into this inventory">
            <Table
              dense
              rows={imports}
              columns={[
                { key: 'at', label: 'When', width: 130, render: (r: any) => <span className="small">{fmtDate(r.data.at)}</span> },
                { key: 'by', label: 'By', width: 150 },
                { key: 'added', label: 'Added', render: (r: any) => <span className="small">{(r.data.added || []).length} — {(r.data.added || []).map((a: any) => a.name).join(', ') || 'none'}</span> },
                { key: 'dup', label: 'Duplicates', width: 110, render: (r: any) => <span className="small">{(r.data.duplicates || []).length}</span> },
                { key: 'bad', label: 'Unreadable', width: 110, render: (r: any) => <span className="small">{(r.data.unreadable || []).length}</span> },
              ]}
            />
          </Card>
        )}
      </div>
      <SystemDrawer rec={editing} onClose={() => setEditing(null)} activities={editing?.id ? usedBy(editing.id) : []} />
      <ImportModal open={importing} onClose={() => setImporting(false)} />
      <SuggestModal open={suggesting} onClose={() => setSuggesting(false)} />
    </Page>
  )
}

function SystemDrawer({ rec, onClose, activities }: { rec: any | null; onClose: () => void; activities: any[] }) {
  const catalog = useCatalog()
  const p = useOrgPath()
  const [d, setD] = useState<any>(EMPTY)
  const confirm = useAction('discovery', 'confirmSystem')
  useEffect(() => {
    if (rec) setD({ ...EMPTY, ...rec.data, ownerPersonId: rec.data.ownerPersonId || '', dataCategories: rec.data.dataCategories || [] })
  }, [rec])
  if (!rec) return null
  const isNew = !rec.id
  const set = (k: string) => (v: any) => setD((x: any) => ({ ...x, [k]: v }))
  const save = async () => {
    if (!String(d.name || '').trim()) {
      toast('Give the system a name', 'warning')
      return
    }
    const data = { ...d, ownerPersonId: d.ownerPersonId || null }
    if (isNew) {
      await records.create('system', { ...data, source: 'manual' })
      toast(`Added ${d.name} to the inventory`)
    } else {
      await records.update('system', rec.id, data)
      toast('Saved')
    }
    onClose()
  }
  return (
    <Drawer
      open={!!rec}
      onClose={onClose}
      width={600}
      title={isNew ? 'Add a system' : d.name || 'System'}
      subtitle={isNew ? 'Anything that stores or processes personal data: an app, a database, a SaaS tool, a shared folder or a paper file.' : <span className="row" style={{ gap: 6 }}><SourceBadge source={rec.data.source} /><span>added {fmtDate(rec.createdAt)}</span></span>}
      footer={
        <div className="row" style={{ width: '100%' }}>
          {!isNew && (
            <ConfirmButton variant="ghost" icon={Trash2} confirm={`Remove ${rec.data.name} from the inventory?${activities.length ? ` It is used by ${activities.length} register record(s).` : ''}`} confirmLabel="Remove" onConfirm={async () => { await records.remove('system', rec.id); toast('System removed', 'info'); onClose() }}>
              Remove
            </ConfirmButton>
          )}
          <div className="grow" />
          {!isNew && rec.data.source === 'ai_proposed' && !rec.data.confirmed && (
            <Button variant="ai" icon={CheckCircle2} onClick={async () => { await records.update('system', rec.id, { ...d, ownerPersonId: d.ownerPersonId || null }); await confirm({ id: rec.id }); toast('Confirmed — it is now part of the inventory'); onClose() }}>
              Confirm it exists
            </Button>
          )}
          <Button variant="primary" onClick={save}>
            {isNew ? 'Add system' : 'Save'}
          </Button>
        </div>
      }
    >
      <div className="stack">
        {rec.data.source === 'ai_proposed' && !rec.data.confirmed && (
          <Callout tone="ai" icon={Sparkles} title="Proposed by AI">
            The AI suggested this system from the software list. Check the details, name an owner and confirm that it really exists.
          </Callout>
        )}
        {rec.data.discoveredFrom?.scanId && (
          <Callout tone="info" icon={Radar} title="Found by discovery">
            Created from a cluster in a discovery scan. <Link to={p(`discovery/${rec.data.discoveredFrom.scanId}`)}>Open the scan</Link>
          </Callout>
        )}
        <Field label="Name" required>
          <TextInput value={d.name} onChange={set('name')} placeholder="e.g. HelpHub support desk" />
        </Field>
        <FormRow cols={2}>
          <Field label="Kind">
            <Select value={d.kind} onChange={set('kind')} options={KIND_OPTIONS} allowEmpty={false} />
          </Field>
          <Field label="Provider">
            <TextInput value={d.provider} onChange={set('provider')} placeholder="Company that runs it, or In-house" />
          </Field>
        </FormRow>
        <FormRow cols={2}>
          <Field label="Country where the data is stored" hint="Never guessed — it decides the transfer rules.">
            <Select value={d.country} onChange={set('country')} options={(catalog.countries || []).map((c: any) => ({ value: c.code, label: c.name }))} placeholder="Choose a country…" />
          </Field>
          <Field label="Region or data centre">
            <TextInput value={d.region} onChange={set('region')} placeholder="e.g. Mumbai (asia-south1)" />
          </Field>
        </FormRow>
        <FormRow cols={2}>
          <Field label="Owner">
            <PersonSelect value={d.ownerPersonId} onChange={set('ownerPersonId')} employeesOnly placeholder="Who is responsible?" />
          </Field>
          <Field label="Hosting">
            <Select value={d.hosting} onChange={set('hosting')} options={HOSTING_OPTIONS} allowEmpty={false} />
          </Field>
        </FormRow>
        <Field label="What it is used for">
          <TextArea value={d.description} onChange={set('description')} rows={3} />
        </Field>
        <Field label="Kinds of personal data">
          <MultiSelect value={d.dataCategories} onChange={set('dataCategories')} options={(catalog.dataCategories || []).map((c: any) => ({ value: c.key, label: c.label }))} />
        </Field>
        {!isNew && (
          <div className="stack-sm">
            <div className="small strong">Used by {activities.length} register record{activities.length === 1 ? '' : 's'}</div>
            {activities.length ? (
              <div className="row-wrap" style={{ gap: 6 }}>
                {activities.map((a) => (
                  <Link key={a.id} to={p(`ropa/${a.id}`)}>
                    <Tag>
                      {a.data.ref} {a.data.name}
                    </Tag>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="tiny muted">Not linked to any processing activity yet.</div>
            )}
          </div>
        )}
      </div>
    </Drawer>
  )
}

function ImportModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [text, setText] = useState('')
  const [preview, setPreview] = useState<any | null>(null)
  const [done, setDone] = useState<any | null>(null)
  const check = useAction('discovery', 'previewImport')
  const run = useAction('discovery', 'importSystems')
  const close = () => {
    setText('')
    setPreview(null)
    setDone(null)
    onClose()
  }
  const report = done || preview
  return (
    <Modal
      open={open}
      onClose={close}
      width={720}
      icon={FileUp}
      title="Import systems from a spreadsheet"
      subtitle="Paste rows copied from Excel or Google Sheets, or a CSV. The first row can be a header (name, kind, provider, country, owner, hosting, description)."
      footer={
        done ? (
          <>
            <div className="grow" />
            <Button variant="primary" onClick={close}>
              Done
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" onClick={() => { setText(EXAMPLE_CSV); setPreview(null) }}>
              Load example
            </Button>
            <div className="grow" />
            <Button disabled={!text.trim()} onClick={async () => setPreview(await check({ text }))}>
              Check
            </Button>
            <Button
              variant="primary"
              disabled={!preview || !preview.added.length}
              onClick={async () => {
                const r = await run({ text })
                setDone({ ...r, added: r.import.data.added })
                toast(`Imported ${r.added} system${r.added === 1 ? '' : 's'}`)
              }}
            >
              Import {preview?.added?.length || ''} system{preview?.added?.length === 1 ? '' : 's'}
            </Button>
          </>
        )
      }
    >
      <div className="stack">
        {!done && <TextArea value={text} onChange={(v) => { setText(v); setPreview(null) }} rows={8} mono placeholder={'name,kind,provider,country,owner\nZoho Books,saas,Zoho,IN,accounts@yourcompany.com'} />}
        {report && (
          <div className="stack-sm">
            {done ? <Callout tone="success" title="Import finished">Here is what happened to each line.</Callout> : <div className="small muted">Checked {report.hasHeader ? 'with a header row' : 'without a header row (columns read in the default order)'} — nothing is saved until you press Import.</div>}
            <Grid cols={3} gap={10}>
              <Stat label={done ? 'Added' : 'Will be added'} value={report.added.length} tone="success" />
              <Stat label="Duplicates skipped" value={report.duplicates.length} tone={report.duplicates.length ? 'warning' : undefined} />
              <Stat label="Unreadable lines" value={report.unreadable.length} tone={report.unreadable.length ? 'danger' : undefined} />
            </Grid>
            {report.added.length > 0 && (
              <div className="row-wrap" style={{ gap: 6 }}>
                {report.added.map((a: any, i: number) => (
                  <Tag key={i} tone="success">
                    {a.name}
                  </Tag>
                ))}
              </div>
            )}
            {report.duplicates.map((x: any, i: number) => (
              <div key={'d' + i} className="small">
                <Badge tone="warning" size="sm">
                  Line {x.line}
                </Badge>{' '}
                {x.name} — {x.reason}
              </div>
            ))}
            {report.unreadable.map((x: any, i: number) => (
              <div key={'u' + i} className="small">
                <Badge tone="danger" size="sm">
                  Line {x.line}
                </Badge>{' '}
                {x.reason}: <span className="mono tiny">{x.text}</span>
              </div>
            ))}
            {report.warnings?.map((x: any, i: number) => (
              <div key={'w' + i} className="small muted">
                Line {x.line}: {x.text}
              </div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  )
}

function SuggestModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [text, setText] = useState('Slack, Zoom, HubSpot, Notion, Razorpay, Calendly, Google Workspace')
  const [list, setList] = useState<any[] | null>(null)
  const [picked, setPicked] = useState<Record<number, boolean>>({})
  const [busy, setBusy] = useState(false)
  const suggest = useAction('discovery', 'suggestFromStack')
  const add = useAction('discovery', 'addProposedSystems')
  const close = () => {
    setList(null)
    setPicked({})
    onClose()
  }
  const chosen = (list || []).filter((_, i) => picked[i])
  return (
    <Modal
      open={open}
      onClose={close}
      width={680}
      icon={Wand2}
      title="Suggest systems from a software list"
      subtitle="Paste the tools people use (from expense reports, the IT asset list or a quick survey). The AI turns them into inventory entries for you to confirm."
      footer={
        <>
          <div className="grow" />
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          {!list ? (
            <Button variant="ai" icon={Sparkles} loading={busy} onClick={async () => { setBusy(true); try { const r = await suggest({ text }); setList(r.proposals); setPicked(Object.fromEntries(r.proposals.map((p: any, i: number) => [i, !p.duplicate]))) } finally { setBusy(false) } }}>
              Suggest with AI
            </Button>
          ) : (
            <Button variant="primary" disabled={!chosen.length} onClick={async () => { const r = await add({ systems: chosen }); toast(`Added ${r.created} AI-proposed system${r.created === 1 ? '' : 's'} — confirm each one`); close() }}>
              Add {chosen.length} as AI-proposed
            </Button>
          )}
        </>
      }
    >
      <div className="stack">
        {!list && <TextArea value={text} onChange={setText} rows={4} />}
        {(busy || list) && (
          <AiCard title="Proposed systems" loading={busy} reason="Matched each name to a known product and its usual hosting. Countries are suggestions — check them before relying on them.">
            {list && (
              <div className="stack-sm">
                {list.map((p, i) => (
                  <div key={i} className="row" style={{ alignItems: 'flex-start', borderBottom: '1px solid var(--surface-3)', paddingBottom: 6 }}>
                    <Checkbox checked={!!picked[i]} onChange={(v) => setPicked({ ...picked, [i]: v })} disabled={p.duplicate} />
                    <div className="grow">
                      <div className="small strong">
                        {p.name} {p.duplicate && <Badge size="sm">already in the inventory</Badge>}
                      </div>
                      <div className="tiny muted">
                        {p.provider || 'Provider unknown'} · {p.country || 'country unknown'} · {p.reason}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </AiCard>
        )}
      </div>
    </Modal>
  )
}
