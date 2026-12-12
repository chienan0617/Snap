import { beforeEach, describe, expect, it } from 'vitest';
import {
  MAX_AUDIO_TRACKS,
  MAX_AUDIO_UNDO_STEPS,
  MOBILE_WARN_DURATION_MS,
} from '../constants/audioConfig';
import {
  configureAudioStorePersistence,
  getActiveMediaAssetIds,
  useAudioStore,
} from '../store/useAudioStore';

describe('useAudioStore', () => {
  beforeEach(() => {
    configureAudioStorePersistence({ adapter: null, autoSaveEnabled: false });
    useAudioStore.getState().initProject('audio_test_1', '測試混音');
  });

  it('enforces the 12-track hard limit (EC-02)', () => {
    const store = useAudioStore.getState();
    // Starts with 1 default track -> add 11 more
    for (let i = 2; i <= MAX_AUDIO_TRACKS; i += 1) {
      const res = store.addTrack(`音軌 ${i}`);
      expect(res.ok).toBe(true);
    }
    expect(useAudioStore.getState().payload.tracks).toHaveLength(MAX_AUDIO_TRACKS);

    const overflow = useAudioStore.getState().addTrack('第 13 軌');
    expect(overflow.ok).toBe(false);
    if (!overflow.ok) {
      expect(overflow.error.code).toBe('TRACK_LIMIT_EXCEEDED');
    }
  });

  it('supports Mute/Solo, 3-Band EQ, Split, Undo, and Redo cleanly', () => {
    const firstTrackId = useAudioStore.getState().payload.tracks[0].id;
    const addRes = useAudioStore.getState().addClip({
      id: 'c1',
      trackId: firstTrackId,
      mediaAssetId: 'asset_a',
      fileName: 'podcast.mp3',
      sourceDurationMs: 10_000,
      trimStartMs: 0,
      trimEndMs: 10_000,
      timelineStartMs: 0,
      speed: 1.0,
      fadeInMs: 500,
      fadeOutMs: 500,
      normalized: false,
      peakAmplitude: 0.5,
    });
    expect(addRes.ok).toBe(true);

    useAudioStore.getState().toggleTrackSolo(firstTrackId);
    expect(useAudioStore.getState().payload.tracks[0].solo).toBe(true);

    useAudioStore.getState().updateTrackEq(firstTrackId, { lowDb: 4, highDb: -3 });
    expect(useAudioStore.getState().payload.tracks[0].eq).toEqual({
      lowDb: 4,
      midDb: 0,
      highDb: -3,
    });

    const splitRes = useAudioStore.getState().splitSelectedClip(4_000);
    expect(splitRes.ok).toBe(true);
    expect(useAudioStore.getState().payload.clips).toHaveLength(2);

    // Undo restores single unsplit clip
    expect(useAudioStore.getState().undo()).toBe(true);
    expect(useAudioStore.getState().payload.clips).toHaveLength(1);

    // Redo re-applies split
    expect(useAudioStore.getState().redo()).toBe(true);
    expect(useAudioStore.getState().payload.clips).toHaveLength(2);
  });

  it('trims Undo history stack strictly to 50 steps', () => {
    const trackId = useAudioStore.getState().payload.tracks[0].id;
    for (let i = 1; i <= MAX_AUDIO_UNDO_STEPS + 15; i += 1) {
      useAudioStore.getState().updateTrackMixer(trackId, { volume: (i % 100) / 100 }, true);
    }
    expect(useAudioStore.getState().undoStack.length).toBe(MAX_AUDIO_UNDO_STEPS);
  });

  it('activates mobile performance warning when > 10 minutes on mobile viewport (EC-04)', () => {
    const trackId = useAudioStore.getState().payload.tracks[0].id;
    useAudioStore.getState().setViewportContext(true, 0);
    expect(useAudioStore.getState().mobilePerfWarningVisible).toBe(false);

    const longClipRes = useAudioStore.getState().addClip({
      id: 'long_1',
      trackId,
      mediaAssetId: 'asset_long',
      fileName: 'episode.mp3',
      sourceDurationMs: MOBILE_WARN_DURATION_MS + 30_000,
      trimStartMs: 0,
      trimEndMs: MOBILE_WARN_DURATION_MS + 30_000,
      timelineStartMs: 0,
      speed: 1.0,
      fadeInMs: 0,
      fadeOutMs: 0,
      normalized: false,
      peakAmplitude: 0.6,
    });
    expect(longClipRes.ok).toBe(true);
    expect(useAudioStore.getState().mobilePerfWarningVisible).toBe(true);

    useAudioStore.getState().dismissMobilePerfWarning();
    expect(useAudioStore.getState().mobilePerfWarningVisible).toBe(false);
  });

  it('removes associated clips and tracks active mediaAssetIds when deleting a track', () => {
    const t2Res = useAudioStore.getState().addTrack('音軌 2');
    expect(t2Res.ok).toBe(true);
    if (!t2Res.ok) return;

    useAudioStore.getState().addClip({
      id: 'c_on_t2',
      trackId: t2Res.value.id,
      mediaAssetId: 'asset_orphan',
      fileName: 'bgm.mp3',
      sourceDurationMs: 5_000,
      trimStartMs: 0,
      trimEndMs: 5_000,
      timelineStartMs: 0,
      speed: 1.0,
      fadeInMs: 0,
      fadeOutMs: 0,
      normalized: false,
      peakAmplitude: 0.7,
    });
    expect(getActiveMediaAssetIds(useAudioStore.getState().payload.clips).has('asset_orphan')).toBe(
      true,
    );

    useAudioStore.getState().removeTrack(t2Res.value.id);
    expect(useAudioStore.getState().payload.clips).toHaveLength(0);
    expect(getActiveMediaAssetIds(useAudioStore.getState().payload.clips).has('asset_orphan')).toBe(
      false,
    );
  });
});
