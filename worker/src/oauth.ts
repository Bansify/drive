/**
 * =============================================================================
 * BANSIFY DRIVE WORKER — OAUTH 2.0 BEARER TOKEN RESOLUTION (NATIVE / API)
 * Validates Bearer access tokens via `${ACCOUNTS_API_URL}/api/oauth/userinfo`
 * and enforces Drive client audience + granted scope (`drive` / `drive.read`).
 * =============================================================================
 */

import type { BansifyUser, Env, GothwadAccountSummary, ResolvedBansifySession } from './types.ts';
import { getAccountsApiOrigin, getAccountsWebOrigin, getAppDomain } from './http.ts';

export const DRIVE_OAUTH_CLIENT_ID = 'gothwad-drive';
export const ACCEPTED_DRIVE_OAUTH_CLIENT_IDS: ReadonlySet<string> = new Set([
  'gothwad-drive',
  'bansify-drive',
]);
export const DRIVE_WRITE_SCOPE = 'drive';
export const DRIVE_READ_SCOPES: ReadonlySet<string> = new Set(['drive', 'drive.read']);

const UPSTREAM_TIMEOUT_MS = 5000;

interface OAuthUserInfoBody {
  sub?: unknown;
  user_id?: unknown;
  client_id?: unknown;
  aud?: unknown;
  scopes?: unknown;
  scope?: unknown;
  preferred_username?: unknown;
  email?: unknown;
  name?: unknown;
  given_name?: unknown;
  family_name?: unknown;
  picture?: unknown;
}

function grantedScopes(body: OAuthUserInfoBody): string[] {
  if (Array.isArray(body.scopes)) {
    return body.scopes.filter((s): s is string => typeof s === 'string');
  }
  if (typeof body.scope === 'string') {
    return body.scope.trim().split(/\s+/).filter(Boolean);
  }
  return [];
}

function failSession(
  upstreamStatus: number,
  errorCode?: string,
  errorMessage?: string,
): ResolvedBansifySession {
  return {
    authenticated: false,
    activeId: null,
    authuser: 0,
    user: null,
    accounts: [],
    setCookies: [],
    upstreamStatus,
    source: 'bearer',
    errorCode,
    errorMessage,
  };
}

export async function resolveBearerSession(
  authHeader: string,
  env: Env,
  fetchImpl: typeof fetch = fetch,
): Promise<ResolvedBansifySession> {
  const accountsApiOrigin = getAccountsApiOrigin(env);
  const accountsWebOrigin = getAccountsWebOrigin(env);
  const appDomain = getAppDomain(env);

  let res: Response;
  try {
    res = await fetchImpl(`${accountsApiOrigin}/api/oauth/userinfo`, {
      method: 'GET',
      headers: { Authorization: authHeader, Accept: 'application/json' },
      redirect: 'manual',
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
  } catch {
    console.warn('drive_oauth_check_failed code=accounts_unavailable status=none');
    return failSession(503, 'accounts_unavailable', 'Authentication service is temporarily unavailable.');
  }

  if (res.status === 401) {
    return failSession(401, 'unauthenticated', 'Bearer token is invalid or expired.');
  }
  if (res.status === 429) {
    return failSession(429, 'rate_limited', 'Too many authentication requests.');
  }
  if (res.status >= 300 && res.status < 400) {
    console.warn(`drive_oauth_check_failed code=accounts_unexpected_response status=${res.status}`);
    return failSession(503, 'accounts_unavailable', 'Authentication service returned an unexpected redirect.');
  }
  if (res.status === 403) {
    return failSession(403, 'insufficient_scope', 'OAuth token is not authorized for Bansify Drive.');
  }
  if (!res.ok) {
    console.warn(`drive_oauth_check_failed code=accounts_unavailable status=${res.status}`);
    return failSession(503, 'accounts_unavailable', 'Authentication service is temporarily unavailable.');
  }

  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (!ct.includes('application/json')) {
    console.warn(`drive_oauth_check_failed code=accounts_unexpected_response content-type=${ct || 'none'}`);
    return failSession(503, 'accounts_unavailable', 'Authentication service returned an unexpected response.');
  }

  const body = (await res.json().catch(() => null)) as OAuthUserInfoBody | null;
  if (!body || typeof body !== 'object') {
    return failSession(503, 'accounts_unavailable', 'Authentication service returned malformed JSON.');
  }

  const clientId = typeof body.client_id === 'string' ? body.client_id.trim() : '';
  const audience = typeof body.aud === 'string' ? body.aud.trim() : '';
  const validClient =
    (clientId !== '' && ACCEPTED_DRIVE_OAUTH_CLIENT_IDS.has(clientId)) ||
    (audience !== '' && ACCEPTED_DRIVE_OAUTH_CLIENT_IDS.has(audience));

  const scopes = grantedScopes(body);
  const hasDriveScope = scopes.some((s) => DRIVE_READ_SCOPES.has(s));

  if (!validClient || !hasDriveScope) {
    return failSession(403, 'insufficient_scope', 'OAuth token is not authorized for Bansify Drive.');
  }

  const id = String(body.sub || body.user_id || '').trim();
  const rawEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const username = String(
    body.preferred_username || (rawEmail ? rawEmail.split('@')[0] : ''),
  )
    .trim()
    .toLowerCase();
  if (!id || !username) {
    return failSession(503, 'accounts_user_invalid', 'Could not read user identity from OAuth token.');
  }

  const fullName = typeof body.name === 'string' ? body.name.trim() : '';
  const given = typeof body.given_name === 'string' ? body.given_name.trim() : '';
  const family = typeof body.family_name === 'string' ? body.family_name.trim() : '';
  const firstName = given || fullName.split(/\s+/)[0] || '';
  const lastName = family || fullName.split(/\s+/).slice(1).join(' ');
  const name = `${firstName} ${lastName}`.trim() || username;
  const email = rawEmail || `${username}@${appDomain}`;
  const avatarUrl = typeof body.picture === 'string' && body.picture.trim() ? body.picture.trim() : null;

  const user: BansifyUser = {
    id,
    username,
    email,
    first_name: firstName,
    last_name: lastName,
    firstName,
    lastName,
    name,
    avatar_url: avatarUrl,
    avatarUrl,
  };

  const accountSummary: GothwadAccountSummary = {
    id: 'bearer',
    authuser: 0,
    username,
    name,
    firstName,
    lastName,
    email,
    avatarUrl,
    avatar_url: avatarUrl,
    accountUrl: `${accountsWebOrigin}/me`,
  };

  return {
    authenticated: true,
    activeId: null,
    authuser: 0,
    user,
    accounts: [accountSummary],
    setCookies: [],
    upstreamStatus: 200,
    source: 'bearer',
    scopes,
  };
}
