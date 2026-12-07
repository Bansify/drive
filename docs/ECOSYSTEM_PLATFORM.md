# Deep Dive — Cloud Services & Web Products

> Store, Pay, AI Studio, Notes, Meet, GitPlus, RemoteDesk. Everything here talks to Bansify Accounts; everything here runs on Cloudflare; none of it uses Supabase.

## 1. Bansify Store (`Bansify/store`) — one codebase, four surfaces

| Surface | Domain | Audience |
| --- | --- | --- |
| Store | `store.bansify.com` | Public Android app/game store: D1 catalog + F-Droid open-source catalogue, search, details, reviews, library, wishlist, direct APK downloads |
| Console | `storeconsole.bansify.com` | Developer portal: free registration, app creation, **APK upload to GitHub Releases** with auto-manifest inspection, D1 + edge-cache **WebP image uploads**, review replies, analytics |
| Admin | `storeadmin.bansify.com` | Moderation: manual APK review queue, approve/reject, suspend/restore, abuse reports |
| Store App landing | `store.bansify.com` | Download page for the native client — technically a fourth `?mode=storeapp` surface of the same Vite app |

- **Architecture:** Vite SPA with `?mode=store|console|admin|storeapp` + `shared/brand.ts` (no hardcoded names — `VITE_APP_NAME`, `VITE_APP_DOMAIN`, `APP_NAME`, `*_HOST` override) and a **Cloudflare Worker** (`worker/`) exposing `/api/*` over **D1** with **edge caching**.
- **Zero-card storage:** large APKs ship via **GitHub Releases** (first-party + dev-uploaded), catalog metadata/images in D1 + edge cache, F-Droid upstream merged client-side (hosted metadata cached 6 h; F-Droid APKs download straight from F-Droid, never proxied, Gothwad/Bansify listings win collisions).
- **Identity:** light identity `/api/me?light=1` runs **concurrently** with the public catalog; identity publishes first; private data (`library`+`wishlist` on Store, `/api/dev/apps` on Console, `/api/admin/*` on Admin behind server-verified `isAdmin`) loads lazily per surface. Accounts down ⇒ store still reads, permissions render `unavailable` — never false "not admin".
- **Universal Account Menu** embedded everywhere (6 slots, `/u/0..5`).
- **Native client:** `Bansify/storeapp` (`com.bansify.store`) — tabs Home | Apps | Bansify | Games | Profile; Bansify tab shows only live-on-Store first-party apps; F-Droid + IzzyOnDroid sources listed with index sizes/sync times and failover mirrors; foreground download/install flow with Android's package installer; debounced server-side search.
- **Release assets** live in `Bansify/storefiles` (kept out of app source for cache-friendly delivery).
- Docs: `docs/SETUP.md` (D1/Worker/Pages), `docs/KIWI_MIGRATION.md`, `docs/DEVELOPER_GUIDE.md`, `PLAN.md` (architecture & threat notes), `HANDOVER.md`.

## 2. Bansify Pay (`Bansify/pay`) — entitlements as infrastructure

- **One service decides what a user may do** — extra Drive storage, verified badge, Plus tier — so no product implements billing itself.
- **Deployed:** Worker `pay` on route `pay.bansify.com/api/*`, Pages front-end, D1 `payments` (`83e2f480-33a9-4e76-825f-9f6096c1dd1c`).
- **Phase 1 (live)** endpoints: `GET /api/health` · `GET /api/v1/products` (public catalog) · `GET /api/v1/entitlements/:userId` (service-to-service, needs `PAY_INTERNAL_TOKEN`) · `GET /api/v1/me/entitlements` · `GET /api/v1/me/subscriptions` · `POST /api/v1/checkout` · `POST /api/v1/mock/pay` (test provider).
- **Money:** integer **paise**; no card data ever stored; checkout uses the provider's hosted page; providers switch via `PROVIDER` env (`mock` today → `razorpay` when keys land) — both paths end in the same `settleOrder()`.
- **Schema:** `products, prices, customers, subscriptions, payments, invoices, entitlements, webhook_events, audit_log` (`migrations/0001_init.sql`).
- **Consumers cache ≤ 60 s** (`GET /api/v1/entitlements/:userId` with `x-internal-token`); revoked entitlement must not survive longer.
- **Entitlement keys:** `bansify.plus=true` · `accounts.verified_badge=true` · `drive.storage.extra_gb=100`.
- Next phases: Razorpay test→live + billing portal; webhooks (`payment.captured`, `subscription.charged`/`halted`, `refund.processed`) with idempotent event storage; consumers (Accounts blue tick, Drive quota).

## 3. Bansify AI Studio (`Bansify/ai` + `Bansify/aiapp`)

- **One product, two clients**: web (React 19, Vite 6, Tailwind 4) at `ai.bansify.com` and Android (`com.bansify…`, Compose, Material 3) — both talk to **one Worker** (`worker/`).
- **Free-tier reality:** Groq ≈1,000 req/day + Gemini Flash-Lite ≈500/day + OpenRouter free ≈50/day + Workers AI ≈ 2,500–3,000 requests/day ⇒ ~200–400 DAU.
- **Router:** Sarvam first (Indian languages, Hinglish), fallbacks OpenRouter → Groq → Gemini.
- **Storage:** D1 (`users, providers, models, cache, usage, feedback, user_memory`) + **KV** (answer cache, 24 h TTL; rate limiting). Per-user memory + chat history live **on the account**, never on the device.
- **Auth:** Bansify Accounts (session JWT); Android sign-in is the shared accounts flow (same screen as Mail).
- Android (`aiapp`): streamed replies, markdown-lite, model picker in chat; everything else is honestly stubbed "Coming soon" (no mock screens).

## 4. Bansify Notes (`Bansify/notes`)

- **Live:** web PWA at `notes.bansify.com` (Git-connected Pages, builds on push to `main`) + Worker API at `api.notes.bansify.com` (D1-native, same pattern as Mail) + D1 `notes` (`notes`, `notes_settings`, legacy `vaults`).
- **Stack:** React 19 + TS, Vite 8, Tailwind 4, Workers + D1, `lucide-react`, Material Symbols, `motion`; PWA via `vite-plugin-pwa` (app-shell offline, `/api/*` always network).
- **Auth:** (a) web cookie path — same-origin calls, Worker verifies upstream `api.bansify.com/api/auth/me`; (b) native/OAuth bearer — Worker verifies `GET https://api.bansify.com/oauth/userinfo`, requires `client_id = gothwad-notes` and scope `notes`; a token for another app is a **403, never a session**.
- **Local-first sync (browser rules):** vault in `localStorage` (`bansify_notes_vault_v1`) — app works fully offline; when signed in, `src/services/sync.ts` pushes full state (`POST /api/sync/push {device, notes[], deletedIds[]}`, per-note LWW on `updated_at`, stale push never overwrites a newer row), then pulls since the cursor (`GET /api/sync/pull?since=…`; tombstones arrive as `deletedIds`). Tombstones purge after per-user retention (**7/30/90 days**). Demo seeds never upload.
- **Two-stage Trash:** first delete → Trash (syncs, restorable); second → tombstone (syncs everywhere).
- **Multi-account:** `/u/0..5` slots via `X-Gothwad-Authuser` / `X-Bansify-Authuser`; verified strictly before reaching Accounts.
- Legacy whole-vault `/api/vault` kept for old clients; mapped onto per-note storage. Verification results cached in KV 60 s.

## 5. Gothwad Meet (`Bansify/meet`) — meet.bansify.com

- **Zero-backend** Google-Meet-style conferencing: HD P2P WebRTC mesh via **PeerJS** (public broker), dark `#212121`/light `#ffffff`, floating control bar, active-speaker glow, green-room lobby (camera/mic preview, virtual background blur, front/back toggle).
- Features: screen share, in-meeting chat with chimes, participant list + pin/spotlight, host controls (mute, chat/screen permissions), collaborative whiteboard, live captions (speech-to-text), emoji reactions with confetti, three layouts (Tiled/Spotlight/Sidebar).
- Static SPA on Pages (`public/_redirects`), no database, no account server — meetings work account-free; links are rooms.

## 6. GitPlus (`Bansify/gitplus`) — mobile GitHub workspace

- React + TS + Vite + Tailwind; browse repos, edit files, manage issues/PRs, inspect Actions, review code, upload/compare ZIP codebases. Installable PWA.
- **Two separate connections:** (1) sign in with Bansify Accounts (Pages Function `/api/session` verifies cookies against Accounts); (2) connect **GitHub separately** — OAuth App (`GITHUB_CLIENT_ID`/`GITHUB_CLIENT_SECRET`) or a PAT supplied by the user; either is bound to the verified account ID and kept in **tab session only**; **no D1, no cross-device token sync**.
- **Architecture:** Pages + Pages Functions — no database. `/api/github/*` handles OAuth state/callback/code exchange; browser never sees an Accounts token.
- **First-party HTTPS origin required for SSO** (cookies are `.bansify.com`); the proposed origin `gitplus.gothwadtech.com` is configured in source but **not provisioned**; `pages.dev`/localhost/e2b show a setup message instead of fake auth. See `docs/github-oauth.md`.

## 7. Gothwad Remote Desktop (`Bansify/remotedesk`)

- Connect to a **Windows 11 PC** from any phone/browser — modelled on Chrome Remote Desktop. WebRTC P2P streaming (PeerJS + STUN/TURN), **no database**, Cloudflare Pages, `#212121`/`#ffffff` theme, Universal Account Menu.
- Host setup: click **Turn on** → download `GothwadRemoteHostSetup.exe` → pick computer name + 6-digit PIN → `gothwad-remote://` launches the native installer. PIN never crosses the network — HMAC-SHA256 challenge-response (`HMAC(pin, nonce:viewer:mode)`) verified on the host.
- Modes: **Remote Access** (your pre-approved PCs), **Remote Support** (PIN-based assistance), **Set up via PowerShell**; optional isolated Hyper-V VM workspace; file transfer, Administrator PowerShell, live Task Manager in-session.
- Safety: explicit owner consent (`--confirm-owner-consent`), always-on-top "Your desktop is shared" banner with Stop button, documented power cautions.
- Docs index: `docs/01-architecture.md` … `docs/05-option-c-guacamole-rdp.md`.
