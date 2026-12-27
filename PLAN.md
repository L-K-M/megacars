# Megacars native builds: plan and status

This fork (L-K-M/megacars, forked from [Fidreus/megacars](https://github.com/Fidreus/megacars), MIT) adds native
builds of the game: desktop apps for macOS, Windows and Linux (Electron) and an Android app (Capacitor), with
controllers and touchscreens working everywhere. The web game, its gameplay and the server stay as upstream has
them. The README's "Native builds" section is the user-facing documentation; this file tracks the work.

## Status (2026-12-05)

The work was merged into this fork's `main` through pull request L-K-M/megacars#1 (merge commit 7d3682f). Nothing
goes upstream to Fidreus/megacars unless the owner asks for it.

Done and verified:

- **Client:** native build mode (`npm run build:native`, `VITE_NATIVE=1`) without the service worker or the update
  check. `src/client/net/server.ts` routes API, WebSocket and share links; `VITE_SERVER_ORIGIN` points a native build
  at a server. Offline native builds share track links to the public web game (`WEB_GAME_ORIGIN`,
  https://megacars.yrsel.nu), since track codes carry the whole track. Touch controls also switch on with the first
  touch on hybrid devices.
- **Desktop (Electron 45, electron-builder 26):** `desktop/main.js` serves `dist/` from a privileged `app://megacars/`
  scheme (traversal blocked; reviewed). The renderer is sandboxed. Only http(s) links go to the system browser.
  There's F11 fullscreen and a single-instance lock. Outputs: dmg and zip (arm64 and x64) on macOS, NSIS and zip on
  Windows, AppImage, deb, rpm and Flatpak on Linux. macOS builds are signed in CI (see Signing); the others are unsigned.
- **Android (Capacitor 9):** app id `ch.lkmc.megacars`, compileSdk 37, targetSdk 36, minSdk 26. versionName and
  versionCode follow `package.json` (0.10.0 → 1000). The app runs in sensorLandscape, immersive, with the screen kept
  on and a black window.
  - In solo races, hold either half of the screen to steer in that direction.
    Touch driving applies full throttle automatically and yields to the brake.
  - Controller key and motion events go to the WebView and are consumed, so B never turns into Back. The source
    check compares full source constants and leaves system keys alone.
  - Back (predictive back on SDK 36, through an `OnBackPressedCallback`) sends Escape with scan code 1, because the
    game reads `KeyboardEvent.code`.
  - Release builds are minified and signed from the `ANDROID_KEYSTORE*` environment variables when those are set.
- **Server:** opt-in CORS for native apps (`CORS_ORIGINS=app://megacars,https://localhost`, `src/server/cors.ts`);
  unset, responses are unchanged. Only public `/api/` (not `/api/stats`), GET/HEAD/POST, content-type.
- **CI (`.github/workflows/native.yml`):** runs on pull requests, pushes to `main` and `v*` tags. Jobs: typecheck and
  tests, the desktop matrix (macOS, Windows, Ubuntu), and the Android APK (signed release when the secrets
  `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` and `ANDROID_KEY_PASSWORD` exist,
  otherwise `Megacars-<version>-debug.apk`). macOS builds are signed when `MACOS_CSC_LINK` and
  `MACOS_CSC_KEY_PASSWORD` exist. A `v*` tag creates a GitHub release with every file.
- **Tests:** `npm run typecheck`, `npm test` (380 tests). All CI jobs passed on the pull request and on `main` after
  the merge (runs 47534242087 and 47534283950).
  All five checks also passed on the [signing PR](https://github.com/L-K-M/megacars/pull/2).
- **First release:** [v0.10.0](https://github.com/L-K-M/megacars/releases/tag/v0.10.0) was published as a
  prerelease at signing merge commit `e308f69`. All 14 uploaded files matched the SHA-256 digests of the CI
  artifacts. Windows, Linux and Android came from the [tag run](https://github.com/L-K-M/megacars/actions/runs/47554054946).
  At publication, its macOS job and the [post-merge macOS job on main](https://github.com/L-K-M/megacars/actions/runs/47554026549)
  were still queued. The macOS packages came from the [signing PR run](https://github.com/L-K-M/megacars/actions/runs/47544071451),
  whose Git tree exactly matches the tag. The Apple silicon and Intel apps from both DMGs and ZIPs passed strict
  code signature verification with the expected Apple Development certificate. The release APK passed
  `apksigner` verification with the release key and its manifest is non-debuggable.
- **Signing (set up 2026-12-05, owner's decisions):**
  - Android: one release keystore (PKCS12, RSA 4096, alias `megacars`, valid until 2056), generated on the owner's
    Mac. The keystore and its password are in `~/megacars-signing` there; the owner keeps an offline copy. The four
    `ANDROID_KEYSTORE*`/`ANDROID_KEY*` secrets are set on L-K-M/megacars. Certificate SHA-256:
    `2D:6E:04:80:32:13:68:33:1E:FD:15:F7:87:B9:F3:38:FD:DD:D3:57:86:61:0B:66:BB:C7:1C:17:33:CB:9A:E1`.
  - macOS: the owner chose the existing Apple Development certificate (`Apple Development: itunes@lkmc.ch`, team
    293A48LC7B, SHA-1 A0F9C2C1E8BF9481D59091B67ECD3425242C4A1A, expires 2027-12-05). Its .p12 is in
    `~/megacars-signing` and in the `MACOS_CSC_LINK`/`MACOS_CSC_KEY_PASSWORD` secrets. electron-builder signs with
    hardened runtime and its default Electron entitlements; notarisation is skipped. A development certificate
    can't be notarised, so Gatekeeper still blocks downloaded copies until the user chooses Open Anyway (README).
    Checked by hand: a local build signed from the .p12 the way CI does it passes `codesign --verify --deep
    --strict` and runs.
- **Checked by hand:**
  - Electron on macOS: renders, no errors, the CORS round trip works against a local server.
  - Android emulator (API 36): touch, a virtual Xbox 360 pad (stick, D-pad, A, B), Back → Escape (submenu → main
    menu; pause in a race), volume keys, and a minified, signed release build.
- **Reviews:** three areas by helper models plus my own pass, then two independent verifiers of the fixes; both
  verifiers had no findings.

## Next steps

1. **Keys to renew and keep (owner).** Back up `~/megacars-signing` offline. Renew the Apple Development certificate
   before 2027-12-05 and replace the two `MACOS_CSC_*` secrets. For Google Play (store account: owner's decision), add
   an `assembleRelease` → `bundleRelease` (AAB) step.
2. **Notarised macOS builds (owner's decision).** Gatekeeper-clean downloads need a Developer ID Application
   certificate (only the Account Holder can create one) and an App Store Connect API key for notarisation
   (electron-builder reads `APPLE_API_KEY`, `APPLE_API_KEY_ID`, `APPLE_API_ISSUER`). With those as secrets, swap the
   .p12 and pass the three variables to the build step. Windows Authenticode stays optional.
3. **Real hardware.** Test gamepads on macOS, Windows and Linux desktop (Chromium's Gamepad API), and run the Windows
   installer and the Linux packages on real machines. CI only starts the .deb, .rpm and Flatpak on a virtual display.
4. **Online play (optional).** A native build with `VITE_SERVER_ORIGIN` needs a server started with `CORS_ORIGINS`.
   Upstream's server (megacars.yrsel.nu) does not set it. Options: run an own server, or offer the CORS change upstream
   (ask the owner first).
5. **Keep up with upstream.** Regularly merge `upstream/main` (Fidreus) into `main` and rerun CI. Keep native changes
   small and in their own files, so merges stay easy. As of 2026-12-05, the fork contains upstream commit
   `acf94b0` and upstream has no new commits to merge.
6. **Clean-up (owner).** The first fork, BigBoyDevBox/megacars, is obsolete (its PR #1 is closed); delete it.
7. **Licensing note.** The music is CC BY-NC-SA (see `public/music/CREDITS.md`). Free distribution is fine; paid store
   listings are not.

## Working notes

- Install: `npm ci`. npm 11 skips Electron's install script; `scripts/electronInstall.ts` (postinstall) fetches the
  binary.
- Desktop: `npm run desktop:start` (run locally), `npm run desktop:dist` (installers for this OS into `release/`).
- Android: JDK 21 and the Android SDK. Run `npm run android:sync`, then `npm run android:apk` (debug), or
  `cd android && ./gradlew assembleRelease` (set the `ANDROID_KEYSTORE*` variables to sign; the release key is in
  `~/megacars-signing`).
- Emulator tests on this Mac:
  - AVD `cr-api36`, booted with
    `$ANDROID_HOME/emulator/emulator -avd cr-api36 -no-window -no-audio -no-boot-anim -no-snapshot-save &`.
  - Gamepad: the virtual Xbox pad from L-K-M/RRSR `tools/android/vpad.c` is installed as `/data/local/tmp/vpad`
    (needs `adb root`). Its stdin commands are `btn <code> <0|1>`, `abs <code> <value>` and `wait <ms>`.
  - `adb shell input keyevent` sends scan code 0, so the page sees `KeyboardEvent.code` "" for those keys. Test keyboard
    paths with the pad or real scan codes.
- Remotes in the local checkout: `origin` = L-K-M/megacars, `upstream` = Fidreus/megacars, `bigboydevbox` = the
  obsolete first fork.
