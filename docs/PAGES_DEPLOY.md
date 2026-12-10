# Deploying the Drive frontend (Cloudflare Pages)

The web app in this repository root is deployed by **Cloudflare Pages** on push to `main`,
same trigger as Workers Builds (which deploys only `worker/` — see `WORKERS_BUILDS.md`).

## Why the root `package-lock.json` and `.nvmrc` exist

Pages builds run `npm ci` (or `npm install`) before the build command, and Vite 8 requires
Node `^20.19.0 || >=22.12.0`. Without a committed lockfile the build stops with:

```
npm error The `npm ci` command can only install with an existing package-lock.json
```

and without a modern Node it dies before Vite is even loaded
(`You are using Node.js v…; Vite requires Node.js version 20.19+ or 22.12+`).

## Settings that must match

| Field | Value |
|---|---|
| Repository | `Bansify/drive` |
| Branch | `main` |
| Root directory | `/` (repository root) — NOT `worker` |
| Build command | `npm ci && npm run build` (plain `npm run build` works too, lockfile now committed) |
| Build output directory | `dist` |
| Node version | `22` (read from `.nvmrc`; also pinned in `package.json` `engines`) |
| `_redirects` | `public/_redirects` ships the SPA fallback (`/s/*`, `/u/*`, `/* /index.html 200`) |
| `_headers` | `public/_headers` — `nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `max-age=0, must-revalidate` so deploys never serve stale HTML/assets |
| `robots.txt` / `sitemap.xml` | shipped at `public/robots.txt` and `public/sitemap.xml` (landing page only; `/u/*` slots are not advertised) |

## Verifying a fresh checkout builds

```bash
git clone https://github.com/Bansify/drive /tmp/verify && cd /tmp/verify
npm ci        # needs ./package-lock.json (committed)
npm run build # tsc -b && vite build -> dist/
```

This exact sequence was run locally on 2026-12-07 and passes.

## Notes

- The worker is NOT part of this Pages build; it ships via Workers Builds (`worker/wrangler.toml`).
- `?embed=1` no longer hides headers or sidebars regardless of hosting.
- SPA fallback and cache headers live in `public/_redirects` and `public/_headers` —
  do not point Pages at `.` or `public` as output, or routing and header rules silently break.
