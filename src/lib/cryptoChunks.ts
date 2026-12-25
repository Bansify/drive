import type { ChunkEncryptionMeta } from "../types";

let _sessionPassphrase: string | null = null;

export function setActiveEncryptionPassphrase(passphrase: string | null): void {
  _sessionPassphrase = passphrase && passphrase.trim() ? passphrase.trim() : null;
}

export function getActiveEncryptionPassphrase(): string | null {
  return _sessionPassphrase;
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function deriveAesKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const baseKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(passphrase),
    { name: "PBKDF2" },
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: salt.slice().buffer, iterations: 100_000, hash: "SHA-256" },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

function deriveChunkIv(baseIv: Uint8Array, chunkIndex: number): Uint8Array {
  const iv = new Uint8Array(baseIv);
  const view = new DataView(iv.buffer);
  const prev = view.getUint32(8, false);
  view.setUint32(8, (prev ^ chunkIndex) >>> 0, false);
  return iv;
}

export function createChunkEncryptionMeta(): ChunkEncryptionMeta {
  return {
    alg: "AES-GCM",
    iv: bytesToBase64(crypto.getRandomValues(new Uint8Array(12))),
    salt: bytesToBase64(crypto.getRandomValues(new Uint8Array(16))),
  };
}

export async function encryptChunkBlob(
  blob: Blob,
  passphrase: string,
  chunkIndex: number,
  existingMeta?: ChunkEncryptionMeta
): Promise<{ blob: Blob; meta: ChunkEncryptionMeta }> {
  const salt = existingMeta ? base64ToBytes(existingMeta.salt) : crypto.getRandomValues(new Uint8Array(16));
  const baseIv = existingMeta ? base64ToBytes(existingMeta.iv) : crypto.getRandomValues(new Uint8Array(12));
  const meta: ChunkEncryptionMeta = {
    alg: "AES-GCM",
    iv: bytesToBase64(baseIv),
    salt: bytesToBase64(salt),
  };
  const key = await deriveAesKey(passphrase, salt);
  const plain = await blob.arrayBuffer();
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: deriveChunkIv(baseIv, chunkIndex).slice().buffer },
    key,
    plain
  );
  return { blob: new Blob([cipher], { type: "application/octet-stream" }), meta };
}

export async function decryptChunkBytes(
  cipherBytes: Uint8Array,
  passphrase: string,
  chunkIndex: number,
  meta: ChunkEncryptionMeta
): Promise<Uint8Array> {
  const salt = base64ToBytes(meta.salt);
  const baseIv = base64ToBytes(meta.iv);
  const key = await deriveAesKey(passphrase, salt);
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: deriveChunkIv(baseIv, chunkIndex).slice().buffer },
    key,
    cipherBytes.slice().buffer
  );
  return new Uint8Array(plain);
}
