# Setting up reminders and food-photo estimates

Reminders and photo estimates need a small server, because an iPhone web app can't schedule
notifications by itself and the AI key must not live on the phone. The server is the Cloudflare
Worker in `worker/`. It also serves the app, so it replaces the Cloudflare Pages / Netlify site
from step 1. The free Cloudflare plan is enough.

## 1. Deploy it (once)

1. Sign in at [dash.cloudflare.com](https://dash.cloudflare.com) (a free account is fine).
2. Go to **Workers & Pages → Create → Import a repository**, connect GitHub and pick `fasting-app`.
3. Keep the suggested settings (deploy command `npx wrangler deploy`, no build command) and deploy.
   Cloudflare creates the storage for reminders and the database for accounts by itself on the
   first deploy (or the next one, if you deployed before accounts were added).
4. You get a link like `https://fasting-app.<your-name>.workers.dev`. Every merge to `main` redeploys.

## 2. Add the secrets

In the Worker go to **Settings → Variables and Secrets → Add**, choose type **Secret**, and add:

| Name | Value |
| --- | --- |
| `APP_TOKEN` | An access code you make up, e.g. a long passphrase. The app asks for it once. It stops strangers from using your server. |
| `ANTHROPIC_API_KEY` | An API key from [platform.claude.com](https://platform.claude.com) → API keys. Needed for photo estimates and AI insights in Analytics. |
| `TICKTICK_CLIENT_ID`, `TICKTICK_CLIENT_SECRET` | Optional, for TickTick. See [TICKTICK.md](TICKTICK.md). |

Optional plain-text variables:

- `CLAUDE_MODEL`: defaults to `claude-opus-5-5`, the most accurate, at roughly 3 to 5 US cents per
  photo. `claude-haiku-5-5` costs well under 1 cent per photo but is less accurate on portions.
  AI insights use the same model. They send only rounded totals (no photos, notes or raw entries),
  cost far less than a photo, and each answer is cached for a week on the server and on the phone,
  so the same numbers are never paid for twice.
- `VAPID_SUBJECT`: a `mailto:` address or https link identifying you to Apple's push service.
  Defaults to the app's own link, which works.

## 3. Use it on your iPhone

1. Open the workers.dev link in **Safari**, then **Share → Add to Home Screen**.
   If you already use the step 1 site, first save a backup there (Settings → Save backup file) and
   restore it in the new app, because each link keeps its own data.
2. Open the app from the Home Screen icon. In **Settings → Server**, enter your access code and tap
   **Connect**. Both "Food photo estimates" and "Reminder notifications" should show a tick.
3. In **Settings → Reminders**, tap **Turn on reminders** and allow notifications, then
   **Send a test notification**.

Notifications need iOS 16.4 or newer and only work from the Home Screen icon, not a Safari tab.

## Accounts and cloud backup

On the **You** page (the gear at the top right), tap **Create account**, enter your name, email,
a password and your access code. From then on every change is backed up to the Worker's D1
database, and signing in on another phone or a fresh install brings everything back. Only the
access code holder can create accounts; signing in needs just the email and password. After 10
wrong passwords the account is locked for 15 minutes.

What is backed up: fasts, weigh-ins, water, meals (with their small photos) and your goals and
units. Reminder on/off stays per phone. The newest change to each item wins. To see or export
the raw data, open the `fasting-app` database under **Storage & Databases → D1** in Cloudflare.

## How reminders work

Whenever you start, edit or end a fast, or change reminder settings, the app sends the server the
times of your next reminders (goal reached, the heads-up before it, and up to 14 days of daily
"start your fast" nudges). A cron trigger runs every minute and sends any reminder that came due
in that minute through Apple's push service. Only those times and texts are stored on the server,
not your fasting history. Opening the app refreshes the schedule, so daily nudges keep going as
long as you open it at least once every two weeks.

## Working on it locally

```sh
npm install
printf 'APP_TOKEN=dev\nANTHROPIC_API_KEY=sk-ant-...\n' > .dev.vars
npm run dev          # app + API on http://localhost:8787
npm test
```
