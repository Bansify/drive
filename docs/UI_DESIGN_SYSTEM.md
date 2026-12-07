# Drive UI — Bansify Design System Implementation

> Added 2026-12-07. Bansify Drive adopted the Bansify design system end to end.
> Canonical design source: `Bansify/design` (static HTML gallery + `design-system/bansify-design-system.md` + `design-system/tokens.css`).
> This document is the map from that source to this codebase. If you change the UI, change this file in the same commit.
> Design language summary: tonal surfaces over shadows (Material 3 Expressive), card-pastel accents, scalloped organic badges,
> Space Grotesk (display) + Instrument Sans (body) + Source Code Pro (mono), Material Symbols Outlined icons.
> Light canvas `#F7F5FA` · dark canvas `#121118` · primary `#4B46C8` (light) / `#C2C0FF` (dark) · radius 4/16/20/24/full · 120ms state changes · 4px grid.

## 1. Why this exists

The Drive UI historically mixed four ad-hoc styling worlds (Telegram `--tg-*`, undefined `md-*` Material classes, an unregistered `brand-*/surface-*`
scale, and hardcoded `#0494f4`). Three of those were **dead CSS** — they were emitted but never generated, so surfaces rendered unstyled. This
migration makes the design system the single styling authority for every surface in the app.

## 2. Design-system files in this repo

| File | Role |
| --- | --- |
| `src/styles/bansify-tokens.css` | Design tokens, copied verbatim from `Bansify/design` — `:root` (light) and `.dark` / `[data-theme="dark"]`. Never hand-tweak values here; update the design repo first, then re-copy. |
| `src/styles/bansify-design.css` | `.bd-*` semantic classes built on the tokens: surfaces (`bd-canvas`, `bd-surface(-low/high/highest)`), text (`bd-on-variant`), focus (`bd-focus`), chips/pills (`bd-chip(-active)`, `bd-pill(-cyan/primary/ghost)`), list rows (`bd-row`), grouped lists, search (`bd-search`), progress (`bd-progress(-fill)`), scallop watermark, Material Symbols sizing (`.material-symbols-outlined`, `.icon-sm/md/lg`). Also defines `--bansify-elevation-1..3`. |
| `src/styles/animations.css` | Keyframes, including the entrances the app already used but never defined (`animate-scale-in`, `animate-spring-in`, `animate-preview-enter/exit`, …) — previously dead classes, now real, all with `prefers-reduced-motion` handling. |
| `src/styles/index.css` (entry `src/index.css`) | Imports Tailwind v4 + the three stylesheets above. HTML `font-family` is Instrument Sans. |
| `index.html` | Loads Space Grotesk / Instrument Sans / Source Code Pro + Material Symbols Outlined from Google Fonts; `theme-color` `#121118`. |

## 3. Component map (what renders what)

| Surface | File | Notes |
| --- | --- | --- |
| App shell (sidebar ≥ lg, overlay drawer on mobile) | `src/components/design/DriveShell.tsx` | Nav: My Drive / Recent / Starred (real) · Shared with me / Offline / Trash (honest "not available yet" toast — never a fake view). Upload pill, storage quota bar, user card → opens Settings. Replaced `src/ui/BansifyShell.tsx`. |
| Top chrome (search pill, page context bar, filter chips) | `src/components/design/DesignTopBar.tsx` | Cmd/Ctrl+K focuses search. Menu button opens the nav drawer on < lg. Chips: All / Folders / Docs / Media / Starred. Chips hide in folder view. Back button appears inside a folder. |
| Home (storage snapshot, folders bento grid, recent files grouped list) | `src/components/design/DesignHome.tsx` | ≤12 recent rows with spring entrance; folder cards cycle pastel scallop badges; context menu per row/card. |
| Scalloped badge / watermark / file-type visuals | `src/components/design/ScallopBadge.tsx` + `pastels.ts` | `pastels.ts` holds data (PASTELS, SCALLOP paths, `fileTypeVisual`, `folderPastel`); the `.tsx` exports components only (fast-refresh clean). |
| Floating upload action button | `src/components/design/UploadFab.tsx` | Cyan extended pill, bottom-right; same action as the shell Upload pill. |
| Pre-auth chrome (identity header + startup status + phone/OTP wizard) | `src/components/auth/PreAuthScreen.tsx` | Extracted from `App.tsx` (was > 500 lines). |
| Upload plumbing | `src/hooks/useShellUpload.ts`, `src/hooks/useShellNav.ts` | Hidden `<input type="file" multiple>`; upload only ever targets the **currently open folder** (uploads are folder-scoped by backend design). If no folder is open, the user gets an explicit toast instead of a silent failure. |
| Folder view (files grid + sort bar) | `src/components/drive/Dashboard.tsx` + `FileGrid.tsx` | Restyled to tokens; folder view hides the chip row. |

## 4. Deletions (do not resurrect)

`src/ui/BansifyShell.tsx`, `src/ui/driveSections.ts`, `src/components/drive/{Sidebar,Breadcrumb,DashboardRootSection,TopicList,StatsWidget}.tsx`, plus the mobile sidebar drawer and the old FAB inside `Dashboard.tsx` — superseded by the design-system shell/topbar/home. `MobileSidebarDrawer` exports were removed from `DashboardOverlays.tsx`.

## 5. Styling migration rules applied everywhere

- `bg|text|border|ring-md-*` → `*-[var(--bansify-*)]` (with `/opacity` preserved) — mechanical, verified by grep.
- `var(--md-*)` → `var(--bansify-*)`; `var(--md-elevation-N)` → `var(--bansify-elevation-N)`.
- `#0494f4` → `var(--bansify-primary)`; `#0383d8` / `#0380d4` → `var(--bansify-primary-container)`.
- `brand-*` / `surface-*` → `var(--bansify-*)` equivalents (both were dead classes).
- Legacy gray/white surfaces → tonal tokens (views and modals alike).
- `glass` (undefined) → `bg-[var(--bansify-surface-container-high)]/95 backdrop-blur-xl` or plain tonal surface.
- Wire-frozen values (signatures, cookie names, AAD, D1 schema) were **not** touched.

## 6. Behaviour contracts worth knowing

- **Upload is folder-scoped.** No folder open ⇒ toast "Open a folder first". Same rule for the FAB and the shell pill.
- **Nav without a backend is honest.** Shared with me / Offline / Trash call `onNavUnavailable(label)` → toast. They never open empty fake views.
- **Chips filter** `docs` = `document` category; `media` = image|video|audio; `starred` = favourited chunk sets (same source as file cards); `folders` = hide files list. Chips reset on folder change.
- **Recent list cap is 12** by design (matches the design screens).
- **Embed mode (`?embed=1`)** is unchanged: `data-browser-chrome` elements are hidden by the Browser; the in-app top chrome stays (it is in-app furniture, not browser chrome).
- **Theme**: `.dark` class on `<html>` via `useTheme` — the tokens ship both themes.

## 7. Known debt / future work

- `.tg-*` classes in `src/styles/utilities.css` and `--tg-*` tokens in `src/index.css` are still consumed by a few legacy surfaces and should be removed once nothing references them (`tg-surface` etc. still appear in built CSS — grep before deleting).
- `ProgressBar` / `Pagination` / `Button` / `Input` are token-based now but not yet visually re-audited on-device; pre-auth flows were restyled but not run against a live SSO session (no credentials in CI).
- `.dark` + `[data-theme="dark"]` both activate dark tokens; the app only uses `.dark`.
- Google Fonts + Material Symbols load from the network (same trade-off the design gallery makes). If offline resilience is required, self-host them.

## 8. Verification (2026-12-07)

`npm test` → 15/15 pass · `npm run lint` → 0 problems · `npm run build` → OK · `node_modules/.bin/tsc -b` → clean · ≤500 lines/file and English-only gates hold.
