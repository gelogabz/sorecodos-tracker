# SORECO II Bill Tracker

A static monthly tracker for SORECO II (Sorsogon II Electric Cooperative) power bills. It replaces `sorecodos_tracker.xlsx` and keeps the same calculations.

Built by **Gelo Baring**.

---

## What it does

Every month you record the figures printed on the SORECO bill. The app derives the rest:

| Column | Formula |
|---|---|
| Days in period | `periodTo − periodFrom` |
| Usage (kWh) | `presentReading − previousReading` |
| Effective rate (₱/kWh) | `billAmount ÷ usage` |
| Average kWh/day | `usage ÷ days` |
| Estimated bill (₱) | `usage × (genSysRate + sysLossRate)` |
| Estimate covers | `estimatedBill ÷ billAmount` |
| Extra (₱) | `billAmount − estimatedBill` |

Comparison view adds month-over-month changes for usage, bill, and residential rate, plus a 3-month rolling average of kWh/day.

**Note on the spreadsheet:** the `% diff in price` column in the workbook divides by `$I$2`, so every month is compared against August's bill. The app computes that ratio per row instead.

## Data file

`data/bills.json` is the source of truth the app loads.

```json
{
  "version": 1,
  "currency": "PHP",
  "unit": "kWh",
  "updatedAt": "2026-11-30T00:00:00.000Z",
  "entries": [
    {
      "id": "2026-08",
      "billingMonth": "2026-08",
      "periodFrom": "2026-07-25",
      "periodTo": "2026-08-28",
      "previousReading": 6708,
      "presentReading": 7330,
      "residentialRate": 14.5666,
      "billAmount": 9066.06,
      "genSysRate": 6.9266,
      "sysLossRate": 0.9734,
      "dueDate": "2026-09-07",
      "notes": ""
    }
  ]
}
```

The four original months from the workbook are already in it.

## Adding a month

1. Open the site, go to **Add month**.
2. The form prefills the next billing month, the previous reading, and last month's rates. Replace the values with the new bill's figures.
3. Save the month.

If a GitHub token is connected, the save also commits `data/bills.json` and Pages redeploys on its own. If not, the entry stays in the browser until you go to **Data**, press **Download bills.json**, replace `data/bills.json` in the repo, and commit.

**Reset to file** discards the browser copy and reloads the committed file.

## GitHub sync (auto-commit)

Connect a token once and every save lands in the repo without touching git.

1. Create a **fine-grained** personal access token: GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token.
   - Repository access: **Only select repositories** → `gelogabz/sorecodos-tracker`
   - Permissions → Repository permissions → **Contents: Read and write**
   - Give it an expiry (90 days is fine) and copy the token once.
2. Open the site → **Data** → **GitHub sync**, paste the token, optionally tick **Remember on this device**, and press **Save token**.
3. The app verifies it with a small commit. From then on, saving a month commits `data/bills.json`; **Push bills.json to repo** re-commits the current data on demand.

**How it stays safe**

- The token lives in your browser only (`sessionStorage` by default, `localStorage` if remembered). It is never committed or shown in the JSON.
- It is scoped to one repo and one permission, so a leak cannot reach anything else. Revoke it on GitHub if needed — that kills access instantly.
- Visitors without a token just get the browser-copy behaviour; nothing they do reaches the repo.

## Deploying to GitHub Pages

The site is plain HTML, CSS, and JS — no build step, and it is already set up for `https://github.com/gelogabz/sorecodos-tracker`.

1. Push this folder as the repo root on `main`.
2. Repo **Settings → Pages → Build and deployment → Source: Deploy from a branch**, branch `main`, folder `/ (root)`.
3. Open `https://gelogabz.github.io/sorecodos-tracker/`.

`.nojekyll` is included so Pages serves the files as-is.

## Local preview

```bash
python3 -m http.server 8099
# http://127.0.0.1:8099
```

Opening `index.html` directly works too, except the browser blocks the `data/bills.json` fetch on `file://`. In that case the app starts empty and only uses the browser copy.

## Files

```
index.html            markup and views
styles.css            SORECO II theme (blue #003a8c, gold #f7c22c, Barlow / Barlow Condensed)
app.js                data loading, calculations, charts, form logic
data/bills.json       monthly entries
```
