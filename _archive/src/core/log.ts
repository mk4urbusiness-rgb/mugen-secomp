/**
 * Structured logging. Production writes one JSON object per line to stderr; development writes a
 * readable line; tests use `memoryLogger()` so assertions can look at what was logged.
 *
 * Never log personal data, passwords, tokens or codes. Log ids and counts instead.
 */

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface LogEntry {
  level: LogLevel;
  msg: string;
  at: string;
  data: Record<string, unknown>;
}

export interface Logger {
  debug(msg: string, data?: Record<string, unknown>): void;
  info(msg: string, data?: Record<string, unknown>): void;
  warn(msg: string, data?: Record<string, unknown>): void;
  error(msg: string, data?: Record<string, unknown>): void;
  /** A logger that adds `bindings` to every entry (e.g. `{ requestId }`, `{ module: 'ropa' }`). */
  child(bindings: Record<string, unknown>): Logger;
}

const ORDER: Record<LogLevel | 'silent', number> = { debug: 10, info: 20, warn: 30, error: 40, silent: 100 };

/** Turns Error values into plain data so they survive JSON.stringify. */
export function serializeError(err: unknown): Record<string, unknown> {
  if (err instanceof Error) {
    const out: Record<string, unknown> = { name: err.name, message: err.message, stack: err.stack };
    const code = (err as { code?: unknown }).code;
    if (code !== undefined) out.code = code;
    if (err.cause !== undefined) out.cause = serializeError(err.cause);
    return out;
  }
  return { value: String(err) };
}

function normalize(data: Record<string, unknown> | undefined): Record<string, unknown> {
  if (!data) return {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) out[k] = v instanceof Error ? serializeError(v) : v;
  return out;
}

type Sink = (entry: LogEntry) => void;

function makeLogger(sink: Sink, minLevel: LogLevel | 'silent', bindings: Record<string, unknown>): Logger {
  const emit = (level: LogLevel, msg: string, data?: Record<string, unknown>) => {
    if (ORDER[level] < ORDER[minLevel]) return;
    sink({ level, msg, at: new Date().toISOString(), data: { ...bindings, ...normalize(data) } });
  };
  return {
    debug: (msg, data) => emit('debug', msg, data),
    info: (msg, data) => emit('info', msg, data),
    warn: (msg, data) => emit('warn', msg, data),
    error: (msg, data) => emit('error', msg, data),
    child: (more) => makeLogger(sink, minLevel, { ...bindings, ...more }),
  };
}

export function consoleLogger(opts: { level?: LogLevel | 'silent'; json?: boolean } = {}): Logger {
  const json = opts.json ?? false;
  const sink: Sink = (e) => {
    if (json) {
      process.stderr.write(`${JSON.stringify({ level: e.level, msg: e.msg, at: e.at, ...e.data })}\n`);
      return;
    }
    const extra = Object.keys(e.data).length ? ` ${safeStringify(e.data)}` : '';
    const line = `${e.at.slice(11, 19)} ${e.level.toUpperCase().padEnd(5)} ${e.msg}${extra}`;
    if (e.level === 'error' || e.level === 'warn') console.error(line);
    else console.log(line);
  };
  return makeLogger(sink, opts.level ?? 'info', {});
}

export interface MemoryLogger extends Logger {
  readonly entries: LogEntry[];
  clear(): void;
  /** Entries at or above a level, optionally whose message contains `text`. */
  find(level: LogLevel, text?: string): LogEntry[];
}

/** Collects entries in memory (tests). Set `echo` to also print warnings and errors. */
export function memoryLogger(opts: { echo?: boolean } = {}): MemoryLogger {
  const entries: LogEntry[] = [];
  const sink: Sink = (e) => {
    entries.push(e);
    if (opts.echo && ORDER[e.level] >= ORDER.warn) console.error(`[${e.level}] ${e.msg}`, safeStringify(e.data));
  };
  const base = makeLogger(sink, 'debug', {});
  return {
    ...base,
    entries,
    clear: () => {
      entries.length = 0;
    },
    find: (level, text) =>
      entries.filter((e) => ORDER[e.level] >= ORDER[level] && (text === undefined || e.msg.includes(text))),
  };
}

export const silentLogger: Logger = makeLogger(() => {}, 'silent', {});

function safeStringify(value: unknown): string {
  try {
    return JSON.stringify(value);
  } catch {
    return '[unserialisable]';
  }
}
