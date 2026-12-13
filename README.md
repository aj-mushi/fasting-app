# Fasting App

A personal fasting tracker that runs as a web app on iPhone. You add it to your Home Screen and it
opens full screen like a normal app, works offline, and keeps all data on the phone.

## What it does

- **Fasting timer** with 13/16/18/20/24/36 hour goals, a progress ring, "I started earlier", editing start
  and end times, history, streak and longest fast.
- **Weight log** in kg or lb, with total change, last 7 days, an optional goal weight, a 90-day chart and
  editable history.
- **Water log** with one-tap glasses, custom amounts, a daily goal ring and a 7-day chart.
- **Food log**: snap a photo of a meal and get an item-by-item calorie and macro estimate from Claude,
  edit it, and save. Or add by hand, or re-log a recent meal in one tap. Daily calorie goal ring and
  a 7-day chart. Logging a meal during a fast offers to end the fast.
- **Reminders** (push notifications): when your fast reaches its goal, a heads-up before that, and a
  daily "start your fast" nudge at a time you pick.
- **Backup and restore** to a JSON file from Settings.

Coming next: a Strava-style weekly/monthly/quarterly/yearly dashboard, then TickTick, automatic
backup and a native iPhone app (with a Lock Screen Live Activity for the fasting timer).

## Try it

See [docs/IPHONE.md](docs/IPHONE.md). For reminders and photo estimates, set up the small server
in [docs/SERVER.md](docs/SERVER.md).

## Development

The app is plain HTML, CSS and JavaScript modules with no build step. The server is a Cloudflare
Worker (`worker/`) that serves those files and adds a small API.

```sh
npm install
npm run dev    # app + API on http://localhost:8787 (needs a .dev.vars file, see docs/SERVER.md)
npm start      # just the static app on http://localhost:8080
npm test       # unit tests (Node 20+)
```

Layout:

| Path | What it is |
| --- | --- |
| `public/` | Everything the phone loads. `index.html`, `manifest.webmanifest`, `sw.js`: app shell, Home Screen install info, offline cache |
| `public/js/app.js` | Tab bar and screen switching |
| `public/js/db.js` | On-device storage (IndexedDB), backup export and import |
| `public/js/server.js` | Calls to the app's server: photo estimates, push subscription, reminder schedule |
| `worker/` | Cloudflare Worker: API, Claude photo estimates, Web Push sender, minute cron |
| `wrangler.jsonc` | Worker config (serves `public/`, KV storage, minute cron) |
| `public/js/lib/` | Pure helpers (time, units, stats), unit tested |
| `public/js/views/` | One file per screen |
| `scripts/make-icons.py` | Regenerates the app icons |

Adding a screen: write `public/js/views/<name>.js` exporting `title` and `render(root)`, register it in
`ROUTES` in `public/js/app.js`, and add the file to `SHELL` in `public/sw.js`. When you change any file, bump
`VERSION` in `public/sw.js` so installed copies update.

All values are stored in metric (kg, ml) and converted only for display.
