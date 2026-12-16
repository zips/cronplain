# cronplain

[![CI](https://github.com/zips/cronplain/actions/workflows/ci.yml/badge.svg)](https://github.com/zips/cronplain/actions/workflows/ci.yml)

Explain a cron expression in plain English and show when it will next run.

Cron syntax is easy to get subtly wrong, and a wrong schedule usually goes unnoticed until a job has not run for a week. cronplain tells you what an expression means and proves it with the next run times. TypeScript, no runtime dependencies.

**Try it in your browser, with nothing to install:** https://zips.github.io/cronplain/

```console
$ cronplain "*/10 9-17 * * 1-5" --utc
Every 10 minutes during hours 9 through 17, Monday through Friday
Next runs (UTC):
  2026-12-17 09:00 Thu
  2026-12-17 09:10 Thu
  2026-12-17 09:20 Thu

$ cronplain "* 25 * * *"
cronplain: hour: 25 is out of range 0-23
```

## Install

```bash
npm install -g github:zips/cronplain
```

Node 22.18 or newer.

## Use

```bash
cronplain "0 9 * * 1-5"            # what it means, and the next 3 runs in local time
cronplain "0 0 1 * *" --next 12    # the next 12 runs
cronplain "30 2 * * *" --utc       # read the schedule as UTC, as most servers do
cronplain "@daily" --next 0        # the sentence only
```

A wrong expression exits with code 2 and a message naming the field.

## What it understands

| Syntax | Example | Reads as |
| --- | --- | --- |
| Every value | `* * * * *` | Every minute |
| Steps | `*/15 * * * *` | Every 15 minutes |
| Lists | `0 9,17 * * *` | At 09:00 and 17:00 |
| Ranges | `0 9 * * 1-5` | At 09:00, Monday through Friday |
| Names | `0 8 * * mon,wed,fri` | At 08:00, on Monday, Wednesday and Friday |
| Months | `0 12 * jun-aug *` | At 12:00, in June through August |
| Shortcuts | `@weekly` | At 00:00, on Sunday |
| Day and weekday together | `0 0 13 * 5` | At 00:00, on day 13 of the month or on Friday |

The last row is the rule that surprises people: when both the day of the month and the weekday are set, cron runs when **either** matches. cronplain says "or" and the next-run list shows it.

## As a library

```ts
import { describe, next } from "cronplain";

describe("0 9 * * 1-5"); // "At 09:00, Monday through Friday"
next("0 9 * * 1-5", new Date(), 5, true); // the next five runs, as Dates, read as UTC
```

## Limits

- Standard five-field cron only. No seconds field, no `L`, `W`, `#` or `?` extensions.
- Times are your machine's local time or UTC. Other time zones are not supported.
- A schedule that can never fire, such as 30 February, is reported as "this schedule never runs".

## Develop

```bash
npm install
npm run typecheck
npm test
npm run build:demo   # rebuilds docs/cronplain.js, the copy the web page loads
```

MIT licensed.
