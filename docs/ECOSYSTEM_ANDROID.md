# Deep Dive — Android & Client Apps

> Every Bansify shipping client except the web PWAs. Kotlin + Jetpack Compose (Material 3) unless noted.
> All are **free and open source**, signed with org keys, released on GitHub Releases (with `SHA256SUMS.txt` where documented), and signed in through **Bansify Accounts** where an account is needed.

## 1. Bansify Files (`Bansify/files`)

| | |
| --- | --- |
| Package | `com.bansify.files` · Android 7.0+ (`minSdk 24`), `targetSdk 36` · Kotlin / Compose / Material 3 |
| Role | The file manager for the ecosystem — browse, clean and organise storage, same account as Mail/Drive/Store |
| Features | Storage overview, folders, recent files, full directory browser · Clean tools (large files, duplicates, junk) · Collections · In-app preview (images, text, media) |
| Install | `BansifyFiles-v<version>-Release.apk` from GitHub Releases (`SHA256SUMS.txt` alongside); Play build published as `BansifyFiles-v<version>-PlayStore.aab` |
| Build | JDK 17 + Android SDK API 36 · `./gradlew :app:assembleDebug` · full guide in `docs/BUILD.md` |
| Siblings | `filesweb` (`files.bansify.com` — stub, just a README) and `photosapp` (stub) are the planned web/gallery surfaces |

## 2. Bansify Launcher (`Bansify/launcher`)

- High-performance **Android TV** launcher (minSdk 21, targetSdk 34). Native Android Views + ViewBinding (not Compose), RecyclerView; zero-lag D-pad navigation, high-contrast focus, leanback cards.
- Features: fuzzy app search with Voice search (`RecognizerIntent`) · five gradient wallpapers + custom Storage-Access-Framework wallpapers · five scrims (readable text over bright images) · background-media awareness (shows what's playing; can silence stock boot-ad audio behind a boot shield) · Quick Dashboard on the clock cluster (Wi-Fi, Bluetooth remote, battery, volume/mute, shortcuts to system settings, Bluetooth permission requested on-demand).

## 3. Bansify Computer (`Bansify/computer`)

- **Windows 11-style desktop for Android TV / set-top boxes** (`com.bansify.computer`) — app grid, Start menu, taskbar, notifications, search, floating windows for File Manager/Browser/Store.
- **Keyboard + mouse required** — not compatible with D-pad-only TVs. Install as Default Home via Settings → Apps → Home App, or force with `adb shell cmd package set-home-activity com.bansify.computer/.MainActivity`.
- Accessibility Service enables **hardware volume keys** and **global F2–F12 shortcuts** (e.g. F10 → any app) even while another app is open.
- Unified `#212121` charcoal desktop, drag-and-drop desktop icons for all installed apps (built-ins + web apps), Chrome-style built-in multi-tab browser with ad/popup blocker, Incognito, `C:\Downloads`-style manager and 1-click "Install website as desktop app".

## 4. PlusTube / Gothwad Tube (`Bansify/tubeapp`)

- Privacy-respecting **YouTube + YouTube Music** client (Jetpack Compose, Material 3, Kotlin), Android 8.0+, GPL-3.0.
- **SponsorBlock**, **DeArrow**, background playback, downloads, and **PlusTube Neuro** — a local recommendation engine that learns on-device and never leaves the phone. No account, no ads, no Google sign-in.
- Site `tubeapp.gothwadtech.com`; releases ship APKs from GitHub (watch for legacy `GothwadTech` URLs in old badges — the repo moved to `Bansify/tubeapp`).

## 5. IndoGram (`Bansify/indogram` + `Bansify/indogramapp`)

| | |
| --- | --- |
| Web | Fork of **Telegram Web A** (the contest-winning, near-zero-dependency client; Teact framework, custom GramJS MTProto). Hosted branded at `indogram.gothwadtech.com`. WebSockets, Web Workers, WASM, PWA, voice, streaming. Self-hostable; needs `VITE_API_ID/HASH` from my.telegram.org |
| Android | Kotlin / Compose / Material 3 / Room / FCM / WebRTC calls. WebView-wraps `indogram.gothwadtech.com` with native chrome + offline persistence + in-app GitHub auto-update (Material 3 changelog dialog → install via package installer) |
| License | GPL-3.0 (web fork), Apache-2.0 (Android wrapper) |
| Positioning | Bansify's Telegram surface — and the reason `drive.bansify.com` can be "unlimited zero-cost": same MTProto, same infrastructure |

## 6. Bansify Notes — Android? (`Bansify/notes`)

Notes ships as a **web PWA** (`notes.bansify.com`, Worker API at `api.notes.bansify.com`) — details in `ECOSYSTEM_PLATFORM.md`. The same `.bansify.com` account and Universal Account Menu apply; a native client would reuse the OAuth + sync contract documented there.

## 7. Android release engineering (shared)

1. Version bump outside git (`-PversionCode=`/`-PversionName=`) or via workflow inputs.
2. Signed with org keystore — never committed; `Bansify/keystore` generates the material out-of-band; CI uses org secrets.
3. APKs (+ Play Store AABs where applicable) attached to GitHub Releases with checksums; same cert across sources (Orion, Obtainium, IzzyOnDroid pending, F-Droid catalogues where listed).
4. Web-wrapper apps (Drive et al.) go through **`Bansify/bansifywrap`**: see `ECOSYSTEM_INFRA.md`.
5. Sideload trust model: users verify signatures; repo README badges point at `releases/latest` so "download" is never stale.

## 8. Matrix of Android apps vs. capabilities

| App | Needs account? | Signed/source | Category |
| --- | --- | --- | --- |
| Files | optional (SSO for ecosystem features) | APK+AAB | Tools |
| Launcher | no | APK | TV |
| Computer | no | APK | TV/desktop |
| PlusTube | no (by design) | APK | Media |
| IndoGram | Telegram account (not Bansify) | APK | Social |
| Store (`storeapp`) | Bansify Account for library/reviews | APK+AAB | Store |
| Mail for Android (`mailapp`) | Bansify Account | signed APK | Productivity |
| AI for Android (`aiapp`) | Bansify Account | signed APK | Productivity |
