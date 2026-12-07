# Deploying the drive worker from GitHub

The worker in `worker/` is deployed by **Cloudflare Workers Builds** on push to `main`, the
same way `Bansify/browserweb` deploys the browser worker.

## Why the files in `worker/` matter

Workers Builds runs `npm ci` before the deploy command. That needs a lockfile, and it fails
immediately without one:

```
npm error The `npm ci` command can only install with an existing package-lock.json
```

It then runs the configured build command, so `package.json` must define it. Both files are
here for that reason:

| File | Why |
|---|---|
| `worker/package.json` | defines `build` (no-op, wrangler compiles the TypeScript itself) and `deploy` |
| `worker/package-lock.json` | lets `npm ci` run |
| `worker/wrangler.toml` | worker name, entry point, D1 binding, routes |

## Settings that must match

| Field | Value |
|---|---|
| Repository | `Bansify/drive` |
| Branch | `main` |
| Root directory | `worker` |
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |
| Watch path | `worker/*` |

**Root directory must be `worker`.** `wrangler.toml` lives there; left at the repository root
the build stops with `Could not find wrangler.toml`.

## Do not deploy by hand

Running `wrangler deploy` from a laptop still works, but it records the deployment as `api`
instead of `wrangler`, and the version history no longer shows what came from Git. Once
Workers Builds is connected, push to `main` and let it deploy.

## Checking it worked

The worker's deployment history should show `source: wrangler` for the newest entry, and the
build log should end with:

```
Success: Deploy command completed
✨ Success! Build completed.
```
