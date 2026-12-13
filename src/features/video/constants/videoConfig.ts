import { DEFAULT_ADJUSTMENT_PARAMS } from '../../adjustment';
import type {
  AspectRatioId,
  BuiltinBgmItem,
  ClipTransform,
  ExportFps,
  ExportResolution,
  OverlayAnimationType,
  PipBlendMode,
  PipMaskShape,
  SpeedCurvePresetId,
  SubtitleStyleConfig,
  SubtitleStylePreset,
  TransitionType,
  VideoProjectPayload,
  VideoToolTab,
} from '../types/video.types';

/** Guardrail: 10 minutes maximum timeline duration (in integer ms) */
export const MAX_PROJECT_DURATION_MS = 600_000;

/** Guardrail: 500 MB maximum single imported media file size (in bytes) */
export const MAX_SINGLE_FILE_BYTES = 524_288_000;

/** Minimum valid effective clip duration (in ms) */
export const MIN_CLIP_DURATION_MS = 200;

/** Minimum split guard distance from clip start/end (in ms) */
export const SPLIT_BOUNDARY_GUARD_MS = 100;

/** Minimum overlay / effect / pip / subtitle duration (in ms) */
export const MIN_OVERLAY_DURATION_MS = 300;

/** Maximum undo history depth for video edits */
export const MAX_VIDEO_UNDO_STEPS = 50;

/** Maximum encoder backpressure queue depth for WebCodecs */
export const MAX_ENCODE_QUEUE_SIZE = 5;

export const MIN_CLIP_SPEED = 0.25;
export const MAX_CLIP_SPEED = 4.0;

export const MIN_SPEED_CURVE_POINTS = 2;
export const MAX_SPEED_CURVE_POINTS = 12;
export const MIN_SPEED_CURVE_NODE_GAP = 0.03;

export const MIN_TIMELINE_ZOOM_PX_PER_SEC = 10;
export const MAX_TIMELINE_ZOOM_PX_PER_SEC = 400;
export const DEFAULT_TIMELINE_ZOOM_PX_PER_SEC = 64;
export const TIMELINE_SNAP_THRESHOLD_PX = 10;

export const MAX_AUDIO_FADE_MS = 5000;
export const MIN_TRANSITION_DURATION_MS = 200;
export const MAX_TRANSITION_DURATION_MS = 1500;

export const DEFAULT_CLIP_TRANSFORM: Readonly<ClipTransform> = Object.freeze({
  fitMode: 'contain',
  rotationDeg: 0,
  flipH: false,
  flipV: false,
  scale: 1,
  offsetX: 0,
  offsetY: 0,
});

export const SPEED_PRESETS: readonly number[] = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4] as const;

export interface VideoToolTabDefinition {
  id: VideoToolTab;
  label: string;
  description: string;
}

export const VIDEO_TOOL_TABS: readonly VideoToolTabDefinition[] = [
  { id: 'edit', label: '編輯', description: '片段分割、變速、畫面翻轉、轉場與原音' },
  { id: 'music', label: '音樂', description: '本地音樂、音樂剪輯配樂與內建音效庫' },
  { id: 'text', label: '文字', description: '多樣式標題文字、字體與進出場動畫' },
  { id: 'effects', label: '特效', description: '時間區段視覺特效、復古底片與光影動感' },
  { id: 'pip', label: '重疊', description: '畫中畫影片與圖片疊加、遮罩與混合模式' },
  { id: 'subtitles', label: '字幕', description: '時間軸字幕軌、批次腳本切分與 SRT 匯出入' },
  { id: 'filter', label: '濾鏡', description: '即時風格濾鏡預設與強度微調' },
  { id: 'adjust', label: '調整', description: '15 項 WebGL2 專業調色暗房與光影細節' },
  { id: 'sticker', label: '貼圖', description: '共用圖片編輯去背貼圖庫與互動風格卡片' },
] as const;

export interface TransitionPresetDefinition {
  type: TransitionType;
  label: string;
  shortLabel: string;
  defaultDurationMs: number;
}

export const TRANSITION_PRESETS: readonly TransitionPresetDefinition[] = [
  { type: 'none', label: '無轉場', shortLabel: '無', defaultDurationMs: 0 },
  { type: 'crossfade', label: '交叉溶解', shortLabel: '溶解', defaultDurationMs: 500 },
  { type: 'fade-black', label: '淡入黑場', shortLabel: '黑場', defaultDurationMs: 600 },
  { type: 'slide-left', label: '向左推進', shortLabel: '左推', defaultDurationMs: 450 },
  { type: 'slide-right', label: '向右推進', shortLabel: '右推', defaultDurationMs: 450 },
  { type: 'zoom-in', label: '變焦推進', shortLabel: '推進', defaultDurationMs: 500 },
  { type: 'wipe-left', label: '劃像切頁', shortLabel: '劃像', defaultDurationMs: 500 },
] as const;

export const OVERLAY_ENTER_ANIMATIONS: readonly { id: OverlayAnimationType; label: string }[] = [
  { id: 'none', label: '無動畫' },
  { id: 'fade', label: '淡入' },
  { id: 'slide-up', label: '上滑浮現' },
  { id: 'pop', label: '彈跳放大' },
  { id: 'typewriter', label: '打字機' },
] as const;

export const PIP_MASK_OPTIONS: readonly { id: PipMaskShape; label: string }[] = [
  { id: 'none', label: '原比例' },
  { id: 'rounded', label: '圓角矩形' },
  { id: 'circle', label: '圓形' },
  { id: 'pill', label: '膠囊' },
  { id: 'split-left', label: '左半分割' },
  { id: 'split-right', label: '右半分割' },
] as const;

export const PIP_BLEND_OPTIONS: readonly { id: PipBlendMode; label: string }[] = [
  { id: 'source-over', label: '正常' },
  { id: 'screen', label: '濾色' },
  { id: 'multiply', label: '色彩增值' },
  { id: 'overlay', label: '覆蓋' },
  { id: 'lighten', label: '變亮' },
] as const;

export const DEFAULT_SUBTITLE_STYLE: Readonly<SubtitleStyleConfig> = Object.freeze({
  preset: 'classic-bar',
  fontId: 'sans',
  fontSize: 42,
  textColor: '#FFFFFF',
  outlineColor: '#0B0C10',
  bgColor: '#0B0C10',
  bgOpacity: 0.68,
  yPosition: 0.86,
  bold: true,
});

export interface SubtitlePresetDefinition {
  id: SubtitleStylePreset;
  label: string;
  patch: Partial<SubtitleStyleConfig>;
}

export const SUBTITLE_STYLE_PRESETS: readonly SubtitlePresetDefinition[] = [
  {
    id: 'classic-bar',
    label: '經典黑底',
    patch: {
      preset: 'classic-bar',
      textColor: '#FFFFFF',
      outlineColor: '#0B0C10',
      bgColor: '#0B0C10',
      bgOpacity: 0.68,
      bold: true,
    },
  },
  {
    id: 'cinema-outline',
    label: '電影描邊',
    patch: {
      preset: 'cinema-outline',
      textColor: '#FFFFFF',
      outlineColor: '#0B0C10',
      bgColor: '#0B0C10',
      bgOpacity: 0,
      bold: true,
    },
  },
  {
    id: 'yellow-cinema',
    label: '復古黃字',
    patch: {
      preset: 'yellow-cinema',
      textColor: '#F7D560',
      outlineColor: '#121212',
      bgColor: '#0B0C10',
      bgOpacity: 0,
      bold: true,
    },
  },
  {
    id: 'glass-pill',
    label: '毛玻璃條',
    patch: {
      preset: 'glass-pill',
      textColor: '#F4F5F7',
      outlineColor: '#0B0C10',
      bgColor: '#181B24',
      bgOpacity: 0.54,
      bold: false,
    },
  },
  {
    id: 'minimal-shadow',
    label: '極簡柔影',
    patch: {
      preset: 'minimal-shadow',
      textColor: '#F4F5F7',
      outlineColor: '#0B0C10',
      bgColor: '#0B0C10',
      bgOpacity: 0,
      bold: false,
    },
  },
] as const;

export interface SpeedCurvePresetDefinition {
  id: SpeedCurvePresetId;
  label: string;
  description: string;
  points: readonly { readonly position: number; readonly speed: number }[];
}

export const SPEED_CURVE_PRESETS: readonly SpeedCurvePresetDefinition[] = [
  {
    id: 'custom',
    label: '平直 1x',
    description: '等速基準，可自由新增與拖曳節點',
    points: [
      { position: 0, speed: 1 },
      { position: 1, speed: 1 },
    ],
  },
  {
    id: 'montage',
    label: '蒙太奇',
    description: '快進銜接中段慢放再加速收尾',
    points: [
      { position: 0, speed: 2.2 },
      { position: 0.28, speed: 0.55 },
      { position: 0.72, speed: 0.55 },
      { position: 1, speed: 2.4 },
    ],
  },
  {
    id: 'hero',
    label: '英雄時刻',
    description: '衝刺加速後瞬間極慢定格再爆發',
    points: [
      { position: 0, speed: 1.0 },
      { position: 0.25, speed: 2.6 },
      { position: 0.52, speed: 0.35 },
      { position: 0.78, speed: 2.3 },
      { position: 1, speed: 1.0 },
    ],
  },
  {
    id: 'bullet',
    label: '子彈時間',
    description: '快速切入並延長中段慢動作張力',
    points: [
      { position: 0, speed: 2.0 },
      { position: 0.2, speed: 0.35 },
      { position: 0.8, speed: 0.35 },
      { position: 1, speed: 1.8 },
    ],
  },
  {
    id: 'jump-in',
    label: '漸快衝刺',
    description: '由慢到快流暢提速至結尾',
    points: [
      { position: 0, speed: 0.5 },
      { position: 0.55, speed: 1.0 },
      { position: 1, speed: 3.2 },
    ],
  },
  {
    id: 'ease-out',
    label: '漸慢收尾',
    description: '高速開場並優雅放緩至慢動作',
    points: [
      { position: 0, speed: 3.0 },
      { position: 0.45, speed: 1.2 },
      { position: 1, speed: 0.4 },
    ],
  },
] as const;

export const EXPORT_RESOLUTIONS: readonly ExportResolution[] = ['720p', '1080p'] as const;
export const EXPORT_FPS_OPTIONS: readonly ExportFps[] = [30, 60] as const;

export const DEFAULT_VIDEO_BITRATE_BPS: Readonly<Record<ExportResolution, number>> = {
  '720p': 4_500_000,
  '1080p': 8_000_000,
};

export const DEFAULT_AUDIO_BITRATE_BPS = 128_000;

export interface AspectRatioOption {
  id: AspectRatioId;
  label: string;
  shortLabel: string;
  ratioValue: number;
}

export const VIDEO_ASPECT_RATIOS: readonly AspectRatioOption[] = [
  { id: '9:16', label: '9:16 直式短影音', shortLabel: '9:16', ratioValue: 9 / 16 },
  { id: '16:9', label: '16:9 橫式寬螢幕', shortLabel: '16:9', ratioValue: 16 / 9 },
  { id: '4:5', label: '4:5 社群貼文', shortLabel: '4:5', ratioValue: 4 / 5 },
  { id: '1:1', label: '1:1 正方形', shortLabel: '1:1', ratioValue: 1 },
] as const;

/**
 * Even-pixel dimensions for every (resolution, aspectRatio) pair.
 * All widths and heights are strictly even integers (divisible by 2) so H.264
 * VideoEncoder never rejects odd dimensions.
 */
export const ASPECT_RATIO_DIMENSIONS: Readonly<
  Record<ExportResolution, Readonly<Record<AspectRatioId, { readonly width: number; readonly height: number }>>>
> = {
  '720p': {
    '9:16': { width: 720, height: 1280 },
    '16:9': { width: 1280, height: 720 },
    '4:5': { width: 720, height: 900 },
    '1:1': { width: 720, height: 720 },
  },
  '1080p': {
    '9:16': { width: 1080, height: 1920 },
    '16:9': { width: 1920, height: 1080 },
    '4:5': { width: 1080, height: 1350 },
    '1:1': { width: 1080, height: 1080 },
  },
} as const;

/**
 * Preview stage logical canvas dimensions (even pixels, balanced for 30fps playback).
 */
export const PREVIEW_ASPECT_DIMENSIONS: Readonly<
  Record<AspectRatioId, { readonly width: number; readonly height: number }>
> = {
  '9:16': { width: 540, height: 960 },
  '16:9': { width: 960, height: 540 },
  '4:5': { width: 640, height: 800 },
  '1:1': { width: 720, height: 720 },
} as const;

/**
 * Offline procedural royalty-free built-in BGM & SFX catalog.
 * Synthesized deterministically as WAV via builtinAudioSynth.ts on demand.
 */
export const BUILTIN_BGM_CATALOG: readonly BuiltinBgmItem[] = [
  {
    id: 'bgm-obsidian-pad',
    title: '暗房微光氛圍',
    moodTag: '氛圍 · Lo-Fi Pad',
    category: 'bgm',
    durationMs: 12_000,
    audioUrl: 'synth://bgm-obsidian-pad',
  },
  {
    id: 'bgm-midnight-pulse',
    title: '午夜極簡節拍',
    moodTag: '節奏 · Minimal',
    category: 'bgm',
    durationMs: 10_000,
    audioUrl: 'synth://bgm-midnight-pulse',
  },
  {
    id: 'bgm-warm-keys',
    title: '暖陽鋼琴和弦',
    moodTag: '日常 · Vlog',
    category: 'bgm',
    durationMs: 12_000,
    audioUrl: 'synth://bgm-warm-keys',
  },
  {
    id: 'sfx-whoosh',
    title: '轉場氣流 Whoosh',
    moodTag: '音效 · 轉場',
    category: 'sfx',
    durationMs: 900,
    audioUrl: 'synth://sfx-whoosh',
  },
  {
    id: 'sfx-shutter',
    title: '機械快門喀嚓',
    moodTag: '音效 · 攝影',
    category: 'sfx',
    durationMs: 450,
    audioUrl: 'synth://sfx-shutter',
  },
  {
    id: 'sfx-chime',
    title: '清脆提示叮咚',
    moodTag: '音效 · 強調',
    category: 'sfx',
    durationMs: 1_100,
    audioUrl: 'synth://sfx-chime',
  },
  {
    id: 'sfx-sub-boom',
    title: '電影低頻重擊',
    moodTag: '音效 · 震撼',
    category: 'sfx',
    durationMs: 1_400,
    audioUrl: 'synth://sfx-sub-boom',
  },
] as const;

export function getExportDimensions(
  resolution: ExportResolution,
  aspectRatio: AspectRatioId,
): { width: number; height: number } {
  const dims = ASPECT_RATIO_DIMENSIONS[resolution][aspectRatio];
  // Guarantee even pixel dimensions as a defensive invariant
  return {
    width: dims.width % 2 === 0 ? dims.width : dims.width - 1,
    height: dims.height % 2 === 0 ? dims.height : dims.height - 1,
  };
}

export function createEmptyVideoProjectPayload(
  aspectRatio: AspectRatioId = '9:16',
): VideoProjectPayload {
  return {
    aspectRatio,
    clips: [],
    audioClips: [],
    overlays: [],
    markers: [],
    pipTracks: [],
    effects: [],
    subtitles: [],
    subtitleStyle: { ...DEFAULT_SUBTITLE_STYLE },
    adjustments: { ...DEFAULT_ADJUSTMENT_PARAMS },
    styleFilterId: null,
    styleFilterIntensity: 100,
    watermarkEnabled: false,
  };
}
