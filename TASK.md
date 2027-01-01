# TASK.md - Gothwad Drive v4.0 Engineering & Resilience Checklist

## Completed Milestones

- [x] **Bugfix handoff 2026-12-13 - file list data loss, E2EE rename corruption, 5-slot sync**:
  - **Bug 2.1 (data loss in the grid):** `moveFile` filtered the visible list with `f.topicId !== file.topicId`, which dropped every untouched file in the open folder. The list updates now live in `src/lib/fileListUpdates.ts` (`applyMoveToVisibleFiles`, `applyCopyToVisibleFiles`): only the moved row leaves, and a moved or copied file appears only when the open folder is its destination. Covered by `tests/fileListUpdates.test.mjs` (5 tests).
  - **Bug 2.3 (E2EE corruption on rename):** `renameDriveFile` called `buildManifest` with five arguments, so `encrypted` (iv/salt), `sha256`, `chunkSizes`, `subPath`, `tags`, `deletedAt` and `originalTopicId` were dropped and an encrypted file became undecryptable. `src/lib/renameManifest.ts` now rebuilds the manifest with every field, and `tests/renameManifest.test.mjs` (3 tests) proves it, including that a plain file gains no new keys.
  - **Bug 2.7 (5-slot sync with Accounts):** slot bounds are `0..4` in `src/config/brand.ts` and `src/lib/bansifySso.ts`; SSO requests send `X-Bansify-Authuser` alongside `X-Gothwad-Authuser`; `fetchDriveBootstrap()` keeps `storageLimitBytes` instead of falling back to a hardcoded limit; `sql/00_d1_console_bootstrap.sql` now creates `drive_share_meta`, matching `sql/01_drive_schema.sql`.
  - **Still open from the handoff:** 2.2 (helper-client peer resolution for >500 MB uploads), 2.4 (`/api/send` 404 and the premature share-download burn), 2.5 (CSP `blob:`, spreadsheet spinner, ZIP preview, E2EE stream decrypt), 2.6 (Settings sign-out must call SSO sign-out).
  - **Verified:** `tsc -p tsconfig.app.json --noEmit` and `tsc -p worker/tsconfig.json --noEmit` pass; the 8 new tests pass. The full `npm test` suite needs Node 22 (`node:sqlite`) and was not run here; `npm run build` was not run.

- [x] **Phase 6 - Bansify Design System, Full UI Replacement (`src/`, `index.html`)**:
  - Applied `Bansify/design` end to end: verbatim tokens in `src/styles/bansify-tokens.css`, semantic `bd-*` classes in `src/styles/bansify-design.css`, Space Grotesk / Instrument Sans / Source Code Pro + Material Symbols Outlined in `index.html`.
  - New shell `DriveShell` (desktop sidebar ≥ lg + mobile overlay drawer, honest unavailable-nav toasts, upload pill, storage meter, user→Settings), `DesignTopBar` (search pill + Cmd/Ctrl+K, context bar, filter chips), `DesignHome` (storage snapshot, folders bento grid, ≤12 recent rows), `UploadFab`, `PreAuthScreen` extraction - replacing `BansifyShell`, Header chrome, Breadcrumb, Sidebar, DashboardRootSection, TopicList, StatsWidget.
  - Eliminated dead CSS/classes across views and modals (`md-*`, `brand-*`, `surface-*`, undefined `glass`/`animate-*`, hardcoded `#0494f4`) → all surfaces now resolve through Bansify design tokens.
  - `npm test` 15/15, `npm run lint` 0 problems, `npm run build` OK; ecosystem docs updated (`docs/ECOSYSTEM_OVERVIEW.md` 33 repos + mailapp row, `UI_DESIGN_SYSTEM.md` added).

- [x] **Phase 0 - Live Code Audit (`PLAN.md`)**:
  - Audited `Bansify/drive` and `Bansify/accounts` and documented all 8 startup, login, encrypted-vault, and multi-account isolation root causes in `PLAN.md`.
- [x] **Phase 1 - Remote-Safe D1 Schema (`sql/`)**:
  - Verified `sql/00_d1_console_bootstrap.sql` and `sql/01_drive_schema.sql` (`system_keys`, `drive_vaults`, `drive_shares`) with zero `PRAGMA` statements.
- [x] **Phase 2 - Single-Identity-Verification Bootstrap & Hardened Worker (`worker/`)**:
  - Added `GET /api/drive/bootstrap` verifying identity once via `env.ACCOUNTS_API_URL/api/auth/me` and returning both identity and vault state while forwarding all rotated `Set-Cookie` headers individually.
  - Added versioned AES-256-GCM encryption (`key_version = 2` with `user_id` AAD, backward-compatible with `key_version = 1` and supporting `DRIVE_ENCRYPTION_KEY` + `VAULT_MASTER_KEY`).
  - Distinguished `vaultStatus: "missing" | "ok" | "corrupt"`, added `409 vault_corrupt_locked` protection against silent overwrite of unreadable ciphertext, and added `409 account_mismatch` (`X-Gothwad-Expect-User`) and `409 tg_account_mismatch` guards.
- [x] **Phase 3 - Generation-Safe Startup State Machine & Non-Blocking Readiness (`src/`)**:
  - Implemented explicit startup phases (`checking_identity`, `confirmed_anonymous`, `identity_error`, `loading_vault`, `missing_vault`, `vault_error`, `telegram_connecting`, `telegram_error`, `ready`) in `src/hooks/useSsoVaultBootAndSync.ts` and `src/components/auth/StartupStatusView.tsx`.
  - Bounded fetch and MTProto `connect()` / `getMe()` calls with timeouts and `AbortController` / generation cancellation (`src/hooks/useAuth.ts`, `src/lib/authHelpers.ts`).
  - Made Telegram profile avatar downloads asynchronous in the background and deferred folder indexing, bot checks, and stream service worker registration.
  - Eliminated `@mtcute/convert` Node externalization warnings and code-split `Dashboard`, `AppModals`, `PreviewModal`, `@mtcute`, and document preview libraries.
- [x] **Phase 4 - Confirmed Vault Migration, Account Isolation & Non-Destructive Sign-Out**:
  - Delayed legacy `localStorage` session scrubbing until after `saveDriveVaultDetailed` returns `{ ok: true }`, with manual retry and backup export on failure.
  - Scoped IndexedDB `folder_index` keys in `src/lib/db.ts` by `${gothwadUserId}:${tgUserId}:${chatId}:${topicId}` and tagged legacy sessions by owner so Account B never imports Account A's session.
  - Separated non-destructive local disconnect / SSO sign-out from explicit, user-confirmed `unlinkDriveVault`.
- [x] **Phase 5 - Zero Lint Warnings & Behavioral Regression Tests (`tests/`)**:
  - Resolved all 36 ESLint warnings (`npm run lint` passes with 0 warnings and 0 errors).
  - Added `tests/behavioral.test.mjs` alongside `tests/drive.test.mjs` (15/15 passing tests, 100% of files `<= 500` lines, 100% pure English).
