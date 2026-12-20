# The native iPhone app

The native app (in `ios/`) shows the same screens as the web app, plus things only a real app can do:

- **Lock Screen Live Activity** while a fast runs: a ring, the timer, a bar through the fasting
  stages (Fed, Settling, Fat burning, Ketosis) and **+1h**, **Water** and **End fast** buttons.
  It also shows in the Dynamic Island (long press for the bar and buttons).
- **Home Screen widgets**: Fast ring (small, also good in StandBy), Fasting zones (medium, with
  End fast / +1h, or Start fast between fasts), Water (small, with a one-tap glass), Today rings
  (medium: fast, water, steps or calories), Your journey (large: weight trend, five weeks of fasts,
  streak), Streak (small) and Break your fast (small meal idea). They follow Light / Dark.
- **Lock Screen widgets**: fast ring, water ring, zone bar and the timer above the clock.
- **Control Center** (iOS 18): Start / end fast, Add water and Log weight. These can also go on
  the Lock Screen's bottom buttons or the Action button.
- Taps on widgets work without opening the app; the app records them the next time it opens.
  The fasting stages are rough, commonly quoted times, not exact for everyone.
- **Reminders** as normal iPhone notifications, without the server.
- **Apple Health sync**: weigh-ins, water and meals you log are saved to Health (edits and
  deletes follow), and weigh-ins, water and calories from other apps and devices, like a smart
  scale or a food diary, show up in the app marked "from …". Daily steps, walking and
  running distance, active energy, exercise minutes and workouts appear in the **Activity** tab
  and in **Analytics → Activity**. After an update that reads new Health types, iOS shows the
  permission sheet once more on the next sync. Health has no type for fasting, so
  fasts stay in the app.

The screens are loaded from your Cloudflare server, so app changes merged to `main` show up in the
iPhone app without a new build. Only changes in `ios/` need a new build.

You don't need a Mac. GitHub builds the app on a Mac in the cloud and sends it to TestFlight,
Apple's app for installing your own builds.

## One-time setup

### 1. Join the Apple Developer Program ($99 a year)

Install the **Apple Developer** app on your iPhone, open **Account → Enroll today** and follow
the steps with your Apple ID. Approval can take up to two days.

### 2. Register the app's IDs

At [developer.apple.com/account/resources](https://developer.apple.com/account/resources/identifiers/list),
under **Identifiers**:

1. Click **+**, choose **App Groups**, and register `group.com.ajmushi.fasting`.
2. Click **+**, choose **App IDs → App**, enter the description `Fasting` and the bundle ID
   `com.ajmushi.fasting`. Under capabilities, tick **App Groups**, then click **Configure** and
   pick the group from step 1. Also tick **HealthKit** (for Apple Health sync). Save.
   Face ID for the app lock needs no capability: it only uses the `NSFaceIDUsageDescription` text in `ios/project.yml`.
3. Do the same again for `com.ajmushi.fasting.widgets` (description `Fasting widgets`), with the
   same App Group.

If Apple says an ID is taken, pick another start such as `com.yourname`, use it in all three IDs
above, and add it in GitHub as a variable named `BUNDLE_ID_PREFIX` (see step 5).

### 3. Create the app in App Store Connect

At [appstoreconnect.apple.com](https://appstoreconnect.apple.com/apps) click **+ → New App**:
platform iOS, any name that's free (for example "Fasting Tracker AJ"; nobody else sees it unless
you publish it), bundle ID `com.ajmushi.fasting`, SKU `fasting`.

### 4. Make an API key for GitHub

In App Store Connect go to **Users and Access → Integrations → App Store Connect API → Team Keys**
and click **+**. Name it `GitHub`, give it the **Admin** role (needed so GitHub can sign the app),
and click **Generate**. Download the `.p8` file (you can only download it once) and note the
**Key ID** and the **Issuer ID** shown above the list.

Your **Team ID** is under [developer.apple.com/account](https://developer.apple.com/account) →
Membership details.

### 5. Add the secrets to GitHub

In the repository go to **Settings → Secrets and variables → Actions → New repository secret** and add:

| Name | Value |
| --- | --- |
| `APPLE_TEAM_ID` | Your Team ID |
| `ASC_KEY_ID` | The key's Key ID |
| `ASC_ISSUER_ID` | The Issuer ID |
| `ASC_KEY_P8` | The whole text of the `.p8` file, including the BEGIN and END lines |

Optional variables (the **Variables** tab): `BUNDLE_ID_PREFIX` if you changed it in step 2, and
`APP_URL` if your server's address isn't `https://fasting-app.alvin-j-mushi.workers.dev`.

## Sending a build to your iPhone

1. On GitHub open **Actions → iPhone app → Run workflow** and click **Run workflow**. It takes
   about 15 minutes.
2. Apple then processes the build for a few minutes. In App Store Connect open your app's
   **TestFlight** tab, create an **Internal Testing** group, and add yourself.
3. Install **TestFlight** from the App Store on your iPhone, open the invite, and tap **Install**.

Run the workflow again whenever something in `ios/` changes. TestFlight builds last 90 days.

## First launch

1. Open the app, tap the gear, and **sign in** to your account. The app keeps its own copy of
   your data, separate from the Home Screen web app, and signing in brings it over.
2. On the gear page turn on **Reminders** and allow notifications. They now come from the iPhone
   itself. Turn reminders off in the Home Screen web app so you don't get them twice.
3. Start a fast: the Live Activity appears on the Lock Screen. If not, check
   **Settings → Fasting → Live Activities**.
4. For Apple Health, tap the gear, then **Connect Apple Health** and pick what to share. The first
   sync brings in up to two years of weigh-ins, water and calories from Health. To change what
   the app may see later, open the Health app → your picture → **Apps → Fasting**.
5. To add the Lock Screen widgets, touch and hold the Lock Screen, tap **Customize → Lock Screen**,
   tap the widget area and pick **Fasting**. For Home Screen widgets, touch and hold the Home
   Screen, tap **Edit → Add Widget** and search for **Fasting**. Open the app once first so the
   widgets have your numbers.
6. For Control Center (iOS 18), swipe down from the top right, tap **+ → Add a Control** and
   search for **Fasting**.

## Working on it with a Mac

```sh
brew install xcodegen
cd ios && xcodegen && open Fasting.xcodeproj
```

Pick your team under **Signing & Capabilities** for both targets, then run it on your iPhone.
