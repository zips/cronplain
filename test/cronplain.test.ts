import assert from "node:assert/strict";
import { test } from "node:test";

import { CronError, describe, main, next, parse } from "../src/cronplain.ts";

const iso = (dates: Date[]): string[] => dates.map((d) => d.toISOString().slice(0, 16));
const from = new Date("2026-12-16T10:30:00Z"); // a Wednesday

test("describes common schedules the way a person would say them", () => {
  const cases: Record<string, string> = {
    "* * * * *": "Every minute",
    "*/15 * * * *": "Every 15 minutes",
    "0 * * * *": "Every hour, on the hour",
    "30 * * * *": "At 30 minutes past every hour",
    "0 */2 * * *": "Every 2 hours",
    "0 9 * * *": "At 09:00",
    "0 9,17 * * *": "At 09:00 and 17:00",
    "0 9 * * 1-5": "At 09:00, Monday through Friday",
    "30 2 1 * *": "At 02:30, on day 1 of the month",
    "0 0 1,15 * *": "At 00:00, on days 1 and 15 of the month",
    "0 8 * * mon,wed,fri": "At 08:00, on Monday, Wednesday and Friday",
    "0 0 * * 0": "At 00:00, on Sunday",
    "0 0 1 1 *": "At 00:00, on day 1 of the month, in January",
    "0 12 * jun-aug *": "At 12:00, in June through August",
    "*/10 9-17 * * 1-5": "Every 10 minutes during hours 9 through 17, Monday through Friday",
    "* 3 * * *": "Every minute during hour 3",
    "0 0 13 * 5": "At 00:00, on day 13 of the month or on Friday",
    "0 6 */2 * *": "At 06:00, every 2 days",
    "@daily": "At 00:00",
    "@weekly": "At 00:00, on Sunday",
  };
  for (const [expression, expected] of Object.entries(cases)) assert.equal(describe(expression), expected, expression);
});

test("parses lists, ranges, steps, names and 7 for Sunday", () => {
  const s = parse("1-10/3,59 0 * JAN,dec 7");
  assert.deepEqual(s.minute.values, [1, 4, 7, 10, 59]);
  assert.deepEqual(s.month.values, [1, 12]);
  assert.deepEqual(s.weekday.values, [0]);
  assert.deepEqual(parse("5/20 * * * *").minute.values, [5, 25, 45]);
});

test("says which field is wrong", () => {
  const bad: Record<string, RegExp> = {
    "* * * *": /expected 5 fields.*got 4/,
    "60 * * * *": /minute: 60 is out of range 0-59/,
    "* 25 * * *": /hour: 25 is out of range 0-23/,
    "* * 0 * *": /day: 0 is out of range 1-31/,
    "* * * foo *": /month: "foo" is not a number/,
    "* * * * 5-1": /weekday: range "5-1" runs backwards/,
    "*/0 * * * *": /minute: a step must be 1 or more/,
    "@fortnightly": /not a shortcut/,
  };
  for (const [expression, message] of Object.entries(bad)) {
    assert.throws(() => parse(expression), (error) => error instanceof CronError && message.test(error.message), expression);
  }
});

test("finds the next runs, strictly after the starting time", () => {
  assert.deepEqual(iso(next("*/15 * * * *", from, 3, true)), ["2026-12-16T10:45", "2026-12-16T11:00", "2026-12-16T11:15"]);
  assert.deepEqual(iso(next("30 10 * * *", from, 1, true)), ["2026-12-17T10:30"]);
  assert.deepEqual(iso(next("0 9 * * 1-5", from, 4, true)), ["2026-12-17T09:00", "2026-12-18T09:00", "2026-12-21T09:00", "2026-12-22T09:00"]);
  assert.deepEqual(iso(next("0 0 1 1 *", from, 2, true)), ["2027-01-01T00:00", "2028-01-01T00:00"]);
});

test("handles month ends, leap days and the day-or-weekday rule", () => {
  assert.deepEqual(iso(next("0 0 31 * *", from, 3, true)), ["2026-12-31T00:00", "2027-01-31T00:00", "2027-03-31T00:00"]);
  assert.deepEqual(iso(next("0 0 29 2 *", from, 1, true)), ["2028-02-29T00:00"]);
  assert.deepEqual(iso(next("0 0 13 * 5", from, 3, true)), ["2026-12-18T00:00", "2026-12-25T00:00", "2027-01-01T00:00"]);
  assert.throws(() => next("0 0 30 2 *", from, 1, true), /never runs/);
});

test("the command prints the sentence and the next runs", () => {
  const lines: string[] = [];
  assert.equal(main(["0 9 * * 1-5", "--next", "2", "--utc"], from, (line) => lines.push(line)), 0);
  assert.deepEqual(lines, ["At 09:00, Monday through Friday", "Next runs (UTC):", "  2026-12-17 09:00 Thu", "  2026-12-18 09:00 Fri"]);

  lines.length = 0;
  assert.equal(main(["0", "9", "*", "*", "*", "--next", "0"], from, (line) => lines.push(line)), 0);
  assert.deepEqual(lines, ["At 09:00"]);

  lines.length = 0;
  assert.equal(main(["* 25 * * *"], from, (line) => lines.push(line)), 2);
  assert.deepEqual(lines, ["cronplain: hour: 25 is out of range 0-23"]);
  assert.equal(main([], from, () => {}), 2);
});
