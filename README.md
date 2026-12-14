# Fasting App

A personal fasting tracker that runs as a web app on iPhone. You add it to your Home Screen and it
opens full screen like a normal app, works offline, and keeps all data on the phone.

## What it does (step 1)

- **Fasting timer** with 13/16/18/20/24/36 hour goals, a progress ring, "I started earlier", editing start
  and end times, history, streak and longest fast.
- **Weight log** in kg or lb, with total change, last 7 days, an optional goal weight, a 90-day chart and
  editable history.
- **Water log** with one-tap glasses, custom amounts, a daily goal ring and a 7-day chart.
- **Backup and restore** to a JSON file from Settings.

Coming next: reminders for fast start and end, a calorie log with food-photo estimates, and a
Strava-style weekly/monthly/quarterly/yearly dashboard.

## Try it

See [docs/IPHONE.md](docs/IPHONE.md).

## Development

Plain HTML, CSS and JavaScript modules. There is no build step and no dependencies.

```sh
npm start      # serves the folder on http://localhost:8080
npm test       # unit tests for the date, unit and stats helpers (Node 20+)
```

Layout:

| Path | What it is |
| --- | --- |
| `index.html`, `manifest.webmanifest`, `sw.js` | App shell, Home Screen install info, offline cache |
| `js/app.js` | Tab bar and screen switching |
| `js/db.js` | On-device storage (IndexedDB), backup export and import |
| `js/lib/` | Pure helpers (time, units, stats), unit tested |
| `js/views/` | One file per screen |
| `scripts/make-icons.py` | Regenerates the app icons |

Adding a screen: write `js/views/<name>.js` exporting `title` and `render(root)`, register it in
`ROUTES` in `js/app.js`, and add the file to `SHELL` in `sw.js`. When you change any file, bump
`VERSION` in `sw.js` so installed copies update.

All values are stored in metric (kg, ml) and converted only for display.
