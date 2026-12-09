/**
 * =============================================================================
 * GOTHWAD DRIVE CLOUDFLARE WORKER — ENTRY POINT (`drive.bansify.com/api/*`)
 * =============================================================================
 */

import type { Env } from './types.ts';
import { ensureSchema } from './schema.ts';
import { buildCorsHeaders, errorResponse, jsonResponse, readJsonBody } from './http.ts';
import { getTelegramApiConfig, handleMeEndpoint, proxyAccountsAuthMutation } from './auth.ts';
import {
  handleBootstrap,
  handleDeleteVault,
  handleGetVault,
  handlePutVault,
} from './vault.ts';
import {
  handleCreateShare,
  handleDeleteShare,
  handleGetShare,
  handleListShares,
  handleUpdateShare,
  pruneExpiredShares,
} from './shares.ts';

async function d1Readiness(env: Env): Promise<{ bound: boolean; ready: boolean; tables: number }> {
  if (!env.DB) return { bound: false, ready: false, tables: 0 };
  try {
    await ensureSchema(env.DB);
    const row = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name IN ('system_keys', 'drive_vaults', 'drive_shares')",
    ).first<{ n: number }>();
    const tables = Number(row?.n ?? 0);
    return { bound: true, ready: tables === 3, tables };
  } catch {
    return { bound: true, ready: false, tables: 0 };
  }
}

export async function handleWorkerRequest(
  request: Request,
  env: Env,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const method = request.method.toUpperCase();

  if (method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: buildCorsHeaders(request, env) });
  }

  if (path === '/api/health' && method === 'GET') {
    const database = await d1Readiness(env);
    return jsonResponse(request, env, {
      ok: true,
      service: 'gothwad-drive',
      engine: 'cloudflare-d1-mtproto',
      environment: env.ENVIRONMENT === 'development' ? 'development' : 'production',
      database,
      configured: {
        d1Binding: Boolean(env.DB),
        encryptionKey: Boolean((env.DRIVE_ENCRYPTION_KEY || env.VAULT_MASTER_KEY || '').trim()),
        telegramApi: Boolean(getTelegramApiConfig(env)),
      },
    });
  }

  if (path === '/api/me' && method === 'GET') {
    return handleMeEndpoint(request, env, fetchImpl);
  }

  if (path === '/api/auth/switch' && method === 'POST') {
    return proxyAccountsAuthMutation(request, env, '/api/auth/switch', fetchImpl);
  }

  if (path === '/api/auth/signout' && method === 'POST') {
    return proxyAccountsAuthMutation(request, env, '/api/auth/signout', fetchImpl);
  }

  const slotSignOutMatch = path.match(/^\/api\/auth\/accounts\/([a-fA-F0-9_-]+)\/signout$/);
  if (slotSignOutMatch && method === 'POST') {
    const slotId = encodeURIComponent(slotSignOutMatch[1]);
    return proxyAccountsAuthMutation(
      request,
      env,
      `/api/auth/accounts/${slotId}/signout`,
      fetchImpl,
    );
  }

  if (env.DB) {
    await ensureSchema(env.DB);
  }

  if (path === '/api/drive/bootstrap' && method === 'GET') {
    return handleBootstrap(request, env, fetchImpl);
  }

  if (path === '/api/drive/vault') {
    if (method === 'GET') return handleGetVault(request, env, fetchImpl);
    if (method === 'PUT') return handlePutVault(request, env, fetchImpl);
    if (method === 'DELETE') return handleDeleteVault(request, env, fetchImpl);
    return errorResponse(request, env, 'method_not_allowed', 405);
  }

  if (path === '/api/drive/shares') {
    if (method === 'GET') return handleListShares(request, env, fetchImpl);
    if (method === 'POST') return handleCreateShare(request, env, fetchImpl);
    return errorResponse(request, env, 'method_not_allowed', 405);
  }

  const shareUnlockMatch = path.match(/^\/api\/drive\/shares\/([A-Za-z0-9_-]+)\/unlock$/);
  if (shareUnlockMatch && method === 'POST') {
    const body = await readJsonBody(request, 16 * 1024);
    const passcode = typeof body.passcode === 'string' ? body.passcode : '';
    return handleGetShare(request, env, shareUnlockMatch[1], passcode);
  }

  const shareMatch = path.match(/^\/api\/drive\/shares\/([A-Za-z0-9_-]+)$/);
  if (shareMatch) {
    if (method === 'GET') return handleGetShare(request, env, shareMatch[1]);
    if (method === 'PATCH') return handleUpdateShare(request, env, shareMatch[1], fetchImpl);
    if (method === 'DELETE') return handleDeleteShare(request, env, shareMatch[1], fetchImpl);
    return errorResponse(request, env, 'method_not_allowed', 405);
  }

  return errorResponse(request, env, 'not_found', 404, [], 'API route not found.');
}

export default {
  async fetch(
    request: Request,
    env: Env,
    _ctx?: unknown,
    fetchImpl?: typeof fetch,
  ): Promise<Response> {
    return handleWorkerRequest(request, env, fetchImpl ?? globalThis.fetch);
  },
  async scheduled(_controller: unknown, env: Env): Promise<void> {
    if (env.DB) {
      await ensureSchema(env.DB);
      await pruneExpiredShares(env.DB);
    }
  },
};
