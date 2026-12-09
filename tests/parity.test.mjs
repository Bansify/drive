import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { build } from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");

async function loadTsModule(entryRelPath) {
  const entry = path.join(ROOT_DIR, entryRelPath);
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    format: "esm",
    platform: "node",
    target: "node22",
  });
  const code = result.outputFiles[0].text;
  const dataUrl = `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`;
  return import(dataUrl);
}

function createD1Mock(sqliteDb) {
  return {
    prepare(sql) {
      const makeBound = (params = []) => ({
        bind(...nextParams) {
          return makeBound(nextParams);
        },
        async first() {
          const stmt = sqliteDb.prepare(sql);
          return stmt.get(...params) ?? null;
        },
        async all() {
          const stmt = sqliteDb.prepare(sql);
          return { results: stmt.all(...params), success: true };
        },
        async run() {
          const stmt = sqliteDb.prepare(sql);
          const info = stmt.run(...params);
          return { success: true, meta: { changes: info.changes } };
        },
      });
      return makeBound([]);
    },
  };
}

describe("Bansify Drive Parity & Hardening Suite", async () => {
  const workerMod = await loadTsModule("worker/src/index.ts");
  const httpMod = await loadTsModule("worker/src/http.ts");
  const redirectMod = await loadTsModule("src/lib/authRedirect.ts");
  const uploadMod = await loadTsModule("src/hooks/useShellUpload.ts");
  const worker = workerMod.default;

  test("1. /api/health reports live D1 readiness and config booleans", async () => {
    const sqlite = new DatabaseSync(":memory:");
    const env = {
      DB: createD1Mock(sqlite),
      ENVIRONMENT: "production",
      APP_DOMAIN: "bansify.com",
      ACCOUNTS_API_URL: "https://api.bansify.com",
      DRIVE_ENCRYPTION_KEY: "test-encryption-secret",
    };

    const res = await worker.fetch(new Request("https://drive.bansify.com/api/health"), env);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.equal(data.service, "gothwad-drive");
    assert.equal(data.environment, "production");
    assert.equal(data.database.bound, true);
    assert.equal(data.database.ready, true);
    assert.equal(data.database.tables, 3);
    assert.equal(data.configured.encryptionKey, true);
  });

  test("2. OAuth Bearer token audience & scope enforcement (drive vs drive.read vs wrong app)", async () => {
    const sqlite = new DatabaseSync(":memory:");
    sqlite.exec(fs.readFileSync(path.join(ROOT_DIR, "sql/01_drive_schema.sql"), "utf8"));
    const env = {
      DB: createD1Mock(sqlite),
      APP_DOMAIN: "bansify.com",
      ACCOUNTS_API_URL: "https://api.bansify.com",
      ACCOUNTS_WEB_URL: "https://accounts.bansify.com",
      DRIVE_ENCRYPTION_KEY: "test-encryption-secret",
    };

    // 2a. Token minted for another app (gothwad-mail) -> 403 insufficient_scope
    const mailTokenFetch = async () =>
      new Response(
        JSON.stringify({
          sub: "usr_1",
          preferred_username: "alice",
          client_id: "gothwad-mail",
          scope: "profile mail",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    const deniedAppRes = await worker.fetch(
      new Request("https://drive.bansify.com/api/drive/vault", {
        headers: { Authorization: "Bearer tok_mail" },
      }),
      env,
      undefined,
      mailTokenFetch
    );
    assert.equal(deniedAppRes.status, 403);

    // 2b. Read-only drive.read token -> GET allowed (200), PUT rejected (403)
    const readTokenFetch = async () =>
      new Response(
        JSON.stringify({
          sub: "usr_1",
          preferred_username: "alice",
          client_id: "gothwad-drive",
          scope: "profile drive.read",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    const getReadRes = await worker.fetch(
      new Request("https://drive.bansify.com/api/drive/vault", {
        headers: { Authorization: "Bearer tok_read" },
      }),
      env,
      undefined,
      readTokenFetch
    );
    assert.equal(getReadRes.status, 200);

    const putReadRes = await worker.fetch(
      new Request("https://drive.bansify.com/api/drive/vault", {
        method: "PUT",
        headers: {
          Authorization: "Bearer tok_read",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ session: "1BVtsO_valid_bearer_session_test_payload" }),
      }),
      env,
      undefined,
      readTokenFetch
    );
    assert.equal(putReadRes.status, 403);

    // 2c. Full drive scope -> PUT allowed without Origin header (Bearer CSRF exempt)
    const writeTokenFetch = async () =>
      new Response(
        JSON.stringify({
          sub: "usr_1",
          preferred_username: "alice",
          client_id: "bansify-drive",
          scope: "profile drive",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    const putWriteRes = await worker.fetch(
      new Request("https://drive.bansify.com/api/drive/vault", {
        method: "PUT",
        headers: {
          Authorization: "Bearer tok_write",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ session: "1BVtsO_valid_bearer_session_test_payload" }),
      }),
      env,
      undefined,
      writeTokenFetch
    );
    assert.equal(putWriteRes.status, 200);
  });

  test("3. Production origin check rejects wildcard e2b.app and trusts domain origins", () => {
    const prodEnv = { ENVIRONMENT: "production", APP_DOMAIN: "bansify.com" };
    assert.equal(httpMod.isTrustedOrigin("https://drive.bansify.com", prodEnv), true);
    assert.equal(httpMod.isTrustedOrigin("https://preview.e2b.app", prodEnv), false);
    assert.equal(httpMod.isTrustedOrigin("http://localhost:3000", prodEnv), false);

    const devEnv = { ENVIRONMENT: "development", APP_DOMAIN: "bansify.com" };
    assert.equal(httpMod.isTrustedOrigin("http://localhost:3000", devEnv), true);
  });

  test("4. Auth redirect loop guard adds and strips __drive_auth_return marker", () => {
    const signinUrl = redirectMod.buildDriveSigninUrl(
      "https://accounts.bansify.com/signin",
      "https://drive.bansify.com/u/1/"
    );
    const parsed = new URL(signinUrl);
    assert.equal(parsed.searchParams.get("choose"), "1");
    const nextTarget = parsed.searchParams.get("next");
    assert.ok(nextTarget);
    assert.equal(redirectMod.isAuthReturnUrl(nextTarget), true);
    assert.equal(redirectMod.clearAuthReturnMarker(nextTarget), "https://drive.bansify.com/u/1/");
  });

  test("5. Upload target folder resolves active folder or falls back to General on Home", () => {
    const folders = [
      { id: 1, title: "General", iconColor: 0, date: 0, messageCount: 0 },
      { id: 42, title: "Documents", iconColor: 0, date: 0, messageCount: 0 },
    ];
    assert.deepEqual(uploadMod.resolveUploadTargetFolder(42, folders), {
      id: 42,
      title: "Documents",
    });
    assert.deepEqual(uploadMod.resolveUploadTargetFolder(null, folders), {
      id: 1,
      title: "General",
    });
    assert.deepEqual(uploadMod.resolveUploadTargetFolder(null, []), {
      id: 1,
      title: "General",
    });
  });
});
