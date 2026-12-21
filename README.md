# Funga

Funga (Swahili for "to fast") is a personal fasting and wellness tracker. It runs as a web app you
add to your iPhone Home Screen, and as a native iPhone app with widgets, a Live Activity and Apple
Health sync. It works offline and keeps your data on the phone, with optional backup to an account.

## What it does

The dock at the bottom has five tabs: **Today**, **Activity**, **Log**, **Explore** and **Analytics**.
At the top right are the theme button, the bell and your photo or initials, which open the **You** pages.

### Today
- **Fasting timer** with goals from 13 to 36 hours, a progress ring that keeps going in extra laps
  past the goal, the fasting zone you're in (Fed, Settle, Burn, Ketosis, Autophagy) with a zones bar,
  "I started earlier", and a streak that allows a rest day.
- **Weekly fasting schedule**: a different plan per day (for example 16:8 on weekdays, 20:4 on Sunday).
- **Ramadan mode**: suhoor and iftar times for your city (Dar es Salaam by default), day N of 30 on the Today tab, a timetable, a reminder before suhoor ends and at iftar, one tap to start a fast that ends at iftar, and no water or meal nudges while you fast (`lib/ramadan.js`).
- **Daily overview** of water, meals, mood and activity, a personal greeting, and a meal idea for
  breaking your fast.

### Log
- **Food**: search first (built-in list with 46 Tanzanian dishes and Swahili names such as wali
  maharage or chipsi mayai, your saved meals, Open Food Facts), barcode scan, one Photo menu
  (camera or library) for an AI estimate, or say what you ate. Calories, macros, fiber, sugar and
  sodium against your targets, with local servings like sahani 1 or kikombe 1.
- **Water** with one-tap glasses, an Undo button, and fasting extras (coffee, tea, electrolytes)
  shown apart from water.
- **Weight** in kg or lb with goal, BMI and waist-to-height, and a trend chart.
- **Mood and energy** check-ins, also asked when a fast starts or ends.

### Activity and Explore
- **Activity**: steps, distance, active calories and exercise minutes from Apple Health against
  your targets, plus the day's workouts.
- **Explore**: challenges built from what you already log, and a grocery list you can send to TickTick.

### Analytics
- Week, month, quarter, year or a custom range, each compared with the period before.
- Fasting hours, calendar heatmaps, weight against fasting, mood against fasting, activity and
  nutrition charts, with tap tips, marks for days with no data and a data completeness card.
- An AI summary card and "Explain this" under each chart, a Year in review, badges, and
  **Share your day** as a picture.

### Reminders and reports
- Push or native notifications when a fast nears and reaches its goal, a daily start nudge, and
  gentle nudges for water, weigh-ins and meals, collected under the bell.
- A **Sunday weekly report**, also added as a task to TickTick if you connect it.

### You pages
Account, Personal (body and goals, nutrition targets, food preferences, schedule, Ramadan), Appearance
(accent colours; Dark, Dim, Light or system from the top button), Notifications, Integrations
(Apple Health, Siri and Shortcuts, TickTick), Privacy & Data, Help & Support, and About.

**Privacy & Data** has the app lock (PIN or Face ID), backup to a file and restore, an export for
your doctor (PDF), and **Import from another app**: pick a CSV export from Zero, Fastic, BodyFast or
a spreadsheet, see how many fasts were found, and add them. Fasts you already have are left out.
The importer reads start and end times, or a start and a length, in most date formats.

### iPhone app
A SwiftUI shell around the web app (`ios/`) adds Home Screen and Lock Screen widgets (fast ring,
zones, water, today, journey, streak, meal idea, and the Funga logo whose ring fills as your fast
goes on), a Live Activity with Dynamic Island, Control Center controls, Siri and Shortcuts, Apple
Health sync, Face ID and native notifications. It is built in GitHub Actions and sent to TestFlight,
so no Mac is needed. See [docs/IOS.md](docs/IOS.md). The App Store launch checklist (TestFlight beta,
listing, privacy answers, screenshots) is [docs/LAUNCH.md](docs/LAUNCH.md).

### Android app
A Kotlin shell around the same web app (`android/`) adds a running-fast notification (a Live
Update on Android 16) with End fast and +1 hour, home screen widgets, Quick Settings tiles, icon
shortcuts, Health Connect sync, fingerprint or face unlock and local reminders. It is built in
GitHub Actions (a test APK on every change, a signed bundle for Google Play on demand), so no
Android Studio is needed. See [docs/ANDROID.md](docs/ANDROID.md).

The server also hosts the public pages Apple and Google ask for: `/privacy`, `/support` and `/health`.

## Try it

See [docs/IPHONE.md](docs/IPHONE.md). The server (reminders, AI estimates, accounts, TickTick) is
set up in [docs/SERVER.md](docs/SERVER.md) and [docs/TICKTICK.md](docs/TICKTICK.md).

## Development

The app is plain HTML, CSS and JavaScript modules with no build step. The server is a Cloudflare
Worker (`worker/`) that serves those files and adds a small API.

```sh
npm ci
npm run dev    # app + API on http://localhost:8787 (needs a .dev.vars file, see docs/SERVER.md)
npm start      # just the static app on http://localhost:8080
npm test       # unit tests (Node 20+)
```

### Automatic checks

Every pull request (and every push to `main`) runs **Web tests** (`.github/workflows/web.yml`):
`npm ci` and `npm test`. On pull requests it also runs `scripts/check-sw-version.mjs`, which fails
if files in `public/` changed but `VERSION` in `public/sw.js` didn't, because phones only pick up
an update when that number changes. Changes under `ios/` also run the iPhone build
(`.github/workflows/ios.yml`).

### Layout

| Path | What it is |
| --- | --- |
| `public/` | Everything the phone loads. `index.html`, `manifest.webmanifest`, `sw.js` (app shell and offline cache) |
| `public/js/app.js` | Dock, top buttons and screen switching |
| `public/js/db.js` | On-device storage (IndexedDB), settings, backup export and import |
| `public/js/sync.js` | Account backup (last write wins, deletions kept as tombstones) |
| `public/js/native.js` | Bridge to the iPhone and Android apps (widgets, Live Activity, Health, Face ID, sharing) |
| `public/js/lib/` | Pure helpers (time, stats, analytics, zones, foods, nudges, review, importer...), unit tested |
| `public/js/views/` | One file per screen or sheet |
| `worker/` | Cloudflare Worker: API, accounts on D1, AI (Workers AI or Claude), Web Push, TickTick, minute cron |
| `ios/` | iPhone app (XcodeGen project, widgets, Live Activity, intents) |
| `android/` | Android app (Gradle project, notification, widgets, tiles, Health Connect) |
| `scripts/` | Icon generation, VAPID keys, the service worker version check |
| `docs/brand/` | Funga logo and icon files |

Adding a screen: write `public/js/views/<name>.js` exporting `title` and `render(root)`, register it in
`ROUTES` (and `TABS` for the dock) in `public/js/app.js`, and add the file to `SHELL` in `public/sw.js`.
When you change any file in `public/`, bump `VERSION` in `public/sw.js`.

All values are stored in metric (kg, ml) and converted only for display.
