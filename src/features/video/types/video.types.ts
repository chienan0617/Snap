import type { AdjustmentParams } from '../../adjustment';

export type AspectRatioId = '9:16' | '16:9' | '4:5' | '1:1';
export type ExportResolution = '720p' | '1080p';
export type ExportFps = 30 | 60;
export type VideoTextStyleVariant = 'plain' | 'solid' | 'glass' | 'neon';

export type Result<T, E = VideoError> =
  | { ok: true; value: T }
  | { ok: false; error: E };

// Reserved extension hooks for Phase B/C (Multi-track PIP, Transitions, Keyframes)
export interface TransitionSpec {
  type: 'none' | 'crossfade' | 'slide-left' | 'slide-right';
  durationMs: number;
}

export interface KeyframePoint {
  timeOffsetMs: number;
  value: number;
  easing: 'linear' | 'ease-in-out';
}

export interface KeyframeTrack {
  property: 'x' | 'y' | 'scale' | 'rotation' | 'opacity' | 'speed';
  points: KeyframePoint[];
}

export interface VideoClip {
  id: string;
  mediaAssetId: string;
  fileName: string;
  sourceWidth: number;
  sourceHeight: number;
  sourceDurationMs: number;
  /** >= 0, < trimEndMs (ms) */
  trimStartMs: number;
  /** <= sourceDurationMs (ms) */
  trimEndMs: number;
  /** Derived sequentially via recalculateClipOffsets() (ms) */
  timelineStartMs: number;
  /** Playback speed multiplier in [0.25, 4.0], default 1.0 */
  speed: number;
  /** Audio volume gain in [0, 2.0], default 1.0 */
  volume: number;
  muted: boolean;
  /** Lightweight preview JPEG data URLs */
  thumbnails: string[];
  transitionOut?: TransitionSpec;
  keyframes?: KeyframeTrack[];
}

export interface AudioTrackClip {
  id: string;
  /** OPFS assetId or builtin catalog track ID */
  mediaAssetId: string;
  title: string;
  sourceType: 'local' | 'builtin';
  sourceDurationMs: number;
  trimStartMs: number;
  trimEndMs: number;
  timelineStartMs: number;
  /** Audio gain in [0, 2.0], default 0.7 */
  volume: number;
  muted: boolean;
  fadeInMs?: number;
  fadeOutMs?: number;
}

export interface TextOverlayPayload {
  type: 'text';
  text: string;
  fontId: string;
  fontFamily: string;
  fontSize: number;
  color: string;
  bgColor: string | null;
  styleVariant: VideoTextStyleVariant;
}

export interface StickerOverlayPayload {
  type: 'sticker';
  imageUrl: string;
  label?: string;
}

export interface TimelineOverlayItem {
  id: string;
  kind: 'text' | 'sticker';
  startMs: number;
  endMs: number;
  /** Normalized [0, 1] canvas center X */
  x: number;
  /** Normalized [0, 1] canvas center Y */
  y: number;
  /** Scale multiplier in [0.1, 5.0] */
  scale: number;
  rotationDeg: number;
  /** Opacity in [0, 1] */
  opacity: number;
  payload: TextOverlayPayload | StickerOverlayPayload;
  keyframes?: KeyframeTrack[];
}

export interface PipClipReserved {
  id: string;
  mediaAssetId: string;
  startMs: number;
  endMs: number;
  x: number;
  y: number;
  scale: number;
}

export interface VideoProjectPayload {
  aspectRatio: AspectRatioId;
  clips: VideoClip[];
  audioClips: AudioTrackClip[];
  overlays: TimelineOverlayItem[];
  /** Reserved for future multi-track PiP upgrade */
  pipTracks?: PipClipReserved[];
  /** Reused 15-parameter adjustment state from src/features/adjustment */
  adjustments: AdjustmentParams;
  styleFilterId: string | null;
  /** Filter intensity in [0, 100], default 100 */
  styleFilterIntensity: number;
  /** Defaults to false (consistent with Photo ExportModal); toggleable in VideoExportModal */
  watermarkEnabled: boolean;
}

export type VideoErrorCode =
  | 'FILE_TOO_LARGE'
  | 'DURATION_EXCEEDED'
  | 'UNSUPPORTED_CODEC'
  | 'WEBCODECS_UNAVAILABLE'
  | 'EXPORT_ABORTED'
  | 'OPFS_QUOTA_EXCEEDED'
  | 'MEDIA_DECODE_FAILED'
  | 'STORAGE_FAILED'
  | 'INVALID_OPERATION';

export interface VideoError {
  code: VideoErrorCode;
  message: string;
  recoverable: boolean;
}

export interface BuiltinBgmItem {
  id: string;
  title: string;
  moodTag: string;
  durationMs: number;
  audioUrl: string;
}

export type ExportStage = 'audio' | 'video' | 'muxing';
export type ExportBackend = 'webcodecs' | 'mediarecorder';

export interface VideoExportOptions {
  resolution: ExportResolution;
  fps: ExportFps;
  videoBitrateBps?: number;
  audioBitrateBps?: number;
  watermarkEnabled: boolean;
  /** Optional pre-acquired writable stream from showSaveFilePicker for zero-RAM streaming */
  writableStream?: FileSystemWritableFileStream | null;
  onProgress: (percent: number, stage: ExportStage) => void;
  signal: AbortSignal;
}

export interface VideoExportResult {
  /** Null when streamed directly via FileSystemWritableFileStream */
  blob: Blob | null;
  mimeType: 'video/mp4' | 'video/webm';
  fileName: string;
  backendUsed: ExportBackend;
  elapsedMs: number;
}

export type SelectedTimelineItem = {
  kind: 'clip' | 'audio' | 'overlay';
  id: string;
};

export interface VideoExportUiState {
  status: 'idle' | 'running' | 'done' | 'error' | 'cancelled';
  progress: number;
  stage: ExportStage;
  backend: ExportBackend;
  error: VideoError | null;
  result: VideoExportResult | null;
}
