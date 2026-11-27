// Public page /p/:orgSlug/notice?audience=app_users&lang=hi(&version=1): the published notice with a
// language switcher and version history. Reads only published releases (public record type notices.release).
import { FileText, Globe, History, Mail, ShieldCheck } from 'lucide-react'
import { useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { publicApi } from '../../api'
import type { PublicOrg } from '../../shell/types'
import { Badge, Callout, Card, EmptyState, fmtDate, Grid, LoadingBlock, Markdown } from '../../ui'
import { audienceOf } from './logic'

export function PublicNotice({ org }: { org: PublicOrg }) {
  const [params, setParams] = useSearchParams()
  const scope = useMemo(() => publicApi(org.slug), [org.slug])
  const { items, loading } = scope.useRecords('notices.release')
  const audience = params.get('audience') || ''
  const lang = params.get('lang') || 'en'
  const version = params.get('version') ? Number(params.get('version')) : null

  if (loading && !items.length) return <LoadingBlock />

  const audiences = Array.from(new Set(items.filter((r) => r.data.current).map((r) => r.data.audience)))
  if (!audience || !items.some((r) => r.data.audience === audience)) {
    return (
      <div className="stack">
        <div>
          <h1 className="page-title">Privacy notices</h1>
          <div className="page-subtitle">How {org.legalName} uses personal data — choose the notice that fits you.</div>
        </div>
        {audiences.length ? (
          <Grid min={280}>
            {audiences.map((a) => {
              const en = items.find((r) => r.data.audience === a && r.data.current && r.data.language === 'en') || items.find((r) => r.data.audience === a && r.data.current)
              const langs = items.filter((r) => r.data.audience === a && r.data.current)
              return (
                <Card key={a} icon={FileText} title={en?.data.title || audienceOf(a).title} subtitle={`Version ${en?.data.version} · ${fmtDate(en?.data.publishedAt)}`} to={`/p/${org.slug}/notice?audience=${a}`}>
                  <div className="row-wrap gap-4">
                    {langs.map((l) => (
                      <Badge key={l.id} size="sm" tone="info">
                        {l.data.languageName}
                      </Badge>
                    ))}
                  </div>
                </Card>
              )
            })}
          </Grid>
        ) : (
          <Card>
            <EmptyState icon={FileText} title="No notice is published yet" text={`${org.name} has not published a privacy notice in this demo yet.`} />
          </Card>
        )}
      </div>
    )
  }

  const forAud = items.filter((r) => r.data.audience === audience)
  const current = forAud.filter((r) => r.data.current)
  const langs = current.map((r) => ({ code: r.data.language, name: r.data.languageName, version: r.data.version })).sort((a, b) => (a.code === 'en' ? -1 : b.code === 'en' ? 1 : a.name.localeCompare(b.name)))
  const pick =
    (version ? forAud.find((r) => r.data.version === version && r.data.language === lang) || forAud.find((r) => r.data.version === version && r.data.language === 'en') : null) ||
    current.find((r) => r.data.language === lang) ||
    current.find((r) => r.data.language === 'en') ||
    current[0]
  const latestEn = current.find((r) => r.data.language === 'en')
  const versions = Array.from(new Set(forAud.map((r) => r.data.version))).sort((a, b) => b - a)
  const isOld = pick && latestEn && pick.data.version < latestEn.data.version
  const dpo = org.contacts.find((c) => c.kind === 'dpo') || org.contacts.find((c) => c.kind === 'privacy_contact')
  const gro = org.contacts.find((c) => c.kind === 'grievance_officer')

  const go = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) v === null ? next.delete(k) : next.set(k, v)
    setParams(next)
  }

  return (
    <div className="stack">
      <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
        <div className="row-wrap gap-4" role="group" aria-label="Language">
          <Globe size={15} className="muted" />
          {langs.map((l) => (
            <button key={l.code} type="button" className={`btn btn-sm ${pick?.data.language === l.code && !version ? 'btn-primary' : 'btn-secondary'}`} onClick={() => go({ lang: l.code, version: null })}>
              {l.name}
            </button>
          ))}
        </div>
        <Link to={`/p/${org.slug}/notice`} className="small">
          All notices
        </Link>
      </div>

      {isOld && (
        <Callout tone={version ? 'info' : 'warning'} title={version ? `You are reading version ${pick!.data.version}` : 'This translation is of an earlier version'}>
          {version ? (
            <>
              This is an earlier version, published on {fmtDate(pick!.data.publishedAt)}.{' '}
              <a href="#" onClick={(e) => { e.preventDefault(); go({ version: null }) }}>
                Read the current version
              </a>
              .
            </>
          ) : (
            <>
              The English notice is now version {latestEn!.data.version}; this {pick!.data.languageName} text is version {pick!.data.version}. An updated translation is on its way.{' '}
              <a href="#" onClick={(e) => { e.preventDefault(); go({ lang: 'en' }) }}>
                Read the English version
              </a>
              .
            </>
          )}
        </Callout>
      )}

      <Grid cols={3} gap={16}>
        <div style={{ gridColumn: 'span 2' }}>
          <Card>{pick ? <Markdown text={pick.data.bodyMd} /> : <EmptyState title="Not available" />}</Card>
        </div>
        <div className="stack">
          <Card title="Questions?" icon={Mail}>
            <div className="stack-sm small">
              {dpo && (
                <div>
                  <div className="strong">{dpo.kind === 'dpo' ? 'Data Protection Officer' : 'Privacy team'}</div>
                  <div>{dpo.name}</div>
                  <a href={`mailto:${dpo.email}`}>{dpo.email}</a>
                </div>
              )}
              {gro && (
                <div>
                  <div className="strong">Grievance Officer</div>
                  <div>{gro.name}</div>
                  <a href={`mailto:${gro.email}`}>{gro.email}</a>
                </div>
              )}
              <Link to={`/p/${org.slug}/request`}>Make a privacy request →</Link>
            </div>
          </Card>
          <Card title="Version history" icon={History}>
            <div className="stack-sm">
              {versions.map((v) => {
                const rows = forAud.filter((r) => r.data.version === v)
                const en = rows.find((r) => r.data.language === 'en') || rows[0]
                const active = pick?.data.version === v
                return (
                  <div key={v} className="row-between" style={{ padding: '6px 8px', borderRadius: 6, background: active ? 'var(--accent-50)' : undefined }}>
                    <div>
                      <a
                        href="#"
                        className="strong small"
                        onClick={(e) => {
                          e.preventDefault()
                          go({ version: latestEn && v === latestEn.data.version ? null : String(v) })
                        }}
                      >
                        Version {v}
                      </a>
                      <div className="tiny muted">
                        {fmtDate(en?.data.publishedAt)} · {rows.map((r) => r.data.languageName.split(' (')[0]).join(', ')}
                      </div>
                    </div>
                    {latestEn && v === latestEn.data.version && <Badge tone="success" size="sm">Current</Badge>}
                  </div>
                )
              })}
            </div>
          </Card>
          {pick && (
            <div className="tiny muted row gap-4" title={pick.data.contentHash}>
              <ShieldCheck size={12} /> Fingerprint {String(pick.data.contentHash || '').slice(0, 16)}… · published {fmtDate(pick.data.publishedAt)}
            </div>
          )}
        </div>
      </Grid>
    </div>
  )
}
