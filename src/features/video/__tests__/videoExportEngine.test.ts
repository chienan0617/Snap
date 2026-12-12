import { describe, expect, it, vi } from 'vitest';
import {
  ASPECT_RATIO_DIMENSIONS,
  createEmptyVideoProjectPayload,
  getExportDimensions,
  MAX_PROJECT_DURATION_MS,
} from '../constants/videoConfig';
import { VideoExportEngine } from '../engine/videoExportEngine';
import type { VideoClip, VideoExportOptions } from '../types/video.types';

function makeClip(overrides: Partial<VideoClip> = {}): VideoClip {
  return {
    id: overrides.id ?? 'c1',
    mediaAssetId: overrides.mediaAssetId ?? 'asset-1',
    fileName: overrides.fileName ?? 'clip.mp4',
    sourceWidth: overrides.sourceWidth ?? 1081, // odd source width (EC-08)
    sourceHeight: overrides.sourceHeight ?? 1921, // odd source height (EC-08)
    sourceDurationMs: overrides.sourceDurationMs ?? 3000,
    trimStartMs: overrides.trimStartMs ?? 0,
    trimEndMs: overrides.trimEndMs ?? 3000,
    timelineStartMs: overrides.timelineStartMs ?? 0,
    speed: overrides.speed ?? 1,
    volume: overrides.volume ?? 1,
    muted: overrides.muted ?? false,
    thumbnails: overrides.thumbnails ?? [],
  };
}

function makeOptions(signal: AbortSignal): VideoExportOptions {
  return {
    resolution: '720p',
    fps: 30,
    watermarkEnabled: false,
    onProgress: vi.fn(),
    signal,
  };
}

describe('videoExportEngine', () => {
  it('guarantees even pixel dimensions across all resolution & aspect ratio combinations (EC-08)', () => {
    for (const res of ['720p', '1080p'] as const) {
      for (const ratio of ['9:16', '16:9', '4:5', '1:1'] as const) {
        const dims = getExportDimensions(res, ratio);
        expect(dims.width % 2).toBe(0);
        expect(dims.height % 2).toBe(0);
        expect(dims).toEqual(ASPECT_RATIO_DIMENSIONS[res][ratio]);
      }
    }
  });

  it('rejects empty timeline exports (EC-09)', async () => {
    const engine = new VideoExportEngine({ isWebCodecsAvailable: () => false });
    const controller = new AbortController();
    const payload = createEmptyVideoProjectPayload('9:16');

    const res = await engine.exportProject('proj-empty', payload, makeOptions(controller.signal));
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe('INVALID_OPERATION');
    }
  });

  it('rejects timelines exceeding 10 minutes / 600,000ms (EC-02)', async () => {
    const engine = new VideoExportEngine({ isWebCodecsAvailable: () => false });
    const controller = new AbortController();
    const payload = createEmptyVideoProjectPayload('16:9');
    payload.clips = [
      makeClip({
        id: 'too-long',
        sourceDurationMs: MAX_PROJECT_DURATION_MS + 5000,
        trimEndMs: MAX_PROJECT_DURATION_MS + 5000,
      }),
    ];

    const res = await engine.exportProject('proj-long', payload, makeOptions(controller.signal));
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe('DURATION_EXCEEDED');
    }
  });

  it('aborts cleanly when AbortSignal is already triggered (EC-06)', async () => {
    const engine = new VideoExportEngine({ isWebCodecsAvailable: () => true });
    const controller = new AbortController();
    controller.abort();

    const payload = createEmptyVideoProjectPayload('9:16');
    payload.clips = [makeClip()];

    const res = await engine.exportProject('proj-abort', payload, makeOptions(controller.signal));
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe('EXPORT_ABORTED');
    }
  });

  it('selects mediarecorder fallback backend when VideoEncoder is unavailable (EC-05)', async () => {
    const engine = new VideoExportEngine({ isWebCodecsAvailable: () => false });
    expect(engine.resolveBackend()).toBe('mediarecorder');

    const wcEngine = new VideoExportEngine({ isWebCodecsAvailable: () => true });
    expect(wcEngine.resolveBackend()).toBe('webcodecs');

    // In Node test environment without MediaRecorder/DOM, fallback returns controlled error instead of throwing
    const controller = new AbortController();
    const payload = createEmptyVideoProjectPayload('9:16');
    payload.clips = [makeClip()];
    const res = await engine.exportProject('proj-fb', payload, makeOptions(controller.signal));
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe('WEBCODECS_UNAVAILABLE');
    }
  });
});
