/**
 * Database access: bun:sqlite with WAL, foreign keys ON and a busy timeout.
 *
 * Rules (SPEC 4.2):
 *  - Keep SQL simple and portable (a PostgreSQL move is planned): standard DDL, `?` parameters,
 *    UPSERT via `ON CONFLICT`, JSON stored as TEXT. No SQLite-only tricks beyond JSON functions.
 *  - Every tenant table has `org_id TEXT NOT NULL` + an index on it; always filter by it
 *    (use `defineTable` in repo.ts so forgetting the scope is hard).
 *  - Migrations are append-only and keyed by owner ('core', 'core.<area>', or a module id).
 *  - `tx()` takes a synchronous callback. Never `await` inside a transaction.
 */
import { Database } from 'bun:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { sha256Hex } from './crypto.ts';
import type { Logger } from './log.ts';

export type Db = Database;

/** Values bun:sqlite can bind. Booleans bind as 1/0. */
export type SqlValue = string | number | bigint | boolean | null | Uint8Array;

/** Opens (creating if needed) a database. Pass ':memory:' for an in-memory database (tests). */
export function openDb(path: string): Db {
  if (path !== ':memory:' && !path.startsWith('file:')) mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path, { create: true, strict: true });
  if (path !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL');
    db.exec('PRAGMA synchronous = NORMAL');
  }
  db.exec('PRAGMA foreign_keys = ON');
  db.exec('PRAGMA busy_timeout = 5000');
  return db;
}

// ─── Transactions ──────────────────────────────────────────────────────────

/**
 * Runs `fn` in a transaction (a SAVEPOINT when nested) and returns its result. If `fn` throws,
 * everything it wrote is rolled back and the error is rethrown.
 *
 * `fn` must be synchronous: bun:sqlite statements are synchronous, and awaiting inside a
 * transaction would let other requests' writes interleave with it. Do async work (AI calls,
 * `ctx.emit`) before or after `tx()`.
 */
export function tx<T>(db: Db, fn: () => T): T {
  return db.transaction(() => {
    const result = fn();
    if (result !== null && typeof result === 'object' && typeof (result as { then?: unknown }).then === 'function') {
      throw new Error('tx() callback returned a Promise; transactions must be synchronous (do async work outside tx).');
    }
    return result;
  })();
}

// ─── JSON / boolean column helpers ─────────────────────────────────────────

/** Serialises a value for a JSON TEXT column. `undefined` is stored as JSON null. */
export function toJson(value: unknown): string {
  return JSON.stringify(value === undefined ? null : value);
}

/** Parses a JSON TEXT column; returns `fallback` for NULL, empty or invalid text. */
export function fromJson<T>(text: string | null | undefined, fallback: T): T {
  if (text === null || text === undefined || text === '') return fallback;
  try {
    const parsed = JSON.parse(text) as T | null;
    return parsed === null ? fallback : parsed;
  } catch {
    return fallback;
  }
}

/** INTEGER 0/1 (or NULL) → boolean. */
export function fromBool(value: unknown): boolean {
  return value === 1 || value === true || value === '1' || value === 1n;
}

/** boolean → INTEGER 0/1 for binding. */
export function toBool(value: unknown): 0 | 1 {
  return value ? 1 : 0;
}

/** `?, ?, ?` for an IN (...) list of n values (n ≥ 1). */
export function placeholders(n: number): string {
  if (n < 1) throw new Error('placeholders() needs at least one value; guard empty lists before querying.');
  return new Array(n).fill('?').join(', ');
}

// ─── Constraint errors ─────────────────────────────────────────────────────

function sqliteCode(err: unknown): string {
  const code = (err as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code : '';
}

export function isUniqueViolation(err: unknown): boolean {
  const code = sqliteCode(err);
  return code === 'SQLITE_CONSTRAINT_UNIQUE' || code === 'SQLITE_CONSTRAINT_PRIMARYKEY';
}

export function isForeignKeyViolation(err: unknown): boolean {
  return sqliteCode(err) === 'SQLITE_CONSTRAINT_FOREIGNKEY';
}

export function isConstraintViolation(err: unknown): boolean {
  return sqliteCode(err).startsWith('SQLITE_CONSTRAINT');
}

// ─── Migrations ────────────────────────────────────────────────────────────

export interface Migration {
  /** Positive integer, strictly increasing within one owner. Never renumber or edit an applied one. */
  version: number;
  /** Short description for humans, e.g. 'create ropa_versions'. */
  name?: string;
  /** One or more SQL statements separated by semicolons. */
  sql: string;
}

const MIGRATIONS_TABLE = `
CREATE TABLE IF NOT EXISTS schema_migrations (
  owner TEXT NOT NULL,
  version INTEGER NOT NULL,
  name TEXT,
  checksum TEXT,
  applied_at TEXT NOT NULL,
  PRIMARY KEY (owner, version)
)`;

/** Owner names: 'core', 'core.<area>' (identity, spine, ...) or a module id ('ropa'). */
const OWNER_RE = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)?$/;

export interface MigrateOptions {
  log?: Logger;
  now?: () => Date;
}

/**
 * Applies the not-yet-applied migrations of one owner, each in its own transaction, and records
 * them in schema_migrations(owner, version). Idempotent: running it again applies nothing.
 * Returns the versions applied by this call.
 *
 * Throws when versions are not strictly increasing, or when an unapplied migration is older than
 * the newest applied one (migrations are append-only). Warns when an applied migration's SQL
 * changed since it ran.
 */
export function runMigrations(db: Db, owner: string, migrations: readonly Migration[], opts: MigrateOptions = {}): number[] {
  if (!OWNER_RE.test(owner)) throw new Error(`Invalid migration owner "${owner}"`);
  db.exec(MIGRATIONS_TABLE);

  let previous = 0;
  for (const m of migrations) {
    if (!Number.isInteger(m.version) || m.version < 1) {
      throw new Error(`Migration ${owner} v${m.version}: version must be a positive integer`);
    }
    if (m.version <= previous) {
      throw new Error(`Migrations of ${owner} must have strictly increasing versions (v${m.version} after v${previous})`);
    }
    previous = m.version;
  }

  const appliedRows = db
    .query<{ version: number; checksum: string | null }, [string]>(
      'SELECT version, checksum FROM schema_migrations WHERE owner = ?',
    )
    .all(owner);
  const applied = new Map(appliedRows.map((r) => [r.version, r.checksum]));
  const newestApplied = appliedRows.reduce((max, r) => Math.max(max, r.version), 0);
  const now = opts.now ?? (() => new Date());
  const done: number[] = [];

  for (const m of migrations) {
    const checksum = sha256Hex(m.sql.trim());
    if (applied.has(m.version)) {
      const recorded = applied.get(m.version);
      if (recorded && recorded !== checksum) {
        opts.log?.warn('Applied migration changed since it ran; migrations are append-only — add a new version instead', {
          owner,
          version: m.version,
        });
      }
      continue;
    }
    if (m.version < newestApplied) {
      throw new Error(
        `Migration ${owner} v${m.version} is older than the newest applied v${newestApplied}; migrations are append-only`,
      );
    }
    tx(db, () => {
      db.exec(m.sql);
      db.query('INSERT INTO schema_migrations (owner, version, name, checksum, applied_at) VALUES (?, ?, ?, ?, ?)').run(
        owner,
        m.version,
        m.name ?? null,
        checksum,
        now().toISOString(),
      );
    });
    done.push(m.version);
    opts.log?.debug('Applied migration', { owner, version: m.version, name: m.name });
  }
  return done;
}

/** Applied versions per owner (diagnostics and tests). */
export function appliedMigrations(db: Db, owner?: string): Array<{ owner: string; version: number; name: string | null }> {
  db.exec(MIGRATIONS_TABLE);
  if (owner) {
    return db
      .query<{ owner: string; version: number; name: string | null }, [string]>(
        'SELECT owner, version, name FROM schema_migrations WHERE owner = ? ORDER BY version',
      )
      .all(owner);
  }
  return db
    .query<{ owner: string; version: number; name: string | null }, []>(
      'SELECT owner, version, name FROM schema_migrations ORDER BY owner, version',
    )
    .all();
}
