import {
  buildWatermarkSvgDataUrl,
  computeRelativeLuminance,
  computeWatermarkLayout,
  resolveWatermarkTheme,
} from '../../../constants/watermarkLogo';
import { buildStyleFilterPassParams } from '../../../engine/filterPipeline';
import { drawStyledTextAtOrigin } from '../../../engine/textRenderer';
import { ensureFontsLoaded } from '../../../registries/fonts';
import type { TextLayerState } from '../../../types/editor';
import { isDefaultParams, PersistentAdjustmentGrader } from '../../adjustment';
import { PREVIEW_ASPECT_DIMENSIONS } from '../constants/videoConfig';
import type {
  TextOverlayPayload,
  TimelineOverlayItem,
  VideoProjectPayload,
} from '../types/video.types';
import { mediaStorage, type MediaStorageService } from './mediaStorage';
import {
  clampSpeed,
  clampVolume,
  computeTotalDurationMs,
  getActiveAudioClipsAtTime,
  getActiveClipAtTime,
  getActiveOverlaysAtTime,
  getClipEffectiveDurationMs,
} from './timelineMath';

interface LoadedVideoAsset {
  assetId: string;
  objectUrl: string;
  element: HTMLVideoElement;
  sourceNode: MediaElementAudioSourceNode | null;
  gainNode: GainNode | null;
  ready: boolean;
}

interface LoadedAudioAsset {
  assetId: string;
  objectUrl: string;
  element: HTMLAudioElement;
  sourceNode: MediaElementAudioSourceNode | null;
  gainNode: GainNode | null;
  ready: boolean;
}

export interface SyncProjectResult {
  missingAssetIds: string[];
}

function waitVideoSeeked(video: HTMLVideoElement, targetSec: number, timeoutMs = 2000): Promise<void> {
  if (Number.isNaN(targetSec) || !Number.isFinite(targetSec)) return Promise.resolve();
  const clamped = Math.max(0, Number.isFinite(video.duration) ? Math.min(video.duration, targetSec) : targetSec);

  if (Math.abs(video.currentTime - clamped) < 0.012 && video.readyState >= 2) {
    return Promise.resolve();
  }

  return new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('loadeddata', onSeeked);
      video.removeEventListener('error', onSeeked);
      resolve();
    };
    const onSeeked = () => finish();
    const timer = setTimeout(finish, timeoutMs);

    video.addEventListener('seeked', onSeeked, { once: true });
    video.addEventListener('error', onSeeked, { once: true });
    try {
      video.currentTime = clamped;
    } catch {
      finish();
    }
  });
}

function waitVideoReady(video: HTMLVideoElement, timeoutMs = 6000): Promise<boolean> {
  if (video.readyState >= 2) return Promise.resolve(true);
  return new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.removeEventListener('loadeddata', onReady);
      video.removeEventListener('canplay', onReady);
      video.removeEventListener('error', onErr);
      resolve(ok);
    };
    const onReady = () => finish(true);
    const onErr = () => finish(false);
    const timer = setTimeout(() => finish(video.readyState >= 2), timeoutMs);
    video.addEventListener('loadeddata', onReady, { once: true });
    video.addEventListener('canplay', onReady, { once: true });
    video.addEventListener('error', onErr, { once: true });
  });
}

function waitAudioReady(audio: HTMLAudioElement, timeoutMs = 5000): Promise<boolean> {
  if (audio.readyState >= 1) return Promise.resolve(true);
  return new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      audio.removeEventListener('loadedmetadata', onReady);
      audio.removeEventListener('canplay', onReady);
      audio.removeEventListener('error', onErr);
      resolve(ok);
    };
    const onReady = () => finish(true);
    const onErr = () => finish(false);
    const timer = setTimeout(() => finish(audio.readyState >= 1), timeoutMs);
    audio.addEventListener('loadedmetadata', onReady, { once: true });
    audio.addEventListener('canplay', onReady, { once: true });
    audio.addEventListener('error', onErr, { once: true });
  });
}

function loadImageElementCached(
  url: string,
  cache: Map<string, HTMLImageElement>,
): Promise<HTMLImageElement | null> {
  const cached = cache.get(url);
  if (cached && cached.complete && cached.naturalWidth > 0) {
    return Promise.resolve(cached);
  }
  if (typeof Image === 'undefined') return Promise.resolve(null);

  return new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      cache.set(url, img);
      resolve(img);
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function sampleCornerLuminance(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
): number {
  const safeW = Math.max(1, Math.min(ctx.canvas.width - x, width));
  const safeH = Math.max(1, Math.min(ctx.canvas.height - y, height));
  try {
    const data = ctx.getImageData(x, y, safeW, safeH).data;
    if (data.length === 0) return 0;
    let sum = 0;
    let count = 0;
    for (let i = 0; i < data.length; i += 16) {
      sum += computeRelativeLuminance(data[i], data[i + 1], data[i + 2]);
      count += 1;
    }
    return count > 0 ? sum / count : 0;
  } catch {
    return 0;
  }
}

function buildTextLayerStateForOverlay(
  item: TimelineOverlayItem,
  payload: TextOverlayPayload,
): TextLayerState {
  return {
    id: item.id,
    text: payload.text,
    x: item.x,
    y: item.y,
    scale: item.scale,
    angle: item.rotationDeg,
    fontId: payload.fontId || 'sans',
    fontSize: payload.fontSize,
    color: payload.color,
    styleVariant: payload.styleVariant || 'plain',
    align: 'center',
    letterSpacing: 0,
    lineHeight: 1.25,
    opacity: item.opacity,
    visible: true,
    locked: false,
  };
}

/**
 * Multi-clip synchronized playback engine, Web Audio mixer, and 4-layer WYSIWYG frame compositor:
 *   1. Active VideoClip framed to target aspect ratio (contain + blurred obsidian backdrop)
 *   2. Shared 15-parameter WebGL2 adjustment + style filter pass (zero-cost skip when neutral)
 *   3. Active Text & Cutout Sticker overlays at current timeMs
 *   4. Optional luminance-adaptive bottom-right CA_logo vector watermark
 */
export class VideoPlaybackEngine {
  private readonly storage: MediaStorageService;
  private previewCanvas: HTMLCanvasElement | null = null;
  private baseFrameCanvas: HTMLCanvasElement | null = null;
  private grader: PersistentAdjustmentGrader | null = null;

  private audioCtx: AudioContext | null = null;
  private videoPool = new Map<string, LoadedVideoAsset>();
  private audioPool = new Map<string, LoadedAudioAsset>();
  private stickerCache = new Map<string, HTMLImageElement>();
  private watermarkCache = new Map<string, HTMLImageElement>();

  private currentProjectId = '';
  private currentPayload: VideoProjectPayload | null = null;
  private currentTimeMs = 0;
  private isPlaying = false;
  private rafId: number | null = null;
  private lastTickPerfMs = 0;
  private activePlayingVideoAssetId: string | null = null;
  private preloadedNextAssetId: string | null = null;
  private disposed = false;

  constructor(storage: MediaStorageService = mediaStorage) {
    this.storage = storage;
  }

  mount(previewCanvas: HTMLCanvasElement): void {
    this.previewCanvas = previewCanvas;
    if (typeof document !== 'undefined' && !this.baseFrameCanvas) {
      this.baseFrameCanvas = document.createElement('canvas');
    }
    if (!this.grader) {
      this.grader = new PersistentAdjustmentGrader();
    }
    // Pre-warm both light and dark watermark SVG images
    void loadImageElementCached(buildWatermarkSvgDataUrl('#FFFFFF'), this.watermarkCache);
    void loadImageElementCached(buildWatermarkSvgDataUrl('#111216'), this.watermarkCache);
  }

  private ensureAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.audioCtx) {
      const AudioCtxCtor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtxCtor) return null;
      try {
        this.audioCtx = new AudioCtxCtor();
      } catch {
        return null;
      }
    }
    if (this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume().catch(() => undefined);
    }
    return this.audioCtx;
  }

  private attachMediaGainNode(
    element: HTMLMediaElement,
    volume: number,
    muted: boolean,
  ): { sourceNode: MediaElementAudioSourceNode | null; gainNode: GainNode | null } {
    const ctx = this.ensureAudioContext();
    if (!ctx) {
      element.muted = muted;
      element.volume = Math.min(1, clampVolume(volume));
      return { sourceNode: null, gainNode: null };
    }
    try {
      const sourceNode = ctx.createMediaElementSource(element);
      const gainNode = ctx.createGain();
      gainNode.gain.value = muted ? 0 : clampVolume(volume);
      sourceNode.connect(gainNode);
      gainNode.connect(ctx.destination);
      element.muted = false;
      element.volume = 1;
      return { sourceNode, gainNode };
    } catch {
      element.muted = muted;
      element.volume = Math.min(1, clampVolume(volume));
      return { sourceNode: null, gainNode: null };
    }
  }

  private applyAssetAudioGain(
    asset: { element: HTMLMediaElement; gainNode: GainNode | null },
    volume: number,
    muted: boolean,
  ): void {
    const gain = muted ? 0 : clampVolume(volume);
    if (asset.gainNode && this.audioCtx) {
      asset.gainNode.gain.setTargetAtTime(gain, this.audioCtx.currentTime, 0.015);
      asset.element.muted = false;
    } else {
      asset.element.muted = muted || gain === 0;
      asset.element.volume = Math.min(1, gain);
    }
  }

  async syncProject(
    projectId: string,
    payload: VideoProjectPayload,
  ): Promise<SyncProjectResult> {
    if (this.disposed) return { missingAssetIds: [] };
    this.currentProjectId = projectId;
    this.currentPayload = payload;

    const missingAssetIds: string[] = [];
    const neededVideoIds = new Set(payload.clips.map((c) => c.mediaAssetId));
    const neededAudioIds = new Set(
      payload.audioClips.filter((a) => a.sourceType === 'local').map((a) => a.mediaAssetId),
    );

    // Release unused video elements
    for (const [assetId, entry] of this.videoPool.entries()) {
      if (!neededVideoIds.has(assetId)) {
        entry.element.pause();
        entry.element.removeAttribute('src');
        entry.element.load();
        URL.revokeObjectURL(entry.objectUrl);
        this.videoPool.delete(assetId);
      }
    }

    // Release unused audio elements
    for (const [assetId, entry] of this.audioPool.entries()) {
      if (!neededAudioIds.has(assetId)) {
        entry.element.pause();
        entry.element.removeAttribute('src');
        entry.element.load();
        URL.revokeObjectURL(entry.objectUrl);
        this.audioPool.delete(assetId);
      }
    }

    // Load missing video assets
    for (const assetId of neededVideoIds) {
      if (this.videoPool.has(assetId)) continue;
      const urlRes = await this.storage.getMediaObjectUrl(projectId, assetId);
      if (!urlRes.ok) {
        missingAssetIds.push(assetId);
        continue;
      }
      if (typeof document === 'undefined') continue;

      const video = document.createElement('video');
      video.preload = 'auto';
      video.playsInline = true;
      video.crossOrigin = 'anonymous';
      video.muted = true;
      video.src = urlRes.value;
      video.load();

      const ready = await waitVideoReady(video);
      this.videoPool.set(assetId, {
        assetId,
        objectUrl: urlRes.value,
        element: video,
        sourceNode: null,
        gainNode: null,
        ready,
      });
    }

    // Load missing local BGM assets
    for (const assetId of neededAudioIds) {
      if (this.audioPool.has(assetId)) continue;
      const urlRes = await this.storage.getMediaObjectUrl(projectId, assetId);
      if (!urlRes.ok) {
        missingAssetIds.push(assetId);
        continue;
      }
      if (typeof document === 'undefined') continue;

      const audio = document.createElement('audio');
      audio.preload = 'auto';
      audio.crossOrigin = 'anonymous';
      audio.src = urlRes.value;
      audio.load();

      const ready = await waitAudioReady(audio);
      this.audioPool.set(assetId, {
        assetId,
        objectUrl: urlRes.value,
        element: audio,
        sourceNode: null,
        gainNode: null,
        ready,
      });
    }

    // Preload fonts & stickers referenced by overlays
    const fontIds = payload.overlays
      .filter((o) => o.payload.type === 'text')
      .map((o) => (o.payload.type === 'text' ? o.payload.fontId : 'sans'));
    if (fontIds.length > 0) {
      await ensureFontsLoaded(fontIds);
    }

    const stickerUrls = payload.overlays
      .filter((o) => o.payload.type === 'sticker')
      .map((o) => (o.payload.type === 'sticker' ? o.payload.imageUrl : ''));
    await Promise.all(
      stickerUrls.map((url) => loadImageElementCached(url, this.stickerCache)),
    );

    // Ensure preview canvas reflects the current aspect ratio
    if (this.previewCanvas) {
      const dims = PREVIEW_ASPECT_DIMENSIONS[payload.aspectRatio];
      if (this.previewCanvas.width !== dims.width || this.previewCanvas.height !== dims.height) {
        this.previewCanvas.width = dims.width;
        this.previewCanvas.height = dims.height;
      }
    }

    return { missingAssetIds };
  }

  async seekTo(timeMs: number): Promise<void> {
    if (this.disposed || !this.currentPayload) return;
    const total = computeTotalDurationMs(this.currentPayload.clips);
    this.currentTimeMs = Math.max(0, Math.min(total, Math.round(timeMs)));

    const active = getActiveClipAtTime(this.currentPayload.clips, this.currentTimeMs);
    if (active) {
      const asset = this.videoPool.get(active.clip.mediaAssetId);
      if (asset) {
        await waitVideoSeeked(asset.element, active.sourceTimeMs / 1000);
      }
    }

    if (this.previewCanvas) {
      await this.compositeFrameAt(this.previewCanvas, this.currentTimeMs, this.currentPayload);
    }
  }

  play(onTick: (timeMs: number) => void, onEnded: () => void): void {
    if (this.disposed || !this.currentPayload) return;
    const totalMs = computeTotalDurationMs(this.currentPayload.clips);
    if (totalMs <= 0) {
      onEnded();
      return;
    }

    if (this.currentTimeMs >= totalMs - 20) {
      this.currentTimeMs = 0;
    }

    this.ensureAudioContext();
    this.isPlaying = true;
    this.lastTickPerfMs = performance.now();
    this.preloadedNextAssetId = null;

    const step = (nowPerfMs: number) => {
      if (!this.isPlaying || this.disposed || !this.currentPayload) return;

      const deltaMs = Math.min(100, Math.max(0, nowPerfMs - this.lastTickPerfMs));
      this.lastTickPerfMs = nowPerfMs;

      const payload = this.currentPayload;
      const total = computeTotalDurationMs(payload.clips);
      this.currentTimeMs = Math.min(total, this.currentTimeMs + deltaMs);

      this.syncPlayingMediaAt(this.currentTimeMs, payload);
      if (this.previewCanvas) {
        void this.compositeFrameAt(this.previewCanvas, this.currentTimeMs, payload);
      }
      onTick(Math.round(this.currentTimeMs));

      if (this.currentTimeMs >= total) {
        this.pause();
        onEnded();
        return;
      }

      this.rafId = window.requestAnimationFrame(step);
    };

    this.syncPlayingMediaAt(this.currentTimeMs, this.currentPayload);
    this.rafId = window.requestAnimationFrame(step);
  }

  pause(): void {
    this.isPlaying = false;
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    for (const entry of this.videoPool.values()) {
      if (!entry.element.paused) entry.element.pause();
    }
    for (const entry of this.audioPool.values()) {
      if (!entry.element.paused) entry.element.pause();
    }
    this.activePlayingVideoAssetId = null;
  }

  private syncPlayingMediaAt(timeMs: number, payload: VideoProjectPayload): void {
    const active = getActiveClipAtTime(payload.clips, timeMs);
    const activeAssetId = active?.clip.mediaAssetId ?? null;

    // Pause non-active videos
    for (const [assetId, entry] of this.videoPool.entries()) {
      if (assetId !== activeAssetId && !entry.element.paused) {
        entry.element.pause();
      }
    }

    if (active) {
      const entry = this.videoPool.get(active.clip.mediaAssetId);
      if (entry) {
        if (!entry.sourceNode && !entry.gainNode) {
          const attached = this.attachMediaGainNode(
            entry.element,
            active.clip.volume,
            active.clip.muted,
          );
          entry.sourceNode = attached.sourceNode;
          entry.gainNode = attached.gainNode;
        } else {
          this.applyAssetAudioGain(entry, active.clip.volume, active.clip.muted);
        }

        const targetSpeed = clampSpeed(active.clip.speed);
        if (Math.abs(entry.element.playbackRate - targetSpeed) > 0.01) {
          entry.element.playbackRate = targetSpeed;
        }

        const desiredSec = active.sourceTimeMs / 1000;
        const driftSec = Math.abs(entry.element.currentTime - desiredSec);
        if (this.activePlayingVideoAssetId !== activeAssetId || driftSec > 0.25) {
          try {
            entry.element.currentTime = desiredSec;
          } catch {
            // ignore seek error before decode
          }
        }
        if (entry.element.paused) {
          void entry.element.play().catch(() => undefined);
        }
        this.activePlayingVideoAssetId = activeAssetId;
      }

      // Preload next clip within 1.5s of boundary to avoid black flash
      const nextClip = payload.clips[active.clipIndex + 1];
      if (nextClip && nextClip.mediaAssetId !== active.clip.mediaAssetId) {
        const clipEndMs = active.clip.timelineStartMs + getClipEffectiveDurationMs(active.clip);
        if (clipEndMs - timeMs <= 1500 && this.preloadedNextAssetId !== nextClip.mediaAssetId) {
          const nextEntry = this.videoPool.get(nextClip.mediaAssetId);
          if (nextEntry && nextEntry.element.paused) {
            try {
              nextEntry.element.currentTime = nextClip.trimStartMs / 1000;
            } catch {
              // best-effort preload
            }
            this.preloadedNextAssetId = nextClip.mediaAssetId;
          }
        }
      }
    }

    // Sync BGM audio tracks
    const activeBgm = getActiveAudioClipsAtTime(payload.audioClips, timeMs);
    const activeBgmMap = new Map(activeBgm.map((item) => [item.clip.mediaAssetId, item]));

    for (const [assetId, entry] of this.audioPool.entries()) {
      const match = activeBgmMap.get(assetId);
      if (!match) {
        if (!entry.element.paused) entry.element.pause();
        continue;
      }
      if (!entry.sourceNode && !entry.gainNode) {
        const attached = this.attachMediaGainNode(
          entry.element,
          match.clip.volume,
          match.clip.muted,
        );
        entry.sourceNode = attached.sourceNode;
        entry.gainNode = attached.gainNode;
      } else {
        this.applyAssetAudioGain(entry, match.clip.volume, match.clip.muted);
      }

      const desiredSec = match.sourceTimeMs / 1000;
      if (Math.abs(entry.element.currentTime - desiredSec) > 0.25) {
        try {
          entry.element.currentTime = desiredSec;
        } catch {
          // ignore
        }
      }
      if (entry.element.paused) {
        void entry.element.play().catch(() => undefined);
      }
    }
  }

  /**
   * Draws Stage 1 (video frame fitted to target aspect ratio with subtle obsidian blurred backdrop)
   * onto `destCanvas`. Reused by both live compositing and AdjustmentOverlay base snapshot.
   */
  private drawBaseVideoLayer(
    destCanvas: HTMLCanvasElement,
    width: number,
    height: number,
    timeMs: number,
    payload: VideoProjectPayload,
  ): boolean {
    if (destCanvas.width !== width || destCanvas.height !== height) {
      destCanvas.width = width;
      destCanvas.height = height;
    }
    const ctx = destCanvas.getContext('2d');
    if (!ctx) return false;

    ctx.fillStyle = '#0B0C10';
    ctx.fillRect(0, 0, width, height);

    const active = getActiveClipAtTime(payload.clips, timeMs);
    if (!active) return false;

    const entry = this.videoPool.get(active.clip.mediaAssetId);
    if (!entry || entry.element.readyState < 2) return false;

    const video = entry.element;
    const vw = video.videoWidth || active.clip.sourceWidth || width;
    const vh = video.videoHeight || active.clip.sourceHeight || height;
    if (vw <= 0 || vh <= 0) return false;

    const containScale = Math.min(width / vw, height / vh);
    const drawW = vw * containScale;
    const drawH = vh * containScale;
    const dx = (width - drawW) / 2;
    const dy = (height - drawH) / 2;

    // Subtle darkroom blurred backdrop only when video doesn't fill the frame
    if (Math.abs(drawW - width) > 4 || Math.abs(drawH - height) > 4) {
      const coverScale = Math.max(width / vw, height / vh);
      const bgW = vw * coverScale;
      const bgH = vh * coverScale;
      const bgX = (width - bgW) / 2;
      const bgY = (height - bgH) / 2;

      ctx.save();
      ctx.filter = 'blur(26px) brightness(0.36) saturate(0.82)';
      ctx.drawImage(video, bgX, bgY, bgW, bgH);
      ctx.restore();
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(video, dx, dy, drawW, drawH);
    return true;
  }

  /**
   * Captures an ungraded snapshot of the current video frame for the shared 15-param AdjustmentOverlay.
   */
  captureCurrentBaseFrameCanvas(): HTMLCanvasElement | null {
    if (this.disposed || !this.currentPayload || typeof document === 'undefined') return null;
    const dims = PREVIEW_ASPECT_DIMENSIONS[this.currentPayload.aspectRatio];
    const snapshot = document.createElement('canvas');
    const drew = this.drawBaseVideoLayer(
      snapshot,
      dims.width,
      dims.height,
      this.currentTimeMs,
      this.currentPayload,
    );
    return drew ? snapshot : null;
  }

  /**
   * Deterministic offscreen seek + 4-layer composite used by VideoExportEngine.
   */
  async seekAndCompositeOffscreen(
    targetCanvas: HTMLCanvasElement,
    timeMs: number,
    payload: VideoProjectPayload,
  ): Promise<void> {
    if (this.disposed) return;
    const active = getActiveClipAtTime(payload.clips, timeMs);
    if (active) {
      const entry = this.videoPool.get(active.clip.mediaAssetId);
      if (entry) {
        if (!entry.element.paused) entry.element.pause();
        await waitVideoSeeked(entry.element, active.sourceTimeMs / 1000, 3000);
      }
    }
    await this.compositeFrameAt(targetCanvas, timeMs, payload);
  }

  /**
   * Shared 4-Layer WYSIWYG Compositor (Preview & Export):
   *   1. Video frame framed to aspect ratio
   *   2. Shared 15-param WebGL2 adjustment & style filter pass
   *   3. Active Text & Cutout Sticker overlays
   *   4. Optional luminance-adaptive bottom-right CA_logo vector watermark
   */
  async compositeFrameAt(
    targetCanvas: HTMLCanvasElement,
    timeMs: number,
    payload: VideoProjectPayload,
  ): Promise<void> {
    if (this.disposed) return;
    const width = targetCanvas.width;
    const height = targetCanvas.height;
    if (width <= 0 || height <= 0) return;

    const ctx = targetCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    if (!this.baseFrameCanvas && typeof document !== 'undefined') {
      this.baseFrameCanvas = document.createElement('canvas');
    }
    const baseCanvas = this.baseFrameCanvas;
    if (!baseCanvas) return;

    // Stage 1: Frame current video clip onto baseCanvas
    const hasVideoFrame = this.drawBaseVideoLayer(baseCanvas, width, height, timeMs, payload);

    // Stage 2: Shared WebGL2 15-Param Adjustment + Style Filter (skipped when all neutral)
    const stylePass = payload.styleFilterId
      ? buildStyleFilterPassParams(payload.styleFilterId, payload.styleFilterIntensity)
      : null;
    const needsGrading =
      hasVideoFrame && (!isDefaultParams(payload.adjustments) || stylePass !== null);

    if (needsGrading) {
      if (!this.grader) {
        this.grader = new PersistentAdjustmentGrader();
      }
      const gradedRes = this.grader.gradeFrame(
        baseCanvas,
        width,
        height,
        payload.adjustments,
        stylePass,
      );
      if (gradedRes.ok) {
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(gradedRes.value, 0, 0, width, height);
      } else {
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(baseCanvas, 0, 0, width, height);
      }
    } else {
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(baseCanvas, 0, 0, width, height);
    }

    // Stage 3: Active Text & Sticker Overlays (ungraded, crisp vector/PNG)
    const activeOverlays = getActiveOverlaysAtTime(payload.overlays, timeMs);
    const shortEdge = Math.min(width, height);
    const unitScale = shortEdge / 1080;

    for (const item of activeOverlays) {
      ctx.save();
      ctx.translate(item.x * width, item.y * height);
      ctx.rotate((item.rotationDeg * Math.PI) / 180);
      ctx.scale(item.scale, item.scale);
      ctx.globalAlpha = Math.max(0, Math.min(1, item.opacity));

      if (item.payload.type === 'text') {
        const textLayer = buildTextLayerStateForOverlay(item, item.payload);
        drawStyledTextAtOrigin(ctx, textLayer, unitScale);
      } else {
        const img =
          this.stickerCache.get(item.payload.imageUrl) ??
          (await loadImageElementCached(item.payload.imageUrl, this.stickerCache));
        if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
          const maxStickerDim = shortEdge * 0.34;
          const aspect = img.naturalWidth / img.naturalHeight;
          const drawW = aspect >= 1 ? maxStickerDim : maxStickerDim * aspect;
          const drawH = aspect >= 1 ? maxStickerDim / aspect : maxStickerDim;
          ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
        }
      }

      ctx.restore();
    }

    // Stage 4: Optional Luminance-Adaptive Bottom-Right CA_logo Watermark
    if (payload.watermarkEnabled) {
      const wmRect = computeWatermarkLayout(width, height);
      const avgLum = sampleCornerLuminance(ctx, wmRect.x, wmRect.y, wmRect.width, wmRect.height);
      const wmTheme = resolveWatermarkTheme(avgLum);
      const wmUrl = buildWatermarkSvgDataUrl(wmTheme.fill);
      const wmImg =
        this.watermarkCache.get(wmUrl) ??
        (await loadImageElementCached(wmUrl, this.watermarkCache));

      if (wmImg) {
        ctx.save();
        ctx.globalAlpha = wmTheme.opacity;
        ctx.shadowColor = wmTheme.shadowColor;
        ctx.shadowBlur = Math.max(2, Math.round(wmRect.height * 0.14));
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = Math.max(1, Math.round(wmRect.height * 0.04));
        ctx.drawImage(wmImg, wmRect.x, wmRect.y, wmRect.width, wmRect.height);
        ctx.restore();
      }
    }
  }

  capturePreviewThumbnail(): string | null {
    if (!this.previewCanvas || this.previewCanvas.width <= 0 || this.previewCanvas.height <= 0) {
      return null;
    }
    if (typeof document === 'undefined') return null;

    const maxEdge = 320;
    const scale = Math.min(1, maxEdge / Math.max(this.previewCanvas.width, this.previewCanvas.height));
    const w = Math.max(1, Math.round(this.previewCanvas.width * scale));
    const h = Math.max(1, Math.round(this.previewCanvas.height * scale));
    const thumb = document.createElement('canvas');
    thumb.width = w;
    thumb.height = h;
    const ctx = thumb.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(this.previewCanvas, 0, 0, w, h);
    try {
      return thumb.toDataURL('image/jpeg', 0.72);
    } catch {
      return null;
    }
  }

  getCurrentProjectId(): string {
    return this.currentProjectId;
  }

  dispose(): void {
    this.pause();
    this.disposed = true;

    for (const entry of this.videoPool.values()) {
      entry.element.pause();
      entry.element.removeAttribute('src');
      entry.element.load();
      URL.revokeObjectURL(entry.objectUrl);
    }
    this.videoPool.clear();

    for (const entry of this.audioPool.values()) {
      entry.element.pause();
      entry.element.removeAttribute('src');
      entry.element.load();
      URL.revokeObjectURL(entry.objectUrl);
    }
    this.audioPool.clear();

    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => undefined);
      this.audioCtx = null;
    }

    if (this.grader) {
      this.grader.dispose();
      this.grader = null;
    }

    this.stickerCache.clear();
    this.watermarkCache.clear();
    this.baseFrameCanvas = null;
    this.previewCanvas = null;
    this.currentPayload = null;
  }
}
