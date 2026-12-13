# iPhone push for level alerts: owner's setup

Decision: Dec 12, 2026, 10:30 PM ET. The Alerts board ships with iPhone push from the start.

The server and the website side are done in this repository. The iOS app and the Apple and Railway accounts
are yours. This page lists every step that only you can do. You type every credential into Xcode, the Apple
Developer site or Railway yourself. Never paste one into a chat, an issue or a commit.

## What is already in place

- **Server.** The server (`server/apns.ts`, `server/levelAlertPush.ts`) sends pushes to Apple (APNs) over
  HTTP/2. It signs each request with your `.p8` key (an ES256 token). It reads four variables by name only:
  `APNS_KEY_P8`, `APNS_KEY_ID`, `APNS_TEAM_ID` and `APNS_BUNDLE_ID`. If any of them is missing, the server sends
  nothing, and the Alerts sheet shows "Not set up" with the names of the missing variables.
- **iOS project.** The repository already holds the Capacitor iOS project (`ios/`, `capacitor.config.json`):
  - `capacitor.config.json` sets how a push shows while the app is open (`plugins.PushNotifications`).
  - `ios/App/App/AppDelegate.swift` hands the APNs device token to the plugin.
- **Plugin package.** `@capacitor/push-notifications` is added to `package.json` (CI installs it, see
  `.github/npm-add.txt`). The website does not bundle it; the app reaches it through the native bridge.

## Your steps

1. **Bring your iOS project up to date.**
   - In Terminal, go to your project folder: `cd ~/Downloads/"Batcave-iOS 4"`.
   - If the folder is a git checkout of this repository, run `git pull`, then `npm install`. You get the new
     `package.json`, `capacitor.config.json` and `AppDelegate.swift`.
   - If it is not a git checkout, run `npm install @capacitor/push-notifications@^8.1.3`. Then do both of these
     by hand:
     - Copy the `"plugins"` block from this repository's `capacitor.config.json` into yours.
     - Add the two `didRegisterForRemoteNotificationsWithDeviceToken` and
       `didFailToRegisterForRemoteNotificationsWithError` functions from this repository's
       `ios/App/App/AppDelegate.swift` to yours.
2. **Install the Capacitor push plugin into the iOS project.** Run `npx cap sync ios`. It lists the plugin in
   `ios/App/CapApp-SPM/Package.swift`. The repository's copy already lists it, and the iOS build in CI checks that
   copy against what `cap sync` writes. Do not edit that file by hand.
3. **In Xcode, add the two capabilities.**
   - Open `ios/App/App.xcodeproj`.
   - Select the **App** target and open the **Signing & Capabilities** tab.
   - Click **+ Capability** and add **Push Notifications**.
   - Click **+ Capability** again and add **Background Modes**. Tick **Remote notifications**.
   - Keep automatic signing on, with your team selected. Xcode then turns on push for the app's identifier.
   - Note the **Bundle Identifier** on the **General** tab. It goes into Railway in step 5.
4. **In your Apple Developer account, create an APNs auth key.**
   - Go to developer.apple.com, then **Certificates, Identifiers & Profiles**, then **Keys**, then **+**.
   - Name the key (for example "Batcave push"), tick **Apple Push Notification service (APNs)** and set it to
     **Sandbox & Production**. Click **Continue**, then **Register**.
   - Click **Download** to get the `.p8` file. Apple lets you download it once only, so keep it somewhere safe.
   - Note the **Key ID** shown on the key's page.
   - Note your **Team ID**. It is under **Membership details**, and also at the top right of the developer site.
5. **In Railway, add the variables.**
   - Open the Batcave service, then **Variables**, then **New Variable**. Add each of these by name and type or
     paste the value yourself:
     - `APNS_KEY_P8`: the whole text of the `.p8` file, including the `BEGIN` and `END` lines.
     - `APNS_KEY_ID`: the Key ID from step 4.
     - `APNS_TEAM_ID`: the Team ID from step 4.
     - `APNS_BUNDLE_ID`: the Bundle Identifier from step 3.
     - `APNS_ENV` (optional): leave it unset for an app you run from Xcode (sandbox). Set it to `production`
       only for TestFlight or App Store builds. When it is unset and Apple refuses a token, the server tries the
       other environment once.
   - Change nothing else in Railway. Do not set `BATCAVE_ALLOW_OPEN`.
   - Railway redeploys the service when the variables are saved.
6. **Rebuild and test on your iPhone.**
   - In Xcode, pick your iPhone as the run destination and choose **Product**, then **Run**.
   - In the app, tap the bell to open **Alerts**.
   - Under **Push on this iPhone**, tap **Turn on push**, then tap **Allow** when iOS asks. The row should
     read **On**.
   - Tap **Send test**. A notification titled "Batcave test alert" should arrive, and the row shows a line such
     as "Pushed to 1 iPhone at 9:47 PM ET."
7. **Choose what you want alerts for.** Tap **Choose levels and limits** and pick:
   - the levels (Ceiling, Floor, Turning point, Magnet, Call wall, Put wall);
   - the events (Touch, Close through, Close back);
   - the daily limit;
   - the alert hours. The default is 9:15 AM to 4:15 PM ET on trading days, and the rest of the day is quiet.

## If something is off

| The sheet says | What it means and what to do |
|---|---|
| Not set up: `APNS_…` missing | That variable is not in Railway, or its name is misspelled. |
| Not set up: `APNS_…` not readable | The value has the wrong shape. The key ID and the team ID are 10 letters and digits. The `.p8` must be the whole file. |
| This app build has no push plugin | Step 2 (`npx cap sync ios`) did not run before the build. |
| Permission denied | Turn on notifications in iOS Settings, then Batcave, then Notifications. Then open Alerts again. |
| iOS gave no push token in time | The Push Notifications capability is missing (step 3), or the signing profile does not include push. |
| Push is already on for 5 iPhones | At most 5 iPhones can have push on. Turn it off on one of them first. |
| Test pushes are limited… | Send test works once every 10 seconds, and 10 times an hour. |
| APNs answered DeviceTokenNotForTopic | `APNS_BUNDLE_ID` is not the app's Bundle Identifier. |
| APNs answered InvalidProviderToken | `APNS_KEY_ID` or `APNS_TEAM_ID` does not belong to the `.p8` key. |
| A device token APNs no longer accepts was removed | The app was deleted or reinstalled. Turn push on again in Alerts. |

## What only your iPhone can test

The CI sweep shows the sheet in a browser only: "Push works in the iPhone app" and the sample's "Not set up".
These need the real app on your phone:
- the iOS permission prompt and the "Permission denied" state;
- the APNs device token;
- a push arriving on the lock screen;
- a push showing while the app is open;
- the Send test round trip.
