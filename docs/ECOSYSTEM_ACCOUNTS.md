# Deep Dive — Bansify Accounts (`github.com/Bansify/accounts`)

> **The identity hub behind every Bansify app.** Native password sign-in, passwordless Google onboarding, multi-account subdomain SSO and an OAuth 2.0 + PKCE provider on Cloudflare Workers and D1. One account unlocks Mail, Drive, Store, Tube, AI Studio, Notes and Docs.
> Source of truth: the repo README + `docs/`. This file is a faithful condensation for Drive contributors; production state is verified in the Cloudflare dashboard, not here.

## 1. What it is

- **Two deployables, owned in one repo:** a **Pages** site (`accounts.bansify.com` — vanilla HTML/CSS/JavaScript, *no frontend framework*) and a **Cloudflare Worker** (`api.bansify.com` — the API) with a dedicated **D1** database.
- **No paid/card-gated core service.** Provider quotas still apply (e.g. Turnstile keys required for configured interactive verification, Resend for outbound mail).
- **Self-hostable** by design: `npm ci && npm run build && npm test && npm start`; Node **22+** with built-in SQLite for tests.
- Registered as the ecosystem's only identity authority — no product stores its own passwords.

## 2. Feature surface

| Area | Details |
| --- | --- |
| Passwords | Native password auth. Minimum **8 characters**, **no** composition rules, server safety cap 128. New usernames: 3–24 lowercase alphanumerics (no dots/dashes/underscores); historical usernames still work for sign-in/recovery. |
| Google onboarding | Passwordless, **explicit identity linking** — one Google identity can authorize multiple separate Bansify accounts; returning users pick an existing account or "Add new"; **no implicit sign-in, no automatic email-based merge**. Each account links up to **3 Google accounts** with verified add/remove controls in Security; SQL 12/13 preserve links; removal protects the last method and signs out other devices. |
| MFA | Optional authenticator TOTP + one-time recovery codes. **Passkeys** (user-verified) also supported. |
| Multi-account | **Six HttpOnly parent-domain slots** (`gothwad_*`), `/u/0..5` per-tab routing, per-slot sign-out, sign-out-all, device revocation elsewhere. |
| OAuth 2.0 | Authorization Code + **S256 PKCE**, **first-party clients only**; release-key/App-Links discovery; atomic native revocation; scoped Android Accounts APIs. Docs: `docs/OAUTH.md`, `docs/NATIVE_ACCOUNTS.md`. |
| Native mobile APIs | `POST /api/mobile/auth/*` — identifier check, password sign-in, six-digit 2FA, sign-up, forgot/reset password — usable on devices with **no browser**. Six-digit `202 mfa_required` contract. |
| Cross-app silent SSO (Android) | Sibling apps (`com.bansify.accounts`) issue one-time PKCE codes over **Binder IPC** (`issue_peer_code`); redeemed at `/api/oauth/token` with zero UI. All peer slots copied; first keeps the active slot. |
| Account management | Profile (name, birthday as one joined Day / Month / Year field — no calendar picker), avatar, security settings, **device revocation**, **data export**, **account deletion**. |
| Verification & safety | Turnstile (when configured), rate limits, CSRF origin checks on mutations; PBKDF2 at ≤100,000 iterations for stored passwords. |
| Universal Account Menu | `web/widget/` hosts `account-menu.js` (Google-style sheet, offline Shadow-DOM fallback). Apps embed it; Accounts owns it. |

## 3. Deployment & operations

| Item | Value / requirement |
| --- | --- |
| Web | Cloudflare Pages project serving `web/` (build output of `npm run build`) on `accounts.bansify.com` |
| API | Cloudflare Worker (`cloudflare-worker/`), route on zone `bansify.com`, `ACCOUNTS_API_URL=https://api.bansify.com` |
| DB | Dedicated D1; migrations additive/idempotent. **Migration 14 required** for native/OAuth features — until applied, native/OAuth endpoints return `migration_required` (a **recovery Worker** keeps browser auth available on pre-migration-14 schema). Empty databases bootstrap directly. |
| Secrets | Google OAuth client, Turnstile, `RESEND_API_KEY` (outbound recovery mail via `security@noreply.bansify.com` — verify the sending subdomain first) |
| Cookies | `.bansify.com` parent-domain `gothwad_*`, HttpOnly, Secure; multi-header `Set-Cookie` forwarding is mandatory on proxied responses |
| Deploy order | Pages and Worker deploy **independently** — a green Pages build does **not** prove the API shipped (`docs/WORKER_BUILD_TROUBLESHOOTING.md`) |
| UI review | 110 scoped UI items addressed (five phases, approval before Phase 3–5); 309 automated tests; a11y scans — but **production auth/security and manual accessibility validation remain owner sign-off items** |

Local workflow: `npm start` binds `0.0.0.0:3000` with an **ignored local SQLite** DB; `npm run preview:ui` (port 3002) is an explicitly simulated backend for visual review only (fake data, no cookies/DB/API); `npm run preview:local` runs the real Worker/local DB; `npm run preview:menu` (port 3010) previews the account-menu widget.

## 4. Consumer contracts (how apps talk to Accounts)

1. **Web, same-origin API:** app calls its own `/api/*`; its Worker verifies identity once against `GET https://api.bansify.com/api/auth/me` **server-side** (never same-zone `accounts.bansify.com/api/*`) and caches briefly (~60 s in Notes/Mail).
2. **Session payload** (normalized): `{ authenticated, user: { id, username, email, name, avatarUrl, storage_used_bytes, storage_limit_bytes (default 15 GB) }, accounts: [ six slots max ], activeId, authuser }`.
3. **Set-Cookie rotation:** upstream may rotate cookies on any response; consumers forward each one via `getSetCookie()` and append per cookie (`gothwad_*` / `bansify_*`). Drive had exactly this bug class until 2026-12-07 (allowlist only knew `bansify_*`).
4. **Authuser selector:** `X-Gothwad-Authuser` and `X-Bansify-Authuser` are both valid (`/^[0-5]$/`), as are `?authuser=N`, `?u=N`, and `/u/N/...` paths.
5. **503-not-401 rule:** consumers must map network/5xx/HTML/timeout/malformed-JSON to a service error with retry UI; only true `401`/`{authenticated:false}` may drop to sign-in. All sibling apps implement this; Drive test-gates it.
6. **OAuth clients** (Notes `gothwad-notes`, etc.): verify the token via `GET https://api.bansify.com/oauth/userinfo` and require the app's `client_id` **and** app-specific scope (e.g. `notes`); a token for another app is a 403 — never a session.
7. **Mail contract:** inbound mail and user lookup go through Accounts' internal API (see `docs/MAIL_INTERNAL.md` in the accounts repo).
8. **Account deletion / export / revocation:** endpoints exist; apps should link to `accounts.bansify.com/account` rather than reimplement (Drive does this from its account panel).

## 5. Security model & rules of engagement

- No session/OAuth credentials in browser storage; secrets stay server-side.
- PBKDF2 ≤ 100,000 iterations; no composition rules (usability), but strong server-side caps.
- Atomic native revocation; sign-out removes local state without touching other devices unless the owner asked.
- First-party OAuth only; release-key discovery ties Android App Links to the right package.
- **Owner checklist before release** (`docs/SECURITY_OWNER_CHECKLIST.md`): auth UX, email delivery, backup recovery, physical-device security are **not** provable by tests — they require owner validation. "Google sign-in was merged in PR #26 and is owner-confirmed working" — but "source verification of the current changes is not proof of a production deployment."
- English-only repo, ≤ 500-line files, `AGENTS.md` mandatory reading for AI agents, `docs/` index is the canonical doc map.

## 6. Sibling-app quick reference

| Consumer | Contract used | Docs |
| --- | --- | --- |
| Mail | `/api/auth/me` cookie verification; internal API for inbound lookup | `docs/MAIL_INTERNAL.md` |
| Drive | Single-shot `/api/drive/bootstrap` → Accounts `/api/auth/me` once; vault `X-Bansify-Expect-User` / legacy `X-Gothwad-Expect-User` guard | Drive `docs/HANDOVER.md`, `AGENTS.md` |
| Notes | Cookie path (web) + bearer path (`/oauth/userinfo`, `client_id=gothwad-notes`, scope `notes`) | Notes repo README |
| Store | `/api/me?light=1` light identity; direct Accounts fallback for catalog display | Store repo README |
| Mail/Android, AI/Android | `/api/mobile/auth/*` native sign-in; Binder IPC `issue_peer_code` | Accounts `docs/NATIVE_ACCOUNTS.md` |
| GitPlus | Pages Function `/api/session` verifies cookies server-side | GitPlus README |
| Meet / RemoteDesk | Browser-direct `/api/auth/me` (zero-DB origins must use a first-party domain) | Meet/RemoteDesk READMEs |

## 7. Failure modes worth knowing

- **Migration 14 not applied** → native/OAuth `migration_required`; browser auth unaffected via recovery worker.
- **Same-zone call** to `accounts.bansify.com/api/*` from a Worker → loops/failures; always use `api.bansify.com`.
- **`pages.dev` / e2b previews** can't see `.bansify.com` cookies → apps show a setup message, never fake auth.
- **Cookie allowlist too narrow** → rotated sessions lost in transit (fixed in Drive 2026-12-07 by allowing `gothwad_*` + `bansify_*`).
- **Pages green, API dead** → build succeeded, route detached → `text/html` for `/api/*`; apps detect this and show "service unavailable", never sign-out.
