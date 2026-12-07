# Deep Dive — Bansify Browser (`github.com/Bansify/browser`) + `browserweb`

> **"A fast, privacy-respecting web browser for Android phones, tablets and TVs."**
> Kotlin + Jetpack Compose. Chrome-style omnibox/toolbar, tab switcher, reading mode, bookmarks, history, downloads, local settings surface. **No account needed to browse — no trackers, no analytics.**
> GPL-3.0 · Android 24+ (Android 7.0) · Kotlin 2.4 · Material Compose.

## 1. What it is

- A native Android shell around a **Chromium WebView** engine with an ad/tracker **host-list blocker** built in.
- Feature set: omnibox (URL/search unified), tab switcher with **real tab previews**, reading mode, bookmarks, history, downloads manager, TV-friendly 10-foot layout, **optional** encrypted sync of bookmarks / open tabs / passwords through a Bansify account.
- Releases are **signed APKs** on GitHub Releases; every source ships the **same signing key**, so switching sources never needs an uninstall.
- Official website (`Bansify/browserweb` → `browser.bansify.com`) reads the GitHub Releases API **at runtime** — every download button always points at the newest signed build (APK, `.deb`, `.tar.gz`, Windows/macOS zips), no manual version edits. Cross-platform desktop builds (Linux/Windows/macOS) are served through the same release pipeline.

## 2. The Browser in the human sense

The Browser is Bansify's flagship for "software that respects you": it works fully offline and fully **accountless**. Bansify Accounts is *optional fuel* — sign in and you get encrypted sync (bookmarks, tabs, passwords) via the same `.bansify.com` SSO used by Mail/Drive/Notes. Disconnecting the account never breaks browsing; sync data stays E2E-encrypted (no plaintext on the server).

## 3. Distribution channels

| Channel | Status | Notes |
| --- | --- | --- |
| GitHub Releases (canonical) | live | `Bansify/browser/releases/latest` — always newest; browserweb site reads it |
| Obtainium | live | `https://apps.obtainium.imranr.dev/redirect?r=https://github.com/Bansify/browser` |
| Orion Store | live | `https://rookieenough.github.io/Orion-Data/app/?id=com.bansify.browser` |
| Orion badge | shipped | shown on repo README |
| IzzyOnDroid / Zapstore | pending | "being prepared" per README; same key as GitHub builds |
| Google Play | unknown | Browser is native Kotlin distributed via signed APKs; no Play listing is documented in the repo README |
| `bansifywrap` TWA | n/a | Browser is native; `bansifywrap` is for Chrome/Bubblewrap-style web wrappers (e.g. Drive TWA) |

## 4. `Bansify/browserweb` — the official site

- **Live at** `https://browser.bansify.com` (Cloudflare Pages project `browserweb`, custom domain, proxied CNAME in `bansify.com` zone; also `browserweb.pages.dev`).
- **React + Vite SPA**; reads `api.github.com/repos/Bansify/browser/releases/latest` on every page load; every download button (Android APK, Linux `.deb` / `.tar.gz`, Windows `.zip`, macOS `.zip`) carries the real file size and points at the latest asset.
- If the GitHub API is rate-limited/unreachable, the page falls back to `/releases/latest` and says so instead of showing dead links.
- SEO: canonical URL, OG/Twitter cards, `SoftwareApplication` + `Organization` + `WebSite` JSON-LD, FAQPage structured data, `sitemap.xml`, `robots.txt`, PWA manifest, `_headers`.
- Deploy: `npm run build && npx wrangler pages deploy dist --project-name=browserweb`, or Git-connected Pages project (build `npm run build`, output `dist`).
- Assets (favicon, maskable 192/512, apple-touch-icon, og-image) come from the Browser's icon kit — the site and the app always show the same mark.

## 5. Where Browser fits in the ecosystem

| Product | Relationship |
| --- | --- |
| `Bansify/mail` (+ `mailapp`) | Same UI language (Bansify design system — Space Grotesk + Instrument Sans, tonal surfaces, `#4B46C8`/`#C2C0FF`), same account, same menu widget |
| `Bansify/drive` (web + TWA) | Browser opens Drive like any site; Drive's Android TWA is exactly what a WebView gives you with better chrome |
| `Bansify/tubeapp` | Sibling Android app; same Kotlin/Compose stack and release discipline |
| `Bansify/indogram` | The web client that the browser is the natural host for (Telegram Web A fork, also on `indogram.gothwadtech.com`) |
| `Bansify/launcher` / `computer` | Android TV surfaces — the same Android framework muscle applied to the 10-foot experience; Browser runs on TVs too |
| `Bansify/design` | Tokens and screen designs (browser home, menu, settings…) ship in the design-system gallery |
| `Bansify/bansifywrap` | Not used by Browser itself, but the canonical way other Bansify web apps get a proper Android launcher entry |

## 6. Engineering notes

- **Ad blocking** is a curated host-list, updated with releases — no per-request cloud lookups.
- **Tab previews** are real snapshots rendered as Compose surfaces, not screenshots taken from the system.
- **Reading mode** is a content-extraction pass (no external service).
- **Sync**, when enabled, uses the Bansify Accounts session cookie for auth and E2E encryption for payloads; conflicts resolve LWW by `updatedAt`.
- **No account needed**: zero onboarding, zero gate — this is a deliberate product decision, documented in the repo README and on the site.
- Releases: the site (`browserweb`) reads `Bansify/browser`'s GitHub releases, which carry the Android APK plus `.deb`, `.tar.gz`, Windows `.zip` and macOS `.zip` assets with real file sizes; integrity is handled by signed builds (a `SHA256SUMS.txt` convention is used by sibling Android repos such as `Bansify/files`).

## 7. Quick answers

- **How do I get the Browser right now?** `browser.bansify.com`, or `github.com/Bansify/browser/releases/latest`, or add the repo in Obtainium (recommended for auto-updates).
- **Does it phone home?** No analytics, no trackers; the only network calls it makes are the ones you ask for (plus optional account sync, which is opt-in).
- **Why not Play Store?** GitHub + Orion + Obtainium covers direct distribution with verifiable signatures; Play release is a business decision outside this repo.
- **Source?** GPL-3.0, `github.com/Bansify/browser`; issues and PRs welcome; releases tagged.
