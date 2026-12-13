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
  ClipTransform,
  ExportBackend,
  ExportFps,
  ExportResolution,
  ExportStage,
  KeyframePoint,
  KeyframeTrack,
  OverlayAnimationType,
  PipBlendMode,
  PipClipReserved,
  PipMaskShape,
  PipMediaKind,
  PipOverlayClip,
  Result,
  SelectedTimelineItem,
  SpeedCurveConfig,
  SpeedCurvePoint,
  SpeedCurvePresetId,
  StickerOverlayPayload,
  SubtitleCue,
  SubtitleStyleConfig,
  SubtitleStylePreset,
  TextOverlayPayload,
  TimelineMarker,
  TimelineOverlayItem,
  TransitionSpec,
  TransitionType,
  VideoClip,
  VideoEffectCategory,
  VideoEffectClip,
  VideoEffectId,
  VideoError,
  VideoErrorCode,
  VideoExportOptions,
  VideoExportResult,
  VideoExportUiState,
  VideoFitMode,
  VideoProjectPayload,
  VideoTextAlign,
  VideoTextStyleVariant,
  VideoToolTab,
  WidgetStickerOverlayPayload,
} from './types/video.types';
