import type {
  AudioProjectPayload,
  AudioTrack,
  Mp3BitrateKbps,
  ThreeBandEq,
} from '../types/audio.types';

/** Hard guardrails for long-form 12-track Podcast & multi-track mixing */
export const MAX_AUDIO_TRACKS = 12 as const;
export const MAX_AUDIO_DURATION_MS = 1_800_000 as const; // 30 minutes
export const MAX_AUDIO_FILE_BYTES = 209_715_200 as const; // 200 MB
export const MOBILE_WARN_DURATION_MS = 600_000 as const; // 10 minutes
export const MOBILE_WARN_CACHE_BYTES = 262_144_000 as const; // 250 MB

export const MIN_AUDIO_CLIP_DURATION_MS = 100 as const;
export const MAX_AUDIO_UNDO_STEPS = 50 as const;

export const PEAKS_PER_SECOND_DESKTOP = 100 as const;
export const PEAKS_PER_SECOND_MOBILE_LONG = 50 as const;

export const MIN_AUDIO_VOLUME = 0 as const;
export const MAX_AUDIO_VOLUME = 2.0 as const;
export const MAX_MASTER_VOLUME = 1.5 as const;

export const MIN_AUDIO_PAN = -1.0 as const;
export const MAX_AUDIO_PAN = 1.0 as const;

export const MIN_AUDIO_SPEED = 0.5 as const;
export const MAX_AUDIO_SPEED = 2.0 as const;
export const SPEED_PRESETS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;

export const EQ_FREQUENCIES = {
  low: 120,
  mid: 1000,
  high: 8000,
} as const;

export const EQ_MIN_DB = -12 as const;
export const EQ_MAX_DB = 12 as const;
export const EQ_MID_Q = 1.0 as const;

export const NORMALIZE_TARGET_DBFS = -1 as const;
export const NORMALIZE_SILENCE_FLOOR = 0.001 as const;
export const NORMALIZE_MAX_GAIN = 15.85 as const; // +24 dB cap

export const DEFAULT_ZOOM_PX_PER_SEC = 48 as const;
export const MIN_ZOOM_PX_PER_SEC = 6 as const;
export const MAX_ZOOM_PX_PER_SEC = 240 as const;

export const MAX_WAVEFORM_CANVAS_WIDTH_PX = 4096 as const;

export const MP3_BITRATE_OPTIONS: readonly Mp3BitrateKbps[] = [128, 192, 320] as const;
export const DEFAULT_MP3_BITRATE_KBPS: Mp3BitrateKbps = 192;
export const DEFAULT_AUDIO_SAMPLE_RATE = 44100 as const;

export const ACCEPTED_AUDIO_AND_VIDEO_MIME =
  'audio/mpeg,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a,audio/ogg,audio/flac,audio/webm,video/mp4,video/quicktime,.mp3,.wav,.m4a,.ogg,.flac,.mp4,.mov' as const;

/**
 * Editorial Obsidian Console 12-track muted mineral/earth/metallic palette.
 * Strictly zero violet, purple, magenta, or neon cyan per DESIGN.md.
 */
export const AUDIO_TRACK_PALETTE = [
  '#D4A373', // 1. Warm Amber (matches Video BGM token)
  '#7B9683', // 2. Sage Moss
  '#9FB3C8', // 3. Cool Slate (matches Video Overlay token)
  '#C9826B', // 4. Terracotta
  '#C7B28E', // 5. Warm Sand
  '#7E97A6', // 6. Steel Blue
  '#8EA07B', // 7. Olive Leaf
  '#B8836B', // 8. Brushed Copper
  '#9DA5B4', // 9. Pewter Silver
  '#C9A461', // 10. Muted Ochre
  '#6B8E85', // 11. Deep Pine
  '#D4CFC7', // 12. Studio Ivory Warm
] as const;

export const DEFAULT_THREE_BAND_EQ: Readonly<ThreeBandEq> = {
  lowDb: 0,
  midDb: 0,
  highDb: 0,
} as const;

export function createDefaultEq(): ThreeBandEq {
  return {
    lowDb: DEFAULT_THREE_BAND_EQ.lowDb,
    midDb: DEFAULT_THREE_BAND_EQ.midDb,
    highDb: DEFAULT_THREE_BAND_EQ.highDb,
  };
}

export function getTrackColorByIndex(index: number): string {
  const safe = Math.abs(Math.floor(index)) % AUDIO_TRACK_PALETTE.length;
  return AUDIO_TRACK_PALETTE[safe];
}

export function createDefaultAudioTrack(
  index: number,
  idOverride?: string,
  nameOverride?: string,
): AudioTrack {
  const oneBased = index + 1;
  return {
    id: idOverride ?? `track_${oneBased}_${Math.random().toString(36).slice(2, 7)}`,
    name: nameOverride ?? `音軌 ${oneBased}`,
    colorHex: getTrackColorByIndex(index),
    volume: 1.0,
    pan: 0,
    muted: false,
    solo: false,
    eq: createDefaultEq(),
  };
}

export function createEmptyAudioProjectPayload(): AudioProjectPayload {
  return {
    tracks: [createDefaultAudioTrack(0, 'track_1', '音軌 1')],
    clips: [],
    masterVolume: 1.0,
  };
}
