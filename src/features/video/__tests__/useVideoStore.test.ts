import { beforeEach, describe, expect, it } from 'vitest';
import { createProjectRepository } from '../../hub/storage/projectRepository';
import {
  cancelPendingVideoAutoSave,
  configureVideoStorePersistence,
  useVideoStore,
} from '../store/useVideoStore';
import type { TimelineOverlayItem, VideoClip } from '../types/video.types';

function createSampleClip(overrides: Partial<Omit<VideoClip, 'timelineStartMs'>> = {}): Omit<VideoClip, 'timelineStartMs'> {
  return {
    id: overrides.id ?? 'clip-1',
    mediaAssetId: overrides.mediaAssetId ?? 'asset-1',
    fileName: overrides.fileName ?? 'sample.mp4',
    sourceWidth: overrides.sourceWidth ?? 1080,
    sourceHeight: overrides.sourceHeight ?? 1920,
    sourceDurationMs: overrides.sourceDurationMs ?? 6000,
    trimStartMs: overrides.trimStartMs ?? 0,
    trimEndMs: overrides.trimEndMs ?? 6000,
    speed: overrides.speed ?? 1,
    volume: overrides.volume ?? 1,
    muted: overrides.muted ?? false,
    thumbnails: overrides.thumbnails ?? ['data:image/jpeg;base64,thumb'],
  };
}

describe('useVideoStore', () => {
  beforeEach(() => {
    cancelPendingVideoAutoSave();
    const memoryRepo = createProjectRepository({ photoDraftsBridge: null, forceMemory: true });
    configureVideoStorePersistence({ repository: memoryRepo, autoSaveEnabled: false });
    useVideoStore.getState().initProject('video_test_1', '測試專案');
  });

  it('supports Split -> Undo -> Redo and preserves exact durations', () => {
    const store = useVideoStore.getState();
    const added = store.addVideoClip(createSampleClip({ id: 'c1', sourceDurationMs: 6000, trimEndMs: 6000 }));
    expect(added.ok).toBe(true);
    expect(useVideoStore.getState().totalDurationMs).toBe(6000);

    useVideoStore.getState().setCurrentTimeMs(2500);
    const splitRes = useVideoStore.getState().splitSelectedClip();
    expect(splitRes.ok).toBe(true);
    expect(useVideoStore.getState().payload.clips).toHaveLength(2);
    expect(useVideoStore.getState().totalDurationMs).toBe(6000);

    expect(useVideoStore.getState().undo()).toBe(true);
    expect(useVideoStore.getState().payload.clips).toHaveLength(1);

    expect(useVideoStore.getState().redo()).toBe(true);
    expect(useVideoStore.getState().payload.clips).toHaveLength(2);
  });

  it('rejects speed slowdown that would push timeline past 10 minutes (EC-02)', () => {
    const res = useVideoStore
      .getState()
      .addVideoClip(createSampleClip({ id: 'long', sourceDurationMs: 240_000, trimEndMs: 240_000 }));
    expect(res.ok).toBe(true);

    // 240s at 0.25x = 960s (> 600s limit)
    const speedRes = useVideoStore.getState().setClipSpeed('long', 0.25);
    expect(speedRes.ok).toBe(false);
    if (!speedRes.ok) {
      expect(speedRes.error.code).toBe('DURATION_EXCEEDED');
    }
    expect(useVideoStore.getState().payload.clips[0].speed).toBe(1);
  });

  it('resets playhead to 0 and stops playback when deleting the last clip', () => {
    useVideoStore.getState().addVideoClip(createSampleClip({ id: 'only' }));
    useVideoStore.getState().setCurrentTimeMs(3000);
    useVideoStore.getState().setIsPlaying(true);

    useVideoStore.getState().removeClip('only');
    const after = useVideoStore.getState();
    expect(after.payload.clips).toHaveLength(0);
    expect(after.totalDurationMs).toBe(0);
    expect(after.currentTimeMs).toBe(0);
    expect(after.isPlaying).toBe(false);
  });

  it('clamps overlay time ranges and persists project record via flushAutoSave', async () => {
    const memoryRepo = createProjectRepository({ photoDraftsBridge: null, forceMemory: true });
    configureVideoStorePersistence({ repository: memoryRepo, autoSaveEnabled: false });

    useVideoStore.getState().addVideoClip(createSampleClip({ id: 'c1', sourceDurationMs: 5000, trimEndMs: 5000 }));

    const overlay: TimelineOverlayItem = {
      id: 'ov-1',
      kind: 'text',
      startMs: 1000,
      endMs: 9000, // exceeds 5000ms timeline
      x: 0.5,
      y: 0.5,
      scale: 1,
      rotationDeg: 0,
      opacity: 1,
      payload: {
        type: 'text',
        text: 'CA Studio',
        fontId: 'sans',
        fontFamily: 'sans-serif',
        fontSize: 48,
        color: '#FFFFFF',
        bgColor: null,
        styleVariant: 'glass',
      },
    };
    useVideoStore.getState().addOverlay(overlay);
    const savedOv = useVideoStore.getState().payload.overlays[0];
    expect(savedOv.startMs).toBe(1000);
    expect(savedOv.endMs).toBe(5000);

    useVideoStore.getState().updateOverlay('ov-1', { startMs: 1200, endMs: 3200 });
    expect(useVideoStore.getState().payload.overlays[0].startMs).toBe(1200);
    expect(useVideoStore.getState().payload.overlays[0].endMs).toBe(3200);

    // Watermark defaults to false per confirmed user preference
    expect(useVideoStore.getState().payload.watermarkEnabled).toBe(false);

    await useVideoStore.getState().flushAutoSave();
    const persisted = await memoryRepo.getById('video_test_1');
    expect(persisted).not.toBeNull();
    expect(persisted?.durationMs).toBe(5000);
    expect(persisted?.kind).toBe('video');
  });
});
