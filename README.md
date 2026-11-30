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
3. Save. The entry is stored in the browser.
4. Go to **Data**, press **Download bills.json**, replace `data/bills.json` in the repo, and commit. GitHub Pages redeploys automatically.

Until you commit the file, changes live only in that browser. **Reset to file** discards them.

## Deploying to GitHub Pages

The site is plain HTML, CSS, and JS — no build step.

1. Create a new repo and push this folder as the repo root.
2. Repo **Settings → Pages → Build and deployment → Source: Deploy from a branch**, branch `main`, folder `/ (root)`.
3. Open `https://<user>.github.io/<repo>/`.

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
