/**
 * Who may call a route (SPEC 4.5) and who is calling (the Actor).
 *
 * This file is the POLICY: role names, access levels and which roles pass which level.
 * The tenancy service (src/core/tenancy, owner core-f2) does the LOOKUPS — session cookie → user,
 * membership → role, link session → link — and applies this policy in `resolveAccess`.
 */

// ─── Roles ─────────────────────────────────────────────────────────────────

/** Role of a user inside one client organisation. */
export type OrgRole = 'privacy_manager' | 'privacy_analyst' | 'auditor' | 'executive';
export const ORG_ROLES: readonly OrgRole[] = ['privacy_manager', 'privacy_analyst', 'auditor', 'executive'];

/** Role of a user at the firm (consultancy). Client staff have no firm role. */
export type FirmRole = 'firm_admin' | 'firm_user';
export const FIRM_ROLES: readonly FirmRole[] = ['firm_admin', 'firm_user'];

// ─── Access specs ──────────────────────────────────────────────────────────

/** Levels for organisation routes. */
export type OrgLevel = 'read' | 'write' | 'approve' | 'admin' | 'audit';

/** Levels for firm routes. 'content' = users with the content_editor flag (catalog approvals). */
export type FirmLevel = 'admin' | 'user' | 'content';

/**
 * Cross-origin access for a public endpoint embedded on a client's own website (consent).
 *  - `{ orgAllowedOrigins: true }`: the org's `settings.consent_allowed_origins`.
 *  - `{ origins: fn }`: a module-provided resolver (e.g. the consent banner's allowed origins).
 * The route path must contain `:orgSlug`.
 */
export type CorsSpec =
  | { orgAllowedOrigins: true }
  | { origins: (ctx: import('./context.ts').Ctx) => readonly string[] | Promise<readonly string[]> };

export type AuthenticatedAccess = {
  kind: 'authenticated';
  /**
   * Reachable while the account still has setup steps pending (must change password, must enrol
   * MFA). Only /api/me, sign-out, password change and MFA enrolment set this.
   */
  allowSetupPending?: boolean;
};
export type FirmAccess = { kind: 'firm'; level: FirmLevel };
export type OrgAccess = {
  kind: 'org';
  level: OrgLevel;
  /** Executives pass 'read' routes only when this is true (board dashboards, reports). */
  executiveOk?: boolean;
};
export type LinkAccess = { kind: 'link'; linkKinds: readonly string[] };
export type EmployeeAccess = { kind: 'employee' };
export type PublicAccess = { kind: 'public'; cors?: CorsSpec };

/**
 * Every route declares one. A route without `access` does not compile.
 *
 * | spec                                   | passes                                                        |
 * | -------------------------------------- | ------------------------------------------------------------- |
 * | { kind: 'authenticated' }              | any signed-in user                                            |
 * | { kind: 'firm', level }                | firm admins / firm users / content editors of the firm        |
 * | { kind: 'org', level: 'read' }         | manager, analyst, auditor, executive (exec: executiveOk only) |
 * | { kind: 'org', level: 'write' }        | privacy_manager, privacy_analyst                              |
 * | { kind: 'org', level: 'approve' }      | privacy_manager                                               |
 * | { kind: 'org', level: 'admin' }        | privacy_manager                                               |
 * | { kind: 'org', level: 'audit' }        | auditor, privacy_manager                                      |
 * | { kind: 'link', linkKinds }            | a verified link session of one of those kinds                 |
 * | { kind: 'employee' }                   | an employee portal session of the :orgSlug org                |
 * | { kind: 'public', cors? }              | anyone; org resolved from :orgSlug when present               |
 *
 * Firm admins act on every org of their firm with privacy_manager powers.
 */
export type AccessSpec = AuthenticatedAccess | FirmAccess | OrgAccess | LinkAccess | EmployeeAccess | PublicAccess;

/** Org roles that pass each org level (before the executiveOk rule). */
export const ORG_LEVEL_ROLES: Readonly<Record<OrgLevel, readonly OrgRole[]>> = {
  read: ['privacy_manager', 'privacy_analyst', 'auditor', 'executive'],
  write: ['privacy_manager', 'privacy_analyst'],
  approve: ['privacy_manager'],
  admin: ['privacy_manager'],
  audit: ['auditor', 'privacy_manager'],
};

/** Does an (effective) org role pass an org access spec? */
export function orgRoleAllows(role: OrgRole, spec: Pick<OrgAccess, 'level' | 'executiveOk'>): boolean {
  if (role === 'executive') return spec.level === 'read' && spec.executiveOk === true;
  return ORG_LEVEL_ROLES[spec.level].includes(role);
}

/** Does a firm user pass a firm level? Content editing needs the flag, not just a firm role. */
export function firmAllows(user: { firmRole: FirmRole | null; contentEditor: boolean }, level: FirmLevel): boolean {
  if (!user.firmRole) return false;
  if (level === 'admin') return user.firmRole === 'firm_admin';
  if (level === 'content') return user.contentEditor;
  return true;
}

/** Effective org role of a firm admin on any org of their firm. */
export const FIRM_ADMIN_ORG_ROLE: OrgRole = 'privacy_manager';

/** Step-up (fresh code) validity for routes marked `stepUp: true`. */
export const STEP_UP_WINDOW_MS = 10 * 60 * 1000;

// ─── Actors ────────────────────────────────────────────────────────────────

/** A signed-in user (full account). */
export interface UserActor {
  type: 'user';
  userId: string;
  email: string;
  name: string;
  firmId: string | null;
  firmRole: FirmRole | null;
  contentEditor: boolean;
  sessionId: string;
  /** Last time this session proved MFA possession (sign-in second step or step-up), ISO; null if never. */
  mfaVerifiedAt: string | null;
  /** Last step-up (fresh TOTP) on this session, ISO; null if never. */
  stepUpAt: string | null;
}

/** A holder of a private link, after verifying the emailed code. */
export interface LinkActor {
  type: 'link';
  linkId: string;
  linkKind: string;
  orgId: string;
  subjectType: string;
  subjectId: string;
  personId: string | null;
  email: string;
  /** Free-text role shown to the holder ('Head of department'). */
  role: string | null;
  linkSessionId: string;
  /** When the code that opened this link session was verified, ISO. */
  verifiedAt: string;
  /** Last fresh code on this link session, ISO (signing needs one within STEP_UP_WINDOW_MS). */
  stepUpAt: string | null;
}

/** An employee in the employee portal (email code, no account). */
export interface EmployeeActor {
  type: 'employee';
  orgId: string;
  personId: string;
  email: string;
  name: string;
  sessionId: string;
}

/** Anyone, unauthenticated. */
export interface PublicActor {
  type: 'public';
}

/** The platform itself: jobs, event handlers, scripts. */
export interface SystemActor {
  type: 'system';
  /** What is acting, e.g. 'job:ropa.reminders', 'event:activity.changed→dpia', 'script:create-admin'. */
  label: string;
}

export type Actor = UserActor | LinkActor | EmployeeActor | PublicActor | SystemActor;

/** The actor_type stored in the audit log. */
export type ActorType = Actor['type'];

/** Stable id of an actor for audit/rate limits (user id, link id, person id, or null). */
export function actorId(actor: Actor): string | null {
  switch (actor.type) {
    case 'user':
      return actor.userId;
    case 'link':
      return actor.linkId;
    case 'employee':
      return actor.personId;
    case 'public':
      return null;
    case 'system':
      return actor.label;
  }
}

/** Human label for the audit log: 'Rhea Dsouza <rhea@…>', 'process_owner link (sahil@…)', 'system: job:x'. */
export function actorLabel(actor: Actor): string {
  switch (actor.type) {
    case 'user':
      return actor.name ? `${actor.name} <${actor.email}>` : actor.email;
    case 'link':
      return `${actor.role ?? actor.linkKind} via link (${actor.email})`;
    case 'employee':
      return `${actor.name || 'Employee'} <${actor.email}> (employee portal)`;
    case 'public':
      return 'public visitor';
    case 'system':
      return `system: ${actor.label}`;
  }
}

/** True when the actor refreshed its code/MFA within the step-up window. */
export function hasFreshStepUp(actor: Actor, now: Date): boolean {
  const at = actor.type === 'user' || actor.type === 'link' ? actor.stepUpAt : null;
  if (!at) return false;
  const age = now.getTime() - Date.parse(at);
  return age >= 0 && age <= STEP_UP_WINDOW_MS;
}

export const PUBLIC_ACTOR: PublicActor = Object.freeze({ type: 'public' });

export function systemActor(label = 'system'): SystemActor {
  return { type: 'system', label };
}
