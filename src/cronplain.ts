#!/usr/bin/env node
/**
 * cronplain: explain a cron expression in plain English and show when it will next run.
 * No runtime dependencies.
 */

import { pathToFileURL } from "node:url";

export class CronError extends Error {}

export interface Field {
  values: number[]; // every value the field matches, sorted
  any: boolean; // the field was "*"
  step: number | null; // n when the field was "*/n"
}

export interface Schedule {
  minute: Field;
  hour: Field;
  day: Field;
  month: Field;
  weekday: Field;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const MACROS: Record<string, string> = {
  "@hourly": "0 * * * *",
  "@daily": "0 0 * * *",
  "@midnight": "0 0 * * *",
  "@weekly": "0 0 * * 0",
  "@monthly": "0 0 1 * *",
  "@yearly": "0 0 1 1 *",
  "@annually": "0 0 1 1 *",
};

function parseField(name: string, raw: string, min: number, max: number, names: string[] = []): Field {
  const lookup = (token: string): number => {
    const index = names.findIndex((n) => n.slice(0, 3).toLowerCase() === token.toLowerCase());
    if (index >= 0) return index + min;
    if (!/^\d+$/.test(token)) throw new CronError(`${name}: "${token}" is not a number`);
    const value = Number(token);
    // Cron allows 7 as a second way to write Sunday.
    if (name === "weekday" && value === 7) return 0;
    if (value < min || value > max) throw new CronError(`${name}: ${value} is out of range ${min}-${max}`);
    return value;
  };

  const found = new Set<number>();
  for (const part of raw.split(",")) {
    const match = /^(\*|[a-z0-9]+)(?:-([a-z0-9]+))?(?:\/(\d+))?$/i.exec(part);
    if (!match) throw new CronError(`${name}: cannot read "${part}"`);
    const [, first, last, stepText] = match;
    const step = stepText === undefined ? 1 : Number(stepText);
    if (step < 1) throw new CronError(`${name}: a step must be 1 or more`);
    let from = min;
    let to = max;
    if (first !== "*") {
      from = lookup(first!);
      to = last === undefined ? (stepText === undefined ? from : max) : lookup(last);
      if (to < from) throw new CronError(`${name}: range "${part}" runs backwards`);
    }
    for (let value = from; value <= to; value += step) found.add(value);
  }
  const stepOnly = /^\*\/(\d+)$/.exec(raw);
  return { values: [...found].sort((a, b) => a - b), any: raw === "*", step: stepOnly ? Number(stepOnly[1]) : null };
}

export function parse(expression: string): Schedule {
  const text = expression.trim();
  const parts = (MACROS[text.toLowerCase()] ?? text).split(/\s+/);
  if (text.startsWith("@") && !MACROS[text.toLowerCase()]) throw new CronError(`"${text}" is not a shortcut cron knows`);
  if (parts.length !== 5) throw new CronError(`expected 5 fields (minute hour day month weekday), got ${parts.length}`);
  const [minute, hour, day, month, weekday] = parts as [string, string, string, string, string];
  return {
    minute: parseField("minute", minute, 0, 59),
    hour: parseField("hour", hour, 0, 23),
    day: parseField("day", day, 1, 31),
    month: parseField("month", month, 1, 12, MONTHS),
    weekday: parseField("weekday", weekday, 0, 6, DAYS),
  };
}

const pad = (n: number): string => String(n).padStart(2, "0");

function list(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

/** Turn [1,2,3,5] into ["1 through 3", "5"]: runs of three or more read as a range. */
function spans(values: number[], name: (n: number) => string): string[] {
  const out: string[] = [];
  for (let i = 0; i < values.length; ) {
    let j = i;
    while (j + 1 < values.length && values[j + 1] === values[j]! + 1) j++;
    if (j - i >= 2) out.push(`${name(values[i]!)} through ${name(values[j]!)}`);
    else for (let k = i; k <= j; k++) out.push(name(values[k]!));
    i = j + 1;
  }
  return out;
}

function describeTime({ minute, hour }: Schedule): string {
  const m = minute.values;
  const h = hour.values;
  if (minute.any && hour.any) return "Every minute";
  if (minute.step && hour.any) return `Every ${minute.step} minutes`;
  if (m.length === 1 && hour.any) return m[0] === 0 ? "Every hour, on the hour" : `At ${m[0]} minutes past every hour`;
  if (m.length === 1 && hour.step) return m[0] === 0 ? `Every ${hour.step} hours` : `Every ${hour.step} hours, at ${m[0]} minutes past`;
  if (m.length === 1 && h.length <= 6) return `At ${list(h.map((x) => `${pad(x)}:${pad(m[0]!)}`))}`;
  const hours = `${h.length === 1 ? "hour" : "hours"} ${list(spans(h, String))}`;
  if (minute.any) return `Every minute during ${hours}`;
  if (minute.step) return `Every ${minute.step} minutes during ${hours}`;
  return `At ${m.length === 1 ? "minute" : "minutes"} ${list(spans(m, String))} past ${hours}`;
}

function describeDays({ day, weekday, month }: Schedule): string[] {
  const parts: string[] = [];
  const onDay = day.step ? `every ${day.step} days` : `on ${day.values.length === 1 ? "day" : "days"} ${list(spans(day.values, String))} of the month`;
  const weekSpans = spans(weekday.values, (n) => DAYS[n]!);
  const onWeekday = weekSpans.length === 1 && weekSpans[0]!.includes(" through ") ? weekSpans[0]! : `on ${list(weekSpans)}`;
  // When both are restricted, cron runs if EITHER matches.
  if (!day.any && !weekday.any) parts.push(`${onDay} or ${onWeekday.startsWith("on ") ? onWeekday : `on ${onWeekday}`}`);
  else if (!day.any) parts.push(onDay);
  else if (!weekday.any) parts.push(onWeekday);
  if (month.step) parts.push(`every ${month.step} months`);
  else if (!month.any) parts.push(`in ${list(spans(month.values, (n) => MONTHS[n - 1]!))}`);
  return parts;
}

/** A plain-English sentence for the schedule, without a trailing full stop. */
export function describe(expression: string): string {
  const schedule = parse(expression);
  return [describeTime(schedule), ...describeDays(schedule)].join(", ");
}

/** The next `count` times the schedule fires after `from`. Times are local unless `utc` is set. */
export function next(expression: string, from: Date, count = 1, utc = false): Date[] {
  const s = parse(expression);
  const get = utc
    ? { mo: (d: Date) => d.getUTCMonth() + 1, day: (d: Date) => d.getUTCDate(), wd: (d: Date) => d.getUTCDay(), h: (d: Date) => d.getUTCHours(), mi: (d: Date) => d.getUTCMinutes() }
    : { mo: (d: Date) => d.getMonth() + 1, day: (d: Date) => d.getDate(), wd: (d: Date) => d.getDay(), h: (d: Date) => d.getHours(), mi: (d: Date) => d.getMinutes() };
  const dayMatches = (d: Date): boolean => {
    const byDate = s.day.values.includes(get.day(d));
    const byWeekday = s.weekday.values.includes(get.wd(d));
    return !s.day.any && !s.weekday.any ? byDate || byWeekday : byDate && byWeekday;
  };

  const t = new Date(from.getTime());
  if (utc) t.setUTCSeconds(0, 0);
  else t.setSeconds(0, 0);
  t.setTime(t.getTime() + 60_000); // strictly after `from`

  const results: Date[] = [];
  // Skip ahead by the largest unit that does not match, so sparse schedules stay fast.
  for (let guard = 0; results.length < count; guard++) {
    if (guard > 200_000) throw new CronError("this schedule never runs");
    if (!s.month.values.includes(get.mo(t))) {
      if (utc) t.setUTCMonth(t.getUTCMonth() + 1, 1), t.setUTCHours(0, 0, 0, 0);
      else t.setMonth(t.getMonth() + 1, 1), t.setHours(0, 0, 0, 0);
    } else if (!dayMatches(t)) {
      if (utc) t.setUTCDate(t.getUTCDate() + 1), t.setUTCHours(0, 0, 0, 0);
      else t.setDate(t.getDate() + 1), t.setHours(0, 0, 0, 0);
    } else if (!s.hour.values.includes(get.h(t))) {
      if (utc) t.setUTCHours(t.getUTCHours() + 1, 0, 0, 0);
      else t.setHours(t.getHours() + 1, 0, 0, 0);
    } else {
      if (s.minute.values.includes(get.mi(t))) results.push(new Date(t.getTime()));
      t.setTime(t.getTime() + 60_000);
    }
  }
  return results;
}

function format(d: Date, utc: boolean): string {
  const [y, mo, day, h, mi, wd] = utc
    ? [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCDay()]
    : [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes(), d.getDay()];
  return `${y}-${pad(mo)}-${pad(day)} ${pad(h)}:${pad(mi)} ${DAYS[wd]!.slice(0, 3)}`;
}

export function main(argv: string[], now: Date = new Date(), write: (line: string) => void = console.log): number {
  const utc = argv.includes("--utc");
  let count = 3;
  const positional: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--next") count = Number(argv[++i]);
    else if (!argv[i]!.startsWith("--")) positional.push(argv[i]!);
  }
  const expression = positional.join(" "); // so the expression also works unquoted
  if (!expression || argv.includes("--help") || !Number.isInteger(count) || count < 0) {
    write('usage: cronplain "<minute hour day month weekday>" [--next N] [--utc]');
    return 2;
  }
  try {
    write(describe(expression));
    if (count > 0) {
      write(`Next runs (${utc ? "UTC" : "local time"}):`);
      for (const run of next(expression, now, count, utc)) write(`  ${format(run, utc)}`);
    }
    return 0;
  } catch (error) {
    if (!(error instanceof CronError)) throw error;
    write(`cronplain: ${error.message}`);
    return 2;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(process.argv.slice(2));
}
