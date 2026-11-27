// Builds the Ctx passed to module code (docs/DEMO.md §3.2).
import { makeAi } from './ai'
import { catalog } from './catalog'
import { getModules } from './registry'
import { store } from './store'
import type { Ctx, CtxUser, Link, Org, Person, Rec, Role, TaskInput, User } from './types'
import { daysFromNow, hashValue, randomToken } from './util'

export const DEMO_CODE = '246810'

export function ctxUser(u: Rec<User> | null): CtxUser | null {
  if (!u) return null
  return { id: u.id, name: u.data.name, email: u.data.email, firmRole: u.data.firmRole ?? null }
}

export function makeCtx(opts: {
  user?: Rec<User> | CtxUser | null
  role?: Role
  org?: Rec<Org> | null
  link?: Rec<Link>
  person?: Rec<Person> | null
  actor?: string
}): Ctx {
  const u: any = opts.user || null
  const user: CtxUser | null = u ? ('data' in u ? ctxUser(u) : u) : null
  const org = opts.org ?? null
  const actor = opts.actor || user?.name || opts.person?.data?.name || opts.link?.data?.name || 'System'
  const orgId = org?.id ?? null

  const mail: Ctx['mail'] = (to, subject, body, mopts) => {
    store.create('outbox', orgId, { to, subject, body, kind: mopts?.kind || 'notice', link: mopts?.link || null, orgName: org?.data?.name || null }, { silent: true })
  }

  const ctx: Ctx = {
    now: new Date(),
    user,
    role: opts.role || 'public',
    org,
    link: opts.link,
    person: opts.person ?? null,
    actor,
    store,
    mail,
    createLink(l) {
      const token = randomToken(24)
      const link = store.create<Link>(
        'link',
        orgId,
        {
          token,
          kind: l.kind,
          subjectType: l.subjectType,
          subjectId: l.subjectId,
          personId: l.personId || null,
          email: l.email,
          name: l.name || '',
          label: l.label,
          expiresAt: daysFromNow(l.days ?? 14),
          revoked: false,
          verifiedAt: null,
        },
        { actor },
      )
      const url = `/l/${token}`
      const who = l.name ? l.name.replace(/^(Dr|Mr|Mrs|Ms|Prof)\.?\s+/i, '').split(' ')[0] : 'there'
      const orgName = org?.data?.name || 'Secomp'
      mail(
        l.email,
        `${orgName}: ${l.label}`,
        `Hi ${who},\n\n${actor} from ${orgName} has asked for your help: **${l.label}**.\n\nOpen your private link to get started — no account or password needed:\n\n[Open your private link](${url})\n\nFor your security we'll send a one-time code to this email address when you open the link. The link expires in ${l.days ?? 14} days.\n\nThank you,\nThe ${orgName} privacy team`,
        { kind: `link:${l.kind}`, link: url },
      )
      return { url, token, link }
    },
    ai: makeAi(() => orgId, () => actor),
    catalog,
    modules: getModules(),
    task(t: TaskInput) {
      return store.create('task', orgId, { detail: '', priority: 'normal', ...t, status: 'open' }, { actor })
    },
    hash: hashValue,
  }
  return ctx
}
