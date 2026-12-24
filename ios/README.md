# Ringside for iPhone

A native shell around the Ringside web app, plus Home Screen and Lock Screen widgets.

- **The app** shows the deployed site inside a native shell: the system tab bar (Liquid Glass on iOS 26) with a web view per tab so each keeps its place, swipe back, pull to refresh, an offline screen, and the CSV and JSON exports open the share sheet. Sign-in with Oura happens inside it; the tab bar appears once you are signed in.
- **Widgets** are native SwiftUI: Today (small, medium, and three Lock Screen sizes) and Last night (small). They refresh about twice an hour.

## How the widgets get data

Widgets cannot use the web view's login. After you sign in, the app asks the server for a **read-only key** (`POST /api/device/token`) and keeps it in the App Group container that only the app and its widgets can read. Widgets send that key to `GET /api/widget/summary`, which returns one small, already-formatted summary of the latest day. The server stores only a hash of the key. Signing out gives the key back; "Delete everything" removes every key.

## Build it on a Mac

Needs Xcode 16 or later and [XcodeGen](https://github.com/yonaskolb/XcodeGen).

```sh
brew install xcodegen
cd ios
xcodegen generate
open Ringside.xcodeproj
```

In Xcode, pick your team under Signing & Capabilities for both targets (or set `DEVELOPMENT_TEAM` once in `project.yml`), then run on your phone. Xcode registers the two bundle IDs and the App Group for you.

Things you may want to change, all in `project.yml`:

| Setting | Default |
| --- | --- |
| Site the app opens (`RingsideBaseURL`, on both targets) | `https://ringside-ashy.vercel.app` |
| Bundle IDs | `com.arjun2908.ringside`, `com.arjun2908.ringside.widgets` |
| App Group | `group.com.arjun2908.ringside` (also in `Shared/Config.swift`) |

## Without a Mac: TestFlight from GitHub

`.github/workflows/ios-testflight.yml` archives and uploads from a GitHub Mac runner. Run it from the repository's Actions tab. It needs:

1. **An App Store Connect API key.** App Store Connect, Users and Access, Integrations, App Store Connect API. Create a key with the Admin role (it has to create signing certificates) and download the `.p8` file once.
2. **Four repository secrets** (GitHub, Settings, Secrets and variables, Actions): `APPLE_TEAM_ID`, `ASC_KEY_ID`, `ASC_ISSUER_ID`, and `ASC_PRIVATE_KEY` (the whole text of the `.p8` file).
3. **An app record** in App Store Connect with bundle ID `com.arjun2908.ringside`. The first run registers the bundle IDs; if the upload step then fails because the app does not exist, create the record and run it again.

Builds appear under TestFlight for internal testers (people on your App Store Connect team) with no review.

## Checks

`.github/workflows/ios.yml` builds on every push that touches `ios/`, runs the tests in a simulator, and publishes to the `ios-ci` branch: a render of every widget layout, launch screenshots, a trimmed build log, and the generated Xcode project.

The tests decode `RingsideTests/Fixtures/summary.json`, which is real output of the server's summary endpoint for the built-in sample person, so the Swift model and the server cannot drift apart unnoticed.

## Not built yet

- Push notifications. They need an Apple push key on the server and can only be tested on a real phone.
- Widgets for a partner's data.
