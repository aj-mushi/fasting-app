# The Funga Android app

The Android app (`android/`) is a small native app around the same web app as the iPhone app and
the browser, so every screen, the database and sync are shared. It adds what a web page can't do:

| Feature | Where |
| --- | --- |
| Running-fast notification with timer, progress, **End fast** and **+1 hour** (a Live Update chip on Android 16) | `FastNotification.kt` |
| Reminders as local notifications, kept after a restart | `Reminders.kt` |
| 7 home screen widgets: Fast ring, Fasting zones, Water, Today, Streak, Your journey, Meal idea | `Widgets.kt`, `res/layout/widget_*.xml` |
| Quick Settings tiles: Fast, Water, Log weight | `Tiles.kt` |
| Icon shortcuts (touch and hold the icon) | `res/xml/shortcuts.xml` |
| Health Connect: weight, water and meals both ways; steps, distance, calories and workouts | `Health.kt` |
| Fingerprint or face unlock for the app lock, hidden in Recents | `Bridge.kt` |
| Share sheet, print to PDF, camera and photo picker | `Share.kt`, `MainActivity.kt` |

It builds in GitHub Actions on Linux, so you don't need Android Studio or a Mac. Everything below
is done in a browser.

## 1. Try it on your own phone (no Google account needed)

1. Open the repository on GitHub → **Actions** → **Android app** → the latest green run.
2. Under **Artifacts**, download **funga-android-test** and unzip it. Inside is `app-debug.apk`.
3. Send it to your Android phone (Google Drive, WhatsApp to yourself, or a USB cable) and open it.
   Android asks to allow installs from that app once; say yes.
4. Open Funga, sign in, start a fast, and try the notification, widgets (touch and hold the Home
   screen → Widgets → Funga) and tiles (pull down twice → pencil → drag the Funga tiles in).

The test app opens the server in `APP_URL` (the repository variable, or the workers.dev address).

## 2. Google Play developer account

1. Go to [play.google.com/console/signup](https://play.google.com/console/signup) and pay the
   one-time **US$25** fee.
2. Choose **Personal** (just you) or **Organization** (needs a registered business and a free
   D-U-N-S number). Google checks your ID, which can take a few days.
3. **Personal accounts made after 13 November 2023 must run a closed test with at least 12
   testers, opted in for 14 days in a row**, before they can publish to everyone
   ([Google's rule](https://support.google.com/googleplay/android-developer/answer/14151465)).
   Start recruiting testers early. Organization accounts skip this.

## 3. Create the app in Play Console

**Create app** → name **Funga**, default language English (United States), **App**, **Free**,
tick the declarations. The package name is fixed by the first upload: `com.ajmushi.fasting`.

## 4. The upload key (once)

Google Play signs the app for phones; you sign uploads with your own **upload key**. Make it on
your computer once and keep the file and passwords safe (a password manager is ideal). If it is
ever lost, Google can reset it, but that takes a few days.

On Windows, install the free [Temurin JDK](https://adoptium.net/) (it includes `keytool`), then in
PowerShell:

```powershell
keytool -genkeypair -v -keystore funga-upload.jks -alias funga -keyalg RSA -keysize 4096 -validity 10000
# keytool asks for a password and your name; use the same password for the key when asked.
[Convert]::ToBase64String([IO.File]::ReadAllBytes("funga-upload.jks")) | Set-Clipboard
```

The last line copies the key file as text. In GitHub → the repository → **Settings → Secrets and
variables → Actions → New repository secret**, add:

| Secret | Value |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | Paste (the text the last command copied) |
| `ANDROID_KEYSTORE_PASSWORD` | The password you chose |
| `ANDROID_KEY_ALIAS` | `funga` |
| `ANDROID_KEY_PASSWORD` | The same password (unless you chose a different key password) |

## 5. First upload (by hand)

1. **Actions → Android app → Run workflow**, leave "Make a signed bundle for Google Play" ticked.
2. When it finishes, download **funga-android-play** from the run's Artifacts and unzip it to get
   `app-release.aab`.
3. In Play Console → **Test and release → Testing → Internal testing → Create new release**, accept
   **Play App Signing**, upload the `.aab`, and roll it out. Add yourself as a tester and install it
   from the link Play gives you.

Google only lets the API upload once the app has had one upload by hand, so this step comes first.

## 6. Automatic uploads (optional)

1. In [Google Cloud Console](https://console.cloud.google.com/), create a project, enable the
   **Google Play Android Developer API**, create a **service account**, and download a JSON key.
2. In Play Console → **Users and permissions → Invite new users**, add the service account's email
   with **Release apps to testing tracks** (and production, if you want) for Funga.
3. Add the JSON file's whole text as the GitHub secret `PLAY_SERVICE_ACCOUNT_JSON`.

From then on, **Run workflow** uploads the bundle to the track you pick (internal, alpha = closed
testing, beta = open testing, production) as a **draft**: open Play Console and press **Review and
roll out**.

## 7. Closed test, then production

1. **Testing → Closed testing → Create track**, add a list of testers' Google account emails (or a
   Google Group), upload or promote a build, and send them the opt-in link.
2. Keep at least 12 of them opted in for 14 days. Ask them to really use it (Google asks about
   their feedback when you apply).
3. **Dashboard → Apply for production**, answer the questions, and once approved, release to
   production (a staged rollout to 20% first is a good idea).

## 8. Store listing and forms

Most answers match the App Store ones in [LAUNCH.md](LAUNCH.md).

- **App name** (30): `Funga`
- **Short description** (80): `Fasting timer, food, water and weight tracker. No paywall, private by default.`
- **Full description** (4,000): start from the App Store description in LAUNCH.md, and swap the
  "MADE FOR IPHONE" part for:

  > MADE FOR ANDROID
  > • Your running fast in the notification shade and as a Live Update on Android 16
  > • Home screen widgets, Quick Settings tiles and icon shortcuts
  > • Health Connect sync for weight, water, meals, steps and workouts
  > • Fingerprint or face unlock

- **App icon** (512 × 512): `docs/brand/android/play-icon-512.png`
- **Feature graphic** (1024 × 500): `docs/brand/android/feature-graphic.png`
- **Phone screenshots**: 2 to 8, portrait, at least 1080 px wide. The same set as LAUNCH.md
  section 4, with the notification and widgets instead of the Lock Screen and Dynamic Island.
- **Category**: Health & Fitness. **Contact email**: the support address.
- **Privacy policy**: `https://<your server>/privacy`
- **App access**: "All or some functionality is restricted" → give the demo account's email and
  password (the same one as for Apple).
- **Ads**: No ads.
- **Content rating**: fill in the questionnaire (no violence, no user chat; it usually lands on
  Everyone or Teen because of weight and diet content).
- **Target audience**: 18 and over (fasting isn't for children).
- **Health apps declaration**: Funga is a health app (fitness and nutrition tracking, not medical).
  For **Health Connect**, list each permission with why:
  weight, hydration and nutrition (read and write) to sync what you log both ways; steps, distance,
  active calories and exercise (read) for the Activity tab; read history for past data. Google
  reviews this, which can add a few days.
- **Data safety**: collected, linked to the user, not shared, not used for tracking, encrypted in
  transit, people can ask for deletion (in the app):
  - Personal info: name, email address (account)
  - Health and fitness: health info, fitness info (backup of fasts, weigh-ins, water, meals, moods)
  - Photos: meal thumbnails in the backup
  - Data from Health Connect stays on the phone and in the user's own backup; it is never shared
    or used for ads (Google requires saying this in the privacy policy, which already does).
- **Financial features**, **government app**, **news app**: no.

## How it fits together

- `MainActivity.kt` shows the server's web app (`BuildConfig.APP_URL`, from the `APP_URL` repository
  variable or `-PappUrl=`). The web app's service worker keeps it working offline.
- The web app sends the same messages as to the iPhone app (`public/js/native.js`). A small script
  makes `window.webkit.messageHandlers.native` on Android too, backed by a `WebMessageListener` that
  only the app's own server can reach. `native.platform()` tells the web app which app it is in.
- Taps on the notification, widgets, tiles and shortcuts are saved straight away (`Store.kt`) and
  handed to the web app when it next runs, like the iPhone widgets.
- To build on a computer instead: install the Android SDK (or Android Studio), then
  `cd android && ./gradlew assembleDebug`. Version code and URL: `-PversionCode=… -PappUrl=…`.
