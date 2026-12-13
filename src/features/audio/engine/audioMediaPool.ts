import {
  MEDIA_FALLBACK_STORE_NAME,
  openProjectsDatabase,
} from '../../hub/storage/projectRepository';
import {
  MAX_AUDIO_FILE_BYTES,
  MOBILE_WARN_CACHE_BYTES,
  MOBILE_WARN_DURATION_MS,
  PEAKS_PER_SECOND_DESKTOP,
  PEAKS_PER_SECOND_MOBILE_LONG,
} from '../constants/audioConfig';
import type {
  AudioError,
  AudioErrorCode,
  IngestedAudioAsset,
  Result,
  WaveformPeaks,
} from '../types/audio.types';
import { computeWaveformPeaks } from './peaksCalculator';

const OPFS_ROOT_DIR = 'ca_studio_media';

interface FallbackAudioRecord {
  assetId: string;
  projectId: string;
  name: string;
  type: string;
  sizeBytes: number;
  blob: Blob;
}

function makeError(
  code: AudioErrorCode,
  message: string,
  recoverable = true,
): Result<never, AudioError> {
  return { ok: false, error: { code, message, recoverable } };
}

function isQuotaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = 'name' in err ? String((err as { name: unknown }).name) : '';
  return name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED';
}

function generateAssetId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `aud_${crypto.randomUUID()}`;
  }
  return `aud_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function isVideoContainerFile(file: Pick<File, 'type' | 'name'>): boolean {
  const mime = (file.type || '').toLowerCase();
  if (mime.startsWith('video/')) return true;
  const lowerName = (file.name || '').toLowerCase();
  return lowerName.endsWith('.mp4') || lowerName.endsWith('.mov') || lowerName.endsWith('.m4v');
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

function idbPutMedia(db: IDBDatabase, record: FallbackAudioRecord): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(MEDIA_FALLBACK_STORE_NAME, 'readwrite');
    tx.objectStore(MEDIA_FALLBACK_STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to store audio fallback blob'));
    tx.onabort = () => reject(tx.error ?? new Error('Audio fallback write aborted'));
  });
}

function idbGetMedia(db: IDBDatabase, assetId: string): Promise<FallbackAudioRecord | null> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(MEDIA_FALLBACK_STORE_NAME, 'readonly');
    const req = tx.objectStore(MEDIA_FALLBACK_STORE_NAME).get(assetId);
    req.onsuccess = () => resolve((req.result as FallbackAudioRecord | undefined) ?? null);
    req.onerror = () => reject(req.error ?? new Error('Failed to read audio fallback blob'));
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
    tx.onerror = () => reject(tx.error ?? new Error('Failed to delete audio project media'));
  });
}

/**
 * Deletes all OPFS and IndexedDB fallback raw media associated with an Audio Studio project.
 * Called by Hub when the user deletes an audio project from Recent Projects (zero orphans).
 */
export async function deleteAudioProjectMedia(projectId: string): Promise<void> {
  if (!projectId.trim()) return;
  const opfsRoot = await getOpfsRoot();
  if (opfsRoot) {
    try {
      await opfsRoot.removeEntry(projectId, { recursive: true });
    } catch {
      // Directory may not exist for empty or fallback-stored projects
    }
  }

  const db = await openProjectsDatabase();
  if (db) {
    try {
      await idbDeleteProjectMedia(db, projectId);
    } catch {
      // Best-effort cleanup
    }
  }
}

/**
 * Manages OPFS raw audio/video asset storage, native Web Audio decoding (including MP4/MOV
 * audio extraction), multi-resolution waveform peaks, and ref-counted AudioBufferCache
 * keyed strictly by `mediaAssetId` (split clips share one decoded buffer).
 */
export class AudioMediaPool {
  private readonly bufferCache = new Map<string, AudioBuffer>();
  private readonly peaksCache = new Map<string, WaveformPeaks>();
  private readonly peakAmpCache = new Map<string, number>();
  private readonly memoryFallback = new Map<string, { projectId: string; file: File }>();
  private decodeCtx: AudioContext | null = null;
  private disposed = false;

  private ensureDecodeContext(): AudioContext | null {
    if (this.disposed || typeof window === 'undefined') return null;
    if (!this.decodeCtx || this.decodeCtx.state === 'closed') {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      this.decodeCtx = new Ctor();
    }
    return this.decodeCtx;
  }

  private async decodeRawBuffer(arrayBuffer: ArrayBuffer): Promise<Result<AudioBuffer, AudioError>> {
    const ctx = this.ensureDecodeContext();
    if (!ctx) {
      return makeError('AUDIO_DECODE_FAILED', '目前瀏覽器不支援 Web Audio 解碼。', false);
    }

    try {
      // Pass a detached copy so native decodeAudioData never neuters caller buffers
      const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
      if (!decoded || decoded.length <= 0 || decoded.numberOfChannels <= 0 || decoded.duration <= 0) {
        return makeError(
          'AUDIO_DECODE_FAILED',
          '此檔案不含有效音軌或音訊長度為零。',
          true,
        );
      }
      return { ok: true, value: decoded };
    } catch {
      return makeError(
        'AUDIO_DECODE_FAILED',
        '此檔案不含音軌或音訊編碼不受瀏覽器支援（支援 MP3 / WAV / M4A / OGG / FLAC 與含音軌之 MP4 / MOV）。',
        true,
      );
    }
  }

  private async persistRawFile(
    projectId: string,
    assetId: string,
    file: File,
  ): Promise<Result<void, AudioError>> {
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
        return { ok: true, value: undefined };
      } catch (err) {
        if (isQuotaError(err)) {
          return makeError(
            'STORAGE_QUOTA_EXCEEDED',
            '瀏覽器本地儲存配額已滿，請前往 Studio Hub 清理舊專案釋放空間。',
            true,
          );
        }
        // Fallback to IndexedDB when OPFS createWritable is unavailable
      }
    }

    const db = await openProjectsDatabase();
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
        return { ok: true, value: undefined };
      } catch (err) {
        if (isQuotaError(err)) {
          return makeError(
            'STORAGE_QUOTA_EXCEEDED',
            '瀏覽器本地儲存配額已滿，請前往 Studio Hub 清理舊專案釋放空間。',
            true,
          );
        }
      }
    }

    this.memoryFallback.set(assetId, { projectId, file });
    return { ok: true, value: undefined };
  }

  private async readRawFile(projectId: string, assetId: string): Promise<File | null> {
    const opfsRoot = await getOpfsRoot();
    if (opfsRoot) {
      try {
        const projectDir = await opfsRoot.getDirectoryHandle(projectId, { create: false });
        const fileHandle = await projectDir.getFileHandle(`${assetId}.bin`, { create: false });
        return await fileHandle.getFile();
      } catch {
        // Fall through to IndexedDB / memory fallback
      }
    }

    const db = await openProjectsDatabase();
    if (db) {
      try {
        const rec = await idbGetMedia(db, assetId);
        if (rec?.blob) {
          return rec.blob instanceof File
            ? rec.blob
            : new File([rec.blob], rec.name || `${assetId}.bin`, { type: rec.type });
        }
      } catch {
        // Fall through to memory fallback
      }
    }

    return this.memoryFallback.get(assetId)?.file ?? null;
  }

  private resolvePeaksDensity(durationMs: number, isMobile: boolean): number {
    if (
      isMobile &&
      (durationMs > MOBILE_WARN_DURATION_MS ||
        this.getEstimatedMemoryBytes() > MOBILE_WARN_CACHE_BYTES)
    ) {
      return PEAKS_PER_SECOND_MOBILE_LONG;
    }
    return PEAKS_PER_SECOND_DESKTOP;
  }

  async ingestFile(
    projectId: string,
    file: File,
    isMobile: boolean,
  ): Promise<Result<IngestedAudioAsset, AudioError>> {
    if (file.size > MAX_AUDIO_FILE_BYTES) {
      return makeError('FILE_TOO_LARGE', '單檔超過 200MB 上限，請壓縮或分段後再匯入。', true);
    }
    if (file.size <= 0) {
      return makeError('AUDIO_DECODE_FAILED', '選取的檔案為空，無法匯入。', true);
    }

    let rawArrayBuffer: ArrayBuffer;
    try {
      rawArrayBuffer = await file.arrayBuffer();
    } catch {
      return makeError('AUDIO_DECODE_FAILED', '無法讀取本機檔案內容，請重新選取。', true);
    }

    // Decode first so unsupported / silent MP4 files are rejected BEFORE consuming OPFS space
    const decodedRes = await this.decodeRawBuffer(rawArrayBuffer);
    if (!decodedRes.ok) {
      return decodedRes;
    }

    const decodedBuffer = decodedRes.value;
    const durationMs = Math.max(100, Math.round(decodedBuffer.duration * 1000));
    const assetId = generateAssetId();

    const saveRes = await this.persistRawFile(projectId, assetId, file);
    if (!saveRes.ok) {
      return saveRes;
    }

    const peaksDensity = this.resolvePeaksDensity(durationMs, isMobile);
    const { peaks, peakAmplitude } = computeWaveformPeaks(decodedBuffer, peaksDensity);

    this.bufferCache.set(assetId, decodedBuffer);
    this.peaksCache.set(assetId, peaks);
    this.peakAmpCache.set(assetId, peakAmplitude);

    return {
      ok: true,
      value: {
        mediaAssetId: assetId,
        fileName: file.name || '匯入音訊',
        durationMs,
        sampleRate: decodedBuffer.sampleRate,
        numberOfChannels: decodedBuffer.numberOfChannels,
        sizeBytes: file.size,
        peaks,
        peakAmplitude,
        extractedFromVideo: isVideoContainerFile(file),
      },
    };
  }

  async loadExistingAsset(
    projectId: string,
    assetId: string,
    isMobile: boolean,
  ): Promise<Result<AudioBuffer, AudioError>> {
    const cached = this.bufferCache.get(assetId);
    if (cached) {
      return { ok: true, value: cached };
    }

    const file = await this.readRawFile(projectId, assetId);
    if (!file) {
      return makeError(
        'AUDIO_DECODE_FAILED',
        '找不到對應的本地音訊素材，該檔案可能已被瀏覽器清理。',
        false,
      );
    }

    let rawArrayBuffer: ArrayBuffer;
    try {
      rawArrayBuffer = await file.arrayBuffer();
    } catch {
      return makeError('AUDIO_DECODE_FAILED', '讀取本機音訊素材失敗。', false);
    }

    const decodedRes = await this.decodeRawBuffer(rawArrayBuffer);
    if (!decodedRes.ok) {
      return decodedRes;
    }

    const decoded = decodedRes.value;
    const durationMs = Math.max(100, Math.round(decoded.duration * 1000));
    const peaksDensity = this.resolvePeaksDensity(durationMs, isMobile);
    const { peaks, peakAmplitude } = computeWaveformPeaks(decoded, peaksDensity);

    this.bufferCache.set(assetId, decoded);
    this.peaksCache.set(assetId, peaks);
    this.peakAmpCache.set(assetId, peakAmplitude);

    return { ok: true, value: decoded };
  }

  getBuffer(assetId: string): AudioBuffer | null {
    return this.bufferCache.get(assetId) ?? null;
  }

  getPeaks(assetId: string): WaveformPeaks | null {
    return this.peaksCache.get(assetId) ?? null;
  }

  getPeakAmplitude(assetId: string): number | null {
    return this.peakAmpCache.get(assetId) ?? null;
  }

  /**
   * Drops cached decoded AudioBuffers & peaks for mediaAssetIds no longer referenced by any clip.
   */
  releaseUnusedAssets(activeAssetIds: Set<string>): void {
    for (const assetId of Array.from(this.bufferCache.keys())) {
      if (!activeAssetIds.has(assetId)) {
        this.bufferCache.delete(assetId);
        this.peaksCache.delete(assetId);
        this.peakAmpCache.delete(assetId);
      }
    }
  }

  getEstimatedMemoryBytes(): number {
    let total = 0;
    for (const buf of this.bufferCache.values()) {
      // Float32Array = 4 bytes per sample per channel
      total += buf.length * buf.numberOfChannels * 4;
    }
    return total;
  }

  revive(): void {
    this.disposed = false;
  }

  dispose(): void {
    this.disposed = true;
    this.bufferCache.clear();
    this.peaksCache.clear();
    this.peakAmpCache.clear();
    this.memoryFallback.clear();
    if (this.decodeCtx && this.decodeCtx.state !== 'closed') {
      void this.decodeCtx.close().catch(() => undefined);
    }
    this.decodeCtx = null;
  }
}
