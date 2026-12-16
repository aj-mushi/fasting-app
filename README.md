# Fasting App

A personal fasting tracker that runs as a web app on iPhone. You add it to your Home Screen and it
opens full screen like a normal app, works offline, and keeps all data on the phone.

## What it does

Five tabs at the bottom (**Fast**, **Activity**, **Log**, **Explore**, **Analytics**) and the gear at the top right
for your account, backup and settings.

- **Fasting timer** with 13/16/18/20/24/36 hour goals picked from one goal sheet, a progress ring with
  12/16/18 hour marks, **Started** and **Goal** cards showing the date and time the fast began and when
  it reaches the goal, one Start / End button that always sits above the tab bar, "I started earlier",
  quick water buttons during a fast, history, a streak that allows a rest day, and longest fast.
  Between fasts the ring shows the eating window in amber. Goals of 24 hours or more show a note to
  check with a doctor first.
- **Log** tab with three parts, switched at the top: food, water and weight.
- **Weight log** in kg or lb, with total change, last 7 days, an optional goal weight, a 90-day chart and
  editable history.
- **Water log** with one-tap glasses, custom amounts, a daily goal ring and a 7-day chart.
- **Food log**: snap a photo of a meal and get an item-by-item calorie and macro estimate from AI (free Cloudflare Workers AI, or Claude if you add a key),
  edit it, and save. Or add by hand, or re-log a recent meal in one tap. Daily calorie goal ring and
  a 7-day chart. Logging a meal during a fast offers to end the fast.
- **AI insights** in Analytics: a plain-words summary card for the week, month, quarter or year, and
  "Explain this" under each chart, written by AI from rounded totals. Without AI on the server it
  shows quick takeaways worked out on the phone.
- **Reminders** (push notifications): when your fast reaches its goal, a heads-up before that, and a
  daily "start your fast" nudge at a time you pick.
- **Analytics**: pick a week, month, quarter or year (and step back in time) to see fasts, hours,
  average length, goal hit rate, longest fast and days fasted compared with the same stretch of the
  previous period; a fasting-hours chart against your goal; a fasting calendar heatmap; weight
  against fasting; and all-time streaks and records.
- **Activity**: today's steps, distance, active calories and exercise minutes from Apple Health
  against daily targets you set on the You page, shown as four rings and tiles, the week at a
  glance, and the day's workouts. Step back day by day. Analytics has an **Activity** part with
  daily averages, a chart per target, how often each target was reached, and workouts by type.
  The Week/Month/Quarter/Year switcher can be pressed and slid across, like the dock.
- **Explore**: challenges to join, such as a 5-day fasting challenge (one 16-hour fast a day) or a
  7-day water goal, with day-by-day progress from what you already log. Every challenge is a run of
  daily fasts with eating windows, never one long fast.
- **Backup and restore** to a JSON file from Settings (the gear at the top right).

Also: accounts with automatic backup, TickTick sync, and a native iPhone app with a Lock Screen
timer, Dynamic Island and Home Screen widgets (see `ios/` and docs/IOS.md).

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
| `worker/` | Cloudflare Worker: API, AI photo estimates and insights (Workers AI or Claude), Web Push sender, minute cron |
| `wrangler.jsonc` | Worker config (serves `public/`, KV storage, minute cron) |
| `public/js/lib/` | Pure helpers (time, units, stats, analytics, reminders, food, challenges), unit tested |
| `public/js/icons.js` | The app's one stroke icon set (tabs, buttons) |
| `public/js/views/` | One file per screen |
| `scripts/make-icons.py` | Regenerates the app icons (web and iPhone) |

Adding a screen: write `public/js/views/<name>.js` exporting `title` and `render(root)`, register it in
`ROUTES` (and `TABS` for the bottom bar) in `public/js/app.js`, and add the file to `SHELL` in `public/sw.js`. When you change any file, bump
`VERSION` in `public/sw.js` so installed copies update.

All values are stored in metric (kg, ml) and converted only for display.
