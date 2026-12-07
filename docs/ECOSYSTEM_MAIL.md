# Deep Dive — Bansify Mail (`github.com/Bansify/mail`)

> Free webmail for your own domain. Sign in with Bansify Accounts, get a `username@APP_DOMAIN` address, use a React + Vite PWA on top of a Cloudflare Worker REST API with inbound email handling and Cloudflare D1 storage.
> "No Supabase, no vendor lock-in, fast on phone and desktop. Own your inbox."

## 1. Architecture at a glance

```text
Browser (React + Vite + Tailwind PWA, src/)
   │  same-origin /api/*  (identity-first boot)
   ▼
Cloudflare Worker (worker/)  — REST under /api/* + inbound Email handler
   │
   ├─► Accounts  GET https://api.bansify.com/api/auth/me   (identity check)
   ├─► Accounts  internal API                              (inbound address verification)
   └─► D1 `mail` (binding DB)  100% native — zero Supabase
        └─ messages gzip-compressed ⇒ ≈250,000 emails in a free 500 MB database
Outbound: one pluggable provider (worker/src/send/) — Resend (default) | Cloudflare Email Sending (optional)
```

Folders: **Inbox, Starred, Sent, Drafts, Trash**. No demo data — mailbox ownership comes from the verified Accounts session; messages live in Mail's own D1.

## 2. Identity, multi-account & startup

- **Identity-first boot.** `GET /api/session?meta=0` is one Accounts verification and **no database work** — the shell paints as soon as it answers. Unread badges and send quota load **afterwards** from `GET /api/session/meta` (skeletons, strip-local retry, `null` instead of a made-up zero). Full notes: `docs/STARTUP.md`.
- **Several accounts, one browser.** Up to six Bansify accounts stay signed in Gmail-style; every tab owns one (`/u/0/`, `/u/1/`…); the avatar opens the **shared** Accounts-hosted Universal Account Menu (`${accountsWebOrigin}/widget/account-menu.js`). Mail supplies data + handlers; it does **not** draw a second menu.
- **503-not-401:** Accounts unreachable ⇒ service error + retry, never a sign-in loop.

## 3. Mailbox rules that keep D1 small

**Smart retention** (per user, in Settings):

| Mode | Keeps |
| --- | --- |
| Latest **500** (default) | newest 500 messages |
| Latest **1,500** | newest 1,500 |
| **Store All** | up to a **50 MB** fair-use quota |

Starred emails and drafts are **never auto-deleted**; Trash empties after **30 days**. Bodies are gzip-compressed before they hit D1.

## 4. API & web surfaces

- REST under `/api/*` on the same origin (Pages + Worker).
- Inbound: Cloudflare **Email Routing** → Worker `email` handler → D1 (address ownership verified through Accounts' internal API).
- Outbound: `worker/src/send/` pluggable provider; **Resend by default**, Cloudflare Email Sending optional; called **only** from the Worker (`docs/SENDING.md`).
- Send quota & unread counts: `GET /api/session/meta`.
- Local dev without a signed-in Accounts session: set `DEV_AUTH_USERNAME` in `worker/.dev.vars` (development only).

## 5. Local development

```bash
npm install
cp .env.example .env.local                          # public settings only
cp worker/.dev.vars.example worker/.dev.vars        # local-only values

npm run preview:api       # real Worker + local SQLite (node:sqlite), port 8787
npm run worker:dev        # alternative: wrangler dev with its own local D1
npm run dev               # web app, port 3000 (proxies /api)
npm run test:worker       # Worker tests on real SQLite, no network
npm run lint              # typecheck the web app and the Worker
```

Actual script table (from the repo): `dev` (Vite 3000) · `preview:api` (real Worker + local SQLite D1, port 8787) · `build` · `lint` (typecheck web + Worker) · `test:worker` (Worker tests on real SQLite, no network). Both `preview:api` and `worker:dev` **bootstrap the schema automatically** — no SQL step.

## 6. The Android client (`Bansify/mailapp`)

- Material 3 (Compose), Android 8.0+, **no demo data** — everything from Bansify Accounts OAuth 2.0 + this Worker's REST API.
- **Native in-app sign-in** (no browser required): Compose sheet talks directly to `POST https://accounts.bansify.com/api/mobile/auth/*` — identifier check → password → six-digit 2FA → sign-up → recovery. Works on a device with **no browser at all**. Browser OAuth (Custom Tabs, PKCE S256, persisted state/verifier, strict callback, 10-minute window) is the secondary button.
- **Zero-browser cross-app SSO:** if `com.bansify.accounts` (or another verified sibling) is signed in, Mail requests a one-time PKCE code over Binder IPC (`issue_peer_code`) and redeems it at `/oauth/token` — **no browser, no permission screen**; copies every peer slot, not just the first.
- MFA: `202 mfa_required` moves the sheet to a 6-digit code / recovery-code step; expired challenge returns to the identifier step.
- Multi-account, encrypted storage, keyed by immutable `userId` (`sub`).

## 7. Operations & security notes

- Sender domain: outbound recovery/notification mail uses the verified sending subdomain (`noreply.bansify.com`); configure `RESEND_API_KEY` **privately** before testing live delivery — repository config alone does not prove delivery.
- First-party SSO cookies (`gothwad_*`) must be forwarded **per cookie** on every proxied response that may rotate them.
- Cloudflare **Email Routing** must target the Worker on the zone that owns inbound addresses; DNS MX lives on the mail domain, not on `bansify.com` (the zone currently has no MX record).
- Retention quota enforcement and Starred/Drafts exemption are enforced **server-side** in the Worker, not in the client.
- `docs/STARTUP.md` documents the measured local startup numbers and the `null`-vs-zero policy for badges.

## 8. Mail's role in the ecosystem

Mail is the reference implementation for the **identity-first boot** pattern (meta-0 session first, badges after) and for the **shared Universal Account Menu** integration. If you add a new cookie-verified web app to Bansify, read Mail's `worker/` and `docs/STARTUP.md` before designing your session endpoint.
