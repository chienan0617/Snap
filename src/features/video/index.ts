// Public entrypoint for CA Studio Video Editor (AGENTS.md strict module boundary)
import { mediaStorage } from './engine/mediaStorage';

export { VideoStudioPage } from './components/VideoStudioPage';

export async function deleteVideoProjectMedia(projectId: string): Promise<void> {
  await mediaStorage.deleteProjectMedia(projectId);
}

export type {
  AspectRatioId,
  AudioTrackClip,
  BuiltinBgmItem,
  ExportBackend,
  ExportFps,
  ExportResolution,
  ExportStage,
  KeyframePoint,
  KeyframeTrack,
  PipClipReserved,
  Result,
  SelectedTimelineItem,
  StickerOverlayPayload,
  TextOverlayPayload,
  TimelineOverlayItem,
  TransitionSpec,
  VideoClip,
  VideoError,
  VideoErrorCode,
  VideoExportOptions,
  VideoExportResult,
  VideoExportUiState,
  VideoProjectPayload,
  VideoTextStyleVariant,
} from './types/video.types';
