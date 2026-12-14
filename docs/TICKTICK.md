# TickTick

Once connected, every fast you start shows up in TickTick as a task named "Fast · 16h goal".
The task is due at the moment you reach your goal, and TickTick reminds you then. When you end
the fast, the task is renamed to the result (for example "Fasted 17h 30m (16h goal)") and
ticked off. Changing a fast's start time or goal updates the task.

It needs an account (You page → Create account) because your TickTick connection is stored with it.

## One-time setup

1. Sign in at [developer.ticktick.com](https://developer.ticktick.com) with your TickTick account
   and open **Manage Apps**.
2. Click **+ App Name**, call it `Fasting`, and save.
3. Edit the app and set **OAuth redirect URL** to your server's address followed by
   `/api/ticktick/callback`, for example
   `https://fasting-app.alvin-j-mushi.workers.dev/api/ticktick/callback`. Save.
4. Copy the **Client ID** and **Client Secret**.
5. In Cloudflare open the `fasting-app` Worker → **Settings → Variables and Secrets** and add two
   secrets: `TICKTICK_CLIENT_ID` and `TICKTICK_CLIENT_SECRET`.
6. In the app open the **You** page, tap **Connect TickTick** and allow access. You come back to
   the app with "TickTick connected".

New fasts go to your TickTick Inbox. Fasts started before you connected, or more than two days
ago, don't get a task.
