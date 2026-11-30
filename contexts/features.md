# SORECO II Bill Tracker — features

## Views

- **Dashboard** — latest month hero (bill, usage, effective rate, due date, month-over-month chips), four KPI cards (total paid, average effective rate, 3-month rolling kWh/day, total extra over estimate), three charts, generated insights.
- **Bill log** — full table of every month with entered and calculated columns. Sticky month column, sticky row actions, horizontal scroll for the wide table.
- **Add month** — grouped form (billing period, meter readings, rates and amount, notes) with a live preview panel that recalculates as you type.
- **Data** — current dataset as syntax-highlighted JSON, download `bills.json`, import JSON, reset to the repo file, monthly commit routine.

## Data flow

1. On boot the app reads `localStorage` key `soreco-bills-v1`.
2. If absent, it fetches `data/bills.json`.
3. Every save writes the full dataset back to `localStorage` and re-renders.
4. `Download bills.json` produces the file to commit; the repo file is only updated by hand.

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
