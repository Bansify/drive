# Deep Dive — Web Presence, Design System & Release Tooling

> The public face (`bansify.com`), the developer portal (`docs.bansify.com`), the brand system (`Bansify/design`), the icon/secret tooling, and the TWA release pipeline.

## 1. bansify.com — official portal (`Bansify/bansify`)

- **Live:** `https://bansify.com` — React 19, Vite 6, TypeScript 5, Tailwind 4 (`@tailwindcss/vite`), `lucide-react`, `motion`. Bansify design system — tonal surfaces, `#4B46C8` (light) / `#C2C0FF` (dark) primary on `#F7F5FA` / `#121118` canvas, light/dark, matches `Bansify/design`.
- **Routes:** `/` (hero + quick access + app shortcuts) · `/ecosystem` (full directory with per-app links, filters) · `/products` (flagships: Browser, GrixChat, IndoGram + full catalog) · `/solutions` (school ERP, restaurant POS, shop billing, custom enterprise) · `/docs` (developer index mirroring docs.bansify.com) · `/company` (about + leadership) · `/contact` (official inboxes + direct founder contacts).
- **Directory:** 25+ products with `https://<host>.bansify.com` links, category filters, "Open" buttons and GitHub source links — every app card carries both.
- SPA fallback via `public/_redirects` on Pages; assets live under `public/assets/` (brand/, icons/); © Bansify Private Limited — *Aatmanirbhar Bharat*.
- Company reality (per `leadership` repo): **Bansify is not a registered company**; the footer says so on every page of `leadership.bansify.com`.

## 2. leadership.bansify.com (`Bansify/leadership`)

| Route | Person | Role |
| --- | --- | --- |
| `/` | overview | five cards |
| `/founder/` | Pawan Kumar Meena | Founder & CTO |
| `/cofounder/` | Vishnu Meena | Co-founder & COO |
| `/ceo/` | Krishna Namdev | CEO & Founding Engineer |
| `/cmo/` | Gaurav | CMO |
| `/engineering/` | Yuvkesh Meena | Founding Engineer (noindex) |

Static HTML+CSS, **no analytics, no cookies, no contact form, no `@bansify.com` address** (zone has no MX), `Organization` JSON-LD on overview only, honest "not a registered company" footer.

## 3. bansify.github.io (`Bansify/bansify.github.io`)

Plain HTML+CSS pointer page on GitHub Pages: official site · product directory · docs · source links. Zero build.

## 4. docs.bansify.com — developer portal (`Bansify/docs`)

- **Stack:** React 19 + Vite + TypeScript + **MDX**, Cloudflare-inspired UI; **Node 22.13+**; deployed on Pages (`NODE_VERSION=22`, build `npm run build`, output `dist`).
- **Content:** **12 product guides / 21 MDX pages** — Accounts deployment with OAuth 2.0 + PKCE, Mail setup + REST reference, Store, Drive, AI Studio, Browser, Meet, PlusTube web, GrixChat… Full-text **local** search (⌘K/Ctrl+K, no external service), product category filters, public-repo inventory, light/dark, heading anchors, copyable code blocks, content-integrity tests + Playwright browser tests, GitHub Actions validation.
- **Coverage is intentionally explicit:** curated initial release, not "everything is documented". `SOURCES.md` lists what is verified vs. not; no live infrastructure is changed by the portal.
- Pages in this Drive repo (`docs/EMBED_MODE.md`, `docs/WORKERS_BUILDS.md`, this suite) are the **source of truth** the portal curates.

## 5. Bansify/design — the design system

- **One design language, one token source, 35 screens.** Self-contained HTML screens (no build step) — `index.html` gallery with live iframe previews, app filters, search.
- Layout: `design-system/bansify-design-system.md` (colours, type, spacing, shapes, motion, voice) · `tokens.json` · `tokens.css` (light + dark CSS custom properties) · `shared/bansify.css` (compiled Tailwind from `shared/tailwind.config.js` — the *only* place tokens are defined) · `tools/` (rebuild script) · `apps/<product>/` screens: browser (home, menu, site-settings, appearance, bookmarks, tab-switcher, settings ×5), account, drive, mail, notes, pay, …
- **Tokens:** Bansify design system — canvas `#F7F5FA` (light) / `#121118` (dark) · primary `#4B46C8` (light) / `#C2C0FF` (dark) · primary-container `#4B46C8` · card-pastel accents · **Space Grotesk** (display) + **Instrument Sans** (body) + **Source Code Pro** (mono) · Material Symbols Outlined icons.
- "Same calm canvas": Notes, Browser, Mail, Drive are meant to feel like one app family — this repo is why.

## 6. Bansify/icons — official icon library

Android **adaptive icon sets** (background / foreground / monochrome at every density + Play Store 512) and **web assets** (favicon, maskable 192/512, apple-touch-icon) for Accounts, Mail, AI, Files. Drop-in `res/` folders + web icons; used by every web app's `public/`.

## 7. Bansify/keystore & Bansify/iconmaker

- **keystore:** browser tool (React/TS/Vite/Tailwind, Pages, Gemini-assisted) producing the signing keystore and secret values an Android release needs — **without ever keeping them inside a repository**. (AI Studio source-link; treat as owner tooling.)
- **iconmaker:** describe/upload an icon → pick a shape → export Android adaptive icons, launcher PNGs, favicons, store-ready sizes (Gemini-assisted, Pages).

## 8. Bansify/bansifywrap — TWA library & release pipeline

- Drop-in replacement for Bubblewrap-generated TWAs: **one Android library**, apps carry only package name + launch URL + icons + strings.
- Splash defined **in Android** (real View, no web flash) · edge-to-edge insets · **version gate** (`/app-version.json` → update screen) · fallback strategy — all handled once.
- Layout: `android/lib/` (`com.bansify.wrap`) · `tools/assetlinks.mjs` (generate) · `tools/doctor.mjs` (verify live origin) · `docs/` (usage, Bubblewrap comparison) · `.github/workflows/twa-release.yml` (**reusable** release workflow).
- Distributed via **JitPack**. Used by Drive's Android shell (`android/`, launch URL `https://drive.bansify.com/`, `asset_statements`, splash 700 ms, version gate on `drive.bansify.com/app-version.json`).
- **How a Drive Android release happens:** Actions → "Build Bansify TWA APK & Play Store AAB" → inputs `version_name` / `version_code` → calls `Bansify/bansifywrap/.github/workflows/twa-release.yml@main` with `app_slug: drive` + org secrets (`KS_PASS`, `K_ALIAS`, `K_PASS`). Keystore never lives in the app repo.

## 9. Bansify/storefiles (static)

Signed Store APKs, store metadata, icons, bundles — served to Store web surfaces; kept out of app source so downloads stay small and cache-friendly.

## 10. Public web/release inventory — cheat sheet

| Need | Go to |
| --- | --- |
| Product directory & links | `bansify.com` → `/ecosystem` |
| Human docs index | `docs.bansify.com` |
| Design tokens for a new app | `github.com/Bansify/design` (`tokens.css`, `tokens.json`) |
| Icon set for a new app | `github.com/Bansify/icons` |
| New TWA wrapper app | depend on `bansifywrap`; copy Drive's `android/` + `.github/workflows/build-twa.yml` |
| Keystore for first release | `github.com/Bansify/keystore` (local generation) |
| Signature SHA-256 for App Links | `assetlinks.mjs` in `bansifywrap/tools/` |
