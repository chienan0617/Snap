import {
  buildWatermarkSvgDataUrl,
  computeRelativeLuminance,
  computeWatermarkLayout,
  resolveWatermarkTheme,
} from '../../../constants/watermarkLogo';
import { buildStyleFilterPassParams } from '../../../engine/filterPipeline';
import { drawStickerAtOrigin } from '../../../engine/stickerRenderer';
import { drawStyledTextAtOrigin } from '../../../engine/textRenderer';
import { ensureFontsLoaded } from '../../../registries/fonts';
import type { StickerLayerState, TextLayerState } from '../../../types/editor';
import { isDefaultParams, PersistentAdjustmentGrader } from '../../adjustment';
import { PREVIEW_ASPECT_DIMENSIONS } from '../constants/videoConfig';
import type {
  PipOverlayClip,
  TextOverlayPayload,
  TimelineOverlayItem,
  VideoClip,
  VideoProjectPayload,
  WidgetStickerOverlayPayload,
} from '../types/video.types';
import { mediaStorage, type MediaStorageService } from './mediaStorage';
import { hasActiveSpeedCurve } from './speedCurveMath';
import { drawSubtitleOnCanvas, getActiveSubtitlesAtTime } from './subtitleEngine';
import {
  clampSpeed,
  clampVolume,
  computeAudioFadeGain,
  computeOverlayAnimationState,
  computeTotalDurationMs,
  getActiveAudioClipsAtTime,
  getActiveClipAtTime,
  getActiveEffectsAtTime,
  getActiveOverlaysAtTime,
  getActivePipClipsAtTime,
  getActiveTransitionAtTime,
  getClipEffectiveDurationMs,
  sanitizeClipTransform,
} from './timelineMath';
import { applyVideoEffectToCanvas } from './videoEffectsRenderer';

interface LoadedVideoAsset {
  assetId: string;
  objectUrl: string;
  element: HTMLVideoElement;
  sourceNode: MediaElementAudioSourceNode | null;
  gainNode: GainNode | null;
  audioAttachAttempted: boolean;
  playPending: boolean;
  ready: boolean;
}

interface LoadedAudioAsset {
  assetId: string;
  objectUrl: string;
  element: HTMLAudioElement;
  sourceNode: MediaElementAudioSourceNode | null;
  gainNode: GainNode | null;
  audioAttachAttempted: boolean;
  playPending: boolean;
  ready: boolean;
}

export interface SyncProjectResult {
  missingAssetIds: string[];
}

export interface PlayOptions {
  startTimeMs?: number;
  payload?: VideoProjectPayload;
}

function waitVideoSeeked(video: HTMLVideoElement, targetSec: number, timeoutMs = 2000): Promise<void> {
  if (Number.isNaN(targetSec) || !Number.isFinite(targetSec)) return Promise.resolve();
  const clamped = Math.max(
    0,
    Number.isFinite(video.duration) && video.duration > 0
      ? Math.min(Math.max(0, video.duration - 0.005), targetSec)
      : targetSec,
  );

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
    video.addEventListener('loadeddata', onSeeked, { once: true });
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
      video.removeEventListener('loadedmetadata', onMeta);
      video.removeEventListener('loadeddata', onReady);
      video.removeEventListener('canplay', onReady);
      video.removeEventListener('error', onErr);
      resolve(ok);
    };
    const onReady = () => finish(true);
    const onErr = () => finish(false);
    const onMeta = () => {
      if (video.readyState >= 2) {
        finish(true);
        return;
      }
      // Nudge currentTime to encourage browsers that defer frame-0 decoding until seek
      try {
        if (video.currentTime === 0) {
          video.currentTime = 0.001;
        }
      } catch {
        // Ignore seek errors before decode pipeline is initialized
      }
    };
    const timer = setTimeout(() => finish(video.readyState >= 1), timeoutMs);
    video.addEventListener('loadedmetadata', onMeta, { once: true });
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
    if (!url.startsWith('blob:') && !url.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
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
  visibleTextOverride?: string,
): TextLayerState {
  return {
    id: item.id,
    text: visibleTextOverride ?? payload.text,
    x: item.x,
    y: item.y,
    scale: item.scale,
    angle: item.rotationDeg,
    fontId: payload.fontId || 'sans',
    fontSize: payload.fontSize,
    color: payload.color,
    styleVariant: payload.styleVariant || 'plain',
    align: payload.align ?? 'center',
    letterSpacing: payload.letterSpacing ?? 0,
    lineHeight: payload.lineHeight ?? 1.25,
    opacity: item.opacity,
    visible: true,
    locked: false,
  };
}

function buildStickerLayerStateForOverlay(
  item: TimelineOverlayItem,
  payload: WidgetStickerOverlayPayload,
): StickerLayerState {
  return {
    id: item.id,
    kind: payload.kind,
    x: item.x,
    y: item.y,
    scale: item.scale,
    angle: item.rotationDeg,
    theme: payload.theme,
    title: payload.title,
    subtitle: payload.subtitle,
    optionB: payload.optionB,
    progress: payload.progress,
    accentColor: payload.accentColor,
    coverImageSrc: payload.coverImageSrc,
    visible: true,
    locked: false,
  };
}

function clipPipMaskPath(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  shape: PipOverlayClip['maskShape'],
): void {
  const halfW = w / 2;
  const halfH = h / 2;
  ctx.beginPath();

  if (shape === 'circle') {
    const r = Math.min(halfW, halfH);
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.closePath();
    return;
  }

  if (shape === 'split-left') {
    ctx.rect(-halfW, -halfH, halfW, h);
    ctx.closePath();
    return;
  }

  if (shape === 'split-right') {
    ctx.rect(0, -halfH, halfW, h);
    ctx.closePath();
    return;
  }

  const r =
    shape === 'pill'
      ? Math.min(halfW, halfH)
      : shape === 'rounded'
        ? Math.min(halfW, halfH) * 0.16
        : 0;

  if (r <= 0.5) {
    ctx.rect(-halfW, -halfH, w, h);
    ctx.closePath();
    return;
  }

  ctx.moveTo(-halfW + r, -halfH);
  ctx.arcTo(halfW, -halfH, halfW, halfH, r);
  ctx.arcTo(halfW, halfH, -halfW, halfH, r);
  ctx.arcTo(-halfW, halfH, -halfW, -halfH, r);
  ctx.arcTo(-halfW, -halfH, halfW, -halfH, r);
  ctx.closePath();
}

/**
 * Multi-clip synchronized playback engine, Web Audio mixer, speed-curve velocity ramp driver,
 * and 4-layer WYSIWYG frame compositor:
 *   1. Active VideoClip framed to target aspect ratio (contain + blurred obsidian backdrop)
 *   2. Shared 15-parameter WebGL2 adjustment + style filter pass (zero-cost skip when neutral)
 *   3. Active Text & Cutout Sticker overlays at current timeMs
 *   4. Optional luminance-adaptive bottom-right CA_logo vector watermark
 */
export class VideoPlaybackEngine {
  private readonly storage: MediaStorageService;
  private previewCanvas: HTMLCanvasElement | null = null;
  private baseFrameCanvas: HTMLCanvasElement | null = null;
  private transitionCanvasA: HTMLCanvasElement | null = null;
  private transitionCanvasB: HTMLCanvasElement | null = null;
  private effectScratchCanvas: HTMLCanvasElement | null = null;
  private mediaHostEl: HTMLDivElement | null = null;
  private grader: PersistentAdjustmentGrader | null = null;

  private audioCtx: AudioContext | null = null;
  private videoPool = new Map<string, LoadedVideoAsset>();
  private audioPool = new Map<string, LoadedAudioAsset>();
  private pipImagePool = new Map<string, { objectUrl: string; img: HTMLImageElement }>();
  private pendingVideoLoads = new Map<string, Promise<boolean>>();
  private pendingAudioLoads = new Map<string, Promise<boolean>>();
  private stickerCache = new Map<string, HTMLImageElement>();
  private watermarkCache = new Map<string, HTMLImageElement>();

  private currentProjectId = '';
  private currentPayload: VideoProjectPayload | null = null;
  private currentTimeMs = 0;
  private isPlaying = false;
  private comparingOriginal = false;
  private rafId: number | null = null;
  private lastTickPerfMs = 0;
  private activePlayingClipId: string | null = null;
  private preloadedNextAssetId: string | null = null;
  private compositingInFlight = false;
  private lifecycleEpoch = 0;
  private disposed = false;

  constructor(storage: MediaStorageService = mediaStorage) {
    this.storage = storage;
  }

  isDisposed(): boolean {
    return this.disposed;
  }

  /**
   * Marks the engine active for a new mount cycle (safe across React StrictMode remounts).
   */
  activate(): void {
    this.disposed = false;
  }

  private ensureMediaHost(): HTMLDivElement | null {
    if (this.disposed || typeof document === 'undefined' || !document.body) return null;
    if (!this.mediaHostEl) {
      const host = document.createElement('div');
      host.setAttribute('aria-hidden', 'true');
      host.dataset.caVideoMediaHost = 'true';
      // Keep media elements mounted in the active viewport at 1px/near-zero opacity
      // so Chromium/WebKit hardware video decoders never pause/throttle offscreen videos.
      host.style.position = 'fixed';
      host.style.top = '0';
      host.style.left = '0';
      host.style.width = '1px';
      host.style.height = '1px';
      host.style.opacity = '0.001';
      host.style.pointerEvents = 'none';
      host.style.overflow = 'hidden';
      host.style.zIndex = '-1';
      document.body.appendChild(host);
      this.mediaHostEl = host;
    }
    return this.mediaHostEl;
  }

  mount(previewCanvas: HTMLCanvasElement): void {
    this.disposed = false;
    this.previewCanvas = previewCanvas;
    if (typeof document !== 'undefined' && !this.baseFrameCanvas) {
      this.baseFrameCanvas = document.createElement('canvas');
    }
    if (!this.grader) {
      this.grader = new PersistentAdjustmentGrader();
    }
    this.ensureMediaHost();
    // Pre-warm both light and dark watermark SVG images
    void loadImageElementCached(buildWatermarkSvgDataUrl('#FFFFFF'), this.watermarkCache);
    void loadImageElementCached(buildWatermarkSvgDataUrl('#111216'), this.watermarkCache);
  }

  /**
   * Synchronously updates the latest payload snapshot before async asset hydration completes.
   */
  setPayload(projectId: string, payload: VideoProjectPayload): void {
    if (this.disposed) return;
    this.currentProjectId = projectId;
    this.currentPayload = payload;
  }

  setComparingOriginal(comparing: boolean): void {
    if (this.disposed) return;
    this.comparingOriginal = comparing;
    if (!this.isPlaying && this.previewCanvas && this.currentPayload) {
      void this.compositeFrameAt(this.previewCanvas, this.currentTimeMs, this.currentPayload, false);
    }
  }

  /**
   * Must be invoked directly inside a user gesture (click / Space keydown) so Web Audio
   * and unmuted HTMLMediaElement playback are never blocked by browser autoplay policies.
   */
  unlockPlaybackFromGesture(): void {
    if (this.disposed) return;
    this.ensureAudioContext();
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
      const targetGain = muted ? 0 : clampVolume(volume);
      gainNode.gain.value = targetGain;
      sourceNode.connect(gainNode);
      gainNode.connect(ctx.destination);
      element.muted = muted || targetGain === 0 || ctx.state !== 'running';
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
      if (muted || gain === 0) {
        asset.element.muted = true;
      } else if (this.audioCtx.state === 'running') {
        asset.element.muted = false;
      }
    } else {
      asset.element.muted = muted || gain === 0;
      asset.element.volume = Math.min(1, gain);
    }
  }

  private releaseVideoEntry(entry: LoadedVideoAsset): void {
    entry.element.pause();
    entry.element.removeAttribute('src');
    entry.element.load();
    entry.element.remove();
    URL.revokeObjectURL(entry.objectUrl);
  }

  private releaseAudioEntry(entry: LoadedAudioAsset): void {
    entry.element.pause();
    entry.element.removeAttribute('src');
    entry.element.load();
    entry.element.remove();
    URL.revokeObjectURL(entry.objectUrl);
  }

  private ensureVideoAssetLoaded(projectId: string, assetId: string): Promise<boolean> {
    if (this.videoPool.has(assetId)) return Promise.resolve(true);
    const inflight = this.pendingVideoLoads.get(assetId);
    if (inflight) return inflight;

    const epoch = this.lifecycleEpoch;
    const loadPromise = (async (): Promise<boolean> => {
      const urlRes = await this.storage.getMediaObjectUrl(projectId, assetId);
      if (this.disposed || this.lifecycleEpoch !== epoch) {
        if (urlRes.ok) URL.revokeObjectURL(urlRes.value);
        return false;
      }
      if (!urlRes.ok) {
        return false;
      }
      if (typeof document === 'undefined') {
        URL.revokeObjectURL(urlRes.value);
        return false;
      }

      const video = document.createElement('video');
      video.preload = 'auto';
      video.playsInline = true;
      video.setAttribute('playsinline', '');
      video.setAttribute('webkit-playsinline', '');
      if (!urlRes.value.startsWith('blob:')) {
        video.crossOrigin = 'anonymous';
      }
      video.muted = true;
      video.style.width = '1px';
      video.style.height = '1px';

      const host = this.ensureMediaHost();
      if (host) {
        host.appendChild(video);
      }

      video.src = urlRes.value;
      video.load();

      const ready = await waitVideoReady(video);
      if (this.disposed || this.lifecycleEpoch !== epoch) {
        video.pause();
        video.removeAttribute('src');
        video.load();
        video.remove();
        URL.revokeObjectURL(urlRes.value);
        return false;
      }

      this.videoPool.set(assetId, {
        assetId,
        objectUrl: urlRes.value,
        element: video,
        sourceNode: null,
        gainNode: null,
        audioAttachAttempted: false,
        playPending: false,
        ready,
      });
      return true;
    })().finally(() => {
      this.pendingVideoLoads.delete(assetId);
    });

    this.pendingVideoLoads.set(assetId, loadPromise);
    return loadPromise;
  }

  private ensureAudioAssetLoaded(projectId: string, assetId: string): Promise<boolean> {
    if (this.audioPool.has(assetId)) return Promise.resolve(true);
    const inflight = this.pendingAudioLoads.get(assetId);
    if (inflight) return inflight;

    const epoch = this.lifecycleEpoch;
    const loadPromise = (async (): Promise<boolean> => {
      const urlRes = await this.storage.getMediaObjectUrl(projectId, assetId);
      if (this.disposed || this.lifecycleEpoch !== epoch) {
        if (urlRes.ok) URL.revokeObjectURL(urlRes.value);
        return false;
      }
      if (!urlRes.ok) {
        return false;
      }
      if (typeof document === 'undefined') {
        URL.revokeObjectURL(urlRes.value);
        return false;
      }

      const audio = document.createElement('audio');
      audio.preload = 'auto';
      if (!urlRes.value.startsWith('blob:')) {
        audio.crossOrigin = 'anonymous';
      }
      const host = this.ensureMediaHost();
      if (host) {
        host.appendChild(audio);
      }

      audio.src = urlRes.value;
      audio.load();

      const ready = await waitAudioReady(audio);
      if (this.disposed || this.lifecycleEpoch !== epoch) {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
        audio.remove();
        URL.revokeObjectURL(urlRes.value);
        return false;
      }

      this.audioPool.set(assetId, {
        assetId,
        objectUrl: urlRes.value,
        element: audio,
        sourceNode: null,
        gainNode: null,
        audioAttachAttempted: false,
        playPending: false,
        ready,
      });
      return true;
    })().finally(() => {
      this.pendingAudioLoads.delete(assetId);
    });

    this.pendingAudioLoads.set(assetId, loadPromise);
    return loadPromise;
  }

  async syncProject(
    projectId: string,
    payload: VideoProjectPayload,
  ): Promise<SyncProjectResult> {
    if (this.disposed) return { missingAssetIds: [] };
    const epoch = this.lifecycleEpoch;
    this.currentProjectId = projectId;
    this.currentPayload = payload;

    const missingAssetIds: string[] = [];
    const neededVideoIds = new Set<string>([
      ...payload.clips.map((c) => c.mediaAssetId),
      ...payload.pipTracks
        .filter((p) => p.mediaKind === 'video')
        .map((p) => p.mediaAssetId),
    ]);
    const neededPipImageIds = new Set<string>(
      payload.pipTracks
        .filter((p) => p.mediaKind === 'image')
        .map((p) => p.mediaAssetId),
    );
    const neededAudioIds = new Set(
      payload.audioClips.filter((a) => a.sourceType === 'local').map((a) => a.mediaAssetId),
    );

    // Release unused video elements
    for (const [assetId, entry] of this.videoPool.entries()) {
      if (!neededVideoIds.has(assetId)) {
        this.releaseVideoEntry(entry);
        this.videoPool.delete(assetId);
      }
    }

    // Release unused PiP images
    for (const [assetId, entry] of this.pipImagePool.entries()) {
      if (!neededPipImageIds.has(assetId)) {
        URL.revokeObjectURL(entry.objectUrl);
        this.pipImagePool.delete(assetId);
      }
    }

    // Release unused audio elements
    for (const [assetId, entry] of this.audioPool.entries()) {
      if (!neededAudioIds.has(assetId)) {
        this.releaseAudioEntry(entry);
        this.audioPool.delete(assetId);
      }
    }

    // Load missing video assets (main clips + video PiPs, deduplicated against concurrent syncs)
    for (const assetId of neededVideoIds) {
      const ok = await this.ensureVideoAssetLoaded(projectId, assetId);
      if (this.disposed || this.lifecycleEpoch !== epoch) return { missingAssetIds: [] };
      if (!ok && !this.videoPool.has(assetId)) {
        missingAssetIds.push(assetId);
      }
    }

    // Load missing PiP image assets
    for (const assetId of neededPipImageIds) {
      if (this.pipImagePool.has(assetId)) continue;
      const urlRes = await this.storage.getMediaObjectUrl(projectId, assetId);
      if (this.disposed || this.lifecycleEpoch !== epoch) {
        if (urlRes.ok) URL.revokeObjectURL(urlRes.value);
        return { missingAssetIds: [] };
      }
      if (!urlRes.ok) {
        missingAssetIds.push(assetId);
        continue;
      }
      const img = await loadImageElementCached(urlRes.value, new Map());
      if (this.disposed || this.lifecycleEpoch !== epoch) {
        URL.revokeObjectURL(urlRes.value);
        return { missingAssetIds: [] };
      }
      if (img) {
        this.pipImagePool.set(assetId, { objectUrl: urlRes.value, img });
      } else {
        URL.revokeObjectURL(urlRes.value);
        missingAssetIds.push(assetId);
      }
    }

    // Load missing local BGM assets
    for (const assetId of neededAudioIds) {
      const ok = await this.ensureAudioAssetLoaded(projectId, assetId);
      if (this.disposed || this.lifecycleEpoch !== epoch) return { missingAssetIds: [] };
      if (!ok && !this.audioPool.has(assetId)) {
        missingAssetIds.push(assetId);
      }
    }

    // Preload fonts & stickers referenced by overlays and subtitles
    const fontIds = [
      ...payload.overlays
        .filter((o) => o.payload.type === 'text')
        .map((o) => (o.payload.type === 'text' ? o.payload.fontId : 'sans')),
      ...(payload.subtitles.length > 0 ? [payload.subtitleStyle.fontId] : []),
    ];
    if (fontIds.length > 0) {
      await ensureFontsLoaded(fontIds);
      if (this.disposed || this.lifecycleEpoch !== epoch) return { missingAssetIds: [] };
    }

    const imageUrlsToCache: string[] = [];
    for (const o of payload.overlays) {
      if (o.payload.type === 'sticker' && o.payload.imageUrl) {
        imageUrlsToCache.push(o.payload.imageUrl);
      } else if (o.payload.type === 'widget-sticker' && o.payload.coverImageSrc) {
        imageUrlsToCache.push(o.payload.coverImageSrc);
      }
    }
    await Promise.all(
      imageUrlsToCache.map((url) => loadImageElementCached(url, this.stickerCache)),
    );
    if (this.disposed || this.lifecycleEpoch !== epoch) return { missingAssetIds: [] };

    // Ensure preview canvas reflects the current aspect ratio
    if (this.previewCanvas) {
      const dims = PREVIEW_ASPECT_DIMENSIONS[payload.aspectRatio];
      if (this.previewCanvas.width !== dims.width || this.previewCanvas.height !== dims.height) {
        this.previewCanvas.width = dims.width;
        this.previewCanvas.height = dims.height;
      }
    }

    // If playback is already active when assets finish loading, sync media immediately
    if (this.isPlaying && this.currentPayload) {
      this.syncPlayingMediaAt(this.currentTimeMs, this.currentPayload);
    }

    return { missingAssetIds };
  }

  async seekTo(timeMs: number): Promise<void> {
    if (this.disposed || !this.currentPayload) return;
    const total = computeTotalDurationMs(this.currentPayload.clips);
    this.currentTimeMs = Math.max(0, Math.min(total, Math.round(timeMs)));

    const active = getActiveClipAtTime(this.currentPayload.clips, this.currentTimeMs);
    const transition = getActiveTransitionAtTime(this.currentPayload.clips, this.currentTimeMs);
    const seekTasks: Promise<void>[] = [];
    const mainSeekAssetIds = new Set<string>();

    if (transition) {
      const outEntry = this.videoPool.get(transition.outgoingClip.mediaAssetId);
      const inEntry = this.videoPool.get(transition.incomingClip.mediaAssetId);
      if (outEntry) {
        mainSeekAssetIds.add(transition.outgoingClip.mediaAssetId);
        seekTasks.push(waitVideoSeeked(outEntry.element, transition.outgoingSourceMs / 1000));
      }
      if (inEntry && inEntry !== outEntry) {
        mainSeekAssetIds.add(transition.incomingClip.mediaAssetId);
        seekTasks.push(waitVideoSeeked(inEntry.element, transition.incomingSourceMs / 1000));
      }
    } else if (active) {
      const asset = this.videoPool.get(active.clip.mediaAssetId);
      if (asset) {
        mainSeekAssetIds.add(active.clip.mediaAssetId);
        seekTasks.push(waitVideoSeeked(asset.element, active.sourceTimeMs / 1000));
      }
    }

    // Also seek active video PiP overlays
    const activePips = getActivePipClipsAtTime(this.currentPayload.pipTracks, this.currentTimeMs);
    for (const pip of activePips) {
      if (pip.clip.mediaKind !== 'video' || mainSeekAssetIds.has(pip.clip.mediaAssetId)) continue;
      const pipEntry = this.videoPool.get(pip.clip.mediaAssetId);
      if (pipEntry) {
        seekTasks.push(waitVideoSeeked(pipEntry.element, pip.sourceTimeMs / 1000));
      }
    }

    if (seekTasks.length > 0) {
      await Promise.all(seekTasks);
      if (this.disposed || !this.currentPayload) return;
    }

    if (this.previewCanvas && this.currentPayload) {
      await this.compositeFrameAt(this.previewCanvas, this.currentTimeMs, this.currentPayload);
    }
  }

  play(
    onTick: (timeMs: number) => void,
    onEnded: () => void,
    options?: PlayOptions,
  ): void {
    if (this.disposed) return;
    if (options?.payload) {
      this.currentPayload = options.payload;
    }
    if (!this.currentPayload) {
      onEnded();
      return;
    }

    const totalMs = computeTotalDurationMs(this.currentPayload.clips);
    if (totalMs <= 0) {
      onEnded();
      return;
    }

    if (options?.startTimeMs !== undefined && Number.isFinite(options.startTimeMs)) {
      this.currentTimeMs = Math.max(0, Math.min(totalMs, Math.round(options.startTimeMs)));
    }

    if (this.currentTimeMs >= totalMs - 20) {
      this.currentTimeMs = 0;
    }

    // Cancel any stale loop before starting a fresh one
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    this.ensureAudioContext();
    this.isPlaying = true;
    this.lastTickPerfMs = performance.now();
    this.activePlayingClipId = null;
    this.preloadedNextAssetId = null;

    const step = (nowPerfMs: number) => {
      if (!this.isPlaying || this.disposed || !this.currentPayload) return;

      const deltaMs = Math.min(100, Math.max(0, nowPerfMs - this.lastTickPerfMs));
      this.lastTickPerfMs = nowPerfMs;

      const payload = this.currentPayload;
      const total = computeTotalDurationMs(payload.clips);
      if (total <= 0) {
        this.pause();
        onEnded();
        return;
      }

      this.currentTimeMs = Math.min(total, this.currentTimeMs + deltaMs);

      this.syncPlayingMediaAt(this.currentTimeMs, payload);
      if (this.previewCanvas && !this.compositingInFlight) {
        this.compositingInFlight = true;
        void this.compositeFrameAt(this.previewCanvas, this.currentTimeMs, payload, true).finally(
          () => {
            this.compositingInFlight = false;
          },
        );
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
    if (this.previewCanvas) {
      void this.compositeFrameAt(this.previewCanvas, this.currentTimeMs, this.currentPayload, true);
    }
    this.rafId = window.requestAnimationFrame(step);
  }

  pause(): void {
    this.isPlaying = false;
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    for (const entry of this.videoPool.values()) {
      entry.playPending = false;
      if (!entry.element.paused) entry.element.pause();
    }
    for (const entry of this.audioPool.values()) {
      entry.playPending = false;
      if (!entry.element.paused) entry.element.pause();
    }
    this.activePlayingClipId = null;
  }

  private safePlayMediaElement(
    entry: { element: HTMLMediaElement; playPending: boolean },
    allowMutedFallback: boolean,
  ): void {
    if (!entry.element.paused || entry.playPending) return;
    entry.playPending = true;
    let playResult: Promise<void> | undefined;
    try {
      playResult = entry.element.play();
    } catch {
      entry.playPending = false;
      return;
    }
    if (!playResult || typeof playResult.then !== 'function') {
      entry.playPending = false;
      return;
    }
    void playResult
      .then(() => {
        entry.playPending = false;
      })
      .catch(() => {
        entry.playPending = false;
        if (!this.isPlaying || this.disposed) return;
        // If unmuted autoplay was blocked by browser policy, fall back to muted playback
        // so the video preview never freezes on a static frame.
        if (allowMutedFallback && !entry.element.muted) {
          entry.element.muted = true;
          entry.playPending = true;
          void entry.element
            .play()
            .then(() => {
              entry.playPending = false;
            })
            .catch(() => {
              entry.playPending = false;
            });
        }
      });
  }

  private syncPlayingMediaAt(timeMs: number, payload: VideoProjectPayload): void {
    const active = getActiveClipAtTime(payload.clips, timeMs);
    const transition = getActiveTransitionAtTime(payload.clips, timeMs);
    const activeAssetId = active?.clip.mediaAssetId ?? null;
    const secondaryTransitionAssetId =
      transition && transition.incomingClip.mediaAssetId !== activeAssetId
        ? transition.incomingClip.mediaAssetId
        : transition && transition.outgoingClip.mediaAssetId !== activeAssetId
          ? transition.outgoingClip.mediaAssetId
          : null;
    const activeClipId = active?.clip.id ?? null;
    const activePips = getActivePipClipsAtTime(payload.pipTracks, timeMs);
    const activePipVideoMap = new Map(
      activePips
        .filter((p) => p.clip.mediaKind === 'video')
        .map((p) => [p.clip.mediaAssetId, p]),
    );

    // Pause non-active videos (keep secondary transition clip & active video PiPs alive)
    for (const [assetId, entry] of this.videoPool.entries()) {
      if (
        assetId !== activeAssetId &&
        assetId !== secondaryTransitionAssetId &&
        !activePipVideoMap.has(assetId) &&
        !entry.element.paused
      ) {
        entry.playPending = false;
        entry.element.pause();
      }
    }

    if (active) {
      const entry = this.videoPool.get(active.clip.mediaAssetId);
      if (entry) {
        const effDur = getClipEffectiveDurationMs(active.clip);
        const localMs = Math.max(0, timeMs - active.clip.timelineStartMs);
        const fadeMult = computeAudioFadeGain(
          localMs,
          effDur,
          active.clip.fadeInMs,
          active.clip.fadeOutMs,
        );
        const effectiveVol = active.clip.volume * fadeMult;

        if (!entry.audioAttachAttempted) {
          entry.audioAttachAttempted = true;
          const attached = this.attachMediaGainNode(
            entry.element,
            effectiveVol,
            active.clip.muted,
          );
          entry.sourceNode = attached.sourceNode;
          entry.gainNode = attached.gainNode;
        } else {
          this.applyAssetAudioGain(entry, effectiveVol, active.clip.muted);
        }

        const targetSpeed = clampSpeed(active.instantaneousSpeed);
        if (Math.abs(entry.element.playbackRate - targetSpeed) > 0.015) {
          try {
            entry.element.playbackRate = targetSpeed;
          } catch {
            // Clamp fallback for browsers with narrower playbackRate limits
          }
        }

        const maxDur = Number.isFinite(entry.element.duration) && entry.element.duration > 0
          ? Math.max(0, entry.element.duration - 0.01)
          : active.sourceTimeMs / 1000;
        const desiredSec = Math.max(0, Math.min(maxDur, active.sourceTimeMs / 1000));
        const driftSec = Math.abs(entry.element.currentTime - desiredSec);
        const clipSwitched = this.activePlayingClipId !== activeClipId;
        const driftThresholdSec = hasActiveSpeedCurve(active.clip) ? 0.18 : 0.28;

        // Avoid re-seeking while the video decoder is already mid-seek
        if ((clipSwitched && driftSec > 0.04) || (!entry.element.seeking && driftSec > driftThresholdSec)) {
          try {
            entry.element.currentTime = desiredSec;
          } catch {
            // Ignore seek before decode ready
          }
        }

        this.safePlayMediaElement(entry, true);
        this.activePlayingClipId = activeClipId;
      }

      // Keep secondary clip synced (muted) during active transition for smooth cross-clip blend
      if (transition && secondaryTransitionAssetId) {
        const secClip =
          transition.incomingClip.mediaAssetId === secondaryTransitionAssetId
            ? transition.incomingClip
            : transition.outgoingClip;
        const secSourceMs =
          transition.incomingClip.mediaAssetId === secondaryTransitionAssetId
            ? transition.incomingSourceMs
            : transition.outgoingSourceMs;
        const secEntry = this.videoPool.get(secondaryTransitionAssetId);
        if (secEntry) {
          this.applyAssetAudioGain(secEntry, 0, true);
          const secTargetSec = Math.max(0, secSourceMs / 1000);
          if (!secEntry.element.seeking && Math.abs(secEntry.element.currentTime - secTargetSec) > 0.25) {
            try {
              secEntry.element.currentTime = secTargetSec;
            } catch {
              // ignore
            }
          }
          if (secClip.id !== activeClipId) {
            this.safePlayMediaElement(secEntry, true);
          }
        }
      }

      // Preload next clip within 1.5s of boundary to avoid black flash
      const nextClip = payload.clips[active.clipIndex + 1];
      if (nextClip && nextClip.mediaAssetId !== active.clip.mediaAssetId) {
        const clipEndMs = active.clip.timelineStartMs + getClipEffectiveDurationMs(active.clip);
        if (clipEndMs - timeMs <= 1500 && this.preloadedNextAssetId !== nextClip.mediaAssetId) {
          const nextEntry = this.videoPool.get(nextClip.mediaAssetId);
          if (nextEntry && nextEntry.element.paused && !nextEntry.element.seeking) {
            try {
              nextEntry.element.currentTime = nextClip.trimStartMs / 1000;
            } catch {
              // Best-effort preload
            }
            this.preloadedNextAssetId = nextClip.mediaAssetId;
          }
        }
      }
    }

    // Sync active video PiP overlays (playback + audio gain)
    for (const [assetId, pipItem] of activePipVideoMap.entries()) {
      if (assetId === activeAssetId || assetId === secondaryTransitionAssetId) continue;
      const entry = this.videoPool.get(assetId);
      if (!entry) continue;
      if (!entry.audioAttachAttempted) {
        entry.audioAttachAttempted = true;
        const attached = this.attachMediaGainNode(
          entry.element,
          pipItem.clip.volume,
          pipItem.clip.muted,
        );
        entry.sourceNode = attached.sourceNode;
        entry.gainNode = attached.gainNode;
      } else {
        this.applyAssetAudioGain(entry, pipItem.clip.volume, pipItem.clip.muted);
      }

      const desiredSec = Math.max(0, pipItem.sourceTimeMs / 1000);
      if (!entry.element.seeking && Math.abs(entry.element.currentTime - desiredSec) > 0.28) {
        try {
          entry.element.currentTime = desiredSec;
        } catch {
          // Ignore seek before decode ready
        }
      }
      this.safePlayMediaElement(entry, true);
    }

    // Sync BGM audio tracks
    const activeBgm = getActiveAudioClipsAtTime(payload.audioClips, timeMs);
    const activeBgmMap = new Map(activeBgm.map((item) => [item.clip.mediaAssetId, item]));

    for (const [assetId, entry] of this.audioPool.entries()) {
      const match = activeBgmMap.get(assetId);
      if (!match) {
        if (!entry.element.paused) {
          entry.playPending = false;
          entry.element.pause();
        }
        continue;
      }
      const bgmDurMs = Math.max(1, match.clip.trimEndMs - match.clip.trimStartMs);
      const bgmLocalMs = Math.max(0, timeMs - match.clip.timelineStartMs);
      const bgmFadeMult = computeAudioFadeGain(
        bgmLocalMs,
        bgmDurMs,
        match.clip.fadeInMs,
        match.clip.fadeOutMs,
      );
      const bgmEffectiveVol = match.clip.volume * bgmFadeMult;

      if (!entry.audioAttachAttempted) {
        entry.audioAttachAttempted = true;
        const attached = this.attachMediaGainNode(
          entry.element,
          bgmEffectiveVol,
          match.clip.muted,
        );
        entry.sourceNode = attached.sourceNode;
        entry.gainNode = attached.gainNode;
      } else {
        this.applyAssetAudioGain(entry, bgmEffectiveVol, match.clip.muted);
      }

      const desiredSec = match.sourceTimeMs / 1000;
      if (!entry.element.seeking && Math.abs(entry.element.currentTime - desiredSec) > 0.25) {
        try {
          entry.element.currentTime = desiredSec;
        } catch {
          // Ignore seek before decode ready
        }
      }
      this.safePlayMediaElement(entry, false);
    }
  }

  /**
   * Renders a single clip frame onto `ctx` applying fitMode (contain+blur or cover),
   * rotation (0/90/180/270), horizontal/vertical flip, zoom scale, and normalized pan offset.
   */
  private drawSingleClipOntoContext(
    ctx: CanvasRenderingContext2D,
    video: HTMLVideoElement,
    clip: VideoClip,
    width: number,
    height: number,
  ): boolean {
    const vw = video.videoWidth || clip.sourceWidth || width;
    const vh = video.videoHeight || clip.sourceHeight || height;
    if (vw <= 0 || vh <= 0) return false;

    const transform = sanitizeClipTransform(clip.transform);
    const quarterTurn = transform.rotationDeg === 90 || transform.rotationDeg === 270;
    const effW = quarterTurn ? vh : vw;
    const effH = quarterTurn ? vw : vh;

    ctx.fillStyle = '#0B0C10';
    ctx.fillRect(0, 0, width, height);

    const containScale = Math.min(width / effW, height / effH);
    const coverScale = Math.max(width / effW, height / effH);
    const baseScale = transform.fitMode === 'cover' ? coverScale : containScale;

    const drawOriented = (scaleFactor: number, offsetXRatio = 0, offsetYRatio = 0) => {
      ctx.save();
      ctx.translate(width / 2 + offsetXRatio * width, height / 2 + offsetYRatio * height);
      if (transform.rotationDeg !== 0) {
        ctx.rotate((transform.rotationDeg * Math.PI) / 180);
      }
      ctx.scale(
        (transform.flipH ? -1 : 1) * scaleFactor,
        (transform.flipV ? -1 : 1) * scaleFactor,
      );
      ctx.drawImage(video, -vw / 2, -vh / 2, vw, vh);
      ctx.restore();
    };

    // Subtle darkroom blurred backdrop when in contain mode and video doesn't fill the frame
    const finalW = effW * baseScale * transform.scale;
    const finalH = effH * baseScale * transform.scale;
    if (
      transform.fitMode === 'contain' &&
      (finalW < width - 4 || finalH < height - 4 || transform.offsetX !== 0 || transform.offsetY !== 0)
    ) {
      ctx.save();
      ctx.filter = 'blur(26px) brightness(0.36) saturate(0.82)';
      drawOriented(coverScale, 0, 0);
      ctx.restore();
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    drawOriented(baseScale * transform.scale, transform.offsetX, transform.offsetY);
    return true;
  }

  private ensureScratchCanvas(
    slot: 'A' | 'B',
    width: number,
    height: number,
  ): HTMLCanvasElement | null {
    if (typeof document === 'undefined') return null;
    let canvas = slot === 'A' ? this.transitionCanvasA : this.transitionCanvasB;
    if (!canvas) {
      canvas = document.createElement('canvas');
      if (slot === 'A') this.transitionCanvasA = canvas;
      else this.transitionCanvasB = canvas;
    }
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    return canvas;
  }

  /**
   * Draws Stage 1 (active video frame or dual-clip transition composite) onto `destCanvas`.
   * Reused by both live compositing and AdjustmentOverlay base snapshot.
   */
  private drawBaseVideoLayer(
    destCanvas: HTMLCanvasElement,
    width: number,
    height: number,
    timeMs: number,
    payload: VideoProjectPayload,
  ): { drew: boolean; waitingForSeek: boolean } {
    if (destCanvas.width !== width || destCanvas.height !== height) {
      destCanvas.width = width;
      destCanvas.height = height;
    }
    const ctx = destCanvas.getContext('2d');
    if (!ctx) return { drew: false, waitingForSeek: false };

    const active = getActiveClipAtTime(payload.clips, timeMs);
    if (!active) {
      ctx.fillStyle = '#0B0C10';
      ctx.fillRect(0, 0, width, height);
      return { drew: false, waitingForSeek: false };
    }

    // Check for active dual-clip transition
    const transition = getActiveTransitionAtTime(payload.clips, timeMs);
    if (transition) {
      const outEntry = this.videoPool.get(transition.outgoingClip.mediaAssetId);
      const inEntry = this.videoPool.get(transition.incomingClip.mediaAssetId);
      const canOut = Boolean(outEntry && outEntry.element.readyState >= 2);
      const canIn = Boolean(inEntry && inEntry.element.readyState >= 2);

      if (canOut && canIn && outEntry && inEntry && outEntry !== inEntry) {
        const canvasA = this.ensureScratchCanvas('A', width, height);
        const canvasB = this.ensureScratchCanvas('B', width, height);
        const ctxA = canvasA?.getContext('2d');
        const ctxB = canvasB?.getContext('2d');
        if (canvasA && canvasB && ctxA && ctxB) {
          this.drawSingleClipOntoContext(ctxA, outEntry.element, transition.outgoingClip, width, height);
          this.drawSingleClipOntoContext(ctxB, inEntry.element, transition.incomingClip, width, height);

          const p = transition.progress;
          // Smooth cubic ease-in-out for motion transitions
          const eased = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;

          ctx.fillStyle = '#0B0C10';
          ctx.fillRect(0, 0, width, height);

          switch (transition.transition.type) {
            case 'crossfade': {
              ctx.save();
              ctx.globalAlpha = 1;
              ctx.drawImage(canvasA, 0, 0, width, height);
              ctx.globalAlpha = eased;
              ctx.drawImage(canvasB, 0, 0, width, height);
              ctx.restore();
              return { drew: true, waitingForSeek: false };
            }
            case 'fade-black': {
              ctx.save();
              if (p < 0.5) {
                ctx.globalAlpha = 1 - p * 2;
                ctx.drawImage(canvasA, 0, 0, width, height);
              } else {
                ctx.globalAlpha = (p - 0.5) * 2;
                ctx.drawImage(canvasB, 0, 0, width, height);
              }
              ctx.restore();
              return { drew: true, waitingForSeek: false };
            }
            case 'slide-left': {
              const offset = Math.round(eased * width);
              ctx.drawImage(canvasA, -offset, 0, width, height);
              ctx.drawImage(canvasB, width - offset, 0, width, height);
              return { drew: true, waitingForSeek: false };
            }
            case 'slide-right': {
              const offset = Math.round(eased * width);
              ctx.drawImage(canvasA, offset, 0, width, height);
              ctx.drawImage(canvasB, -width + offset, 0, width, height);
              return { drew: true, waitingForSeek: false };
            }
            case 'zoom-in': {
              ctx.save();
              const outScale = 1 + eased * 0.25;
              ctx.globalAlpha = 1 - eased;
              ctx.translate(width / 2, height / 2);
              ctx.scale(outScale, outScale);
              ctx.drawImage(canvasA, -width / 2, -height / 2, width, height);
              ctx.restore();

              ctx.save();
              const inScale = 0.88 + eased * 0.12;
              ctx.globalAlpha = eased;
              ctx.translate(width / 2, height / 2);
              ctx.scale(inScale, inScale);
              ctx.drawImage(canvasB, -width / 2, -height / 2, width, height);
              ctx.restore();
              return { drew: true, waitingForSeek: false };
            }
            case 'wipe-left': {
              const splitX = Math.round((1 - eased) * width);
              ctx.drawImage(canvasA, 0, 0, width, height);
              ctx.save();
              ctx.beginPath();
              ctx.rect(splitX, 0, width - splitX, height);
              ctx.clip();
              ctx.drawImage(canvasB, 0, 0, width, height);
              ctx.restore();
              return { drew: true, waitingForSeek: false };
            }
            default:
              break;
          }
        }
      } else if (transition.transition.type === 'fade-black' && canOut && outEntry) {
        // Same-asset split clip dip-to-black fallback
        const p = transition.progress;
        const alpha = p < 0.5 ? 1 - p * 2 : (p - 0.5) * 2;
        const activeTargetClip = p < 0.5 ? transition.outgoingClip : transition.incomingClip;
        const canvasA = this.ensureScratchCanvas('A', width, height);
        const ctxA = canvasA?.getContext('2d');
        if (canvasA && ctxA) {
          this.drawSingleClipOntoContext(ctxA, outEntry.element, activeTargetClip, width, height);
          ctx.fillStyle = '#0B0C10';
          ctx.fillRect(0, 0, width, height);
          ctx.save();
          ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
          ctx.drawImage(canvasA, 0, 0, width, height);
          ctx.restore();
          return { drew: true, waitingForSeek: false };
        }
      }
    }

    const entry = this.videoPool.get(active.clip.mediaAssetId);
    if (!entry || entry.element.readyState < 2) {
      return { drew: false, waitingForSeek: Boolean(entry) };
    }

    const drew = this.drawSingleClipOntoContext(ctx, entry.element, active.clip, width, height);
    return { drew, waitingForSeek: !drew };
  }

  /**
   * Captures an ungraded snapshot of the current video frame for the shared 15-param AdjustmentOverlay.
   */
  captureCurrentBaseFrameCanvas(): HTMLCanvasElement | null {
    if (this.disposed || !this.currentPayload || typeof document === 'undefined') return null;
    const dims = PREVIEW_ASPECT_DIMENSIONS[this.currentPayload.aspectRatio];
    const snapshot = document.createElement('canvas');
    const { drew } = this.drawBaseVideoLayer(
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
    const transition = getActiveTransitionAtTime(payload.clips, timeMs);
    const tasks: Promise<void>[] = [];
    const mainAssetIds = new Set<string>();
    if (transition) {
      const outEntry = this.videoPool.get(transition.outgoingClip.mediaAssetId);
      const inEntry = this.videoPool.get(transition.incomingClip.mediaAssetId);
      if (outEntry) {
        mainAssetIds.add(transition.outgoingClip.mediaAssetId);
        if (!outEntry.element.paused) outEntry.element.pause();
        tasks.push(waitVideoSeeked(outEntry.element, transition.outgoingSourceMs / 1000, 3000));
      }
      if (inEntry && inEntry !== outEntry) {
        mainAssetIds.add(transition.incomingClip.mediaAssetId);
        if (!inEntry.element.paused) inEntry.element.pause();
        tasks.push(waitVideoSeeked(inEntry.element, transition.incomingSourceMs / 1000, 3000));
      }
    } else {
      const active = getActiveClipAtTime(payload.clips, timeMs);
      if (active) {
        const entry = this.videoPool.get(active.clip.mediaAssetId);
        if (entry) {
          mainAssetIds.add(active.clip.mediaAssetId);
          if (!entry.element.paused) entry.element.pause();
          tasks.push(waitVideoSeeked(entry.element, active.sourceTimeMs / 1000, 3000));
        }
      }
    }

    const activePips = getActivePipClipsAtTime(payload.pipTracks, timeMs);
    for (const pip of activePips) {
      if (pip.clip.mediaKind !== 'video' || mainAssetIds.has(pip.clip.mediaAssetId)) continue;
      const pipEntry = this.videoPool.get(pip.clip.mediaAssetId);
      if (pipEntry) {
        if (!pipEntry.element.paused) pipEntry.element.pause();
        tasks.push(waitVideoSeeked(pipEntry.element, pip.sourceTimeMs / 1000, 3000));
      }
    }

    if (tasks.length > 0) await Promise.all(tasks);
    await this.compositeFrameAt(targetCanvas, timeMs, payload, false);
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
    preservePreviousOnSeek = false,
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
    const { drew: hasVideoFrame, waitingForSeek } = this.drawBaseVideoLayer(
      baseCanvas,
      width,
      height,
      timeMs,
      payload,
    );

    // During live playback, hold the previous frame while a seek is mid-decode to prevent black flicker
    if (!hasVideoFrame && waitingForSeek && preservePreviousOnSeek) {
      return;
    }

    if (!hasVideoFrame) {
      ctx.fillStyle = '#0B0C10';
      ctx.fillRect(0, 0, width, height);
    }

    // Stage 2: Shared WebGL2 15-Param Adjustment + Style Filter (skipped when comparing original or neutral)
    const stylePass =
      !this.comparingOriginal && payload.styleFilterId
        ? buildStyleFilterPassParams(payload.styleFilterId, payload.styleFilterIntensity)
        : null;
    const needsGrading =
      !this.comparingOriginal &&
      hasVideoFrame &&
      (!isDefaultParams(payload.adjustments) || stylePass !== null);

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
    } else if (hasVideoFrame) {
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(baseCanvas, 0, 0, width, height);
    }

    // Stage 3: Active PiP Video & Image Overlays (重疊)
    const activePips = getActivePipClipsAtTime(payload.pipTracks, timeMs);
    for (const { clip: pip } of activePips) {
      const sourceEl: HTMLVideoElement | HTMLImageElement | null =
        pip.mediaKind === 'video'
          ? (() => {
              const entry = this.videoPool.get(pip.mediaAssetId);
              return entry && entry.element.readyState >= 2 ? entry.element : null;
            })()
          : (this.pipImagePool.get(pip.mediaAssetId)?.img ?? null);

      if (!sourceEl) continue;

      const srcW =
        pip.mediaKind === 'video'
          ? (sourceEl as HTMLVideoElement).videoWidth || pip.sourceWidth || width
          : (sourceEl as HTMLImageElement).naturalWidth || pip.sourceWidth || width;
      const srcH =
        pip.mediaKind === 'video'
          ? (sourceEl as HTMLVideoElement).videoHeight || pip.sourceHeight || height
          : (sourceEl as HTMLImageElement).naturalHeight || pip.sourceHeight || height;
      if (srcW <= 0 || srcH <= 0) continue;

      const targetW = width * Math.max(0.1, Math.min(2.5, pip.scale));
      const aspect = srcW / srcH;
      const drawW = targetW;
      const drawH = targetW / aspect;

      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, pip.opacity));
      ctx.globalCompositeOperation = pip.blendMode ?? 'source-over';
      ctx.translate(pip.x * width, pip.y * height);
      ctx.rotate((pip.rotationDeg * Math.PI) / 180);

      if (pip.shadowEnabled) {
        ctx.save();
        ctx.shadowColor = 'rgba(0, 0, 0, 0.52)';
        ctx.shadowBlur = Math.max(10, Math.min(width, height) * 0.03);
        ctx.shadowOffsetY = Math.max(3, Math.min(width, height) * 0.01);
        clipPipMaskPath(ctx, drawW, drawH, pip.maskShape);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
        ctx.fill();
        ctx.restore();
      }

      ctx.save();
      clipPipMaskPath(ctx, drawW, drawH, pip.maskShape);
      ctx.clip();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(sourceEl, -drawW / 2, -drawH / 2, drawW, drawH);
      ctx.restore();

      if (pip.borderEnabled) {
        ctx.save();
        clipPipMaskPath(ctx, drawW, drawH, pip.maskShape);
        ctx.lineWidth = Math.max(1.5, Math.min(width, height) * 0.004);
        ctx.strokeStyle = 'rgba(244, 245, 247, 0.85)';
        ctx.stroke();
        ctx.restore();
      }

      ctx.restore();
    }

    // Stage 4: Active Time-Ranged Visual Effects (特效, skipped when comparing original)
    if (!this.comparingOriginal && payload.effects.length > 0) {
      const activeEffects = getActiveEffectsAtTime(payload.effects, timeMs);
      if (activeEffects.length > 0) {
        if (!this.effectScratchCanvas && typeof document !== 'undefined') {
          this.effectScratchCanvas = document.createElement('canvas');
        }
        if (this.effectScratchCanvas) {
          for (const fx of activeEffects) {
            applyVideoEffectToCanvas(ctx, width, height, fx, timeMs, this.effectScratchCanvas);
          }
        }
      }
    }

    // Stage 5: Active Text, Cutout Sticker & Photo-Editor Widget Sticker Overlays
    const activeOverlays = getActiveOverlaysAtTime(payload.overlays, timeMs);
    const shortEdge = Math.min(width, height);
    const unitScale = shortEdge / 1080;

    for (const item of activeOverlays) {
      const anim = computeOverlayAnimationState(item, timeMs);
      const effectiveOpacity = Math.max(0, Math.min(1, item.opacity * anim.opacityMultiplier));
      if (effectiveOpacity <= 0.005) continue;

      ctx.save();
      ctx.translate(item.x * width, (item.y + anim.offsetYNorm) * height);
      ctx.rotate((item.rotationDeg * Math.PI) / 180);
      ctx.scale(item.scale * anim.scaleMultiplier, item.scale * anim.scaleMultiplier);
      ctx.globalAlpha = effectiveOpacity;

      if (item.payload.type === 'text') {
        let displayText = item.payload.text;
        if (anim.visibleCharRatio < 0.999 && displayText.length > 0) {
          const chars = Array.from(displayText);
          const count = Math.max(1, Math.ceil(chars.length * anim.visibleCharRatio));
          displayText = chars.slice(0, count).join('');
        }
        const textLayer = buildTextLayerStateForOverlay(item, item.payload, displayText);
        drawStyledTextAtOrigin(ctx, textLayer, unitScale);
      } else if (item.payload.type === 'widget-sticker') {
        const coverImg = item.payload.coverImageSrc
          ? (this.stickerCache.get(item.payload.coverImageSrc) ??
            (await loadImageElementCached(item.payload.coverImageSrc, this.stickerCache)))
          : null;
        const stickerState = buildStickerLayerStateForOverlay(item, item.payload);
        drawStickerAtOrigin(ctx, stickerState, unitScale, coverImg);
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

    // Stage 6: Active Subtitles (字幕)
    if (payload.subtitles.length > 0) {
      const activeSubtitles = getActiveSubtitlesAtTime(payload.subtitles, timeMs);
      for (const cue of activeSubtitles) {
        drawSubtitleOnCanvas(ctx, cue, payload.subtitleStyle, width, height);
      }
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

  /**
   * Captures a full-resolution PNG snapshot of the currently composited preview frame
   * (including transforms, 15-param grading, filters, and active overlays).
   */
  captureCurrentFramePngDataUrl(): string | null {
    if (!this.previewCanvas || this.previewCanvas.width <= 0 || this.previewCanvas.height <= 0) {
      return null;
    }
    try {
      return this.previewCanvas.toDataURL('image/png');
    } catch {
      return null;
    }
  }

  getCurrentProjectId(): string {
    return this.currentProjectId;
  }

  dispose(): void {
    if (this.disposed) return;
    this.pause();
    this.lifecycleEpoch += 1;
    this.disposed = true;

    for (const entry of this.videoPool.values()) {
      this.releaseVideoEntry(entry);
    }
    this.videoPool.clear();
    this.pendingVideoLoads.clear();

    for (const entry of this.audioPool.values()) {
      this.releaseAudioEntry(entry);
    }
    this.audioPool.clear();
    this.pendingAudioLoads.clear();

    if (this.mediaHostEl) {
      this.mediaHostEl.remove();
      this.mediaHostEl = null;
    }

    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => undefined);
      this.audioCtx = null;
    }

    if (this.grader) {
      this.grader.dispose();
      this.grader = null;
    }

    for (const entry of this.pipImagePool.values()) {
      URL.revokeObjectURL(entry.objectUrl);
    }
    this.pipImagePool.clear();

    this.stickerCache.clear();
    this.watermarkCache.clear();
    this.baseFrameCanvas = null;
    this.transitionCanvasA = null;
    this.transitionCanvasB = null;
    this.effectScratchCanvas = null;
    this.previewCanvas = null;
    this.currentPayload = null;
  }
}
