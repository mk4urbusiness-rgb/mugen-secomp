// Settings › Members: who can sign in to this client's workspace, with which role.
import { Trash2, UserPlus, Users } from 'lucide-react'
import { useState } from 'react'
import { api, useApi, useOrg } from '../api'
import { Badge, Button, Callout, Card, ConfirmButton, Field, FormRow, Modal, Page, PersonChip, roleLabel, Select, Table, TextInput, timeAgo, toast } from '../ui'

const ROLES = [
  { value: 'privacy_manager', label: 'Privacy manager', hint: 'Runs the programme; approves and publishes.' },
  { value: 'privacy_analyst', label: 'Privacy analyst', hint: 'Does the day-to-day work; cannot approve.' },
  { value: 'auditor', label: 'Auditor', hint: 'Reads everything and raises findings.' },
  { value: 'executive', label: 'Executive', hint: 'Sees dashboards and signs records.' },
]

export function Members() {
  const { orgId, org } = useOrg()
  const { data, loading, reload } = useApi<{ items: any[] }>(`/api/orgs/${orgId}/members`)
  const [open, setOpen] = useState(false)
  const [f, setF] = useState({ name: '', email: '', role: 'privacy_analyst', title: '' })
  const items = data?.items || []

  const add = async () => {
    if (!f.email.includes('@')) {
      toast('Enter an email address', 'warning')
      return
    }
    await api.post(`/api/orgs/${orgId}/members`, f)
    toast(`${f.name || f.email} added — the invitation is in the demo mailbox`, 'success')
    setOpen(false)
    setF({ name: '', email: '', role: 'privacy_analyst', title: '' })
    reload()
  }

  return (
    <Page
      title="Members"
      subtitle={`People who can sign in to ${org?.data?.name || 'this client'}. Business people never need an account — they get private links.`}
      actions={
        <Button variant="primary" icon={UserPlus} onClick={() => setOpen(true)}>
          Add member
        </Button>
      }
    >
      <Card padded={false} title="Workspace members" subtitle={`${items.length} people`} icon={Users}>
        <Table
          loading={loading}
          rows={items}
          columns={[
            { key: 'name', label: 'Name', render: (m) => <PersonChip name={m.name} sub={m.email} size={30} /> },
            { key: 'title', label: 'Job title' },
            {
              key: 'role',
              label: 'Role',
              render: (m) =>
                m.kind === 'firm' ? (
                  <Badge tone="primary">{roleLabel(m.role)} · firm</Badge>
                ) : (
                  <div style={{ maxWidth: 200 }}>
                    <Select
                      value={m.role}
                      allowEmpty={false}
                      options={ROLES}
                      onChange={async (role) => {
                        await api.patch(`/api/orgs/${orgId}/members/${m.id}`, { role })
                        toast(`${m.name} is now ${roleLabel(role).toLowerCase()}`, 'success')
                        reload()
                      }}
                    />
                  </div>
                ),
            },
            { key: 'createdAt', label: 'Added', render: (m) => <span className="muted">{timeAgo(m.createdAt)}</span> },
            {
              key: 'actions',
              label: '',
              sort: false,
              align: 'right',
              render: (m) =>
                m.kind === 'firm' ? (
                  <span className="muted tiny">can open every client</span>
                ) : (
                  <ConfirmButton
                    variant="ghost"
                    size="sm"
                    icon={Trash2}
                    title={`Remove ${m.name}?`}
                    confirm={`${m.name} will no longer be able to sign in to this workspace. Their past work stays in the activity log.`}
                    confirmLabel="Remove"
                    onConfirm={async () => {
                      await api.del(`/api/orgs/${orgId}/members/${m.id}`)
                      toast(`${m.name} removed`, 'success')
                      reload()
                    }}
                  />
                ),
            },
          ]}
        />
      </Card>
      <Callout tone="info" title="Three roles inside the client">
        The privacy manager runs the programme, the analyst does the daily work, and the auditor checks it. Executives see dashboards and sign records.
      </Callout>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Add a member"
        subtitle="They get an email invitation (see the demo mailbox)."
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={add}>
              Add and invite
            </Button>
          </>
        }
      >
        <FormRow>
          <Field label="Name">
            <TextInput value={f.name} onChange={(v) => setF({ ...f, name: v })} placeholder="Full name" autoFocus />
          </Field>
          <Field label="Email" required>
            <TextInput value={f.email} onChange={(v) => setF({ ...f, email: v })} placeholder="name@company.com" type="email" />
          </Field>
        </FormRow>
        <FormRow>
          <Field label="Role" hint={ROLES.find((r) => r.value === f.role)?.hint}>
            <Select value={f.role} onChange={(v) => setF({ ...f, role: v })} options={ROLES} allowEmpty={false} />
          </Field>
          <Field label="Job title">
            <TextInput value={f.title} onChange={(v) => setF({ ...f, title: v })} placeholder="optional" />
          </Field>
        </FormRow>
      </Modal>
    </Page>
  )
}
