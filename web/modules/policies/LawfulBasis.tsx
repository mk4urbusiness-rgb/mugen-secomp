// Lawful basis per activity: AI suggestion with reasoning → a person accepts → the activity is updated.
import { CheckCircle2, CircleDashed, Scale, Sparkles } from 'lucide-react'
import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useAction, useCatalog, useOrg, useOrgPath, useRecords } from '../../api'
import { AiCard, Badge, Button, Callout, Card, Grid, KeyValue, Markdown, Page, Section, Stat, StatusPill, Table, toast } from '../../ui'
import { PolicyTabs } from './shared'

function useBasis() {
  const catalog = useCatalog()
  return (regime: string, key?: string) => {
    if (!key) return 'Not recorded'
    if (key === 'not_applicable') return 'Does not apply'
    const b = (catalog.lawfulBases || []).find((x: any) => x.regime === regime && x.key === key)
    return b ? `${b.label} (${b.ref})` : key
  }
}

export const isConfirmed = (a: any) => !!a.data.lawfulBasisConfirmed || ['approved', 'signed'].includes(a.data.status)

export function LawfulBasis() {
  const { org } = useOrg()
  const p = useOrgPath()
  const basis = useBasis()
  const { items: acts, loading } = useRecords('activity')
  const { items: sugs } = useRecords('policies.lawful_basis')
  const suggest = useAction('policies', 'suggestLawfulBasis')
  const accept = useAction('policies', 'acceptLawfulBasis')
  const dismiss = useAction('policies', 'dismissLawfulBasis')
  const confirm = useAction('policies', 'confirmLawfulBasis')
  const gdpr = ((org?.data as any)?.frameworks || []).some((f: string) => f === 'gdpr' || f === 'uk_gdpr')
  const sorted = useMemo(() => [...acts].sort((a, b) => String(a.data.ref).localeCompare(String(b.data.ref))), [acts])
  const proposed = sugs.filter((s) => s.data.state === 'proposed').sort((a, b) => String(a.data.ref).localeCompare(String(b.data.ref)))
  const confirmed = sorted.filter(isConfirmed)
  const waiting = (id: string) => proposed.find((s) => s.data.activityId === id)
  const unconfirmedNoSug = sorted.filter((a) => !isConfirmed(a) && !waiting(a.id))

  return (
    <Page
      title="Lawful basis"
      subtitle="Every activity needs a legal reason to use personal data — under the GDPR (Art. 6, plus Art. 9 for sensitive data) and under the DPDP Act (consent or a 'legitimate use' in s.7). The AI suggests one with its reasons; a person decides."
      actions={
        <Button variant="ai" icon={Sparkles} disabled={!unconfirmedNoSug.length} onClick={async () => { const r = await suggest({}); toast(`${r.suggested} suggestion${r.suggested === 1 ? '' : 's'} ready for review`, 'ai') }}>
          Suggest for unconfirmed activities
        </Button>
      }
    >
      <PolicyTabs />
      <Grid cols={3} gap={12}>
        <Stat label="Confirmed" value={`${confirmed.length} of ${sorted.length}`} icon={CheckCircle2} tone={confirmed.length === sorted.length && sorted.length ? 'success' : 'warning'} hint="signed-off records count as confirmed" />
        <Stat label="AI suggestions waiting" value={proposed.length} icon={Sparkles} tone="ai" hint="accept or dismiss below" />
        <Stat label="Not confirmed yet" value={sorted.length - confirmed.length} icon={CircleDashed} hint="the Phase 3 checklist needs all of them" />
      </Grid>

      {proposed.length > 0 && (
        <Section title="Suggestions waiting for you" subtitle="Accepting writes the basis to the activity in the register and marks it confirmed.">
          <div className="stack">
            {proposed.map((s) => {
              const a = acts.find((x) => x.id === s.data.activityId)
              return (
                <AiCard
                  key={s.id}
                  title={
                    <span>
                      {s.data.ref} {s.data.name} {!s.data.changed && <Badge tone="info" size="sm">Confirms what is recorded</Badge>}
                    </span>
                  }
                  confidence={s.data.confidence}
                  reason="Built from the activity's purpose, data, sources, vendors and the people it covers."
                  acceptLabel="Accept and update the register"
                  onAccept={async () => {
                    await accept({ id: s.id })
                    toast(`${s.data.ref}: lawful basis confirmed and saved to the register`, 'success')
                  }}
                  onDismiss={async () => {
                    await dismiss({ id: s.id })
                    toast('Suggestion dismissed', 'info')
                  }}
                >
                  <KeyValue
                    cols={gdpr ? 3 : 1}
                    items={[
                      gdpr && { label: 'GDPR (Art. 6)', value: <span><strong>{basis('gdpr', s.data.gdpr)}</strong>{a && a.data.lawfulBasisGdpr !== s.data.gdpr && <div className="tiny muted">now: {basis('gdpr', a.data.lawfulBasisGdpr)}</div>}</span> },
                      gdpr && { label: 'Sensitive data (Art. 9)', value: s.data.art9 ? basis('gdpr', s.data.art9) : 'No sensitive data' },
                      { label: 'DPDP Act', value: <span><strong>{basis('dpdp', s.data.dpdp)}</strong>{a && a.data.lawfulBasisDpdp !== s.data.dpdp && <div className="tiny muted">now: {basis('dpdp', a.data.lawfulBasisDpdp)}</div>}</span> },
                    ]}
                  />
                  <div className="mt-8 small">
                    <strong>Reasoning</strong>
                  </div>
                  <Markdown text={s.data.reasoning} compact />
                </AiCard>
              )
            })}
          </div>
        </Section>
      )}

      <Section title="All activities">
        <Card padded={false}>
          <Table
            loading={loading}
            rows={sorted}
            columns={[
              { key: 'ref', label: 'Ref', width: 70, render: (a) => <strong>{a.data.ref}</strong> },
              { key: 'name', label: 'Activity', render: (a) => <div><div>{a.data.name}</div><div className="tiny muted"><StatusPill status={a.data.status} size="sm" /></div></div> },
              ...(gdpr ? [{ key: 'gdpr', label: 'GDPR', render: (a: any) => <span className="small">{basis('gdpr', a.data.lawfulBasisGdpr)}</span> }] : []),
              { key: 'dpdp', label: 'DPDP Act', render: (a) => <span className="small">{basis('dpdp', a.data.lawfulBasisDpdp)}</span> },
              {
                key: 'state',
                label: 'Confirmed?',
                width: 190,
                render: (a) =>
                  isConfirmed(a) ? (
                    <Badge tone="success" size="sm" icon={CheckCircle2}>
                      {a.data.lawfulBasisConfirmedBy ? `By ${a.data.lawfulBasisConfirmedBy}` : 'Signed-off record'}
                    </Badge>
                  ) : waiting(a.id) ? (
                    <Badge tone="ai" size="sm" icon={Sparkles}>Suggestion waiting</Badge>
                  ) : (a.data.inferredFields || []).some((f: string) => /lawfulBasis/.test(f)) ? (
                    <Badge tone="warning" size="sm">Guessed by discovery</Badge>
                  ) : (
                    <Badge tone="neutral" size="sm">Not confirmed</Badge>
                  ),
              },
              {
                key: 'act',
                label: '',
                width: 230,
                render: (a) =>
                  isConfirmed(a) ? (
                    <Button size="sm" variant="ghost" to={p(`ropa/${a.id}`)}>Open record</Button>
                  ) : (
                    <span className="row">
                      {!waiting(a.id) && <Button size="sm" variant="ai" icon={Sparkles} onClick={async () => { await suggest({ activityId: a.id }); toast(`Suggestion ready for ${a.data.ref}`, 'ai') }}>Suggest</Button>}
                      <Button size="sm" onClick={async () => { await confirm({ activityId: a.id }); toast(`${a.data.ref}: current basis confirmed`, 'success') }}>Confirm as is</Button>
                    </span>
                  ),
              },
            ]}
          />
        </Card>
        <Callout tone="info" icon={Scale} className="mt-16" title="Relying on legitimate interests?">
          Under the GDPR you need a written legitimate-interests assessment (LIA) first — see the <Link to={p('policies/lia')}>LIA tab</Link>. The UK's DUAA adds "recognised legitimate interests" (crime prevention, safeguarding, emergencies) that need no balancing test. The DPDP Act has no legitimate interests — only consent or the s.7 legitimate uses.
        </Callout>
      </Section>
    </Page>
  )
}
