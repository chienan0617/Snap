// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptyVideoProjectPayload } from '../constants/videoConfig';
import type { MediaStorageService } from '../engine/mediaStorage';
import { createSpeedCurveFromPreset } from '../engine/speedCurveMath';
import { VideoPlaybackEngine } from '../engine/videoPlaybackEngine';
import type { VideoClip, VideoProjectPayload } from '../types/video.types';

function makeMockStorage(): MediaStorageService {
  return {
    saveMediaFile: vi.fn(),
    readMediaFile: vi.fn(),
    deleteProjectMedia: vi.fn(async () => undefined),
    extractVideoMetadata: vi.fn(),
    extractAudioMetadata: vi.fn(),
    extractThumbnailsStrip: vi.fn(async () => []),
    getMediaObjectUrl: vi.fn(async (_projectId: string, assetId: string) => ({
      ok: true as const,
      value: `blob:mock/${assetId}`,
    })),
  };
}

function makeClip(overrides: Partial<VideoClip> = {}): VideoClip {
  return {
    id: overrides.id ?? 'clip-1',
    mediaAssetId: overrides.mediaAssetId ?? 'asset-1',
    fileName: overrides.fileName ?? 'test.mp4',
    sourceWidth: overrides.sourceWidth ?? 1280,
    sourceHeight: overrides.sourceHeight ?? 720,
    sourceDurationMs: overrides.sourceDurationMs ?? 4000,
    trimStartMs: overrides.trimStartMs ?? 0,
    trimEndMs: overrides.trimEndMs ?? 4000,
    timelineStartMs: overrides.timelineStartMs ?? 0,
    speed: overrides.speed ?? 1,
    speedCurve: overrides.speedCurve,
    volume: overrides.volume ?? 1,
    muted: overrides.muted ?? false,
    thumbnails: overrides.thumbnails ?? [],
  };
}

describe('VideoPlaybackEngine', () => {
  let rafCallbacks: Array<(ts: number) => void> = [];
  let nowPerf = 1000;
  let originalCreateElement: typeof document.createElement;
  let createdVideos: HTMLVideoElement[] = [];

  beforeEach(() => {
    rafCallbacks = [];
    nowPerf = 1000;
    createdVideos = [];

    vi.spyOn(performance, 'now').mockImplementation(() => nowPerf);
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined);

    if (typeof URL.revokeObjectURL !== 'function') {
      Object.defineProperty(URL, 'revokeObjectURL', {
        writable: true,
        value: vi.fn(),
      });
    } else {
      vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    }

    originalCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation(((tagName: string) => {
      const el = originalCreateElement(tagName);
      if (tagName.toLowerCase() === 'video') {
        const video = el as HTMLVideoElement;
        Object.defineProperty(video, 'readyState', { configurable: true, value: 4 });
        Object.defineProperty(video, 'duration', { configurable: true, value: 4 });
        Object.defineProperty(video, 'videoWidth', { configurable: true, value: 1280 });
        Object.defineProperty(video, 'videoHeight', { configurable: true, value: 720 });
        Object.defineProperty(video, 'seeking', { configurable: true, value: false });
        let pausedState = true;
        Object.defineProperty(video, 'paused', {
          configurable: true,
          get: () => pausedState,
        });
        video.load = vi.fn();
        video.pause = vi.fn(() => {
          pausedState = true;
        });
        video.play = vi.fn(() => {
          pausedState = false;
          return Promise.resolve();
        });
        createdVideos.push(video);
      }
      if (tagName.toLowerCase() === 'canvas') {
        const canvas = el as HTMLCanvasElement;
        canvas.getContext = vi.fn(() => null) as unknown as typeof canvas.getContext;
      }
      return el;
    }) as typeof document.createElement);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.querySelectorAll('[data-ca-video-media-host="true"]').forEach((n) => n.remove());
  });

  it('deduplicates concurrent syncProject loads, mounts hidden media host, and cleans up on dispose', async () => {
    const storage = makeMockStorage();
    const engine = new VideoPlaybackEngine(storage);
    const canvas = document.createElement('canvas');
    engine.mount(canvas);

    const payload: VideoProjectPayload = {
      ...createEmptyVideoProjectPayload('16:9'),
      clips: [makeClip()],
    };

    // Fire two concurrent syncProject calls (simulating rapid edits/StrictMode)
    const [r1, r2] = await Promise.all([
      engine.syncProject('proj-1', payload),
      engine.syncProject('proj-1', payload),
    ]);

    expect(r1.missingAssetIds).toEqual([]);
    expect(r2.missingAssetIds).toEqual([]);
    expect(storage.getMediaObjectUrl).toHaveBeenCalledTimes(1);
    expect(createdVideos).toHaveLength(1);
    expect(document.querySelector('[data-ca-video-media-host="true"]')).not.toBeNull();

    engine.dispose();
    expect(engine.isDisposed()).toBe(true);
    expect(document.querySelector('[data-ca-video-media-host="true"]')).toBeNull();
  });

  it('plays smoothly, advances time, dynamically updates playbackRate along a speed curve, and stops at end', async () => {
    const storage = makeMockStorage();
    const engine = new VideoPlaybackEngine(storage);
    const canvas = document.createElement('canvas');
    engine.mount(canvas);

    const curve = createSpeedCurveFromPreset('jump-in', true); // 0.5x -> 1.0x -> 3.2x
    const payload: VideoProjectPayload = {
      ...createEmptyVideoProjectPayload('16:9'),
      clips: [makeClip({ speedCurve: curve })],
    };

    await engine.syncProject('proj-curve', payload);
    const video = createdVideos[0];
    expect(video).toBeDefined();

    const ticks: number[] = [];
    const onEnded = vi.fn();

    engine.play((ms) => ticks.push(ms), onEnded, { startTimeMs: 0, payload });
    expect(video.play).toHaveBeenCalledTimes(1);
    const initialRate = video.playbackRate;
    expect(initialRate).toBeCloseTo(0.5, 1);

    // Advance several frames toward the accelerated tail of the clip
    for (let i = 0; i < 60; i += 1) {
      const cb = rafCallbacks.shift();
      if (!cb) break;
      nowPerf += 80;
      cb(nowPerf);
    }

    expect(ticks.length).toBeGreaterThan(10);
    expect(video.playbackRate).toBeGreaterThan(initialRate + 0.5);
    expect(onEnded).toHaveBeenCalledTimes(1);

    engine.dispose();
  });

  it('falls back to muted playback if unmuted video.play() is blocked by browser autoplay policy', async () => {
    const storage = makeMockStorage();
    const engine = new VideoPlaybackEngine(storage);
    const canvas = document.createElement('canvas');
    engine.mount(canvas);

    const payload: VideoProjectPayload = {
      ...createEmptyVideoProjectPayload('16:9'),
      clips: [makeClip()],
    };

    await engine.syncProject('proj-autoplay', payload);
    const video = createdVideos[0];

    let attempt = 0;
    video.muted = false;
    video.play = vi.fn(() => {
      attempt += 1;
      if (attempt === 1) {
        return Promise.reject(new DOMException('Autoplay blocked', 'NotAllowedError'));
      }
      return Promise.resolve();
    });

    engine.play(vi.fn(), vi.fn(), { startTimeMs: 0, payload });
    // Flush promise microtasks for the rejected first play + muted retry
    await Promise.resolve();
    await Promise.resolve();

    expect(video.play).toHaveBeenCalledTimes(2);
    expect(video.muted).toBe(true);

    engine.dispose();
  });

  it('recovers cleanly across React StrictMode dispose -> activate -> mount -> play cycles', async () => {
    const storage = makeMockStorage();
    const engine = new VideoPlaybackEngine(storage);
    const canvas = document.createElement('canvas');
    const payload: VideoProjectPayload = {
      ...createEmptyVideoProjectPayload('16:9'),
      clips: [makeClip()],
    };

    // Simulate StrictMode first mount + immediate cleanup dispose
    engine.activate();
    engine.mount(canvas);
    engine.dispose();
    expect(engine.isDisposed()).toBe(true);

    // Simulate StrictMode second mount
    engine.mount(canvas);
    engine.activate();
    expect(engine.isDisposed()).toBe(false);

    await engine.syncProject('proj-strict', payload);
    const ticks: number[] = [];
    engine.play((ms) => ticks.push(ms), vi.fn(), { startTimeMs: 0, payload });

    const cb = rafCallbacks.shift();
    expect(cb).toBeDefined();
    nowPerf += 50;
    cb?.(nowPerf);

    expect(ticks.length).toBeGreaterThanOrEqual(1);
    expect(ticks[0]).toBeGreaterThan(0);

    engine.dispose();
  });
});
