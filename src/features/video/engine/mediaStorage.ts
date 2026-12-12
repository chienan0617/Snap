import { MAX_SINGLE_FILE_BYTES } from '../constants/videoConfig';
import type { Result, VideoError } from '../types/video.types';

const DB_NAME = 'ca_studio_projects_db';
const DB_VERSION = 1;
const PROJECTS_STORE_NAME = 'projects';
const MEDIA_FALLBACK_STORE_NAME = 'media_blobs_fallback';
const OPFS_ROOT_DIR = 'ca_studio_media';
const METADATA_TIMEOUT_MS = 15_000;

interface FallbackMediaRecord {
  assetId: string;
  projectId: string;
  name: string;
  type: string;
  sizeBytes: number;
  blob: Blob;
}

export interface VideoMetadataResult {
  width: number;
  height: number;
  durationMs: number;
}

export interface MediaStorageService {
  saveMediaFile(
    projectId: string,
    file: File,
  ): Promise<Result<{ assetId: string; sizeBytes: number }, VideoError>>;
  getMediaObjectUrl(projectId: string, assetId: string): Promise<Result<string, VideoError>>;
  readMediaFile(projectId: string, assetId: string): Promise<Result<File, VideoError>>;
  deleteProjectMedia(projectId: string): Promise<void>;
  extractVideoMetadata(objectUrl: string): Promise<Result<VideoMetadataResult, VideoError>>;
  extractAudioMetadata(objectUrl: string): Promise<Result<{ durationMs: number }, VideoError>>;
  extractThumbnailsStrip(
    objectUrl: string,
    durationMs: number,
    count?: number,
  ): Promise<string[]>;
}

function makeError(
  code: VideoError['code'],
  message: string,
  recoverable = true,
): Result<never, VideoError> {
  return { ok: false, error: { code, message, recoverable } };
}

function isQuotaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = 'name' in err ? String((err as { name: unknown }).name) : '';
  return name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED';
}

function generateAssetId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `media_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

async function getOpfsRoot(): Promise<FileSystemDirectoryHandle | null> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.storage ||
    typeof navigator.storage.getDirectory !== 'function'
  ) {
    return null;
  }
  try {
    const root = await navigator.storage.getDirectory();
    return await root.getDirectoryHandle(OPFS_ROOT_DIR, { create: true });
  } catch {
    return null;
  }
}

let cachedFallbackDb: Promise<IDBDatabase | null> | null = null;

function openFallbackDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (cachedFallbackDb) return cachedFallbackDb;

  cachedFallbackDb = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(PROJECTS_STORE_NAME)) {
          const pStore = db.createObjectStore(PROJECTS_STORE_NAME, { keyPath: 'id' });
          pStore.createIndex('by_updatedAt', 'updatedAt', { unique: false });
        }
        if (!db.objectStoreNames.contains(MEDIA_FALLBACK_STORE_NAME)) {
          const mStore = db.createObjectStore(MEDIA_FALLBACK_STORE_NAME, { keyPath: 'assetId' });
          mStore.createIndex('by_projectId', 'projectId', { unique: false });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          db.close();
          cachedFallbackDb = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        cachedFallbackDb = null;
        resolve(null);
      };
    } catch {
      cachedFallbackDb = null;
      resolve(null);
    }
  });

  return cachedFallbackDb;
}

function idbPutMedia(db: IDBDatabase, record: FallbackMediaRecord): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(MEDIA_FALLBACK_STORE_NAME, 'readwrite');
    tx.objectStore(MEDIA_FALLBACK_STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to persist media fallback'));
    tx.onabort = () => reject(tx.error ?? new Error('Media fallback transaction aborted'));
  });
}

function idbGetMedia(db: IDBDatabase, assetId: string): Promise<FallbackMediaRecord | null> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(MEDIA_FALLBACK_STORE_NAME, 'readonly');
    const req = tx.objectStore(MEDIA_FALLBACK_STORE_NAME).get(assetId);
    req.onsuccess = () => resolve((req.result as FallbackMediaRecord | undefined) ?? null);
    req.onerror = () => reject(req.error ?? new Error('Failed to read media fallback'));
  });
}

function idbDeleteProjectMedia(db: IDBDatabase, projectId: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(MEDIA_FALLBACK_STORE_NAME, 'readwrite');
    const store = tx.objectStore(MEDIA_FALLBACK_STORE_NAME);
    const index = store.index('by_projectId');
    const req = index.openKeyCursor(IDBKeyRange.only(projectId));
    req.onsuccess = () => {
      const cursor = req.result;
      if (cursor) {
        store.delete(cursor.primaryKey);
        cursor.continue();
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to delete project media fallback'));
  });
}

export function createMediaStorage(): MediaStorageService {
  const memoryFallback = new Map<string, { projectId: string; file: File }>();

  const saveToFallback = async (
    projectId: string,
    assetId: string,
    file: File,
  ): Promise<Result<{ assetId: string; sizeBytes: number }, VideoError>> => {
    const db = await openFallbackDb();
    if (db) {
      try {
        await idbPutMedia(db, {
          assetId,
          projectId,
          name: file.name,
          type: file.type,
          sizeBytes: file.size,
          blob: file,
        });
        return { ok: true, value: { assetId, sizeBytes: file.size } };
      } catch (err) {
        if (isQuotaError(err)) {
          return makeError(
            'OPFS_QUOTA_EXCEEDED',
            '瀏覽器本地儲存空間不足，請前往 Studio Hub 清理舊專案草稿。',
            true,
          );
        }
      }
    }
    memoryFallback.set(assetId, { projectId, file });
    return { ok: true, value: { assetId, sizeBytes: file.size } };
  };

  const readFileInternal = async (
    projectId: string,
    assetId: string,
  ): Promise<Result<File, VideoError>> => {
    // 1. Check OPFS primary storage
    const opfsRoot = await getOpfsRoot();
    if (opfsRoot) {
      try {
        const projectDir = await opfsRoot.getDirectoryHandle(projectId, { create: false });
        const fileHandle = await projectDir.getFileHandle(`${assetId}.bin`, { create: false });
        const file = await fileHandle.getFile();
        return { ok: true, value: file };
      } catch {
        // Fall through to IndexedDB / memory fallback
      }
    }

    // 2. Check IndexedDB fallback store
    const db = await openFallbackDb();
    if (db) {
      try {
        const rec = await idbGetMedia(db, assetId);
        if (rec && rec.blob) {
          const restored =
            rec.blob instanceof File
              ? rec.blob
              : new File([rec.blob], rec.name || `${assetId}.bin`, { type: rec.type });
          return { ok: true, value: restored };
        }
      } catch {
        // Fall through to memory fallback
      }
    }

    // 3. Check in-memory fallback
    const mem = memoryFallback.get(assetId);
    if (mem) {
      return { ok: true, value: mem.file };
    }

    return makeError(
      'STORAGE_FAILED',
      '找不到對應的本地媒體檔案，該素材可能已被瀏覽器清除。',
      false,
    );
  };

  return {
    async saveMediaFile(projectId, file) {
      if (file.size > MAX_SINGLE_FILE_BYTES) {
        return makeError(
          'FILE_TOO_LARGE',
          '檔案超過 500MB 上限，請壓縮後再試。',
          true,
        );
      }
      if (file.size <= 0) {
        return makeError('MEDIA_DECODE_FAILED', '選取的媒體檔案為空，無法匯入。', true);
      }

      const assetId = generateAssetId();
      const opfsRoot = await getOpfsRoot();

      if (opfsRoot) {
        try {
          const projectDir = await opfsRoot.getDirectoryHandle(projectId, { create: true });
          const fileHandle = await projectDir.getFileHandle(`${assetId}.bin`, { create: true });
          const writable = await fileHandle.createWritable();

          if (typeof file.stream === 'function') {
            await file.stream().pipeTo(writable);
          } else {
            await writable.write(file);
            await writable.close();
          }

          return { ok: true, value: { assetId, sizeBytes: file.size } };
        } catch (err) {
          if (isQuotaError(err)) {
            return makeError(
              'OPFS_QUOTA_EXCEEDED',
              '瀏覽器本地儲存空間不足，請前往 Studio Hub 清理舊專案草稿。',
              true,
            );
          }
          // OPFS write blocked or unsupported createWritable (e.g. older Safari) -> fallback to IDB
        }
      }

      return saveToFallback(projectId, assetId, file);
    },

    async readMediaFile(projectId, assetId) {
      return readFileInternal(projectId, assetId);
    },

    async getMediaObjectUrl(projectId, assetId) {
      const fileRes = await readFileInternal(projectId, assetId);
      if (!fileRes.ok) return fileRes;
      try {
        const url = URL.createObjectURL(fileRes.value);
        return { ok: true, value: url };
      } catch {
        return makeError('STORAGE_FAILED', '無法建立媒體預覽連結。', true);
      }
    },

    async deleteProjectMedia(projectId) {
      const opfsRoot = await getOpfsRoot();
      if (opfsRoot) {
        try {
          await opfsRoot.removeEntry(projectId, { recursive: true });
        } catch {
          // Directory may not exist for projects stored in fallback or empty projects
        }
      }

      const db = await openFallbackDb();
      if (db) {
        try {
          await idbDeleteProjectMedia(db, projectId);
        } catch {
          // Best-effort cleanup
        }
      }

      for (const [assetId, entry] of memoryFallback.entries()) {
        if (entry.projectId === projectId) {
          memoryFallback.delete(assetId);
        }
      }
    },

    extractVideoMetadata(objectUrl) {
      if (typeof document === 'undefined') {
        return Promise.resolve(
          makeError('MEDIA_DECODE_FAILED', '目前環境不支援影片解碼。', false),
        );
      }

      return new Promise<Result<VideoMetadataResult, VideoError>>((resolve) => {
        const video = document.createElement('video');
        video.preload = 'metadata';
        video.muted = true;
        video.playsInline = true;

        let settled = false;
        const cleanup = () => {
          video.onloadedmetadata = null;
          video.onerror = null;
          video.pause();
          video.removeAttribute('src');
          video.load();
        };

        const finish = (res: Result<VideoMetadataResult, VideoError>) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          cleanup();
          resolve(res);
        };

        const timer = setTimeout(() => {
          finish(
            makeError(
              'UNSUPPORTED_CODEC',
              '影片讀取逾時，請確認檔案為標準 H.264 MP4 或瀏覽器支援格式。',
              true,
            ),
          );
        }, METADATA_TIMEOUT_MS);

        video.onloadedmetadata = () => {
          const width = video.videoWidth;
          const height = video.videoHeight;
          const durationMs = Math.round(video.duration * 1000);
          if (
            !Number.isFinite(durationMs) ||
            durationMs <= 0 ||
            width <= 0 ||
            height <= 0
          ) {
            finish(
              makeError(
                'UNSUPPORTED_CODEC',
                '無法解析影片畫面尺寸或時長，建議轉檔為 H.264 MP4 後再試。',
                true,
              ),
            );
            return;
          }
          finish({ ok: true, value: { width, height, durationMs } });
        };

        video.onerror = () => {
          finish(
            makeError(
              'UNSUPPORTED_CODEC',
              '瀏覽器不支援此影片編碼或容器格式，建議轉檔為 H.264 MP4。',
              true,
            ),
          );
        };

        video.src = objectUrl;
      });
    },

    extractAudioMetadata(objectUrl) {
      if (typeof document === 'undefined') {
        return Promise.resolve(
          makeError('MEDIA_DECODE_FAILED', '目前環境不支援音訊解碼。', false),
        );
      }

      return new Promise<Result<{ durationMs: number }, VideoError>>((resolve) => {
        const audio = document.createElement('audio');
        audio.preload = 'metadata';

        let settled = false;
        const cleanup = () => {
          audio.onloadedmetadata = null;
          audio.onerror = null;
          audio.pause();
          audio.removeAttribute('src');
          audio.load();
        };

        const finish = (res: Result<{ durationMs: number }, VideoError>) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          cleanup();
          resolve(res);
        };

        const timer = setTimeout(() => {
          finish(
            makeError(
              'UNSUPPORTED_CODEC',
              '音訊讀取逾時，請使用標準 MP3、WAV 或 M4A 音訊檔。',
              true,
            ),
          );
        }, METADATA_TIMEOUT_MS);

        audio.onloadedmetadata = () => {
          const durationMs = Math.round(audio.duration * 1000);
          if (!Number.isFinite(durationMs) || durationMs <= 0) {
            finish(
              makeError(
                'UNSUPPORTED_CODEC',
                '無法解析音訊時長，建議使用標準 MP3 / WAV / M4A。',
                true,
              ),
            );
            return;
          }
          finish({ ok: true, value: { durationMs } });
        };

        audio.onerror = () => {
          finish(
            makeError(
              'UNSUPPORTED_CODEC',
              '不支援的音訊格式，請選擇 MP3、WAV 或 M4A。',
              true,
            ),
          );
        };

        audio.src = objectUrl;
      });
    },

    async extractThumbnailsStrip(objectUrl, durationMs, count = 8) {
      if (typeof document === 'undefined' || durationMs <= 0) return [];
      const sampleCount = Math.max(1, Math.min(8, Math.round(count)));
      const video = document.createElement('video');
      video.preload = 'auto';
      video.muted = true;
      video.playsInline = true;
      video.crossOrigin = 'anonymous';

      const thumbnails: string[] = [];

      const waitEvent = (eventName: string, timeoutMs = 4000): Promise<boolean> =>
        new Promise((resolve) => {
          let done = false;
          const finish = (ok: boolean) => {
            if (done) return;
            done = true;
            clearTimeout(t);
            video.removeEventListener(eventName, onOk);
            video.removeEventListener('error', onErr);
            resolve(ok);
          };
          const onOk = () => finish(true);
          const onErr = () => finish(false);
          const t = setTimeout(() => finish(false), timeoutMs);
          video.addEventListener(eventName, onOk, { once: true });
          video.addEventListener('error', onErr, { once: true });
        });

      try {
        const metaReady = waitEvent('loadeddata', 6000);
        video.src = objectUrl;
        video.load();
        const loaded = await metaReady;
        if (!loaded || video.videoWidth <= 0 || video.videoHeight <= 0) {
          return [];
        }

        const thumbW = 120;
        const thumbH = Math.max(
          48,
          Math.round((thumbW * video.videoHeight) / Math.max(1, video.videoWidth)),
        );
        const canvas = document.createElement('canvas');
        canvas.width = thumbW;
        canvas.height = thumbH;
        const ctx = canvas.getContext('2d');
        if (!ctx) return [];

        const durationSec = Math.max(0.05, durationMs / 1000);
        for (let i = 0; i < sampleCount; i += 1) {
          const ratio = sampleCount === 1 ? 0.1 : i / sampleCount;
          const targetSec = Math.min(durationSec - 0.02, Math.max(0, ratio * durationSec));
          const seekPromise = waitEvent('seeked', 2500);
          video.currentTime = targetSec;
          const seeked = await seekPromise;
          if (!seeked && i > 0) continue;

          ctx.drawImage(video, 0, 0, thumbW, thumbH);
          try {
            thumbnails.push(canvas.toDataURL('image/jpeg', 0.62));
          } catch {
            break;
          }
        }
      } finally {
        video.pause();
        video.removeAttribute('src');
        video.load();
      }

      return thumbnails;
    },
  };
}

export const mediaStorage = createMediaStorage();
