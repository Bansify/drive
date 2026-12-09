import type { DriveFile } from "../types";

const DB_NAME = "BansifyDriveDB";
const DB_VERSION = 2;
const STORE_NAME = "folder_index";
const RESUME_STORE = "upload_resume";
const OFFLINE_PIN_STORE = "offline_pins";

let _activeScopePrefix = "local:anon:default";

export function setActiveStorageScope(params: {
  bansifyUserId?: string | null;
  tgUserId?: string | null;
  chatId?: string | null;
}): void {
  const gUser = params.bansifyUserId?.trim() || "local";
  const tUser = params.tgUserId?.trim() || "anon";
  const cId = params.chatId?.trim() || "default";
  _activeScopePrefix = `${gUser}:${tUser}:${cId}`;
}

export function getActiveStorageScope(): string {
  return _activeScopePrefix;
}

export function buildScopedTopicKey(topicId: number, chatId?: string | null): string {
  if (chatId && chatId.trim()) {
    const parts = _activeScopePrefix.split(":");
    return `${parts[0] || "local"}:${parts[1] || "anon"}:${chatId.trim()}:${topicId}`;
  }
  return `${_activeScopePrefix}:${topicId}`;
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !window.indexedDB) {
      reject(new Error("IndexedDB not supported"));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
      if (!db.objectStoreNames.contains(RESUME_STORE)) {
        db.createObjectStore(RESUME_STORE);
      }
      if (!db.objectStoreNames.contains(OFFLINE_PIN_STORE)) {
        db.createObjectStore(OFFLINE_PIN_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function sanitizeDriveFile(file: DriveFile): DriveFile {
  const { message: _message, ...rest } = file;
  return rest;
}

export async function saveTopicFilesToDB(
  topicId: number,
  files: DriveFile[],
  chatId?: string | null
): Promise<void> {
  try {
    const key = buildScopedTopicKey(topicId, chatId);
    const db = await openDB();
    const cleanFiles = files.map(sanitizeDriveFile);
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(cleanFiles, key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn(`[IndexedDB] Failed to save topic ${topicId} files to storage:`, err);
  }
}

export async function loadTopicFilesFromDB(
  topicId: number,
  chatId?: string | null
): Promise<DriveFile[] | null> {
  try {
    const key = buildScopedTopicKey(topicId, chatId);
    const db = await openDB();
    return await new Promise<DriveFile[] | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => {
        const result = req.result;
        resolve(Array.isArray(result) ? (result as DriveFile[]) : null);
      };
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn(`[IndexedDB] Failed to load topic ${topicId} files from storage:`, err);
    return null;
  }
}

export async function deleteTopicFilesFromDB(
  topicId: number,
  chatId?: string | null
): Promise<void> {
  try {
    const key = buildScopedTopicKey(topicId, chatId);
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn(`[IndexedDB] Failed to delete topic ${topicId} from storage:`, err);
  }
}

export async function clearAllTopicFilesDB(): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const req = store.clear();
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn("[IndexedDB] Failed to clear topic index storage:", err);
  }
}

export async function loadAllCachedTopicsForChat(chatId: string): Promise<Map<number, DriveFile[]>> {
  const result = new Map<number, DriveFile[]>();
  try {
    const db = await openDB();
    const parts = _activeScopePrefix.split(":");
    const prefix = `${parts[0] || "local"}:${parts[1] || "anon"}:${chatId.trim()}:`;
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) {
          resolve();
          return;
        }
        const key = String(cursor.key || "");
        if (key.startsWith(prefix) && Array.isArray(cursor.value)) {
          const topicId = Number(key.slice(prefix.length));
          if (Number.isFinite(topicId)) {
            result.set(topicId, cursor.value as DriveFile[]);
          }
        }
        cursor.continue();
      };
      req.onerror = () => resolve();
    });
  } catch {
    // ignore storage errors
  }
  return result;
}

export interface UploadResumeRecord {
  fingerprint: string;
  chunkMsgIds: number[];
  chunkSizes: number[];
  thumbMsgId?: number;
  updatedAt: number;
}

export async function saveUploadResumeState(record: UploadResumeRecord): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(RESUME_STORE, "readwrite");
      const req = tx.objectStore(RESUME_STORE).put(record, record.fingerprint);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // ignore
  }
}

export async function loadUploadResumeState(fingerprint: string): Promise<UploadResumeRecord | null> {
  try {
    const db = await openDB();
    return await new Promise<UploadResumeRecord | null>((resolve) => {
      const tx = db.transaction(RESUME_STORE, "readonly");
      const req = tx.objectStore(RESUME_STORE).get(fingerprint);
      req.onsuccess = () => resolve((req.result as UploadResumeRecord) || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function clearUploadResumeState(fingerprint: string): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(RESUME_STORE, "readwrite");
      const req = tx.objectStore(RESUME_STORE).delete(fingerprint);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

export async function saveOfflinePinnedFile(fileId: number, blob: Blob, fileName: string): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(OFFLINE_PIN_STORE, "readwrite");
      const req = tx.objectStore(OFFLINE_PIN_STORE).put({ fileId, fileName, blob, savedAt: Date.now() }, String(fileId));
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // ignore
  }
}

export async function loadOfflinePinnedFile(fileId: number): Promise<Blob | null> {
  try {
    const db = await openDB();
    return await new Promise<Blob | null>((resolve) => {
      const tx = db.transaction(OFFLINE_PIN_STORE, "readonly");
      const req = tx.objectStore(OFFLINE_PIN_STORE).get(String(fileId));
      req.onsuccess = () => resolve((req.result as { blob?: Blob })?.blob || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function removeOfflinePinnedFile(fileId: number): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(OFFLINE_PIN_STORE, "readwrite");
      const req = tx.objectStore(OFFLINE_PIN_STORE).delete(String(fileId));
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

export async function listOfflinePinnedFileIds(): Promise<Set<number>> {
  const ids = new Set<number>();
  try {
    const db = await openDB();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(OFFLINE_PIN_STORE, "readonly");
      const req = tx.objectStore(OFFLINE_PIN_STORE).getAllKeys();
      req.onsuccess = () => {
        for (const k of req.result || []) {
          const n = Number(k);
          if (Number.isFinite(n)) ids.add(n);
        }
        resolve();
      };
      req.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
  return ids;
}
