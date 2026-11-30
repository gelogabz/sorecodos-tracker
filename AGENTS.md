# SORECO II Bill Tracker

Static web app that replaces `sorecodos_tracker.xlsx`. Tracks monthly SORECO II power bills: readings, rates, estimated generation + system loss charge, and the difference between the estimate and the actual bill.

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

The dashboard hero is deliberately built as a **bill breakdown**, not a stat block: total, then a bar splitting the gen-sys + system-loss estimate from the extra, both amounts labelled. That split is the reason the workbook exists, so it leads the page. Keep it the loudest element and keep the rest quiet.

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

`data/bills.json` is fetched on load. Saves always go to `localStorage` under `soreco-bills-v1` first, because a static site cannot write files.

**With a GitHub token connected** the save then commits `data/bills.json` to `gelogabz/sorecodos-tracker` through the Contents API, and Pages redeploys in about a minute. **Without a token** the change stays in the browser; the Data view downloads a replacement `bills.json` to commit by hand, and offers import plus "reset to file".

### GitHub sync

- Constants `GITHUB` in `app.js` hold owner/repo/branch/path — keep them in sync with the repo.
- The token is a fine-grained PAT with **Contents: read and write** on that one repo. It is stored in the browser only: `sessionStorage` by default, `localStorage` when "Remember on this device" is checked. It is never written to the repo or the JSON.
- `commitBills()` reads the current file SHA, then PUTs the new base64 content on the same branch.
- Saving the token verifies it with a real write (a small "Verify GitHub sync" commit), then clears it on failure.
- Nothing about this runs without a token — visitors to the public site get the plain browser-storage behaviour.

## Features

See `contexts/features.md`.

## Conventions

- Keep all figures numeric in JSON; derive everything else at render time.
- Never hardcode a month list; the app reads `entries`.
- Keep the credit line "Built by Gelo Baring" in the footer.
- Component CSS that sets `display` must not defeat the `hidden` attribute — a global `[hidden] { display: none !important; }` rule guards this.
- Test with `python3 -m http.server` — `file://` blocks the JSON fetch.
