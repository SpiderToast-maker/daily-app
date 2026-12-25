# Ripple for iPhone

The app is shown as "Ripple"; the project, bundle ID and data keys keep the old name "daily" on purpose.

A small SwiftUI app that shows the bundled web app in a WKWebView, offline. The web files stay the only
source: `build.sh` copies them in, so rebuild after changing them.

- `WebView.swift`: serves the files at `daily://app/`, shows alert/confirm/prompt, opens outside links, share sheet for backups.
- `Reminders.swift`: an alarm (AlarmKit, rings in silent mode) at a session's expected end; a notification if alarms are not allowed. The page sends the full list (`js/lib/native.js`).

## Build and install (in WSL, with xtool)
    ios/build.sh            # build only
    ios/build.sh install    # sign and install on the connected iPhone

With a free Apple ID the app stops opening after 7 days: run `install` again (steps in `REINSTALL.md`). That keeps
the data. `Expiry.swift` sends notifications before the end, at the times chosen in Settings → Reinstall.
Do not delete the app from the phone to "reinstall" it: that deletes its data.

## Moving the data from the web app
The iOS app has its own empty storage; it cannot read the Home Screen web app's data.
1. Old app: Settings → Save backup → Save to Files. A backup holds one profile: repeat for each profile.
2. New app: (create and select the same profile, if there are several) Settings → Restore from backup… → pick the file.
3. Compare the calendar and schedule in both. Keep the old app until they match.

Never change the bundle ID (`xtool.yml`) or the `daily://app` address (`WebView.swift`): the data would seem lost.
