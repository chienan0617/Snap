import { DEFAULT_ADJUSTMENT_PARAMS } from '../../adjustment';
import type {
  AspectRatioId,
  BuiltinBgmItem,
  ExportFps,
  ExportResolution,
  VideoProjectPayload,
} from '../types/video.types';

/** Guardrail: 10 minutes maximum timeline duration (in integer ms) */
export const MAX_PROJECT_DURATION_MS = 600_000;

/** Guardrail: 500 MB maximum single imported media file size (in bytes) */
export const MAX_SINGLE_FILE_BYTES = 524_288_000;

/** Minimum valid effective clip duration (in ms) */
export const MIN_CLIP_DURATION_MS = 200;

/** Minimum split guard distance from clip start/end (in ms) */
export const SPLIT_BOUNDARY_GUARD_MS = 100;

/** Minimum overlay duration (in ms) */
export const MIN_OVERLAY_DURATION_MS = 300;

/** Maximum undo history depth for video edits */
export const MAX_VIDEO_UNDO_STEPS = 50;

/** Maximum encoder backpressure queue depth for WebCodecs */
export const MAX_ENCODE_QUEUE_SIZE = 5;

export const MIN_CLIP_SPEED = 0.25;
export const MAX_CLIP_SPEED = 4.0;

export const SPEED_PRESETS: readonly number[] = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4] as const;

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
 * Reserved built-in royalty-free BGM catalog contract for future Cloudflare R2 assets.
 */
export const BUILTIN_BGM_CATALOG: readonly BuiltinBgmItem[] = [];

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
    pipTracks: [],
    adjustments: { ...DEFAULT_ADJUSTMENT_PARAMS },
    styleFilterId: null,
    styleFilterIntensity: 100,
    watermarkEnabled: false,
  };
}
