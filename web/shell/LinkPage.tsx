// /l/:token — private links for people without an account. Step 1: the demo code. Step 2: the module's page.
import { KeyRound, Link2Off, ShieldCheck } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { api, LinkContext } from '../api'
import type { LinkInfo } from './types'
import { Button, Callout, Card, EmptyState, fmtDate, KeyValue, LoadingBlock, maskEmail, TextInput, toast } from '../ui'
import { ErrorBoundary } from './ErrorBoundary'
import { ExternalShell } from './ExternalShell'
import { linkPageFor } from './registry'

const KEY = (t: string) => `secomp_link_${t}`

export function LinkPage() {
  const { token = '' } = useParams()
  const [data, setData] = useState<any>(null)
  const [error, setError] = useState<string | null>(null)
  const [verified, setVerified] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(KEY(token)) === '1'
    } catch {
      return false
    }
  })
  const [code, setCode] = useState('')
  const [params] = useSearchParams()

  const load = useCallback(async () => {
    try {
      setData(await api.get(`/api/links/${token}`, { quiet: true }))
      setError(null)
    } catch (e: any) {
      setError(e?.message || 'This link is not valid.')
    }
  }, [token])

  useEffect(() => {
    load()
  }, [load])

  // Demo shortcut for walkthroughs and screenshots: /l/<token>?code=246810 skips the code screen.
  useEffect(() => {
    const c = params.get('code')
    if (verified || !data?.link || !c || !/^\d{6}$/.test(c)) return
    api
      .post(`/api/links/${token}/verify`, { code: c }, { quiet: true })
      .then(() => {
        try {
          sessionStorage.setItem(KEY(token), '1')
        } catch {}
        setVerified(true)
      })
      .catch(() => {})
  }, [data, params, verified, token])

  const info: LinkInfo | null = useMemo(() => {
    if (!data?.link) return null
    const l = data.link
    return {
      token,
      id: l.id,
      kind: l.data.kind,
      label: l.data.label,
      subjectType: l.data.subjectType,
      subjectId: l.data.subjectId,
      personId: l.data.personId || null,
      email: l.data.email,
      name: l.data.name || data.person?.data?.name || '',
      expiresAt: l.data.expiresAt,
      verifiedAt: l.data.verifiedAt,
      rec: l,
      org: data.org?.public || null,
      orgRec: data.org || null,
      person: data.person || null,
      subject: data.subject || null,
      reload: load,
    }
  }, [data, token, load])

  const orgName = data?.org?.data?.name
  const brand = data?.org?.data?.brandColor

  if (error)
    return (
      <ExternalShell narrow>
        <Card>
          <EmptyState icon={Link2Off} title="This link can't be opened" text={error} />
        </Card>
      </ExternalShell>
    )
  if (!info) return <LoadingBlock text="Opening your link…" height={400} />

  const verify = async () => {
    const c = code.replace(/\s+/g, '')
    if (!/^\d{6}$/.test(c)) {
      toast('Enter the 6-digit code from the email', 'warning')
      return
    }
    await api.post(`/api/links/${token}/verify`, { code: c })
    try {
      sessionStorage.setItem(KEY(token), '1')
    } catch {}
    setVerified(true)
    toast('Code accepted — welcome', 'success')
  }

  if (!verified)
    return (
      <ExternalShell orgName={orgName} brand={brand} subtitle="Private link" narrow>
        <Card>
          <div className="stack" style={{ alignItems: 'center', textAlign: 'center', padding: '8px 4px 4px' }}>
            <div className="empty-icon" style={{ background: 'var(--accent-50)', color: 'var(--accent)', marginBottom: 4 }}>
              <ShieldCheck size={26} />
            </div>
            <h2 style={{ fontSize: 19 }}>Hi {info.name ? info.name.replace(/^Dr\.\s+/, '').split(' ')[0] : 'there'}</h2>
            <div className="muted">
              {orgName} asked for your help with: <strong style={{ color: 'var(--text)' }}>{info.label}</strong>
            </div>
            <div className="muted small">
              To keep this private, we sent a 6-digit code to <strong>{maskEmail(info.email)}</strong>.
            </div>
            <Callout tone="warning" icon={KeyRound}>
              Demo code:{' '}
              <span className="demo-code" onClick={() => setCode(data.demoCode || '246810')} title="Click to fill in">
                {data.demoCode || '246810'}
              </span>{' '}
              (any 6 digits work)
            </Callout>
            <div style={{ width: '100%', maxWidth: 300 }}>
              <TextInput value={code} onChange={(v) => setCode(v.replace(/[^\d]/g, '').slice(0, 6))} placeholder="••••••" className="code-input" autoFocus onEnter={verify} />
            </div>
            <Button variant="primary" size="lg" onClick={verify} disabled={code.length !== 6} style={{ minWidth: 200 }}>
              Continue
            </Button>
            <div className="muted tiny">Link expires {fmtDate(info.expiresAt)}</div>
          </div>
        </Card>
      </ExternalShell>
    )

  const hit = linkPageFor(info.kind)
  return (
    <LinkContext.Provider value={info}>
      <ExternalShell orgName={orgName} brand={brand} subtitle={`Private link for ${info.name || info.email}`}>
        {hit ? (
          <ErrorBoundary label={`${hit.module} link page`}>
            <hit.Component link={info} />
          </ErrorBoundary>
        ) : (
          <Card title={info.label} subtitle={`Requested by ${orgName}`}>
            <div className="stack">
              <Callout tone="info" title="Thanks for opening your link">
                The page for this kind of request (“{info.kind}”) is not part of this demo build yet. The privacy team can see that you opened it.
              </Callout>
              <KeyValue
                items={[
                  { label: 'For', value: info.name || info.email },
                  { label: 'About', value: info.subject?.data?.name || info.subject?.data?.title || info.subjectType },
                  { label: 'Expires', value: fmtDate(info.expiresAt) },
                  { label: 'Organisation', value: orgName },
                ]}
              />
            </div>
          </Card>
        )}
      </ExternalShell>
    </LinkContext.Provider>
  )
}
