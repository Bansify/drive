# Bansify Ecosystem — Master Map

> **Bansify** — India's sovereign software collective. Open source, no ads, made in India.
> One **Bansify Account** unlocks every app: Mail, Drive, Meet, Store, Tube, AI Studio, Browser, Docs and more.
> This document is the single place that answers: **which repo, which domain, which stack, which status — for every project in the `Bansify` GitHub org (33 public repositories, December 2026).**

**Rule #0 reminder:** every document in this repo is 100% English. Brand identifiers that still say `Gothwad` (cookie names, HKDF info strings, D1 AAD) are legacy wire values retained for backward compatibility — see `docs/ECOSYSTEM_PATTERNS.md`.

## 1. How to read this map

| Column | Meaning |
| --- | --- |
| Repo | `github.com/Bansify/<repo>` |
| Product | Public name (may differ from repo slug) |
| Surface | web PWA, Android (Compose), Android TV, library, static site |
| Domain | Production origin, when known |
| Status | live / released / stub (placeholder repo) |

Deep dives: `ECOSYSTEM_ACCOUNTS.md`, `ECOSYSTEM_MAIL.md`, `ECOSYSTEM_BROWSER.md`, `ECOSYSTEM_PLATFORM.md`, `ECOSYSTEM_ANDROID.md`, `ECOSYSTEM_INFRA.md`, patterns in `ECOSYSTEM_PATTERNS.md`.

## 2. The 33 public repositories by category

### 2.1 Identity & access (1)
| Repo | Product | Surface | Domain | Status |
| --- | --- | --- | --- | --- |
| `accounts` | Bansify Accounts — identity hub, SSO, OAuth 2.0 + PKCE provider | web + Worker + D1 | `accounts.bansify.com` (web), `api.bansify.com` (API) | live |

### 2.2 Cloud, mail & data (7)
| Repo | Product | Surface | Domain | Status |
| --- | --- | --- | --- | --- |
| `mail` | Bansify Mail — free webmail for your domain | web PWA + Worker + D1 | `mail.bansify.com` | live |
| `mailapp` | Bansify Mail — Android client for the same Mail Worker | Android (Compose) | — | released |
| `drive` | Bansify Drive — unlimited zero-cost storage on Telegram MTProto | web PWA + Worker + D1 | `drive.bansify.com` | live |
| `notes` | Bansify Notes — bento notes, local-first sync | web PWA + Worker + D1 | `notes.bansify.com`, `api.notes.bansify.com` | live |
| `files` | Bansify Files — Android file manager | Android (minSdk 24) | — | released |
| `filesweb` | Bansify Files Web | web | `files.bansify.com` | stub repo |
| `photosapp` | Bansify Photos — gallery & backup | Android | — | stub repo |

### 2.3 AI & developer tools (4)
| Repo | Product | Surface | Domain | Status |
| --- | --- | --- | --- | --- |
| `ai` | Bansify AI Studio — AI workspace (web) | web PWA + Worker + D1/KV | `ai.bansify.com` | live |
| `aiapp` | Bansify AI — Android client for the same Worker | Android (Compose) | — | released |
| `gitplus` | GitPlus — mobile-first GitHub workspace | web + Pages Functions (no D1) | `gitplus.gothwadtech.com` (planned) | live-ish, needs first-party domain |
| `remotedesk` | Gothwad Remote Desktop — Windows 11 from any phone | web + WebRTC P2P (no D1) | `remotedesktop.gothwadtech.com` | live |

### 2.4 Apps & media (8)
| Repo | Product | Surface | Domain | Status |
| --- | --- | --- | --- | --- |
| `browser` | Bansify Browser — privacy-first Android browser | Android (Compose/WebView) | `browser.bansify.com` (site) | released |
| `browserweb` | Official Browser website | web (Pages) | `browser.bansify.com` | live |
| `meet` | Gothwad Meet — P2P video conferencing | web (Pages, zero backend) | `meet.bansify.com` | live |
| `tubeapp` | PlusTube (Gothwad Tube) — YouTube client | Android (Compose) | `tube.bansify.com` | released |
| `indogram` | IndoGram (web) — Telegram Web A fork | web (Pages, static) | `indogram.gothwadtech.com` | live |
| `indogramapp` | IndoGram — native Android wrapper | Android (WebView) | — | released |
| `launcher` | Bansify Launcher — Android TV launcher | Android TV (minSdk 21) | — | released |
| `computer` | Bansify Computer — Windows 11-style TV desktop | Android TV + tablet | — | released |

### 2.5 Store & payments (4)
| Repo | Product | Surface | Domain | Status |
| --- | --- | --- | --- | --- |
| `store` | Bansify Store — one codebase, 4 surfaces + Worker API | web + Worker + D1 | `store.bansify.com`, `storeconsole.bansify.com`, `storeadmin.bansify.com` | live |
| `storeapp` | Bansify Store — Android client | Android (Compose) | — | released |
| `storefiles` | Store release assets (APKs, icons, metadata) | static assets | — | static |
| `pay` | Bansify Pay — unified payments & entitlements | Worker + D1 + Pages | `pay.bansify.com` | Phase 1 live (mock provider) |

### 2.6 Web, docs & brand (8)
| Repo | Product | Surface | Domain | Status |
| --- | --- | --- | --- | --- |
| `bansify` | bansify.com — official portal & product directory | web (Pages) | `bansify.com` | live |
| `docs` | Bansify developer documentation portal | web (Pages, MDX) | `docs.bansify.com` | live |
| `leadership` | Public leadership pages | static HTML/CSS | `leadership.bansify.com` | live |
| `bansify.github.io` | Minimal GitHub Pages pointer | static HTML/CSS | `bansify.github.io` | live |
| `design` | Bansify UI design system — 35 screens, tokens | static HTML gallery | — | live |
| `icons` | Icon library (adaptive icons, favicons, maskable) | static assets | — | static |
| `keystore` | Android keystore/secrets generator tool | web (Pages) | — | live |
| `iconmaker` | Icon set builder tool | web (Pages) | — | live |

### 2.7 Shared libraries (1)
| Repo | Product | Surface | Domain | Status |
| --- | --- | --- | --- | --- |
| `bansifywrap` | Drop-in Bubblewrap replacement; TWA library + reusable release workflow | Android library (JitPack) | — | live |

## 3. Domain map (who answers what)

| Origin | Backed by | Serves |
| --- | --- | --- |
| `bansify.com` | `Bansify/bansify` on Pages | Official portal, product directory (25+ apps) |
| `www.bansify.com` / GitHub Pages | `Bansify/bansify.github.io` | Lightweight pointer page |
| `accounts.bansify.com` | `Bansify/accounts` Pages -> Worker `api.bansify.com` | SSO for every app; account management; `widget/account-menu.js` Universal Account Menu |
| `api.bansify.com` | Accounts Worker | `/api/auth/me`, slot switch/signout, OAuth 2.0 + PKCE (`/oauth/*`), mobile native APIs (`/api/mobile/auth/*`) |
| `mail.bansify.com` | `Bansify/mail` Pages -> Mail Worker (route `mail.bansify.com/api/*`) | Webmail UI; REST + inbound email |
| `drive.bansify.com` | `Bansify/drive` Pages -> Drive Worker (route `drive.bansify.com/api/*`) | Drive UI; SSO/vault/shares API |
| `notes.bansify.com` | `Bansify/notes` Pages | Notes UI (PWA) |
| `api.notes.bansify.com` | Notes Worker | Sync API (`/api/sync/*`, `/api/vault`, `/health`) |
| `ai.bansify.com` | `Bansify/ai` Pages -> AI Worker (route `ai.bansify.com/api/*`) | AI Studio UI; chat + D1 history + KV cache |
| `browser.bansify.com` | `Bansify/browserweb` (`browserweb` Pages project) | Browser downloads; reads GitHub releases API at runtime |
| `store.bansify.com` | `Bansify/store` Pages + Store Worker | Public store + Store Android landing |
| `storeconsole.bansify.com` | same codebase, `?mode=console` | Developer console |
| `storeadmin.bansify.com` | same codebase, `?mode=admin` | Admin moderation |
| `pay.bansify.com` | `Bansify/pay` Pages + Worker (route `pay.bansify.com/api/*`) | Entitlements API + checkout |
| `meet.bansify.com` | `Bansify/meet` Pages (static SPA) | PeerJS P2P calls |
| `tube.bansify.com` | PlusTube (per bansify portal quick links) | Tube landing |
| `docs.bansify.com` | `Bansify/docs` Pages | Developer docs (12 guides, 21 MDX pages) |
| `leadership.bansify.com` | `Bansify/leadership` Pages | Five leadership pages |
| `files.bansify.com` | `Bansify/filesweb` | Files web (placeholder) |
| `ceo.bansify.com` | (portal quick link) | CEO product surface |
| `indogram.gothwadtech.com` | `Bansify/indogram` Pages | Telegram Web A fork |
| `gitplus.gothwadtech.com` | `Bansify/gitplus` Pages | Planned custom domain (not provisioned) |
| `remotedesktop.gothwadtech.com` | `Bansify/remotedesk` Pages | Remote desktop web |
| `tubeapp.gothwadtech.com` | PlusTube site | PlusTube landing |

**Zone facts:** `bansify.com` has **no MX record** (no `@bansify.com` mailboxes; outbound mail leaves via `noreply.bansify.com` through Resend, e.g. `Bansify Accounts <security@noreply.bansify.com>`). Legacy apex `gothwadtech.com` hosts IndoGram/GitPlus/RemoteDesk surfaces and is still referenced by those repos.

## 4. One ecosystem, shared DNA

Every live product reuses the same building blocks:

1. **Identity:** Bansify Accounts via `.bansify.com` HttpOnly cookies (six slots) or OAuth 2.0 + PKCE (mobile / third app). Never a product-owned password.
2. **Compute:** static SPA on Cloudflare Pages + Cloudflare Worker for `/api/*`.
3. **Storage:** Cloudflare D1 (SQLite) — no Supabase, no vendor lock-in.
4. **Multi-account:** up to six signed-in accounts per browser; `/u/0..5` per-tab routing; `X-Gothwad-Authuser` (legacy) / `X-Bansify-Authuser` header.
5. **Universal Account Menu:** `https://accounts.bansify.com/widget/account-menu.js` (Google-style sheet, offline Shadow-DOM fallback) — apps never draw their own account menu.
6. **Distribution:** signed APKs on GitHub Releases, store submission via Play Store AAB where applicable, Orion/Obtainium/IzzyOnDroid for Store, TWA wrappers via `bansifywrap`.
7. **Design:** `Bansify/design` tokens — tonal surfaces, card-pastel accents, **Space Grotesk** (display) + **Instrument Sans** (body), Material Symbols; canvas `#F7F5FA` light / `#121118` dark, primary `#4B46C8` / `#C2C0FF`; this repo (Drive) adopted the system in December 2026 — see `docs/UI_DESIGN_SYSTEM.md`.
8. **Engineering gates (repos that enforce them):** 100% English, files <= 500 lines, D1-safe SQL (zero `PRAGMA`), service-worker configs, no secrets in browser.
9. **AI citizenship:** every product README is written for both humans and AI agents (AGENTS.md in Accounts, Drive, Docs; SOURCES.md in the docs portal).

See `ECOSYSTEM_PATTERNS.md` for the full contract (cookie slots, vault crypto AAD, startup phasing, error semantics).

## 5. Naming & branding strata (do not "fix" these)

| Stratum | Example | Rule |
| --- | --- | --- |
| Product name | Bansify Mail / Drive / Notes / Pay / Store | Always `Bansify <Product>` |
| Repo / package | `Bansify/mail`, `com.bansify.files` | lowercase |
| Legacy wire values | `gothwad_sess_*` cookies, `gothwad-drive-vault:v1:<id>` AAD, HKDF info strings, `#GothwadDrive_v1` / `#TgCloudDrive_v1` signatures | **Frozen** — clients and databases in the wild depend on them |
| Superseded tech name | `Gothwad Drive v4.0`, `GOTHWAD DRIVE` banner comments | Docs/README updated to Bansify where user-facing; internal banners left as historical context |
| Org slug | `Bansify` (was `GothwadTech`) | Old `GothwadTech/...` URLs appear in archived READMEs (tubeapp, indogramapp) and still redirect |

## 6. Where everything is verified live vs. documented only

Bansify repos ship README + docs that state verification boundaries explicitly. Nothing in this file proves a production deployment; live state is owned by the Cloudflare dashboard and each repo's HANDOVER.md. Live route/secret checks are always owner actions (e.g. Drive's `docs/HANDOVER.md` §3 says the same).
