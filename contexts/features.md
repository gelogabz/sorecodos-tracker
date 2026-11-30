# SORECO II Bill Tracker — features

## Views

- **Dashboard** — latest month hero built as a bill breakdown: the total, a bar splitting the gen-sys + system-loss estimate from the extra, both amounts labelled, usage and effective rate, and month-over-month chips. Then four KPI cards (total paid, average effective rate, 3-month rolling kWh/day, total extra over estimate), three charts, generated insights.
- **Bill log** — full table of every month with entered and calculated columns. Sticky month column, sticky row actions, horizontal scroll for the wide table.
- **Add month** — grouped form (billing period, meter readings, rates and amount, notes) with a live preview panel that recalculates as you type.
- **Data** — current dataset as syntax-highlighted JSON, download `bills.json`, import JSON, reset to the repo file, GitHub sync panel, monthly commit routine.

## GitHub sync

- Panel in the Data view holds a fine-grained PAT, a "remember on this device" toggle, and Save / Push / Disconnect buttons.
- Token storage: `sessionStorage` by default (gone when the tab closes), `localStorage` when remembered. Never committed.
- `commitBills()` GETs the current `data/bills.json` SHA, then PUTs new base64 content to the Contents API on the configured branch.
- Saving a month with a token commits it automatically; saving the token itself verifies write access with a small commit; Push re-commits the current dataset on demand.
- With no token the panel collapses to a single Save-token button and saves stay in the browser.

## Data flow

1. On boot the app reads `localStorage` key `soreco-bills-v1`.
2. If absent, it fetches `data/bills.json`.
3. Every save writes the full dataset back to `localStorage` and re-renders.
4. If a token is connected the save also commits `data/bills.json` to the repo and Pages redeploys; otherwise `Download bills.json` produces the file to commit by hand.

## Calculations

- Days in period, usage, effective rate, average kWh/day
- Estimated bill from gen-sys + system loss rates, share of bill covered, extra paid
- Month-over-month usage / bill / rate deltas
- 3-month rolling average of kWh/day

## Charts

Hand-built SVG, no chart library. Re-renders on container resize via `ResizeObserver`.

- Usage bars with rolling-average line
- Bill vs estimate paired bars
- Residential, effective, and gen-sys + loss rate lines (non-zero y-axis baseline)

## Form behaviour

- Prefills next billing month, previous reading, and last month's rates
- Suggests due date from the period end
- Blocks duplicate months, decreasing readings, zero usage, negative numbers, inverted date ranges
- Edit reuses the same form; delete asks for confirmation

## Validation

Client-side only. Server validation was removed when the app moved to a static GitHub Pages build.

## Out of scope

- Multi-user sync or authentication
- Automatic SORECO rate fetching
- PDF invoice upload
