import { describe, expect, it, vi } from 'vitest';
import {
  createProjectRepository,
  configureHubRepository,
  registerAudioProjectCleaner,
  useHubStore,
} from '../../hub';
import {
  createEmptyAudioProjectPayload,
  MAX_AUDIO_DURATION_MS,
  MAX_AUDIO_FILE_BYTES,
} from '../constants/audioConfig';
import { AudioExportEngine } from '../engine/audioExportEngine';
import { AudioMediaPool } from '../engine/audioMediaPool';

describe('audio guardrails, export validation & hub tri-mode regression', () => {
  it('blocks files larger than 200 MB with FILE_TOO_LARGE (EC-01)', async () => {
    const pool = new AudioMediaPool();
    const oversizedMockFile = {
      name: 'huge-podcast.wav',
      type: 'audio/wav',
      size: MAX_AUDIO_FILE_BYTES + 1,
      arrayBuffer: async () => new ArrayBuffer(0),
    } as unknown as File;

    const res = await pool.ingestFile('audio_proj_1', oversizedMockFile, false);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe('FILE_TOO_LARGE');
    }
    pool.dispose();
  });

  it('rejects empty, aborted, or >30m projects in AudioExportEngine cleanly', async () => {
    const engine = new AudioExportEngine();
    const controller = new AbortController();

    const emptyRes = await engine.exportMixdown(createEmptyAudioProjectPayload(), () => null, {
      format: 'wav',
      mp3BitrateKbps: 192,
      sampleRate: 44100,
      fileName: 'empty',
      saveToVideoBgmLibrary: false,
      onProgress: () => undefined,
      signal: controller.signal,
    });
    expect(emptyRes.ok).toBe(false);
    if (!emptyRes.ok) expect(emptyRes.error.code).toBe('INVALID_OPERATION');

    const tooLongPayload = createEmptyAudioProjectPayload();
    tooLongPayload.clips.push({
      id: 'c_long',
      trackId: tooLongPayload.tracks[0].id,
      mediaAssetId: 'a1',
      fileName: 'too-long.mp3',
      sourceDurationMs: MAX_AUDIO_DURATION_MS + 5000,
      trimStartMs: 0,
      trimEndMs: MAX_AUDIO_DURATION_MS + 5000,
      timelineStartMs: 0,
      speed: 1.0,
      fadeInMs: 0,
      fadeOutMs: 0,
      normalized: false,
      peakAmplitude: 0.8,
    });

    const longRes = await engine.exportMixdown(tooLongPayload, () => null, {
      format: 'mp3',
      mp3BitrateKbps: 192,
      sampleRate: 44100,
      fileName: 'long',
      saveToVideoBgmLibrary: false,
      onProgress: () => undefined,
      signal: controller.signal,
    });
    expect(longRes.ok).toBe(false);
    if (!longRes.ok) expect(longRes.error.code).toBe('DURATION_EXCEEDED');

    controller.abort();
    const abortedRes = await engine.exportMixdown(tooLongPayload, () => null, {
      format: 'mp3',
      mp3BitrateKbps: 192,
      sampleRate: 44100,
      fileName: 'aborted',
      saveToVideoBgmLibrary: false,
      onProgress: () => undefined,
      signal: controller.signal,
    });
    expect(abortedRes.ok).toBe(false);
    if (!abortedRes.ok) expect(abortedRes.error.code).toBe('EXPORT_ABORTED');
  });

  it('wires Hub tri-mode navigation, shared BGM entry hint, and audio media cleanup', async () => {
    const repo = createProjectRepository({ photoDraftsBridge: null, forceMemory: true });
    configureHubRepository(repo);

    const cleaner = vi.fn(async () => undefined);
    registerAudioProjectCleaner(cleaner);

    const audioId = useHubStore.getState().createNewProject('audio');
    expect(audioId.startsWith('audio_')).toBe(true);
    expect(useHubStore.getState().activeWorkspace).toBe('audio');
    expect(useHubStore.getState().activeProjectId).toBe(audioId);

    // Trigger cross-workspace Video BGM shortcut
    const videoId = useHubStore.getState().openNewVideoWithSharedBgm();
    expect(videoId.startsWith('video_')).toBe(true);
    expect(useHubStore.getState().activeWorkspace).toBe('video');
    expect(useHubStore.getState().pendingVideoEntryHint).toBe('bgm-shared');

    useHubStore.getState().consumePendingVideoEntryHint();
    expect(useHubStore.getState().pendingVideoEntryHint).toBeNull();

    // Deleting an audio project invokes the registered audio OPFS/IDB media cleaner
    await useHubStore.getState().deleteProject(audioId, 'audio');
    expect(cleaner).toHaveBeenCalledWith(audioId);

    registerAudioProjectCleaner(null);
  });
});
