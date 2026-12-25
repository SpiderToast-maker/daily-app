# Reinstall Ripple on Cristi's iPhone (any agent can do this)

When Cristi says "reinstall Ripple" / "reinstalează", do it; no need to ask again. Ripple is signed with a free
Apple ID, so it stops opening 7 days after each install. Installing it again over the old one gives 7 new days.

1. The iPhone must be on the USB cable, unlocked, and visible in the **Apple Devices** app on Windows.
2. Run this in Git Bash **in the background** with a limit of 6 minutes. It usually takes 1 to 4 minutes and
   can sit at "Installing 100%" for a while: do not stop it early.

       wsl.exe -e bash -lc 'bash /mnt/c/Users/crist/Projects/daily-app/ios/build.sh install </dev/null'

   In PowerShell the same line works too.
3. Done means: the last line says `INSTALLED. Works until <date>`. Tell Cristi that date.
4. Ask Cristi to **open Ripple once**. That moves the warnings (times chosen in Ripple: Settings → Reinstall) to the new date.

## Never
- Never delete Ripple from the phone and never change the bundle ID: both lose Cristi's data.
- Never type an Apple password. If xtool asks for a login, Cristi runs `xtool setup` in WSL.

## If it fails
- "No iPhone on USB": replug the cable, unlock, tap Trust, open Apple Devices, run it again.
- It hangs until the limit: replug the cable, keep the screen on, run it again. If it still hangs, restart the iPhone.
- `ani.sidestore.io ... HTTP 502` (or another 5xx): the server xtool uses for signing is down for a moment. Nothing changed
  on the phone; try again after a few minutes. This is why Ripple should not be left to the last hour.
- The app says "Untrusted Developer": iPhone Settings → General → VPN & Device Management → the Apple ID → Trust.
- It asks for Developer Mode: iPhone Settings → Privacy & Security → Developer Mode.
- `xtool devices` never exits: do not use it.
