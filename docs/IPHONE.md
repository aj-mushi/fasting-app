# Putting the app on your iPhone

The app is a set of static files. iPhone only allows "Add to Home Screen" apps with offline support
when they are served over **https**, so the files need a free host. Pick one:

## Recommended: Cloudflare Worker (needed for reminders and photo estimates)

Follow [SERVER.md](SERVER.md). For the native app with a Lock Screen timer, see [IOS.md](IOS.md). It hosts the app and the small server for reminders and food-photo
estimates in one free Cloudflare Worker. The options below still work for the app on its own, but
without reminders or photo estimates.

## Option A: Cloudflare Pages or Netlify (works with a private repo, free)

1. Sign in to [Cloudflare Pages](https://pages.cloudflare.com/) or [Netlify](https://app.netlify.com/) with GitHub.
2. Create a new site from the `fasting-app` repository.
3. Leave the build command **empty** and set the output (publish) directory to `public` (Netlify picks this up from `netlify.toml`).
4. Deploy. You get a link like `https://fasting-app.pages.dev`. Every merge to `main` redeploys it.


## Add it to your Home Screen

1. Open the link in **Safari** on your iPhone.
2. Tap the **Share** button, then **Add to Home Screen**, then **Add**.
3. Open it from the new "Fasting" icon. It runs full screen and works offline.

## Keeping your data safe

Your data lives inside the Home Screen app on that phone. Opening the link in Safari instead of the icon
shows a separate, empty copy. Deleting the icon deletes the data, so use **Settings → Save backup file**
now and then (it opens the share sheet so you can save to Files or iCloud Drive).

## Quick look without hosting

On a computer on the same Wi-Fi run `npm start` (or `npm run dev` for the server too), then open `http://<computer-ip>:8080` in Safari.
The screens work, but offline mode and Home Screen install need the https host above.
