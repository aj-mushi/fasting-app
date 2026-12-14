# Putting the app on your iPhone

The app is a set of static files. iPhone only allows "Add to Home Screen" apps with offline support
when they are served over **https**, so the files need a free host. Pick one:

## Option A: Cloudflare Pages or Netlify (works with a private repo, free)

1. Sign in to [Cloudflare Pages](https://pages.cloudflare.com/) or [Netlify](https://app.netlify.com/) with GitHub.
2. Create a new site from the `fasting-app` repository.
3. Leave the build command **empty** and set the output (publish) directory to `/` (the repo root).
4. Deploy. You get a link like `https://fasting-app.pages.dev`. Every merge to `main` redeploys it.

## Option B: GitHub Pages

GitHub Pages is free only for public repos (or with GitHub Pro). In the repo go to
**Settings → Pages**, choose "Deploy from a branch", branch `main`, folder `/ (root)`.
The link will be `https://aj-mushi.github.io/fasting-app/`.

## Add it to your Home Screen

1. Open the link in **Safari** on your iPhone.
2. Tap the **Share** button, then **Add to Home Screen**, then **Add**.
3. Open it from the new "Fasting" icon. It runs full screen and works offline.

## Keeping your data safe

Your data lives inside the Home Screen app on that phone. Opening the link in Safari instead of the icon
shows a separate, empty copy. Deleting the icon deletes the data, so use **Settings → Save backup file**
now and then (it opens the share sheet so you can save to Files or iCloud Drive).

## Quick look without hosting

On a computer on the same Wi-Fi run `npm start`, then open `http://<computer-ip>:8080` in Safari.
The screens work, but offline mode and Home Screen install need the https host above.
