# Embed mode (`?embed=1`) — Removed

Embed-mode header and sidebar hiding has been removed in Bansify Drive (matching Bansify Mail).

- `src/lib/embedMode.ts` is kept only as a harmless stub (`isEmbedMode()` returns `false`; `applyEmbedMode()` clears any `data-embed` attribute on `<html>`).
- `src/index.css` contains no `[data-embed='true']` hiding rules.
- `DriveShell.tsx`, `DesignTopBar.tsx`, and `PreAuthScreen.tsx` no longer attach `data-browser-chrome`.
- `public/_headers` sets `frame-ancestors 'self' https://*.bansify.com` so Bansify ecosystem side panes and embedded containers always display Drive's full header, search bar, and navigation.
