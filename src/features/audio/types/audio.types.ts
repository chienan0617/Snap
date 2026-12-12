export type Result<T, E = AudioError> =
  | { ok: true; value: T }
  | { ok: false; error: E };

export interface ThreeBandEq {
  /** 120 Hz lowshelf gain in dB, [-12, 12], default 0 */
  lowDb: number;
  /** 1000 Hz peaking gain in dB, [-12, 12], default 0 */
  midDb: number;
  /** 8000 Hz highshelf gain in dB, [-12, 12], default 0 */
  highDb: number;
}

export interface AudioClip {
  id: string;
  trackId: string;
  mediaAssetId: string;
  fileName: string;
  sourceDurationMs: number;
  /** >= 0, < trimEndMs (ms) */
  trimStartMs: number;
  /** <= sourceDurationMs (ms) */
  trimEndMs: number;
  /** Free placement on track in ms (>= 0, no overlap within same track) */
  timelineStartMs: number;
  /** Playback rate multiplier in [0.5, 2.0], default 1.0 */
  speed: number;
  /** Fade-in duration in ms, [0, effectiveDurationMs / 2], default 0 */
  fadeInMs: number;
  /** Fade-out duration in ms, [0, effectiveDurationMs / 2], default 0 */
  fadeOutMs: number;
  /** When true, applies target -1 dBFS gain derived from peakAmplitude */
  normalized: boolean;
  /** Precomputed global max absolute amplitude in [0, 1] during ingest */
  peakAmplitude: number;
}

export interface AudioTrack {
  id: string;
  /** Display name e.g. "音軌 1" */
  name: string;
  /** Subtle Editorial Obsidian mineral/earth accent hex */
  colorHex: string;
  /** Linear gain in [0, 2.0], default 1.0 (0 dB) */
  volume: number;
  /** Stereo pan in [-1.0, 1.0], default 0 */
  pan: number;
  muted: boolean;
  solo: boolean;
  eq: ThreeBandEq;
}

export interface AudioProjectPayload {
  /** 1..12 tracks */
  tracks: AudioTrack[];
  clips: AudioClip[];
  /** Master gain in [0, 1.5], default 1.0 */
  masterVolume: number;
}

export interface WaveformPeaks {
  /** default 100 (desktop) or 50 (mobile long-form) */
  peaksPerSecond: number;
  minPeaks: Float32Array;
  maxPeaks: Float32Array;
  durationMs: number;
}

export interface IngestedAudioAsset {
  mediaAssetId: string;
  fileName: string;
  durationMs: number;
  sampleRate: number;
  numberOfChannels: number;
  sizeBytes: number;
  peaks: WaveformPeaks;
  peakAmplitude: number;
  extractedFromVideo: boolean;
}

export type AudioExportFormat = 'wav' | 'mp3';
export type Mp3BitrateKbps = 128 | 192 | 320;
export type AudioExportStage = 'mixing' | 'encoding' | 'saving';

export interface AudioExportOptions {
  format: AudioExportFormat;
  /** Ignored when format === 'wav' */
  mp3BitrateKbps: Mp3BitrateKbps;
  /** Default 44100 */
  sampleRate: 44100 | 48000;
  fileName: string;
  saveToVideoBgmLibrary: boolean;
  onProgress: (percent: number, stage: AudioExportStage) => void;
  signal: AbortSignal;
}

export interface AudioExportResult {
  blob: Blob;
  fileName: string;
  mimeType: 'audio/wav' | 'audio/mpeg';
  durationMs: number;
  sharedBgmId?: string;
}

export type AudioExportUiStatus = 'idle' | 'running' | 'done' | 'cancelled' | 'error';

export interface AudioExportUiState {
  status: AudioExportUiStatus;
  progress: number;
  stage: AudioExportStage;
  error: AudioError | null;
  result: AudioExportResult | null;
}

export type AudioErrorCode =
  | 'FILE_TOO_LARGE'
  | 'TRACK_LIMIT_EXCEEDED'
  | 'DURATION_EXCEEDED'
  | 'CLIP_OVERLAP_CONFLICT'
  | 'AUDIO_DECODE_FAILED'
  | 'EXPORT_ABORTED'
  | 'ENCODER_WORKER_FAILED'
  | 'STORAGE_QUOTA_EXCEEDED'
  | 'INVALID_OPERATION';

export interface AudioError {
  code: AudioErrorCode;
  message: string;
  recoverable: boolean;
}

export interface Mp3WorkerEncodeRequest {
  type: 'ENCODE';
  jobId: string;
  channels: 1 | 2;
  sampleRate: number;
  bitrateKbps: Mp3BitrateKbps;
  leftPcm: Int16Array;
  rightPcm: Int16Array | null;
}

export type Mp3WorkerRequest = Mp3WorkerEncodeRequest;

export type Mp3WorkerResponse =
  | { type: 'PROGRESS'; jobId: string; percent: number }
  | { type: 'DONE'; jobId: string; mp3Buffer: ArrayBuffer }
  | { type: 'ERROR'; jobId: string; message: string };

/** Minimal structural subset of Web Audio's AudioBuffer for pure unit-testable DSP & encoding */
export interface AudioBufferLike {
  readonly sampleRate: number;
  readonly length: number;
  readonly duration: number;
  readonly numberOfChannels: number;
  getChannelData(channel: number): Float32Array;
}
