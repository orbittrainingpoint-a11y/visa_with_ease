# Visa With Ease — Business (Android)

A thin native wrapper around the business web portal (`business.visawithease.com`). The business product
is a handful of forms and a file upload — sign in, build a checklist, send a request, read the readiness
dashboard, and the supplier's own upload page — none of which needs the consumer app's native depth (camera
capture pipeline, face verification, ML Kit, biometrics). A `WebView` around the already-built, already
mobile-tested business web app gives the same product as an installable app without duplicating that work
natively, and without touching the consumer app (`@visaiq/mobile`) at all.

- **Package**: `app.visaiq.business` (separate from the consumer app's `app.visaiq.mobile`)
- **Points at**: `https://business.visawithease.com/` (edit `BUSINESS_PORTAL_URL` in `App.tsx` for local dev,
  e.g. `http://10.0.2.2:5174` — the Android emulator's alias for the host machine)
- **Permissions**: `CAMERA` (so the supplier's file-upload picker can offer "take photo", not just "choose
  file"), `INTERNET`. Nothing else the web app wouldn't already ask the browser for.

## Build

```
corepack pnpm install --filter @visaiq/business-mobile
cd apps/business-mobile
npx expo prebuild --platform android      # generates ./android, not committed — regenerate any time
cd android
./gradlew assembleRelease                 # -> android/app/build/outputs/apk/release/app-release.apk
```

The release build bundles the JS into the APK, so the installed app works with no dev server running — unlike
`assembleDebug`, which expects a live Metro server and will show a red error screen without one.

Signing: a freshly prebuilt project's `release` build type reuses the auto-generated debug keystore (see
`android/app/build.gradle`'s `signingConfigs`), which is fine for internal sideloading. For a Play Store release,
generate a real upload keystore and point `signingConfigs.release` at it before shipping.

### A note on a one-time Gradle/Metro fix baked in here

`react-native-webview`'s own `android/build.gradle` declares a dead buildscript classpath
(`com.android.tools.build:gradle:7.0.4`) whose transitive dependencies are no longer resolvable from the Gradle
Plugin Portal. `scripts/patch-webview-gradle.js` removes that one line after every install (`postinstall`) —
it's safe because that classpath is never actually used to compile this module; the real AGP version comes from
the root project.

Separately, `metro.config.js` pins `config.server.unstable_serverRoot` to this app's own directory. Expo's
default monorepo detection sets that to the pnpm workspace root instead, which breaks `expo export:embed`'s
entry-file resolution during `assembleRelease` specifically (`Unable to resolve module ./index.ts from
<workspace root>/.`) — debug builds and `expo start` are unaffected, which is why this only shows up when
actually building a release APK.

## What this does not do

- No push notifications, no offline mode beyond whatever the browser would already cache.
- No native file-chooser enhancements beyond what Android's WebView gives `<input type="file">` for free.
- Android only — `app.json` restricts `platforms` to `["android"]`; iOS was never requested.
