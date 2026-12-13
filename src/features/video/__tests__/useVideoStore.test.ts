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

  it('supports speed curve manual node add, drag update, delete, presets, Undo/Redo, and 10-min guard', () => {
    useVideoStore
      .getState()
      .addVideoClip(createSampleClip({ id: 'curve-clip', sourceDurationMs: 10_000, trimEndMs: 10_000 }));

    // Enable curve mode
    const enableRes = useVideoStore.getState().setClipSpeedCurveEnabled('curve-clip', true);
    expect(enableRes.ok).toBe(true);
    expect(useVideoStore.getState().payload.clips[0].speedCurve?.enabled).toBe(true);
    expect(useVideoStore.getState().payload.clips[0].speedCurve?.points).toHaveLength(2);

    // Manually add a node at 50% with 2.0x speed -> total effective duration should shorten (< 10,000ms)
    const addRes = useVideoStore
      .getState()
      .addClipSpeedCurvePoint('curve-clip', { position: 0.5, speed: 2.0 });
    expect(addRes.ok).toBe(true);
    if (!addRes.ok) return;
    expect(useVideoStore.getState().payload.clips[0].speedCurve?.points).toHaveLength(3);
    expect(useVideoStore.getState().totalDurationMs).toBeLessThan(10_000);

    // Drag-update the node to 0.5x slow-mo -> total effective duration expands (> 10,000ms)
    const updRes = useVideoStore
      .getState()
      .updateClipSpeedCurvePoint('curve-clip', addRes.value.id, { position: 0.45, speed: 0.5 }, true);
    expect(updRes.ok).toBe(true);
    expect(useVideoStore.getState().totalDurationMs).toBeGreaterThan(10_000);

    // Undo restores prior faster curve state
    expect(useVideoStore.getState().undo()).toBe(true);
    expect(useVideoStore.getState().totalDurationMs).toBeLessThan(10_000);

    // Redo restores slow-mo curve state
    expect(useVideoStore.getState().redo()).toBe(true);
    expect(useVideoStore.getState().totalDurationMs).toBeGreaterThan(10_000);

    // Remove the interior node
    const rmRes = useVideoStore
      .getState()
      .removeClipSpeedCurvePoint('curve-clip', addRes.value.id);
    expect(rmRes.ok).toBe(true);
    expect(useVideoStore.getState().payload.clips[0].speedCurve?.points).toHaveLength(2);

    // Apply preset
    const presetRes = useVideoStore.getState().applyClipSpeedCurvePreset('curve-clip', 'hero');
    expect(presetRes.ok).toBe(true);
    expect(useVideoStore.getState().payload.clips[0].speedCurve?.presetId).toBe('hero');
    expect(useVideoStore.getState().payload.clips[0].speedCurve?.points).toHaveLength(5);

    // Rejects curve slowdown exceeding 10-minute (600,000 ms) guardrail
    useVideoStore.getState().removeClip('curve-clip');
    useVideoStore
      .getState()
      .addVideoClip(createSampleClip({ id: 'long-curve', sourceDurationMs: 260_000, trimEndMs: 260_000 }));
    useVideoStore.getState().setClipSpeedCurveEnabled('long-curve', true);
    const startPtId = useVideoStore.getState().payload.clips[0].speedCurve!.points[0].id;
    const endPtId = useVideoStore.getState().payload.clips[0].speedCurve!.points[1].id;
    useVideoStore.getState().updateClipSpeedCurvePoint('long-curve', startPtId, { speed: 0.35 }, true);
    const overLimit = useVideoStore
      .getState()
      .updateClipSpeedCurvePoint('long-curve', endPtId, { speed: 0.25 }, true);
    expect(overLimit.ok).toBe(false);
    if (!overLimit.ok) {
      expect(overLimit.error.code).toBe('DURATION_EXCEEDED');
    }
  });

  it('supports duplicate, quick trim, clip transform, transitions, audio fades, markers, and wide zoom', () => {
    useVideoStore.getState().addVideoClip(createSampleClip({ id: 'c1', sourceDurationMs: 6000, trimEndMs: 6000 }));
    useVideoStore.getState().addVideoClip(createSampleClip({ id: 'c2', sourceDurationMs: 4000, trimEndMs: 4000 }));

    // Wide timeline zoom bounds [10..400]
    useVideoStore.getState().setTimelineZoomPxPerSec(320);
    expect(useVideoStore.getState().timelineZoomPxPerSec).toBe(320);
    useVideoStore.getState().setTimelineZoomPxPerSec(5);
    expect(useVideoStore.getState().timelineZoomPxPerSec).toBe(10);
    useVideoStore.getState().setTimelineZoomPxPerSec(999);
    expect(useVideoStore.getState().timelineZoomPxPerSec).toBe(400);

    // Clip transform & reset
    useVideoStore.getState().setClipTransform('c1', { fitMode: 'cover', rotationDeg: 90, flipH: true, scale: 1.5 });
    expect(useVideoStore.getState().payload.clips[0].transform).toMatchObject({
      fitMode: 'cover',
      rotationDeg: 90,
      flipH: true,
      scale: 1.5,
    });
    useVideoStore.getState().resetClipTransform('c1');
    expect(useVideoStore.getState().payload.clips[0].transform?.fitMode).toBe('contain');
    expect(useVideoStore.getState().payload.clips[0].transform?.rotationDeg).toBe(0);

    // Transitions & apply to all cuts
    useVideoStore.getState().setClipTransition('c1', { type: 'slide-left', durationMs: 700 });
    expect(useVideoStore.getState().payload.clips[0].transitionOut).toEqual({
      type: 'slide-left',
      durationMs: 700,
    });

    // Duplicate clip & apply transition to all cuts
    const dupRes = useVideoStore.getState().duplicateClip('c1');
    expect(dupRes.ok).toBe(true);
    expect(useVideoStore.getState().payload.clips).toHaveLength(3);
    useVideoStore.getState().applyTransitionToAllClips({ type: 'crossfade', durationMs: 500 });
    expect(useVideoStore.getState().payload.clips[0].transitionOut?.type).toBe('crossfade');
    expect(useVideoStore.getState().payload.clips[1].transitionOut?.type).toBe('crossfade');
    expect(useVideoStore.getState().payload.clips[2].transitionOut).toBeUndefined();

    // Audio fade-in / fade-out
    useVideoStore.getState().setClipAudio('c1', { fadeInMs: 800, fadeOutMs: 600 });
    expect(useVideoStore.getState().payload.clips[0].fadeInMs).toBe(800);
    expect(useVideoStore.getState().payload.clips[0].fadeOutMs).toBe(600);

    // Markers add / remove
    const mk = useVideoStore.getState().addMarker(2400, '副歌進點');
    expect(useVideoStore.getState().payload.markers).toHaveLength(1);
    expect(useVideoStore.getState().payload.markers?.[0].label).toBe('副歌進點');
    useVideoStore.getState().removeMarker(mk.id);
    expect(useVideoStore.getState().payload.markers).toHaveLength(0);
  });

  it('supports PiP overlays, visual effects, subtitles, and photo-editor widget stickers with Undo/Redo', () => {
    useVideoStore.getState().addVideoClip(createSampleClip({ id: 'c1', sourceDurationMs: 8000, trimEndMs: 8000 }));

    // PiP Overlay (重疊)
    useVideoStore.getState().addPipClip({
      id: 'pip-1',
      mediaAssetId: 'pip-asset-1',
      mediaKind: 'image',
      fileName: 'overlay.png',
      sourceWidth: 800,
      sourceHeight: 800,
      sourceDurationMs: 0,
      trimStartMs: 0,
      startMs: 500,
      endMs: 4000,
      x: 0.5,
      y: 0.5,
      scale: 0.45,
      rotationDeg: 0,
      opacity: 1,
      maskShape: 'circle',
      blendMode: 'screen',
      volume: 0,
      muted: true,
      borderEnabled: true,
      shadowEnabled: true,
    });
    expect(useVideoStore.getState().payload.pipTracks).toHaveLength(1);
    expect(useVideoStore.getState().selectedItem).toEqual({ kind: 'pip', id: 'pip-1' });
    useVideoStore.getState().duplicatePipClip('pip-1');
    expect(useVideoStore.getState().payload.pipTracks).toHaveLength(2);
    useVideoStore.getState().removePipClip('pip-1');
    expect(useVideoStore.getState().payload.pipTracks).toHaveLength(1);

    // Visual Effects (特效)
    useVideoStore.getState().addEffectClip({
      id: 'fx-1',
      effectId: 'vhs',
      label: '復古 VHS',
      startMs: 1000,
      endMs: 4000,
      intensity: 75,
      speed: 1.2,
    });
    expect(useVideoStore.getState().payload.effects).toHaveLength(1);
    useVideoStore.getState().updateEffectClip('fx-1', { intensity: 90 });
    expect(useVideoStore.getState().payload.effects[0].intensity).toBe(90);

    // Subtitles (字幕)
    useVideoStore.getState().addSubtitleCue({
      id: 'sub-1',
      text: '第一句字幕',
      startMs: 500,
      endMs: 2500,
    });
    useVideoStore.getState().setSubtitleStyle({ preset: 'yellow-cinema', fontSize: 48 });
    expect(useVideoStore.getState().payload.subtitles).toHaveLength(1);
    expect(useVideoStore.getState().payload.subtitleStyle.preset).toBe('yellow-cinema');
    expect(useVideoStore.getState().payload.subtitleStyle.fontSize).toBe(48);

    // Photo-editor interactive widget-sticker (共用圖片編輯貼圖庫)
    useVideoStore.getState().addOverlay({
      id: 'wgt-1',
      kind: 'widget-sticker',
      startMs: 1000,
      endMs: 4000,
      x: 0.5,
      y: 0.4,
      scale: 1,
      rotationDeg: 0,
      opacity: 1,
      payload: {
        type: 'widget-sticker',
        kind: 'location',
        theme: 'glass',
        title: '台北 · 大安區',
        subtitle: '',
        optionB: '',
        progress: 50,
        accentColor: '#3B4558',
        coverImageSrc: null,
      },
    });
    expect(useVideoStore.getState().payload.overlays).toHaveLength(1);
    expect(useVideoStore.getState().payload.overlays[0].payload.type).toBe('widget-sticker');

    // Undo removes widget-sticker cleanly
    expect(useVideoStore.getState().undo()).toBe(true);
    expect(useVideoStore.getState().payload.overlays).toHaveLength(0);
    expect(useVideoStore.getState().redo()).toBe(true);
    expect(useVideoStore.getState().payload.overlays).toHaveLength(1);
  });

  it('safely hydrates legacy saved video projects lacking effects/subtitles/subtitleStyle fields', () => {
    useVideoStore.getState().loadProject({
      id: 'legacy-proj',
      kind: 'video',
      title: '舊版影片專案',
      thumbnailDataUrl: null,
      durationMs: 4000,
      aspectRatio: '9:16',
      createdAt: 1000,
      updatedAt: 2000,
      schemaVersion: 1,
      payload: {
        aspectRatio: '9:16',
        clips: [createSampleClip({ id: 'legacy-c1', sourceDurationMs: 4000, trimEndMs: 4000 })],
        audioClips: [],
        overlays: [],
      },
    });

    const st = useVideoStore.getState();
    expect(st.payload.pipTracks).toEqual([]);
    expect(st.payload.effects).toEqual([]);
    expect(st.payload.subtitles).toEqual([]);
    expect(st.payload.subtitleStyle.preset).toBe('classic-bar');
  });
});
