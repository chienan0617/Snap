import type { AudioError, Result } from '../../audio/types/audio.types';
import type { SharedBgmRecord } from '../types/project.types';
import {
  MEDIA_FALLBACK_STORE_NAME,
  openProjectsDatabase,
  SHARED_BGM_STORE_NAME,
} from './projectRepository';

const OPFS_ROOT_DIR = 'ca_studio_media';
const OPFS_SHARED_BGM_DIR = 'shared_bgm';
const FALLBACK_PROJECT_KEY = '__shared_bgm__';

interface FallbackBlobEntry {
  assetId: string;
  projectId: string;
  name: string;
  type: string;
  sizeBytes: number;
  blob: Blob;
}

export interface SharedBgmRepository {
  list(): Promise<SharedBgmRecord[]>;
  save(
    title: string,
    durationMs: number,
    blob: Blob,
  ): Promise<Result<SharedBgmRecord, AudioError>>;
  readBlob(record: SharedBgmRecord): Promise<Blob | null>;
  remove(id: string): Promise<void>;
}

export interface CreateSharedBgmRepositoryOptions {
  forceMemory?: boolean;
}

function generateBgmId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `bgm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function isQuotaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = 'name' in err ? String((err as { name: unknown }).name) : '';
  return name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED';
}

function resolveMimeAndExt(blob: Blob): { mimeType: 'audio/mpeg' | 'audio/wav'; ext: 'mp3' | 'wav' } {
  const raw = (blob.type || '').toLowerCase();
  if (raw.includes('wav')) {
    return { mimeType: 'audio/wav', ext: 'wav' };
  }
  return { mimeType: 'audio/mpeg', ext: 'mp3' };
}

function isValidSharedBgmRecord(raw: unknown): raw is SharedBgmRecord {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  return (
    typeof obj.id === 'string' &&
    obj.id.trim().length > 0 &&
    typeof obj.title === 'string' &&
    typeof obj.durationMs === 'number' &&
    Number.isFinite(obj.durationMs) &&
    (obj.mimeType === 'audio/mpeg' || obj.mimeType === 'audio/wav') &&
    typeof obj.opfsPath === 'string' &&
    typeof obj.sizeBytes === 'number' &&
    typeof obj.createdAt === 'number'
  );
}

async function getOpfsSharedBgmDir(): Promise<FileSystemDirectoryHandle | null> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.storage ||
    typeof navigator.storage.getDirectory !== 'function'
  ) {
    return null;
  }
  try {
    const root = await navigator.storage.getDirectory();
    const mediaDir = await root.getDirectoryHandle(OPFS_ROOT_DIR, { create: true });
    return await mediaDir.getDirectoryHandle(OPFS_SHARED_BGM_DIR, { create: true });
  } catch {
    return null;
  }
}

function idbListBgm(db: IDBDatabase): Promise<unknown[]> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SHARED_BGM_STORE_NAME, 'readonly');
    const req = tx.objectStore(SHARED_BGM_STORE_NAME).getAll();
    req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
    req.onerror = () => reject(req.error ?? new Error('Failed to list shared BGM records'));
  });
}

function idbGetBgm(db: IDBDatabase, id: string): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SHARED_BGM_STORE_NAME, 'readonly');
    const req = tx.objectStore(SHARED_BGM_STORE_NAME).get(id);
    req.onsuccess = () => resolve(req.result ?? null);
    req.onerror = () => reject(req.error ?? new Error('Failed to read shared BGM record'));
  });
}

function idbPutBgm(db: IDBDatabase, record: SharedBgmRecord): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SHARED_BGM_STORE_NAME, 'readwrite');
    tx.objectStore(SHARED_BGM_STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to write shared BGM record'));
    tx.onabort = () => reject(tx.error ?? new Error('Shared BGM write aborted'));
  });
}

function idbDeleteBgm(db: IDBDatabase, id: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SHARED_BGM_STORE_NAME, 'readwrite');
    tx.objectStore(SHARED_BGM_STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to delete shared BGM record'));
    tx.onabort = () => reject(tx.error ?? new Error('Shared BGM delete aborted'));
  });
}

function idbPutFallbackBlob(db: IDBDatabase, entry: FallbackBlobEntry): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(MEDIA_FALLBACK_STORE_NAME, 'readwrite');
    tx.objectStore(MEDIA_FALLBACK_STORE_NAME).put(entry);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to persist shared BGM fallback blob'));
    tx.onabort = () => reject(tx.error ?? new Error('Shared BGM fallback blob write aborted'));
  });
}

function idbGetFallbackBlob(db: IDBDatabase, assetId: string): Promise<FallbackBlobEntry | null> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(MEDIA_FALLBACK_STORE_NAME, 'readonly');
    const req = tx.objectStore(MEDIA_FALLBACK_STORE_NAME).get(assetId);
    req.onsuccess = () => resolve((req.result as FallbackBlobEntry | undefined) ?? null);
    req.onerror = () => reject(req.error ?? new Error('Failed to read shared BGM fallback blob'));
  });
}

function idbDeleteFallbackBlob(db: IDBDatabase, assetId: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(MEDIA_FALLBACK_STORE_NAME, 'readwrite');
    tx.objectStore(MEDIA_FALLBACK_STORE_NAME).delete(assetId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to delete shared BGM fallback blob'));
  });
}

function extractFileNameFromPath(opfsPath: string, fallbackId: string, ext: string): string {
  const segs = opfsPath.split('/').filter(Boolean);
  return segs[segs.length - 1] || `${fallbackId}.${ext}`;
}

export function createSharedBgmRepository(
  options: CreateSharedBgmRepositoryOptions = {},
): SharedBgmRepository {
  const forceMemory = options.forceMemory ?? false;
  const memoryRecords = new Map<string, SharedBgmRecord>();
  const memoryBlobs = new Map<string, Blob>();

  const getDb = async (): Promise<IDBDatabase | null> => {
    if (forceMemory) return null;
    return openProjectsDatabase();
  };

  return {
    async list(): Promise<SharedBgmRecord[]> {
      const db = await getDb();
      let rawList: unknown[];
      if (db && db.objectStoreNames.contains(SHARED_BGM_STORE_NAME)) {
        try {
          rawList = await idbListBgm(db);
        } catch {
          rawList = Array.from(memoryRecords.values());
        }
      } else {
        rawList = Array.from(memoryRecords.values());
      }

      const valid: SharedBgmRecord[] = [];
      for (const item of rawList) {
        if (isValidSharedBgmRecord(item)) {
          valid.push(item);
        }
      }
      return valid.sort((a, b) => b.createdAt - a.createdAt);
    },

    async save(
      title: string,
      durationMs: number,
      blob: Blob,
    ): Promise<Result<SharedBgmRecord, AudioError>> {
      const cleanTitle = title.trim().slice(0, 48) || '音樂剪輯配樂';
      const safeDuration = Math.max(0, Math.round(Number.isFinite(durationMs) ? durationMs : 0));
      const { mimeType, ext } = resolveMimeAndExt(blob);
      const id = generateBgmId();
      const fileName = `${id}.${ext}`;
      const opfsPath = `${OPFS_ROOT_DIR}/${OPFS_SHARED_BGM_DIR}/${fileName}`;

      const record: SharedBgmRecord = {
        id,
        title: cleanTitle,
        durationMs: safeDuration,
        mimeType,
        opfsPath,
        sizeBytes: blob.size,
        createdAt: Date.now(),
      };

      // 1. Write binary blob into OPFS (with IDB / memory fallback)
      let storedInOpfs = false;
      if (!forceMemory) {
        const bgmDir = await getOpfsSharedBgmDir();
        if (bgmDir) {
          try {
            const handle = await bgmDir.getFileHandle(fileName, { create: true });
            const writable = await handle.createWritable();
            await writable.write(blob);
            await writable.close();
            storedInOpfs = true;
          } catch (err) {
            if (isQuotaError(err)) {
              return {
                ok: false,
                error: {
                  code: 'STORAGE_QUOTA_EXCEEDED',
                  message: '本地儲存空間不足，無法存為影片配樂，請前往 Studio Hub 清理舊專案。',
                  recoverable: true,
                },
              };
            }
          }
        }
      }

      const db = await getDb();
      if (!storedInOpfs) {
        if (db && db.objectStoreNames.contains(MEDIA_FALLBACK_STORE_NAME)) {
          try {
            await idbPutFallbackBlob(db, {
              assetId: `shared_bgm_${id}`,
              projectId: FALLBACK_PROJECT_KEY,
              name: fileName,
              type: mimeType,
              sizeBytes: blob.size,
              blob,
            });
          } catch (err) {
            if (isQuotaError(err)) {
              return {
                ok: false,
                error: {
                  code: 'STORAGE_QUOTA_EXCEEDED',
                  message: '本地儲存空間不足，無法存為影片配樂。',
                  recoverable: true,
                },
              };
            }
            memoryBlobs.set(id, blob);
          }
        } else {
          memoryBlobs.set(id, blob);
        }
      }

      // 2. Write metadata record into IndexedDB `shared_bgm` store
      if (db && db.objectStoreNames.contains(SHARED_BGM_STORE_NAME)) {
        try {
          await idbPutBgm(db, record);
        } catch (err) {
          if (isQuotaError(err)) {
            return {
              ok: false,
              error: {
                code: 'STORAGE_QUOTA_EXCEEDED',
                message: '本地儲存空間不足，無法寫入共享配樂索引。',
                recoverable: true,
              },
            };
          }
          memoryRecords.set(id, record);
        }
      } else {
        memoryRecords.set(id, record);
      }

      return { ok: true, value: record };
    },

    async readBlob(record: SharedBgmRecord): Promise<Blob | null> {
      const ext = record.mimeType === 'audio/wav' ? 'wav' : 'mp3';
      const fileName = extractFileNameFromPath(record.opfsPath, record.id, ext);

      if (!forceMemory) {
        const bgmDir = await getOpfsSharedBgmDir();
        if (bgmDir) {
          try {
            const handle = await bgmDir.getFileHandle(fileName, { create: false });
            return await handle.getFile();
          } catch {
            // Fall through to IDB / memory
          }
        }
      }

      const db = await getDb();
      if (db && db.objectStoreNames.contains(MEDIA_FALLBACK_STORE_NAME)) {
        try {
          const entry = await idbGetFallbackBlob(db, `shared_bgm_${record.id}`);
          if (entry?.blob) return entry.blob;
        } catch {
          // Fall through to memory
        }
      }

      return memoryBlobs.get(record.id) ?? null;
    },

    async remove(id: string): Promise<void> {
      if (!id.trim()) return;

      const db = await getDb();
      let existingRecord: SharedBgmRecord | null = memoryRecords.get(id) ?? null;
      if (db && db.objectStoreNames.contains(SHARED_BGM_STORE_NAME)) {
        try {
          const raw = await idbGetBgm(db, id);
          if (isValidSharedBgmRecord(raw)) existingRecord = raw;
          await idbDeleteBgm(db, id);
        } catch {
          // Continue cleanup
        }
      }

      if (!forceMemory) {
        const bgmDir = await getOpfsSharedBgmDir();
        if (bgmDir) {
          const candidates = existingRecord
            ? [
                extractFileNameFromPath(
                  existingRecord.opfsPath,
                  existingRecord.id,
                  existingRecord.mimeType === 'audio/wav' ? 'wav' : 'mp3',
                ),
              ]
            : [`${id}.mp3`, `${id}.wav`];
          for (const fname of candidates) {
            try {
              await bgmDir.removeEntry(fname);
            } catch {
              // File may have been stored in IDB fallback
            }
          }
        }
      }

      if (db && db.objectStoreNames.contains(MEDIA_FALLBACK_STORE_NAME)) {
        try {
          await idbDeleteFallbackBlob(db, `shared_bgm_${id}`);
        } catch {
          // Best-effort cleanup
        }
      }

      memoryRecords.delete(id);
      memoryBlobs.delete(id);
    },
  };
}

export const sharedBgmRepository = createSharedBgmRepository();
