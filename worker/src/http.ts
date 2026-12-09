/**
 * =============================================================================
 * GOTHWAD DRIVE WORKER — HTTP HELPERS, CORS, CSRF & SET-COOKIE FORWARDING
 * =============================================================================
 */

import type { Env } from './types.ts';

export const UPSTREAM_COOKIE_ALLOWLIST = /^(gothwad|bansify)_[a-z0-9_]*=/i;

export function getAppDomain(env: Env): string {
  return (env.APP_DOMAIN || 'bansify.com').trim().toLowerCase();
}

export function getAccountsApiOrigin(env: Env): string {
  const domain = getAppDomain(env);
  const raw = (env.ACCOUNTS_API_URL || `https://api.${domain}`).trim().replace(/\/+$/, '');
  // Never call same-zone accounts.<domain> from a Cloudflare Worker
  if (raw === `https://accounts.${domain}`) {
    return `https://api.${domain}`;
  }
  return raw;
}

export function getAccountsWebOrigin(env: Env): string {
  const domain = getAppDomain(env);
  return (env.ACCOUNTS_WEB_URL || `https://accounts.${domain}`).trim().replace(/\/+$/, '');
}

export function isTrustedOrigin(originHeader: string, env: Env): boolean {
  if (!originHeader) return false;
  const domain = getAppDomain(env);
  const extra = (env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  try {
    const url = new URL(originHeader);
    const host = url.hostname.toLowerCase();
    const isProd = env.ENVIRONMENT !== 'development';
    if (
      (url.protocol === 'https:' && (host === domain || host.endsWith(`.${domain}`))) ||
      (!isProd && (host === 'localhost' || host === '127.0.0.1')) ||
      extra.includes(originHeader)
    ) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export function buildCorsHeaders(request: Request, env: Env): Headers {
  const headers = new Headers();
  const origin = request.headers.get('Origin') || '';
  if (origin && isTrustedOrigin(origin, env)) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Access-Control-Allow-Credentials', 'true');
    headers.set('Vary', 'Origin');
    headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    headers.set(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-Gothwad-Refresh, X-Bansify-Refresh, X-Gothwad-Authuser, X-Bansify-Authuser, X-Gothwad-Expect-User, X-Bansify-Expect-User',
    );
    headers.set('Access-Control-Max-Age', '86400');
  }
  return headers;
}

export function verifyCsrfOrigin(request: Request, env: Env): boolean {
  const authHeader = request.headers.get('Authorization') || '';
  if (/^bearer\s+/i.test(authHeader)) {
    return true;
  }
  const origin = request.headers.get('Origin') || '';
  if (origin) {
    return isTrustedOrigin(origin, env);
  }
  const referer = request.headers.get('Referer') || '';
  if (referer) {
    try {
      const refOrigin = new URL(referer).origin;
      return isTrustedOrigin(refOrigin, env);
    } catch {
      return false;
    }
  }
  return false;
}

export function extractAllowedSetCookies(upstreamHeaders: Headers): string[] {
  const rawList: string[] =
    typeof (upstreamHeaders as any).getSetCookie === 'function'
      ? (upstreamHeaders as any).getSetCookie()
      : [];

  if (rawList.length === 0) {
    const single = upstreamHeaders.get('set-cookie');
    if (single) rawList.push(single);
  }

  return rawList.filter((cookie) => UPSTREAM_COOKIE_ALLOWLIST.test(cookie.trim()));
}

export function appendSetCookies(headers: Headers, cookies: string[]): void {
  for (const cookie of cookies) {
    if (UPSTREAM_COOKIE_ALLOWLIST.test(cookie.trim())) {
      headers.append('Set-Cookie', cookie);
    }
  }
}

export function generateRequestId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
  }
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function checkRateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const entry = rateBuckets.get(key);
  if (!entry || entry.resetAt <= now) {
    if (rateBuckets.size > 2000) {
      for (const [k, v] of rateBuckets) {
        if (v.resetAt <= now) rateBuckets.delete(k);
      }
    }
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= limit) return false;
  entry.count += 1;
  return true;
}

export function getClientIp(request: Request): string {
  return (
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
    'unknown'
  );
}

export function jsonResponse(
  request: Request,
  env: Env,
  data: unknown,
  status = 200,
  setCookies: string[] = [],
  extraHeaders?: Record<string, string>,
): Response {
  const headers = buildCorsHeaders(request, env);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  headers.set('Cache-Control', extraHeaders?.['Cache-Control'] || 'no-store');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Request-Id', generateRequestId());
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      headers.set(k, v);
    }
  }
  appendSetCookies(headers, setCookies);
  return new Response(JSON.stringify(data), { status, headers });
}

export function errorResponse(
  request: Request,
  env: Env,
  error: string,
  status = 400,
  setCookies: string[] = [],
  message?: string,
  extra?: Record<string, unknown>,
): Response {
  return jsonResponse(
    request,
    env,
    { ok: false, error, ...(message ? { message } : {}), ...(extra ?? {}) },
    status,
    setCookies,
  );
}

export class PayloadTooLargeError extends Error {
  constructor(limitBytes: number) {
    super(`Request body exceeds ${limitBytes} bytes limit.`);
    this.name = 'PayloadTooLargeError';
  }
}

export async function readJsonBody(
  request: Request,
  maxBytes = 256 * 1024,
): Promise<Record<string, any>> {
  const clHeader = request.headers.get('Content-Length');
  if (clHeader && Number(clHeader) > maxBytes) {
    throw new PayloadTooLargeError(maxBytes);
  }
  try {
    const raw = await request.text();
    if (!raw) return {};
    if (new TextEncoder().encode(raw).length > maxBytes) {
      throw new PayloadTooLargeError(maxBytes);
    }
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, any>) : {};
  } catch (err) {
    if (err instanceof PayloadTooLargeError) throw err;
    return {};
  }
}
