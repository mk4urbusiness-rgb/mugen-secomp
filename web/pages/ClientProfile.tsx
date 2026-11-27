// Settings › Client profile: the organisation's details, privacy contacts and legal entities.
import { Building2, Contact, Landmark, Plus, Save, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api, records, useCatalog, useOrg, useRecords } from '../api'
import { Badge, Button, Card, ConfirmButton, Field, FormRow, Grid, humanize, Modal, MultiSelect, NumberInput, Page, Select, Table, TextArea, TextInput, toast } from '../ui'

const CONTACT_KINDS = ['dpo', 'grievance_officer', 'eu_representative', 'uk_representative', 'privacy_contact']
const ENTITY_KINDS = ['parent', 'subsidiary', 'branch', 'liaison_office']

export function ClientProfile() {
  const { org, orgId, reload } = useOrg()
  const catalog = useCatalog()
  const [f, setF] = useState<any>(null)
  const { items: contacts } = useRecords('contact')
  const { items: entities } = useRecords('entity')
  const [contact, setContact] = useState<any>(null)
  const [entity, setEntity] = useState<any>(null)

  useEffect(() => {
    if (org) setF({ ...org.data })
  }, [org?.id, org?.updatedAt])

  if (!f) return null
  const set = (k: string) => (v: any) => setF((s: any) => ({ ...s, [k]: v }))
  const save = async () => {
    const { slug, ...patch } = f
    await api.patch(`/api/orgs/${orgId}`, patch)
    await reload()
    toast('Client profile saved', 'success')
  }

  return (
    <Page
      title="Client profile"
      subtitle="The basics every module uses: who the client is, where it operates and which laws apply."
      actions={
        <Button variant="primary" icon={Save} onClick={save}>
          Save changes
        </Button>
      }
    >
      <Grid cols={3}>
        <div style={{ gridColumn: 'span 2' }}>
          <Card title="Organisation" icon={Building2}>
            <FormRow>
              <Field label="Display name">
                <TextInput value={f.name} onChange={set('name')} />
              </Field>
              <Field label="Legal name">
                <TextInput value={f.legalName} onChange={set('legalName')} />
              </Field>
            </FormRow>
            <FormRow>
              <Field label="Sector">
                <Select value={f.sector} onChange={set('sector')} options={(catalog.sectors || []).map((s: any) => ({ value: s.key, label: s.label }))} />
              </Field>
              <Field label="Size">
                <Select value={f.size} onChange={set('size')} options={['1-50', '50-150', '150-250', '250-1000', '1000+']} />
              </Field>
            </FormRow>
            <FormRow>
              <Field label="Main region">
                <Select value={f.region} onChange={set('region')} options={[{ value: 'in', label: 'India' }, { value: 'eu', label: 'European Union' }]} allowEmpty={false} />
              </Field>
              <Field label="City">
                <TextInput value={f.city} onChange={set('city')} />
              </Field>
            </FormRow>
            <Field label="Address">
              <TextInput value={f.address} onChange={set('address')} />
            </Field>
            <Field label="Website">
              <TextInput value={f.website} onChange={set('website')} />
            </Field>
            <Field label="What the organisation does">
              <TextArea value={f.description} onChange={set('description')} rows={3} />
            </Field>
          </Card>
        </div>
        <div className="stack">
          <Card title="Privacy requests" icon={Landmark}>
            <Field label="Days we promise to answer in" hint="Published on the request portal. GDPR allows one month (longer only for complex requests); promising less builds trust.">
              <NumberInput value={f.dsrPublishedDays} onChange={set('dsrPublishedDays')} min={1} max={90} suffix="days" />
            </Field>
            <Field label="Service level">
              <Select value={f.serviceLevel} onChange={set('serviceLevel')} options={[{ value: 'managed', label: 'Managed by the firm' }, { value: 'self_serve', label: 'Self-serve' }]} allowEmpty={false} />
            </Field>
          </Card>
          <Card title="Laws and standards in scope">
            <MultiSelect value={f.frameworks || []} onChange={set('frameworks')} options={(catalog.frameworks || []).map((fw: any) => ({ value: fw.id, label: fw.shortName, hint: fw.name }))} />
            {f.otherFrameworks?.length ? <div className="muted small mt-8">Also: {f.otherFrameworks.join(', ')}</div> : null}
          </Card>
        </div>
      </Grid>

      <Card
        title="Privacy contacts"
        subtitle="Shown on notices and the public privacy centre."
        icon={Contact}
        padded={false}
        actions={
          <Button size="sm" icon={Plus} onClick={() => setContact({ kind: 'privacy_contact', name: '', email: '', phone: '' })}>
            Add contact
          </Button>
        }
      >
        <Table
          rows={contacts}
          onRowClick={(c) => setContact({ id: c.id, ...c.data })}
          columns={[
            { key: 'kind', label: 'Role', render: (c) => <Badge tone="primary" size="sm">{humanize(c.data.kind)}</Badge> },
            { key: 'name', label: 'Name' },
            { key: 'email', label: 'Email' },
            { key: 'phone', label: 'Phone' },
          ]}
        />
      </Card>
      <Card
        title="Legal entities"
        subtitle="Companies, branches and offices in the group."
        icon={Landmark}
        padded={false}
        actions={
          <Button size="sm" icon={Plus} onClick={() => setEntity({ kind: 'subsidiary', name: '', country: 'IN' })}>
            Add entity
          </Button>
        }
      >
        <Table
          rows={entities}
          onRowClick={(e) => setEntity({ id: e.id, ...e.data })}
          columns={[
            { key: 'name', label: 'Name', render: (e) => <span className="cell-title">{e.data.name}</span> },
            { key: 'kind', label: 'Type', render: (e) => humanize(e.data.kind) },
            { key: 'country', label: 'Country', render: (e) => (catalog.countries || []).find((c: any) => c.code === e.data.country)?.name || e.data.country },
            { key: 'city', label: 'City' },
          ]}
        />
      </Card>

      <Modal
        open={!!contact}
        onClose={() => setContact(null)}
        title={contact?.id ? 'Edit contact' : 'Add contact'}
        footer={
          <>
            {contact?.id && (
              <ConfirmButton
                variant="danger"
                icon={Trash2}
                confirm="Remove this contact?"
                confirmLabel="Remove"
                onConfirm={async () => {
                  await records.remove('contact', contact.id)
                  toast('Contact removed', 'success')
                  setContact(null)
                }}
              >
                Remove
              </ConfirmButton>
            )}
            <div className="grow" />
            <Button variant="ghost" onClick={() => setContact(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={async () => {
                const { id, ...data } = contact
                if (id) await records.update('contact', id, data)
                else await records.create('contact', data)
                toast('Contact saved', 'success')
                setContact(null)
              }}
            >
              Save
            </Button>
          </>
        }
      >
        {contact && (
          <>
            <Field label="Role">
              <Select value={contact.kind} onChange={(v) => setContact({ ...contact, kind: v })} options={CONTACT_KINDS} allowEmpty={false} />
            </Field>
            <Field label="Name">
              <TextInput value={contact.name} onChange={(v) => setContact({ ...contact, name: v })} />
            </Field>
            <FormRow>
              <Field label="Email">
                <TextInput value={contact.email} onChange={(v) => setContact({ ...contact, email: v })} />
              </Field>
              <Field label="Phone">
                <TextInput value={contact.phone} onChange={(v) => setContact({ ...contact, phone: v })} />
              </Field>
            </FormRow>
          </>
        )}
      </Modal>
      <Modal
        open={!!entity}
        onClose={() => setEntity(null)}
        title={entity?.id ? 'Edit entity' : 'Add entity'}
        footer={
          <>
            <Button variant="ghost" onClick={() => setEntity(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={async () => {
                const { id, ...data } = entity
                if (id) await records.update('entity', id, data)
                else await records.create('entity', data)
                toast('Entity saved', 'success')
                setEntity(null)
              }}
            >
              Save
            </Button>
          </>
        }
      >
        {entity && (
          <>
            <Field label="Name">
              <TextInput value={entity.name} onChange={(v) => setEntity({ ...entity, name: v })} />
            </Field>
            <FormRow>
              <Field label="Type">
                <Select value={entity.kind} onChange={(v) => setEntity({ ...entity, kind: v })} options={ENTITY_KINDS} allowEmpty={false} />
              </Field>
              <Field label="Country">
                <Select value={entity.country} onChange={(v) => setEntity({ ...entity, country: v })} options={(catalog.countries || []).map((c: any) => ({ value: c.code, label: c.name }))} />
              </Field>
            </FormRow>
            <Field label="City">
              <TextInput value={entity.city || ''} onChange={(v) => setEntity({ ...entity, city: v })} />
            </Field>
          </>
        )}
      </Modal>
    </Page>
  )
}
