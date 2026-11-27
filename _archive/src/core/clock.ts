/**
 * Time comes from an injectable clock so every rule that depends on "now" is testable
 * (SPEC 1.7). Never call `new Date()` for business time; use `ctx.clock.now()`.
 */

export interface Clock {
  now(): Date;
}

export const systemClock: Clock = {
  now: () => new Date(),
};

export interface TestClock extends Clock {
  /** Jump to an absolute time. */
  set(time: Date | string | number): void;
  /** Move forward (or back, with a negative value) by milliseconds. */
  advance(ms: number): void;
  /** Convenience: advance by whole days. */
  advanceDays(days: number): void;
}

/** 2026-10-21 10:00 in India (04:30 UTC) — a fixed, realistic default for tests. */
export const DEFAULT_TEST_TIME = '2026-10-21T04:30:00.000Z';

export function testClock(start: Date | string | number = DEFAULT_TEST_TIME): TestClock {
  let current = toMs(start);
  return {
    now: () => new Date(current),
    set: (time) => {
      current = toMs(time);
    },
    advance: (ms) => {
      current += ms;
    },
    advanceDays: (days) => {
      current += days * DAY;
    },
  };
}

function toMs(time: Date | string | number): number {
  const ms = time instanceof Date ? time.getTime() : typeof time === 'number' ? time : Date.parse(time);
  if (!Number.isFinite(ms)) throw new Error(`Invalid time: ${String(time)}`);
  return ms;
}

export const SECOND = 1000;
export const MINUTE = 60 * SECOND;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

/** ISO-8601 UTC timestamp of the clock's now, e.g. '2026-10-21T04:30:00.000Z'. */
export function nowIso(clock: Clock): string {
  return clock.now().toISOString();
}

export function addMs(date: Date, ms: number): Date {
  return new Date(date.getTime() + ms);
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY);
}

// ─── Time zones ────────────────────────────────────────────────────────────
// Org-facing dates (due dates, "daily at 08:00") are in a named IANA zone, default Asia/Kolkata.

export interface ZonedParts {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number; // 0-23
  minute: number;
  second: number;
  /** 1 = Monday … 7 = Sunday (ISO). */
  weekday: number;
}

const formatters = new Map<string, Intl.DateTimeFormat>();
const WEEKDAYS: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      weekday: 'short',
    });
    formatters.set(timeZone, f);
  }
  return f;
}

/** Wall-clock parts of an instant in a time zone. Throws RangeError for an unknown zone. */
export function zonedParts(date: Date, timeZone: string): ZonedParts {
  const parts: Record<string, string> = {};
  for (const p of formatterFor(timeZone).formatToParts(date)) parts[p.type] = p.value;
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
    weekday: WEEKDAYS[parts.weekday ?? 'Mon'] ?? 1,
  };
}

/** 'YYYY-MM-DD' of an instant in a time zone. */
export function zonedDate(date: Date, timeZone: string): string {
  const p = zonedParts(date, timeZone);
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)}`;
}

/** True if the zone name is a valid IANA zone in this runtime. */
export function isValidTimeZone(timeZone: string): boolean {
  try {
    formatterFor(timeZone);
    return true;
  } catch {
    return false;
  }
}

/**
 * The UTC instant of a wall-clock time in a zone (e.g. 2027-05-13 00:00 in Asia/Kolkata).
 * Handles DST by correcting with the zone's offset at the candidate instant.
 */
export function zonedTimeToUtc(
  wall: { year: number; month: number; day: number; hour?: number; minute?: number; second?: number },
  timeZone: string,
): Date {
  const asUtc = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour ?? 0, wall.minute ?? 0, wall.second ?? 0);
  let guess = asUtc;
  // Two passes settle DST transitions for every real zone.
  for (let i = 0; i < 2; i++) {
    const p = zonedParts(new Date(guess), timeZone);
    const seen = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    guess += asUtc - seen;
  }
  return new Date(guess);
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}
