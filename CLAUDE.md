# SORECO II Bill Tracker

Static web app that replaces `../sorecodos_tracker.xlsx`. Tracks monthly SORECO II power bills: readings, rates, estimated generation + system loss charge, and the difference between the estimate and the actual bill.

## Stack

Plain HTML + CSS + vanilla JS. No build step, no dependencies, no server. Deployable as-is to GitHub Pages.

## Layout

```
index.html      masthead, four views (dashboard, bill log, add month, data), footer credit
styles.css      SORECO II theme tokens and all component styles
app.js          storage, calculations, rendering, charts, form handling
data/bills.json source-of-truth entries (fetched on load)
```

## Visual language

Follows sorecodos.com, per the owner's request:

- Blue `#003a8c` / `#0057c8` for headers, table heads, primary structure
- Gold `#f7c22c` for accents, active tabs, primary buttons, the footer credit
- Dark `#0d1b2a` for the footer and toast
- Off-white `#f4f6fb` page background
- Headings: Barlow Condensed, uppercase, weight 700–900
- Body: Barlow, 300–600

This overrides the workspace-wide Suger design system for this project only.

## Calculations (mirrors the workbook)

- `days = periodTo − periodFrom`
- `usage = presentReading − previousReading`
- `effectiveRate = billAmount ÷ usage`
- `avgPerDay = usage ÷ days`
- `estBill = usage × (genSysRate + sysLossRate)`
- `estShare = estBill ÷ billAmount`
- `extra = billAmount − estBill`
- month-over-month deltas for usage, bill, residential rate
- `rolling3` = average of the last three `avgPerDay` values, current month included

Known workbook bug, fixed here: `% diff in price` used `$I$2` (absolute reference to August), so every month compared against August. The app divides by the row's own bill.

## Persistence

`data/bills.json` is fetched on load. Saves go to `localStorage` under `soreco-bills-v1` because a static site cannot write files. The Data view downloads a replacement `bills.json` to commit, and offers import plus "reset to file".

## Features

See `claude-contexts/features.md`.

## Conventions

- Keep all figures numeric in JSON; derive everything else at render time.
- Never hardcode a month list; the app reads `entries`.
- Keep the credit line "Built by Gelo Baring" in the footer.
- Test with `python3 -m http.server` — `file://` blocks the JSON fetch.
