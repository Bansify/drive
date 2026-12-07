# Documentation Index — Bansify Drive (`Bansify/drive`)

> Everything in this folder is maintained documentation. If you change behavior, change the doc in the same commit.
> All docs are 100% English (repo Rule #0) and each file stays ≤ 500 lines (enforced by `tests/drive.test.mjs`).

## Repository documentation

| File | Contents |
| --- | --- |
| [`../README.md`](../README.md) | Product overview, architecture, deployment checklist (D1 id `dfefd813-…`) |
| [`../HANDOVER.md`](../HANDOVER.md) | Production endpoints, Worker API reference, operations notes |
| [`../AGENTS.md`](../AGENTS.md) | Non-negotiable engineering rules (English-only, ≤500-line gate, D1-safe SQL, SSO contracts) |
| [`../PLAN.md`](../PLAN.md) | Historical v4.0 repair plan (startup/vault/isolation) |
| [`../TASK.md`](../TASK.md) | Completed milestones & verification checklist |
| [`../SECURITY.md`](../SECURITY.md) | Supported versions & vulnerability reporting |
| [`EMBED_MODE.md`](EMBED_MODE.md) | `?embed=1` contract with Bansify Browser |
| [`UI_DESIGN_SYSTEM.md`](UI_DESIGN_SYSTEM.md) | Drive UI: Bansify design system adoption — tokens, `bd-*` classes, DriveShell, DesignHome, migration map |
| [`WORKERS_BUILDS.md`](WORKERS_BUILDS.md) | Workers Builds settings; `worker/package-lock.json` is committed — required for `npm ci` |
| [`PAGES_DEPLOY.md`](PAGES_DEPLOY.md) | Cloudflare Pages settings for the frontend; root `package-lock.json` + `.nvmrc` are committed — required for `npm ci` and Node 22 |
| [`ECOSYSTEM_OVERVIEW.md`](ECOSYSTEM_OVERVIEW.md) | **The ecosystem at a glance** — 33 repos, 20+ domains, statuses |
| [`ECOSYSTEM_PATTERNS.md`](ECOSYSTEM_PATTERNS.md) | Shared DNA: SSO slots, OAuth/PKCE, cookie rotation, D1 rules, design tokens, Android release flow |
| [`ECOSYSTEM_ACCOUNTS.md`](ECOSYSTEM_ACCOUNTS.md) | Bansify Accounts deep dive (identity hub) |
| [`ECOSYSTEM_MAIL.md`](ECOSYSTEM_MAIL.md) | Bansify Mail deep dive (+ Mail for Android) |
| [`ECOSYSTEM_BROWSER.md`](ECOSYSTEM_BROWSER.md) | Bansify Browser deep dive (+ `browserweb` site) |
| [`ECOSYSTEM_PLATFORM.md`](ECOSYSTEM_PLATFORM.md) | Store, Pay, AI Studio, Notes, Meet, GitPlus, RemoteDesk |
| [`ECOSYSTEM_ANDROID.md`](ECOSYSTEM_ANDROID.md) | Files, Launcher, Computer, PlusTube, IndoGram, release engineering |
| [`ECOSYSTEM_INFRA.md`](ECOSYSTEM_INFRA.md) | bansify.com, docs portal, leadership, design system, icons, keystore, iconmaker, bansifywrap |

## Reading order for a new engineer

1. `../README.md` → what this repo is.
2. `ECOSYSTEM_OVERVIEW.md` → *this repo is one cell in a much larger organism*.
3. `ECOSYSTEM_PATTERNS.md` → the four contracts everything obeys (identity, API/Worker, frontend boot, Android release).
4. `ECOSYSTEM_ACCOUNTS.md` → identity is the keystone; understand it before touching SSO code.
5. `../HANDOVER.md` → how to operate and verify this service specifically.

## Notes on accuracy

- Reconstructed 2026-12-07 from public READMEs of the `Bansify` GitHub org and this repository's code/tests.
- **Nothing here proves a production deployment.** Routes, secrets, D1 state and DNS live in the Cloudflare dashboard; repo READMEs state verification boundaries honestly, and so should you.
- Live product state changes faster than docs; treat `docs.bansify.com` (the public portal) as a curated summary, not an authority.
