// Public entrypoint for CA Studio Audio Studio (strict AGENTS.md module boundary)
export { AudioStudioPage, type AudioStudioPageProps } from './components/AudioStudioPage';
export { deleteAudioProjectMedia } from './engine/audioMediaPool';
export type {
  AudioClip,
  AudioError,
  AudioErrorCode,
  AudioExportFormat,
  AudioExportOptions,
  AudioExportResult,
  AudioExportStage,
  AudioExportUiState,
  AudioProjectPayload,
  AudioTrack,
  IngestedAudioAsset,
  Mp3BitrateKbps,
  Result,
  ThreeBandEq,
  WaveformPeaks,
} from './types/audio.types';
