# Bansify Ecosystem — Shared Patterns & Contracts

> Every Bansify product is built from the same parts. **If you learn this file once, you can navigate any repo in the org.**
> Everything below is reconstructed from public READMEs/docs of the Bansify org (2026-12-07) plus the `Bansify/drive` codebase. Where behavior differs per product, the product doc says so.

## 1. Identity fabric (Bansify Accounts)

### 1.1 Session model
- **Cookie-based SSO, first-party only.** Sign-in happens once at `accounts.bansify.com`. All `*.bansify.com` (and `*.gothwadtech.com`, transitionally) origins receive the same `.bansify.com` HttpOnly cookies.
- **Six account slots** (`/u/0` … `/u/5`), Gmail-style. Per-tab routing: `/u/N/...` paths plus `?authuser=N` / `?u=N` and the `X-Gothwad-Authuser` (legacy) / `X-Bansify-Authuser` header carry the selector to the API.
- **Slot cookies** are `gothwad_*` (parent-domain, HttpOnly, Secure). Cookies rotate on refresh; servers **must** iterate `upstream.headers.getSetCookie()` and re-append each cookie individually, or sessions strand.
- **No credentials in browser storage.** No passwords, tokens or session material in localStorage/sessionStorage — enforced by Accounts' rules and audited in Drive/Mail/Notes implementations.
- **401 means exactly "signed out."** Any other failure (5xx, 429, timeout, HTML from a SPA catch-all, malformed JSON) is a `503`-style service error with its own code; UIs must never convert it into a sign-in redirect loop.

### 1.2 OAuth 2.0 + PKCE provider
- Accounts is a **first-party OAuth provider**: Authorization Code + **S256** PKCE, scopes like `profile email ... offline_access`.
- Products consume it as public clients (`gothwad-notes` for Notes; Android apps via Custom Tabs; Mail's Android client against `/api/mobile/auth/*`).
- Service-to-service tokens exist separately (e.g. Bansify Pay's `PAY_INTERNAL_TOKEN` as `x-internal-token`).
- **Zero-browser cross-app silent SSO (Android):** sibling apps (`com.bansify.accounts`, Mail) issue a one-time PKCE code over **Binder IPC** (`issue_peer_code`) and redeem it at `/oauth/token` — no browser, no permission screen. Every peer-held slot is copied; the first account keeps the active slot.
- Versioned UI URLs and PKCE-only flows keep stale code from auto-signing-in legacy users.

### 1.3 The Universal Account Menu
- `https://accounts.bansify.com/widget/account-menu.js` — Google-style account sheet (`window.GothwadAccountMenu`).
- Apps **supply data + handlers** (profile, slots, switch/sign-out callbacks, unlink vault, etc.); they never draw their own menu.
- Ships with an **offline Shadow-DOM fallback** and a 6-slot switcher; verified builds fall back gracefully when the script can't load.
- `accounts` hosts the sheet; every web app embeds it. One menu to rule them all.

### 1.4 Accounts feature surface (both web + mobile)
Native password auth · passwordless Google onboarding (explicit identity linking, up to 3 Google accounts per Bansify account, verified add/remove, last-method protection) · authenticator **MFA** + recovery codes · **passkeys** (user-verified) · username-only identities (3–24 lowercase alphanumerics; historical names still work) · profile/avatars · device revocation · data export · account deletion · multi-account slots · first-party OAuth clients with release-key/App-Links discovery · atomic native revocation · birthday (single Day / Month / Year field) · security settings.

## 2. API & Worker conventions

| Concern | Convention |
| --- | --- |
| Routing | `https://<app>.bansify.com/api/*` -> Worker route on zone `bansify.com` |
| Framework | None — vanilla TypeScript Worker, `wrangler` compiles source directly (no build step) |
| Persistence | D1 (SQLite) + occasional KV. **Zero `PRAGMA`** statements in remote SQL (`SQLITE_AUTH` on remote D1); idempotent additive migrations; `ensureSchema()` on Worker cold start |
| Cold-start schema | Idempotent `CREATE TABLE IF NOT EXISTS …` in `schema.ts` — never destructive |
| CSRF | All mutations (`POST/PUT/DELETE`) verify `Origin`/`Referer` against the allowlist (https `*.bansify.com`, localhost, `*.e2b.app`, or `ALLOWED_ORIGINS`) → `403` otherwise |
| CORS | Allow-list driven; `Access-Control-Allow-Credentials: true`; allowed headers include both `X-Gothwad-*` and `X-Bansify-*` names |
| Set-Cookie forwarding | `getSetCookie()` iterated; per-cookie allowlist (`gothwad_*`/`bansify_*`) — **both** prefixes are valid; Drive fixed this on 2026-12-07 |
| Error contract | `{ ok: false, error, message? }`; user-facing codes: `unauthenticated`, `account_mismatch` (409), `vault_corrupt_locked` (409), `accounts_unavailable` (503), `rate_limited` (429) |
| Service verification | Workers **never** call `accounts.<domain>/api/*` same-zone; they call `ACCOUNTS_API_URL` (`https://api.bansify.com`) |
| Health | `GET /api/health` public, returns D1 binding status |
| Caching | KV for Accounts verification (Notes/Mail cache identity ~60s); edge cache for Store catalog; 24 h TTL answer cache in AI Studio |
| 500-line gate | TS/TSX/JS/MJS/CSS/SQL/TOML/MD all ≤ 500 lines, enforced by tests in Accounts, Drive, Docs |

## 3. Frontend conventions

- **React 19 + Vite + TypeScript + Tailwind 4** everywhere (Vite 6/8, `@tailwindcss/vite`), `lucide-react` icons, `motion` micro-animations.
- **Pages deployment**, `public/_redirects` SPA fallback (`/*  /index.html  200`), `public/_headers` for caching/security where set.
- **PWA**: manifest + service worker; installable; `/api/*` never cached; maskable icons from `Bansify/icons`.
- **Identity-first boot**: shell paints as soon as identity is known; badges/counts load after (`/api/session?meta=0` then `/api/session/meta` in Mail/Notes).
- **Startup state machines** (Drive's `useSsoVaultBootAndSync`): `checking_identity → loading_vault → telegram_connecting → ready` with generation guards, aborts, and explicit error phases — never "false signed-out".
- **Design tokens** from `Bansify/design` (`tokens.css` / `tokens.json`): canvas `#F7F5FA` light / `#121118` dark, primary `#4B46C8` light / `#C2C0FF` dark, card-pastel accent tokens, Space Grotesk (display) + Instrument Sans (body) + Source Code Pro (mono), Material Symbols Outlined (icon font). Drive (`Bansify/drive`) is the first app migrated (December 2026).

## 4. Android conventions

- **Kotlin + Jetpack Compose + Material 3**; `minSdk` 24 (21 for Launcher), `targetSdk` 34–36.
- Signed APKs on **GitHub Releases** + `SHA256SUMS.txt`; Play Store AABs where applicable; package ids `com.bansify.<app>`.
- **Signing:** keystore never committed; `Bansify/keystore` generates secrets out-of-repo; CI uses organization secrets.
- **TWA wrappers** (e.g. Drive's `android/` shell, future wrappers): depend on **`bansifywrap`** (JitPack, `com.bansify.wrap`) — native branded splash, edge-to-edge insets, version gate (`/app-version.json`), `BansifyLauncherActivity`. Replaces Bubblewrap; no per-build regeneration. `Bansify/drive` releases via `.github/workflows/build-twa.yml` → `Bansify/bansifywrap/.github/workflows/twa-release.yml@main` (inputs `app_slug`, `version_name`, `version_code`, secrets inherited).
- **Trusted Web Activity metadata:** `asset_statements`, `DEFAULT_URL`, launch URL on `*.bansify.com` so App Links verification works.
- **Distribution:** GitHub Releases (canonical), Orion Store (`com.bansify.browser`), Obtainium, IzzyOnDroid/Zapstore (pending per Browser README), same signing key across sources — switching sources never needs uninstall/reinstall.
- **Sibling-app discovery:** `Bansify` apps trust each other's release keys via App Links + `com.bansify.accounts` Binder IPC; documented in Accounts' `docs/NATIVE_ACCOUNTS.md`.

## 5. Data & storage conventions

- **No per-product databases in Supabase** — everything is **Cloudflare D1** + KV.
- **Encryption:** user-bound payloads (Drive MTProto session) use HKDF-SHA256 + AES-256-GCM with per-user AAD `gothwad-drive-vault:v1:<user_id>` and `key_version` rows (v3 = Worker-secret primary, v1 = D1 `system_keys` bootstrap fallback, v2 = legacy AAD rows). **AAD and HKDF info strings are frozen wire values.**
- **IndexedDB** client caches are scoped `${bansifyUserId}:${tgUserId}:${chatId}:${topicId}` (legacy field name `gothwadUserId` aliased by old tests; Drive fixed the scope keying in v4.0).
- **Local-first vaults** (Notes): `localStorage` is source of truth; sync pushes full state + tombstones; per-note LWW on `updated_at`; two-stage Trash (7/30/90-day retention).
- **Money:** integer paise only; no card data stored; hosted checkout pages; entitlements as data keys (`bansify.plus`, `accounts.verified_badge`, `drive.storage.extra_gb`).

## 6. Error semantics contract (UI never lies)

| Condition | API | UI |
| --- | --- | --- |
| Definitely signed out | `401` / `200 {authenticated:false}` | Auth screen |
| Broken SSO plumbing | `5xx`, `429`, timeout, HTML, bad JSON | "Service unavailable" + Retry — never a redirect loop |
| Cross-account race | `409 account_mismatch` | Re-resolve identity, re-save vault, never write |
| Unreadable ciphertext | `409 vault_corrupt_locked` | Explicit "reset & relink" path; ciphertext preserved |
| Expired migration | `migration_required` | Migration notice (Accounts native/OAuth behind migration 14) |
| Empty | `404` shares | Share-not-found page |

## 7. Documentation culture

- Every repo carries `README.md` (+ usually `AGENTS.md`, `HANDOVER.md`, sometimes `PLAN.md`/`TASK.md`/`SECURITY.md`).
- READMEs state **verification boundaries**: what is deployed vs. what is only merged vs. what tests prove. Treat any "live" claim without a dashboard check as unverified (Drive's HANDOVER is explicit about this).
- `Bansify/docs` is the curated public portal — **coverage is intentionally explicit**; it lists what is NOT yet documented.
- Sources of truth for architecture live in each repo, **not** in the website or the docs portal.
