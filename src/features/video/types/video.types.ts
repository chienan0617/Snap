import type { StickerKind, StickerTheme } from '../../../types/editor';
import type { AdjustmentParams } from '../../adjustment';

export type AspectRatioId = '9:16' | '16:9' | '4:5' | '1:1';
export type ExportResolution = '720p' | '1080p';
export type ExportFps = 30 | 60;
export type VideoTextStyleVariant = 'plain' | 'solid' | 'glass' | 'neon';
export type VideoTextAlign = 'left' | 'center' | 'right';
export type OverlayAnimationType = 'none' | 'fade' | 'slide-up' | 'pop' | 'typewriter';
export type VideoFitMode = 'contain' | 'cover';

export type VideoToolTab =
  | 'edit'
  | 'music'
  | 'text'
  | 'effects'
  | 'pip'
  | 'subtitles'
  | 'filter'
  | 'adjust'
  | 'sticker';

export type Result<T, E = VideoError> =
  | { ok: true; value: T }
  | { ok: false; error: E };

export type TransitionType =
  | 'none'
  | 'crossfade'
  | 'fade-black'
  | 'slide-left'
  | 'slide-right'
  | 'zoom-in'
  | 'wipe-left';

export interface TransitionSpec {
  type: TransitionType;
  durationMs: number;
}

export interface ClipTransform {
  fitMode: VideoFitMode;
  /** Quarter-turn rotation in degrees (0 | 90 | 180 | 270) */
  rotationDeg: number;
  flipH: boolean;
  flipV: boolean;
  /** Zoom scale multiplier in [1, 2.5], default 1 */
  scale: number;
  /** Normalized pan offset X in [-0.5, 0.5] */
  offsetX: number;
  /** Normalized pan offset Y in [-0.5, 0.5] */
  offsetY: number;
}

export interface TimelineMarker {
  id: string;
  timeMs: number;
  label: string;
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

export interface SpeedCurvePoint {
  id: string;
  /** Normalized source position within clip [trimStartMs, trimEndMs], in [0, 1] */
  position: number;
  /** Instantaneous playback speed multiplier in [0.25, 4.0] */
  speed: number;
}

export type SpeedCurvePresetId =
  | 'custom'
  | 'montage'
  | 'hero'
  | 'bullet'
  | 'jump-in'
  | 'ease-out';

export interface SpeedCurveConfig {
  enabled: boolean;
  presetId: SpeedCurvePresetId;
  /** Ordered control points anchored at 0 and 1 (min 2, max 12 points) */
  points: SpeedCurvePoint[];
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
  /** Constant playback speed multiplier in [0.25, 4.0], default 1.0 */
  speed: number;
  /** Optional variable speed ramp curve (overrides constant speed when enabled) */
  speedCurve?: SpeedCurveConfig;
  /** Audio volume gain in [0, 2.0], default 1.0 */
  volume: number;
  muted: boolean;
  fadeInMs?: number;
  fadeOutMs?: number;
  /** Spatial framing / rotation / mirror / zoom transform */
  transform?: ClipTransform;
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
  align?: VideoTextAlign;
  letterSpacing?: number;
  lineHeight?: number;
}

export interface StickerOverlayPayload {
  type: 'sticker';
  imageUrl: string;
  label?: string;
}

export interface WidgetStickerOverlayPayload {
  type: 'widget-sticker';
  kind: StickerKind;
  theme: StickerTheme;
  title: string;
  subtitle: string;
  optionB: string;
  progress: number;
  accentColor: string;
  coverImageSrc: string | null;
}

export interface TimelineOverlayItem {
  id: string;
  kind: 'text' | 'sticker' | 'widget-sticker';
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
  enterAnimation?: OverlayAnimationType;
  exitAnimation?: 'none' | 'fade';
  payload: TextOverlayPayload | StickerOverlayPayload | WidgetStickerOverlayPayload;
  keyframes?: KeyframeTrack[];
}

export type PipMediaKind = 'video' | 'image';
export type PipMaskShape = 'none' | 'rounded' | 'circle' | 'pill' | 'split-left' | 'split-right';
export type PipBlendMode = 'source-over' | 'screen' | 'multiply' | 'overlay' | 'lighten';

export interface PipOverlayClip {
  id: string;
  mediaAssetId: string;
  mediaKind: PipMediaKind;
  fileName: string;
  sourceWidth: number;
  sourceHeight: number;
  /** Original video duration in ms (0 for still images) */
  sourceDurationMs: number;
  /** Source offset in ms for video overlays */
  trimStartMs: number;
  startMs: number;
  endMs: number;
  /** Normalized [0, 1] canvas center X */
  x: number;
  /** Normalized [0, 1] canvas center Y */
  y: number;
  /** Scale multiplier relative to stage width in [0.1, 2.5], default 0.45 */
  scale: number;
  rotationDeg: number;
  /** Opacity in [0, 1], default 1 */
  opacity: number;
  maskShape: PipMaskShape;
  blendMode: PipBlendMode;
  /** Audio volume gain in [0, 2.0] (video PiP only) */
  volume: number;
  muted: boolean;
  borderEnabled: boolean;
  shadowEnabled: boolean;
  thumbnailUrl?: string;
}

/** Backwards-compatible public alias for PiP overlay clips */
export type PipClipReserved = PipOverlayClip;

export type VideoEffectCategory = 'motion' | 'retro' | 'optical';
export type VideoEffectId =
  | 'shake'
  | 'zoom-pulse'
  | 'flash'
  | 'vhs'
  | 'film-burn'
  | 'cinema-bars'
  | 'glitch'
  | 'rgb-split'
  | 'blur-focus'
  | 'vignette-pulse'
  | 'snow-particles'
  | 'bw-flash';

export interface VideoEffectClip {
  id: string;
  effectId: VideoEffectId;
  label: string;
  startMs: number;
  endMs: number;
  /** Effect intensity in [0, 100], default 70 */
  intensity: number;
  /** Animation speed multiplier in [0.25, 3.0], default 1.0 */
  speed: number;
}

export type SubtitleStylePreset =
  | 'classic-bar'
  | 'cinema-outline'
  | 'yellow-cinema'
  | 'glass-pill'
  | 'minimal-shadow';

export interface SubtitleStyleConfig {
  preset: SubtitleStylePreset;
  fontId: string;
  /** Font size in 1080-short-edge logical pixels (24..72) */
  fontSize: number;
  textColor: string;
  outlineColor: string;
  bgColor: string;
  /** Background opacity in [0, 1] */
  bgOpacity: number;
  /** Vertical normalized canvas position in [0.1, 0.95], default 0.86 */
  yPosition: number;
  bold: boolean;
}

export interface SubtitleCue {
  id: string;
  text: string;
  startMs: number;
  endMs: number;
}

export interface VideoProjectPayload {
  aspectRatio: AspectRatioId;
  clips: VideoClip[];
  audioClips: AudioTrackClip[];
  overlays: TimelineOverlayItem[];
  markers?: TimelineMarker[];
  /** Multi-track Video & Image PiP Overlays (重疊) */
  pipTracks: PipOverlayClip[];
  /** Time-ranged Visual Effects (特效) */
  effects: VideoEffectClip[];
  /** Timecoded Subtitle Cues (字幕) */
  subtitles: SubtitleCue[];
  /** Global Subtitle Visual Style */
  subtitleStyle: SubtitleStyleConfig;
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
  category: 'bgm' | 'sfx';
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
  /** Optional 4-char hex ID synchronized with stream-save filename and invisible watermark */
  watermarkHexId?: string;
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
  kind: 'clip' | 'audio' | 'overlay' | 'pip' | 'effect' | 'subtitle';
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
