// Assurance → Board report: live measures with monthly trends, and an AI-written narrative that the privacy
// team approves before it is published to the board (the CEO can read it).
import { Camera, Eye, FileText, Pencil, Send, Sparkles } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useAction, useOverview, useRecords } from '../../api'
import { AiCard, Badge, Button, Callout, Card, EmptyState, Grid, LoadingBlock, Markdown, Modal, Page, Section, Sparkline, Stat, StatusPill, Table, TextArea, toast, fmtDate, fmtDateTime } from '../../ui'
import { canWrite, fmtMetric, moduleLabel, useRole } from './bits'

const BOARD_KEYS = ['rights.on_time', 'rights.overdue', 'incidents.on_time', 'incidents.median_hours', 'activities_signed_pct', 'dpia_coverage', 'vendors_tier1_assessed', 'dpa_coverage', 'training_completion', 'consent_optin', 'risks_above_appetite', 'check_pass_rate']
const periodNow = () => new Date().toISOString().slice(0, 7)

function trendTone(values: number[], good?: string | null) {
  if (values.length < 2 || !good) return 'primary'
  const d = values[values.length - 1] - values[0]
  if (!d) return 'primary'
  return (good === 'up' ? d > 0 : d < 0) ? 'success' : 'danger'
}

export function BoardPage() {
  const { overview, loading } = useOverview()
  const { items: snaps } = useRecords('assurance.snapshot')
  const { items: reports } = useRecords('assurance.board_report')
  const role = useRole()
  const writer = canWrite(role)
  const write = useAction('assurance', 'writeNarrative')
  const approve = useAction('assurance', 'approveReport')
  const publish = useAction('assurance', 'publishReport')
  const dismiss = useAction('assurance', 'dismissReport')
  const save = useAction('assurance', 'saveReport')
  const snapshot = useAction('assurance', 'snapshot')
  const [editing, setEditing] = useState<any>(null)
  const [viewing, setViewing] = useState<any>(null)

  const metrics: any[] = overview.metrics || []
  const past = useMemo(() => [...snaps].filter((s) => s.data.period !== periodNow()).sort((a, b) => String(a.data.takenAt).localeCompare(String(b.data.takenAt))), [snaps])
  const prevSnap = past[past.length - 1]
  const prev = prevSnap?.data?.metrics || {}
  const series = (m: any) => [...past.map((s) => s.data.metrics?.[m.key]).filter((v) => v !== undefined && v !== null).map(Number), Number(m.value)]
  const board = BOARD_KEYS.map((k) => metrics.find((m) => m.key === k)).filter(Boolean)
  const others = metrics.filter((m) => !BOARD_KEYS.includes(m.key))
  const draft = reports.find((r) => r.data.status === 'draft')
  const approved = reports.find((r) => r.data.status === 'approved')
  const published = reports.filter((r) => r.data.status === 'published').sort((a, b) => String(b.data.publishedAt).localeCompare(String(a.data.publishedAt)))
  const current = published[0]
  const executive = role === 'executive'

  const writeIt = async () => {
    await write({})
    toast('Draft narrative ready — read it, edit if needed, then approve', 'ai')
  }

  const tile = (m: any) => {
    const vals = series(m)
    const before = prev[m.key]
    const d = before !== undefined && before !== null ? Number((Number(m.value) - Number(before)).toFixed(1)) : null
    return (
      <Stat
        key={m.key}
        label={m.label}
        value={fmtMetric(m.value)}
        unit={m.unit || undefined}
        good={m.good === 'down' ? 'down' : 'up'}
        delta={d === null || !m.good ? undefined : d === 0 ? '±0' : `${d > 0 ? '+' : ''}${d}${m.unit === '%' ? ' pts' : ''}`}
        hint={
          <span className="row" style={{ gap: 8 }}>
            <span>{prevSnap ? `vs ${String(prevSnap.data.label).split(' ')[0]}` : moduleLabel(m.module)}</span>
            {vals.length > 1 && <Sparkline values={vals} width={84} height={22} tone={trendTone(vals, m.good)} />}
          </span>
        }
      />
    )
  }

  return (
    <Page
      title="Board report"
      subtitle="The numbers the board sees each month, with a trend from the monthly snapshots and an AI-written summary that the privacy team approves before it is shared."
      actions={
        writer && (
          <>
            <Button
              icon={Camera}
              onClick={async () => {
                await snapshot()
                toast('Snapshot of this month’s measures saved', 'success')
              }}
            >
              Take snapshot now
            </Button>
            <Button variant="ai" icon={Sparkles} onClick={writeIt}>
              Write board narrative with AI
            </Button>
          </>
        )
      }
    >
      {executive && (
        <Callout tone="info" title="You are viewing as a board member">
          You see the measures live and the latest report your privacy team approved. Drafts stay with the privacy team until they publish them.
        </Callout>
      )}

      {draft && writer && (
        <AiCard
          title={`Draft narrative — ${draft.data.period}`}
          body={draft.data.narrativeMd}
          confidence={0.8}
          reason="Built from this month's measures, the failing checks, open incidents and the highest risks. Numbers come straight from the modules."
          acceptLabel="Approve"
          onAccept={async () => {
            await approve({ id: draft.id })
            toast('Approved — publish it when you are ready', 'success')
          }}
          onDismiss={async () => {
            await dismiss({ id: draft.id })
            toast('Draft discarded')
          }}
          onRegenerate={writeIt}
          footer={
            <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEditing(draft)}>
              Edit
            </Button>
          }
        />
      )}

      {approved && (
        <Card
          title={`${approved.data.title}`}
          subtitle={`Approved by ${approved.data.approvedBy} on ${fmtDate(approved.data.approvedAt)} — not yet published`}
          icon={FileText}
          actions={
            writer && (
              <>
                <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEditing(approved)}>
                  Edit
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  icon={Send}
                  onClick={async () => {
                    await publish({ id: approved.id })
                    toast('Published to the board — the CEO has been told', 'success')
                  }}
                >
                  Publish to the board
                </Button>
              </>
            )
          }
        >
          <Markdown text={approved.data.narrativeMd} />
        </Card>
      )}

      <Section title="This month's measures" subtitle={prevSnap ? `Live values, compared with the snapshot taken at the end of ${prevSnap.data.label}. Lines show the last ${past.length + 1} months.` : 'Live values from every module.'}>
        {loading && !metrics.length ? (
          <LoadingBlock />
        ) : board.length ? (
          <Grid cols={4} min={230}>
            {board.map(tile)}
          </Grid>
        ) : (
          <Card>
            <EmptyState title="No measures yet" text="The modules publish their measures as soon as they have data." />
          </Card>
        )}
      </Section>

      {current ? (
        <Card
          title={current.data.title}
          subtitle={`Published ${fmtDate(current.data.publishedAt)} by ${current.data.publishedBy}${current.data.approvedBy ? ` · approved by ${current.data.approvedBy}` : ''}`}
          icon={FileText}
          actions={
            <span className="row" style={{ gap: 6 }}>
              {current.data.origin !== 'human' && (
                <Badge tone="ai" size="sm" icon={Sparkles}>
                  {current.data.origin === 'ai_edited' ? 'AI draft, edited' : 'AI draft'}
                </Badge>
              )}
              <StatusPill status="published" />
            </span>
          }
        >
          <Markdown text={current.data.narrativeMd} />
        </Card>
      ) : (
        <Card>
          <EmptyState icon={FileText} title="No board report published yet" text={writer ? 'Write the first one with AI — you review and approve it before anyone else sees it.' : 'Your privacy team has not published a board report yet.'} action={writer && <Button variant="ai" icon={Sparkles} onClick={writeIt}>Write board narrative with AI</Button>} />
        </Card>
      )}

      {!!others.length && (
        <Section title="All measures" subtitle="Everything the modules report, with last month's value.">
          <Card padded={false}>
            <Table
              dense
              rows={others}
              rowKey={(m: any) => m.key}
              columns={[
                { key: 'label', label: 'Measure', render: (m: any) => <span className="strong">{m.label}</span> },
                { key: 'module', label: 'Module', render: (m: any) => moduleLabel(m.module) },
                { key: 'value', label: 'Now', align: 'right', render: (m: any) => fmtMetric(m.value, m.unit) },
                { key: 'prev', label: 'Last month', align: 'right', render: (m: any) => fmtMetric(prev[m.key], m.unit) },
                { key: 'trend', label: 'Trend', sort: false, render: (m: any) => <Sparkline values={series(m)} width={90} height={22} tone={trendTone(series(m), m.good)} /> },
              ]}
            />
          </Card>
        </Section>
      )}

      <Grid cols={2}>
        <Card title="Earlier reports" subtitle="Every published report is kept.">
          <Table
            dense
            rows={published}
            empty="None yet."
            onRowClick={(r: any) => setViewing(r)}
            columns={[
              { key: 'period', label: 'Period', render: (r: any) => <span className="strong">{r.data.period}</span> },
              { key: 'publishedAt', label: 'Published', render: (r: any) => fmtDate(r.data.publishedAt) },
              { key: 'by', label: 'By', render: (r: any) => r.data.publishedBy },
              { key: 'view', label: '', sort: false, width: 60, render: () => <Eye size={15} /> },
            ]}
          />
        </Card>
        <Card title="Monthly snapshots" subtitle="Taken automatically at month end — the history behind the trend lines.">
          <Table
            dense
            rows={[...snaps].sort((a, b) => String(b.data.takenAt).localeCompare(String(a.data.takenAt)))}
            empty="No snapshots yet."
            columns={[
              { key: 'label', label: 'Month', render: (s: any) => <span className="strong">{s.data.label}</span> },
              { key: 'takenAt', label: 'Taken', render: (s: any) => fmtDateTime(s.data.takenAt) },
              { key: 'n', label: 'Measures', align: 'right', render: (s: any) => Object.keys(s.data.metrics || {}).length },
            ]}
          />
        </Card>
      </Grid>

      <EditModal rec={editing} onClose={() => setEditing(null)} onSave={async (text) => {
        await save({ id: editing.id, narrativeMd: text })
        toast('Narrative saved', 'success')
        setEditing(null)
      }} />
      <Modal open={!!viewing} onClose={() => setViewing(null)} title={viewing?.data?.title} subtitle={viewing ? `Published ${fmtDate(viewing.data.publishedAt)} by ${viewing.data.publishedBy}` : ''} width={760}>
        {viewing && <Markdown text={viewing.data.narrativeMd} />}
      </Modal>
    </Page>
  )
}

function EditModal({ rec, onClose, onSave }: { rec: any; onClose: () => void; onSave: (text: string) => any }) {
  const [text, setText] = useState('')
  const [id, setId] = useState('')
  if (rec && rec.id !== id) {
    setId(rec.id)
    setText(rec.data.narrativeMd || '')
  }
  return (
    <Modal
      open={!!rec}
      onClose={onClose}
      title="Edit the narrative"
      subtitle="Plain markdown. Keep it short — the board reads the first paragraph."
      width={820}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => onSave(text)}>
            Save
          </Button>
        </>
      }
    >
      <TextArea value={text} onChange={setText} rows={18} mono />
    </Modal>
  )
}
