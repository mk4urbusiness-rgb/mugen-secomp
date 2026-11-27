// /p/:orgSlug/:page — public pages (privacy centre, request portal, notices …) from modules' publicPages.
// /p/:orgSlug — an index of the organisation's public pages and privacy contacts.
import { FileText, Globe, Mail, SearchX } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, PublicOrgContext } from '../api'
import type { PublicOrg } from './types'
import { Card, EmptyState, Grid, humanize, LoadingBlock, Page } from '../ui'
import { ErrorBoundary } from './ErrorBoundary'
import { ExternalShell } from './ExternalShell'
import { publicPageFor, publicPageList } from './registry'

function usePublicOrgData(slug: string) {
  const [org, setOrg] = useState<PublicOrg | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    setOrg(null)
    setError(null)
    api
      .get<{ org: PublicOrg }>(`/api/public/${slug}`, { quiet: true })
      .then((r) => setOrg(r.org))
      .catch((e) => setError(e?.message || 'Not found'))
  }, [slug])
  return { org, error }
}

export function PublicPage() {
  const { orgSlug = '', page = '' } = useParams()
  const { org, error } = usePublicOrgData(orgSlug)
  if (error)
    return (
      <ExternalShell narrow>
        <Card>
          <EmptyState icon={SearchX} title="We couldn't find this organisation" text={error} />
        </Card>
      </ExternalShell>
    )
  if (!org) return <LoadingBlock height={400} />
  const hit = page ? publicPageFor(page) : null
  return (
    <PublicOrgContext.Provider value={org}>
      <ExternalShell orgName={org.name} brand={org.brandColor || undefined} subtitle="Privacy centre" right={page ? <Link to={`/p/${org.slug}`} className="small">All privacy pages</Link> : null}>
        {page && hit ? (
          <ErrorBoundary label={`${hit.module} public page`}>
            <hit.Component org={org} />
          </ErrorBoundary>
        ) : page ? (
          <Card>
            <EmptyState icon={SearchX} title="This page isn't available" text={`"${humanize(page)}" is not published for ${org.name} in this demo.`} />
          </Card>
        ) : (
          <PublicIndex org={org} />
        )}
      </ExternalShell>
    </PublicOrgContext.Provider>
  )
}

function PublicIndex({ org }: { org: PublicOrg }) {
  const pages = publicPageList()
  return (
    <Page title={`${org.name} privacy centre`} subtitle={org.description || `How ${org.legalName} looks after your personal data.`}>
      {pages.length ? (
        <Grid min={260}>
          {pages.map((p) => (
            <Card key={p.page} to={`/p/${org.slug}/${p.page}`} icon={FileText} title={p.label} subtitle={p.description || 'Open'} />
          ))}
        </Grid>
      ) : (
        <Card>
          <EmptyState icon={FileText} title="No public pages yet" text="Published notices and the request portal will appear here." />
        </Card>
      )}
      <Card title="Contact the privacy team" icon={Mail}>
        <div className="stack-sm">
          {org.contacts.map((c) => (
            <div key={c.id} className="row-between">
              <span>
                <strong>{humanize(c.kind)}</strong> · {c.name}
              </span>
              <a href={`mailto:${c.email}`}>{c.email}</a>
            </div>
          ))}
          {!org.contacts.length && <span className="muted">No contacts published.</span>}
          {org.website && (
            <div className="row muted small mt-8">
              <Globe size={14} /> {org.website}
            </div>
          )}
        </div>
      </Card>
    </Page>
  )
}
