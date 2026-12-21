# Launching Funga on the App Store

The plan: a **TestFlight beta with 5 to 10 people for about two weeks**, fix what they find, then
submit to the App Store. Tick things off as you go. Setup steps for the build itself are in
[IOS.md](IOS.md), and for the server in [SERVER.md](SERVER.md).

## What's already in the app for launch

| Apple asks for | Where it is |
| --- | --- |
| Privacy policy URL | `https://<your server>/privacy` (public/privacy.html). Also linked in the app under You > Privacy & Data, Help & Support and About. |
| Support URL | `https://<your server>/support` (public/support.html) |
| Health disclaimer | Shown at first run (people must tick "I've read this"), again in You > Help & Support > Health and safety, and at `/health` (public/health.html). Existing users see it once after this update. The text lives in `HEALTH_NOTICE` in public/js/lib/onboarding.js. Bump `HEALTH_NOTICE_VERSION` there when you change it in a way people should read again. |
| In-app account deletion (guideline 5.1.1(v)) | You > Privacy & Data > Delete account (also on the Account page). Deletes the account, backup, sessions and TickTick link straight away, with an option to erase the phone's data too. |
| Onboarding | First run on a phone with no data: welcome, health notice, goals (weight, goal weight, height, water) and fasting plan (12:12 to 20:4 or custom, plus start time). Everything but the notice can be skipped. |
| Privacy manifest | ios/Shared/PrivacyInfo.xcprivacy (in the app and widgets) |

## 1. Before the beta

- [ ] **Swap in the Funga support address.** The pages use your personal email for now. Once
      support@funga.co.tz (or similar) exists, replace it in public/privacy.html, public/support.html
      and public/health.html (`grep -rn "@gmail.com" public`).
- [ ] Read the privacy policy and health page once and change anything that isn't how you want it.
- [ ] **Decide who can create accounts.** Today sign-up needs the server access code, and AI photo
      estimates, food search and reminders on the web need an account or the code. That's fine for
      a beta (give testers the code), but for the public App Store either open sign-up (with a
      per-account limit on AI use) or make the app clear that backup and AI are invite-only.
      Apple's reviewer will need a working login either way (see Review notes below).
- [ ] Apple Developer Program enrolment done, and the App ID has **HealthKit** and **App Groups**
      ticked (IOS.md steps 1 and 2). Reminders in the iPhone app are local notifications, so no push setup is needed.
- [ ] In App Store Connect, create the app: name **Funga**, bundle ID `com.ajmushi.fasting`,
      SKU `funga-ios`, primary language English (U.S.). This also reserves the name.
- [ ] Run the **iOS** workflow with "Upload to TestFlight" ticked. Check the log line from
      "Pick the newest Xcode" shows **Xcode 26 or newer**: since 28 April 2026 the App Store only
      takes builds made with the iOS 26 SDK.
- [ ] Bump `MARKETING_VERSION` in ios/project.yml to `1.0.0` for the first App Store build.

## 2. TestFlight beta (about two weeks)

- [ ] Add yourself as an **internal tester** (no review needed) and try the build first.
- [ ] Add 5 to 10 **external testers** in a group called "Beta". The first external build goes
      through a short Beta App Review (usually a day). Fill in "What to Test" with the list below.
- [ ] Share the server access code with testers privately if accounts are still invite-only.

**What to test (paste into TestFlight)**

1. First run: the setup, the health notice and picking a plan.
2. Start a fast, lock the phone, check the Lock Screen timer and Dynamic Island, end it from there.
3. Add the widgets (Home Screen, Lock Screen, Control Center) and tap their buttons.
4. Turn on reminders and leave them overnight. Did the start and end reminders come on time?
5. Log meals by photo, voice, search and barcode. Are the calories believable?
6. Connect Apple Health. Do weight, water and steps show up both ways?
7. Turn on the app lock with Face ID, leave the app and come back.
8. Create an account, sign in on a second phone (or delete and reinstall), check your data comes back.
9. Turn on Airplane mode and use the app. Anything broken or blank?
10. Delete your account at the end of the beta.

**Things to watch on our side**

- [ ] Cloudflare dashboard > Workers > fasting-app > Logs: errors from `/api/estimate`,
      `/api/insights` and the reminder cron.
- [ ] Workers AI usage (free allowance is 10,000 neurons a day, roughly a hundred photo estimates).
      If testers run out, set `ANTHROPIC_API_KEY` or add a daily per-account limit.
- [ ] Check in the D1 console that each tester's records sit under their own `user_id` only.
- [ ] Collect feedback in TickTick or a single note, fix, ship a new build, repeat.

## 3. App Store listing

Fill these in App Store Connect > the app > App Store tab. Character limits in brackets.

- **Name** (30): `Funga`
- **Subtitle** (30): `Fasting, food & water tracker`
- **Category**: Health & Fitness (primary), Food & Drink (secondary)
- **Promotional text** (170): `Track your fasts, meals, water and weight in one calm app. Snap a photo for calories, see your week at a glance, and keep it all on your phone.`
- **Keywords** (100, commas, no spaces): `intermittent fasting,fast timer,16:8,calorie counter,water tracker,weight,omad,keto,diet,habit`
- **Description** (4,000), a starting draft:

  > Funga (Swahili for "to fast") is a fasting tracker that keeps everything in one place: your fasting timer, food, water, weight and mood, without a subscription wall.
  >
  > FAST YOUR WAY
  > • Plans from 12:12 to 20:4, or your own hours, with a weekly schedule
  > • A live timer on the Lock Screen and Dynamic Island, with End fast and +1 hour buttons
  > • Fasting stages, reminders to start and stop, and Siri shortcuts
  >
  > FOOD AND WATER
  > • Snap a photo, say what you ate, scan a barcode or search, including Tanzanian foods with Swahili names
  > • Calorie and macro targets worked out from your body and goal
  > • One-tap water, with tea, coffee and electrolytes logged on their own
  >
  > SEE YOUR PROGRESS
  > • Weekly, monthly and yearly analytics, streaks, badges and a year in review
  > • Short AI summaries of your trends
  > • A report you can share with your doctor
  >
  > MADE FOR IPHONE
  > • Home Screen, Lock Screen and Control Center widgets
  > • Apple Health sync for weight, water, meals, steps and workouts
  > • Face ID app lock
  >
  > PRIVATE BY DEFAULT
  > Your data stays on your phone unless you sign in for backup. No ads, no tracking.
  >
  > Funga is not medical advice. Talk to a doctor before fasting if you are pregnant or breastfeeding, under 18, have diabetes, an eating disorder or another medical condition.

- **Support URL**: `https://<your server>/support`
- **Marketing URL** (optional): leave empty, or `https://<your server>/`
- **Privacy Policy URL**: `https://<your server>/privacy`
- **Copyright**: `2026 <your name>`
- **Age rating**: answer the questionnaire honestly. Funga has no unrestricted web access, no user
  chat and no medical treatment, but fasting and weight content usually lands on **12+** or above.
  Pick "Medical/Treatment Information: Infrequent/Mild".
- **Price**: Free (or choose later).

### App Privacy ("nutrition label")

Answer **Yes, we collect data**, because of the optional account backup. For each type below:
linked to the user, **not** used for tracking, purpose **App Functionality** only.

| Data type | Why |
| --- | --- |
| Contact Info > Name, Email Address | Account sign-in |
| Health & Fitness > Health | Backed-up fasts, weigh-ins, water, meals, moods |
| User Content > Photos or Videos | Small meal thumbnails in the backup |
| User Content > Other User Content | Notes, grocery list, food preferences |

Not collected: location, contacts, identifiers, usage data, diagnostics, purchases. Food photos
sent for a calorie estimate aren't stored, so they don't count as collected. Keep this in step with
ios/Shared/PrivacyInfo.xcprivacy and public/privacy.html.

### Review notes (App Review Information)

- [ ] Create a **demo account** on the live server with a few weeks of sample data, and put its
      email and password in "Sign-in information".
- [ ] Notes for the reviewer, a starting draft:

  > Funga is a fasting, food and water tracker. Accounts are optional; the demo account shows synced data. Native features: Live Activity and Dynamic Island timer while a fast runs, Home Screen, Lock Screen and Control Center widgets, App Intents for Siri, HealthKit read/write (weight, water, nutrition, steps, workouts) and Face ID app lock. HealthKit data is only shown to the user, is never used for advertising and is not stored in iCloud. Account deletion: You (top right) > Privacy & Data > Delete account. A health notice is shown at first run and in Help & Support.

Why the notes matter: guideline **4.2 (minimum functionality)** rejects apps that feel like a
website in a wrapper. Point the reviewer at the native features, and make sure the app still opens
and works offline (it does, from the service worker and the on-phone database).

## 4. Screenshots

Required: **iPhone 6.9"** screenshots, portrait **1320 × 2868** (or 1290 × 2796), 3 to 10 of them.
App Store Connect scales them down for smaller iPhones. iPad isn't needed, as the app is
iPhone-only. Take them on a real iPhone 16/17 Pro Max with the demo account, or in Xcode's
simulator once you have a Mac.

Suggested set, with a one-line caption above each:

1. Today tab mid-fast, ring around 70%: "Fast your way"
2. Lock Screen with the Live Activity: "Your fast on the Lock Screen"
3. Photo estimate result: "Snap a meal, get the calories"
4. Analytics, month view: "See your progress"
5. Home Screen with widgets: "Widgets for everything"
6. Water page: "Stay on top of water"
7. Year in review or badges: "Celebrate the streaks"
8. You > Privacy & Data: "Private by default"

Use the dark theme for most and light for one or two. Don't show other apps' names or Apple
device frames you don't have rights to. An optional 15 to 30 second app preview video can come later.

## 5. Submit

- [ ] Pick the TestFlight build under "Build", answer the export compliance question (already
      set: no non-exempt encryption), and the content rights question (no third-party content).
- [ ] Release: "Manually release this version" so you choose the day.
- [ ] Submit for review (usually 1 to 3 days). If rejected, read the message in Resolution Center,
      fix, and reply or resubmit.

## After launch

- [ ] Watch Cloudflare logs and Workers AI usage for the first week.
- [ ] Ask happy testers for a rating (the system prompt `SKStoreReviewController` can be added later).
- [ ] Keep the privacy policy date and text current when features change what data is sent.
