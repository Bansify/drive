/**
 * =============================================================================
 * BANSIFY DRIVE WORKER - SHORT PUBLIC SHARE LINKS, PASSCODES & MANAGEMENT
 * =============================================================================
 */

import type { D1Database, DriveShareRow, Env } from './types.ts';
import { requireAuthenticatedSession } from './auth.ts';
import { generateShareId } from './crypto.ts';
import {
  PayloadTooLargeError,
  checkRateLimit,
  errorResponse,
  getAppDomain,
  getClientIp,
  jsonResponse,
  readJsonBody,
  verifyCsrfOrigin,
} from './http.ts';

async function hashSharePasscode(passcode: string, saltHex?: string): Promise<{ hash: string; salt: string }> {
  const saltBytes = saltHex
    ? new Uint8Array(saltHex.match(/.{1,2}/g)!.map((h) => parseInt(h, 16)))
    : crypto.getRandomValues(new Uint8Array(16));
  const salt = saltHex || Array.from(saltBytes).map((b) => b.toString(16).padStart(2, '0')).join('');
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passcode),
    { name: 'PBKDF2' },
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: saltBytes, iterations: 10000, hash: 'SHA-256' },
    keyMaterial,
    256,
  );
  const hash = Array.from(new Uint8Array(bits)).map((b) => b.toString(16).padStart(2, '0')).join('');
  return { hash, salt };
}

function timingSafeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function pruneExpiredShares(db: D1Database, nowIso = new Date().toISOString()): Promise<void> {
  try {
    await db.prepare('DELETE FROM drive_share_meta WHERE share_id IN (SELECT id FROM drive_shares WHERE expires_at IS NOT NULL AND expires_at < ?)').bind(nowIso).run();
    await db.prepare('DELETE FROM drive_shares WHERE expires_at IS NOT NULL AND expires_at < ?').bind(nowIso).run();
  } catch {
    // non-fatal cleanup
  }
}

export async function handleListShares(
  request: Request,
  env: Env,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  const auth = await requireAuthenticatedSession(request, env, fetchImpl, false);
  if ('response' in auth) return auth.response;
  const { session } = auth;
  if (!session.user) {
    return errorResponse(request, env, 'unauthenticated', 401, session.setCookies);
  }

  const rows = await env.DB.prepare(
    `SELECT s.*, m.max_downloads, m.password_hash
     FROM drive_shares s
     LEFT JOIN drive_share_meta m ON m.share_id = s.id
     WHERE s.owner_user_id = ?
     ORDER BY s.created_at DESC
     LIMIT 100`,
  )
    .bind(session.user.id)
    .all<DriveShareRow>();

  const shares = (rows.results || []).map((row) => ({
    id: row.id,
    ownerUsername: row.owner_username,
    fileName: row.file_name,
    mimeType: row.mime_type,
    sizeBytes: Number(row.size_bytes) || 0,
    downloads: Number(row.downloads) || 0,
    maxDownloads: row.max_downloads != null ? Number(row.max_downloads) : null,
    hasPassword: Boolean(row.password_hash),
    expiresAt: row.expires_at,
    createdAt: row.created_at,
  }));

  return jsonResponse(request, env, { ok: true, shares }, 200, session.setCookies);
}

export async function handleCreateShare(
  request: Request,
  env: Env,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  if (!verifyCsrfOrigin(request, env)) {
    return errorResponse(request, env, 'csrf_rejected', 403, [], 'Cross-site request rejected');
  }
  if (!checkRateLimit(`share:create:${getClientIp(request)}`, 60, 60_000)) {
    return errorResponse(request, env, 'rate_limited', 429, [], 'Too many share requests. Please wait a moment.');
  }

  const auth = await requireAuthenticatedSession(request, env, fetchImpl, true);
  if ('response' in auth) return auth.response;
  const { session } = auth;
  if (!session.user) {
    return errorResponse(request, env, 'unauthenticated', 401, session.setCookies);
  }

  let body: Record<string, any>;
  try {
    body = await readJsonBody(request, 256 * 1024);
  } catch (err) {
    if (err instanceof PayloadTooLargeError) {
      return errorResponse(request, env, 'payload_too_large', 413, session.setCookies, err.message);
    }
    throw err;
  }

  const fileObj = body.file && typeof body.file === 'object' ? body.file : null;
  const bundleFiles = Array.isArray(body.files) ? body.files.slice(0, 100) : null;
  const fileName = String(
    body.fileName ||
      fileObj?.name ||
      (bundleFiles && bundleFiles.length > 0 ? `${bundleFiles.length} shared items` : ''),
  ).trim().slice(0, 255);
  if (!fileName) {
    return errorResponse(request, env, 'invalid_file', 400, session.setCookies, 'File name is required.');
  }

  const mimeType = String(body.mimeType || fileObj?.mimeType || 'application/octet-stream').trim().slice(0, 128);
  const computedBundleSize = bundleFiles
    ? bundleFiles.reduce((sum, item) => sum + Math.max(0, Number(item?.size) || 0), 0)
    : 0;
  const sizeBytes = Math.max(0, Math.floor(Number(body.sizeBytes ?? fileObj?.size ?? computedBundleSize) || 0));
  const ttlSeconds = Math.max(0, Math.floor(Number(body.ttlSeconds) || 0));
  const rawMaxDownloads = Number(body.maxDownloads);
  const maxDownloads =
    Number.isFinite(rawMaxDownloads) && rawMaxDownloads >= 1 ? Math.floor(rawMaxDownloads) : null;
  const rawPasscode = typeof body.passcode === 'string' ? body.passcode.trim() : '';

  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const expiresAt = ttlSeconds > 0 ? new Date(now + ttlSeconds * 1000).toISOString() : null;

  const payloadObject = {
    chatId: String(body.chatId || fileObj?.chatId || ''),
    sender: session.user.username,
    ...(bundleFiles ? { files: bundleFiles } : {}),
    file: fileObj || {
      id: Number(body.fileId) || 0,
      name: fileName,
      size: sizeBytes,
      mimeType,
      topicId: Number(body.topicId) || 1,
      date: Math.floor(now / 1000),
      manifest: body.manifest || {
        type: 'segmented_file',
        fileName,
        fileSize: sizeBytes,
        chunks: [],
      },
    },
  };

  const sharePayload =
    typeof body.sharePayload === 'string' && body.sharePayload.trim()
      ? body.sharePayload.trim()
      : JSON.stringify(payloadObject);

  await pruneExpiredShares(env.DB, nowIso);

  let shareId = generateShareId(10);
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const exists = await env.DB.prepare('SELECT id FROM drive_shares WHERE id = ? LIMIT 1')
      .bind(shareId)
      .first();
    if (!exists) break;
    shareId = generateShareId(10);
  }

  await env.DB.prepare(
    `INSERT INTO drive_shares (
      id, owner_user_id, owner_username, file_name, mime_type, size_bytes,
      share_payload, downloads, expires_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
  )
    .bind(
      shareId, session.user.id, session.user.username.toLowerCase(),
      fileName, mimeType, sizeBytes, sharePayload, expiresAt, nowIso,
    )
    .run();

  if (maxDownloads !== null || rawPasscode.length > 0) {
    const hashed = rawPasscode ? await hashSharePasscode(rawPasscode) : null;
    await env.DB.prepare(
      `INSERT INTO drive_share_meta (share_id, max_downloads, password_hash, password_salt)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(share_id) DO UPDATE SET
         max_downloads = excluded.max_downloads,
         password_hash = excluded.password_hash,
         password_salt = excluded.password_salt`,
    )
      .bind(shareId, maxDownloads, hashed?.hash ?? null, hashed?.salt ?? null)
      .run();
  }

  const appDomain = getAppDomain(env);
  return jsonResponse(
    request,
    env,
    {
      ok: true,
      id: shareId,
      hash: shareId,
      fullToken: shareId,
      shareUrl: `https://drive.${appDomain}/s/${shareId}`,
      expiresAt,
      maxDownloads,
      hasPassword: Boolean(rawPasscode),
      createdAt: nowIso,
    },
    201,
    session.setCookies,
  );
}

export async function handleUpdateShare(
  request: Request,
  env: Env,
  shareId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  if (!verifyCsrfOrigin(request, env)) {
    return errorResponse(request, env, 'csrf_rejected', 403, [], 'Cross-site request rejected');
  }
  const auth = await requireAuthenticatedSession(request, env, fetchImpl, true);
  if ('response' in auth) return auth.response;
  const { session } = auth;
  if (!session.user) {
    return errorResponse(request, env, 'unauthenticated', 401, session.setCookies);
  }

  const cleanId = String(shareId || '').trim();
  const row = await env.DB.prepare('SELECT id, owner_user_id FROM drive_shares WHERE id = ? LIMIT 1')
    .bind(cleanId)
    .first<{ id: string; owner_user_id: string }>();
  if (!row || row.owner_user_id !== session.user.id) {
    return errorResponse(request, env, 'share_not_found', 404, session.setCookies, 'Share link not found.');
  }

  const body = await readJsonBody(request, 64 * 1024);
  if (body.ttlSeconds !== undefined) {
    const ttl = Math.max(0, Math.floor(Number(body.ttlSeconds) || 0));
    const nextExpires = ttl > 0 ? new Date(Date.now() + ttl * 1000).toISOString() : null;
    await env.DB.prepare('UPDATE drive_shares SET expires_at = ? WHERE id = ? AND owner_user_id = ?')
      .bind(nextExpires, cleanId, session.user.id)
      .run();
  }
  if (body.maxDownloads !== undefined) {
    const maxDl = body.maxDownloads === null ? null : Math.max(1, Math.floor(Number(body.maxDownloads) || 1));
    await env.DB.prepare(
      `INSERT INTO drive_share_meta (share_id, max_downloads, password_hash, password_salt)
       VALUES (?, ?, NULL, NULL)
       ON CONFLICT(share_id) DO UPDATE SET max_downloads = excluded.max_downloads`,
    )
      .bind(cleanId, maxDl)
      .run();
  }

  return jsonResponse(request, env, { ok: true, id: cleanId }, 200, session.setCookies);
}

export async function handleDeleteShare(
  request: Request,
  env: Env,
  shareId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  if (!verifyCsrfOrigin(request, env)) {
    return errorResponse(request, env, 'csrf_rejected', 403, [], 'Cross-site request rejected');
  }
  const auth = await requireAuthenticatedSession(request, env, fetchImpl, true);
  if ('response' in auth) return auth.response;
  const { session } = auth;
  if (!session.user) {
    return errorResponse(request, env, 'unauthenticated', 401, session.setCookies);
  }

  const cleanId = String(shareId || '').trim();
  const row = await env.DB.prepare('SELECT id, owner_user_id FROM drive_shares WHERE id = ? LIMIT 1')
    .bind(cleanId)
    .first<{ id: string; owner_user_id: string }>();
  if (!row || row.owner_user_id !== session.user.id) {
    return errorResponse(request, env, 'share_not_found', 404, session.setCookies, 'Share link not found.');
  }

  await env.DB.prepare('DELETE FROM drive_share_meta WHERE share_id = ?').bind(cleanId).run();
  await env.DB.prepare('DELETE FROM drive_shares WHERE id = ? AND owner_user_id = ?').bind(cleanId, session.user.id).run();
  return jsonResponse(request, env, { ok: true, deleted: true, id: cleanId }, 200, session.setCookies);
}

export async function handleGetShare(
  request: Request,
  env: Env,
  shareId: string,
  explicitPasscode?: string,
): Promise<Response> {
  if (!checkRateLimit(`share:get:${getClientIp(request)}`, 120, 60_000)) {
    return errorResponse(request, env, 'rate_limited', 429, [], 'Too many requests. Please slow down.');
  }

  const cleanId = String(shareId || '').trim();
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(cleanId)) {
    return errorResponse(request, env, 'invalid_share_id', 400, [], 'Invalid share link ID.');
  }

  const row = await env.DB.prepare(
    `SELECT s.*, m.max_downloads, m.password_hash, m.password_salt
     FROM drive_shares s
     LEFT JOIN drive_share_meta m ON m.share_id = s.id
     WHERE s.id = ? LIMIT 1`,
  )
    .bind(cleanId)
    .first<DriveShareRow>();

  if (!row) {
    return errorResponse(request, env, 'share_not_found', 404, [], 'Share link not found.');
  }

  let ttlRemaining = -1;
  if (row.expires_at) {
    const expMs = new Date(row.expires_at).getTime();
    const diffSec = Math.floor((expMs - Date.now()) / 1000);
    if (diffSec <= 0) {
      return errorResponse(request, env, 'share_expired', 410, [], 'This share link has expired.');
    }
    ttlRemaining = diffSec;
  }

  const maxDownloads = row.max_downloads != null ? Number(row.max_downloads) : null;
  if (maxDownloads !== null && Number(row.downloads) >= maxDownloads) {
    return errorResponse(request, env, 'share_limit_reached', 410, [], 'This share link reached its maximum download limit.');
  }

  if (row.password_hash && row.password_salt) {
    const supplied = (explicitPasscode ?? request.headers.get('X-Share-Passcode') ?? '').trim();
    let unlocked = false;
    if (supplied) {
      const candidate = await hashSharePasscode(supplied, row.password_salt);
      unlocked = timingSafeHexEqual(candidate.hash, row.password_hash);
    }
    if (!unlocked) {
      return errorResponse(
        request,
        env,
        'share_password_required',
        403,
        [],
        supplied ? 'Incorrect passcode for this shared link.' : 'This shared link requires a passcode.',
        {
          requiresPassword: true,
          fileName: row.file_name,
          mimeType: row.mime_type,
          sizeBytes: Number(row.size_bytes) || 0,
          ownerUsername: row.owner_username,
        },
      );
    }
  }

  // Reading the link's metadata is not a download. Counting it burned a
  // maxDownloads:1 link before the recipient even finished signing in, because
  // the modal loads metadata once before redirecting to Accounts. The counter
  // only moves when the caller asks to consume the link.
  const url = new URL(request.url);
  const consuming = url.searchParams.get('consume') === '1' || url.searchParams.get('consume') === 'true';
  if (consuming) {
    await env.DB.prepare('UPDATE drive_shares SET downloads = downloads + 1 WHERE id = ?')
      .bind(cleanId)
      .run();
  }

  let parsedPayload: Record<string, any> | null = null;
  try {
    parsedPayload = JSON.parse(row.share_payload);
  } catch {
    // ignore invalid JSON payload
  }

  const fileDescriptor = parsedPayload?.file || {
    id: 0,
    name: row.file_name,
    size: Number(row.size_bytes) || 0,
    mimeType: row.mime_type,
    topicId: 1,
    date: Math.floor(new Date(row.created_at).getTime() / 1000),
    manifest: {
      type: 'segmented_file',
      fileName: row.file_name,
      fileSize: Number(row.size_bytes) || 0,
      chunks: [],
    },
  };

  return jsonResponse(request, env, {
    ok: true,
    ttlRemaining,
    share: {
      id: row.id,
      ownerUsername: row.owner_username,
      fileName: row.file_name,
      mimeType: row.mime_type,
      sizeBytes: Number(row.size_bytes) || 0,
      sharePayload: row.share_payload,
      downloads: (Number(row.downloads) || 0) + 1,
      maxDownloads,
      hasPassword: Boolean(row.password_hash),
      expiresAt: row.expires_at,
      createdAt: row.created_at,
    },
    data: {
      sender: `${row.owner_username}@${getAppDomain(env)}`,
      chatId: parsedPayload?.chatId || '',
      file: fileDescriptor,
      ...(Array.isArray(parsedPayload?.files) ? { files: parsedPayload.files } : {}),
    },
  });
}
