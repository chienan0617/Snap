// @vitest-environment jsdom
import { createElement, StrictMode } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createProjectRepository } from '../../hub/storage/projectRepository';
import { SpeedCurveEditor } from '../components/SpeedCurveEditor';
import { VideoPreviewStage } from '../components/VideoPreviewStage';
import { VideoPlaybackEngine } from '../engine/videoPlaybackEngine';
import {
  cancelPendingVideoAutoSave,
  configureVideoStorePersistence,
  useVideoStore,
} from '../store/useVideoStore';
import type { VideoClip } from '../types/video.types';

function createSampleClip(
  overrides: Partial<Omit<VideoClip, 'timelineStartMs'>> = {},
): Omit<VideoClip, 'timelineStartMs'> {
  return {
    id: overrides.id ?? 'clip-ui-1',
    mediaAssetId: overrides.mediaAssetId ?? 'asset-ui-1',
    fileName: overrides.fileName ?? 'demo.mp4',
    sourceWidth: overrides.sourceWidth ?? 1080,
    sourceHeight: overrides.sourceHeight ?? 1920,
    sourceDurationMs: overrides.sourceDurationMs ?? 8000,
    trimStartMs: overrides.trimStartMs ?? 0,
    trimEndMs: overrides.trimEndMs ?? 8000,
    speed: overrides.speed ?? 1,
    volume: overrides.volume ?? 1,
    muted: overrides.muted ?? false,
    thumbnails: overrides.thumbnails ?? [],
  };
}

describe('SpeedCurveEditor & VideoPreviewStage UI integration', () => {
  beforeEach(() => {
    cancelPendingVideoAutoSave();
    const memoryRepo = createProjectRepository({ photoDraftsBridge: null, forceMemory: true });
    configureVideoStorePersistence({ repository: memoryRepo, autoSaveEnabled: false });
    useVideoStore.getState().initProject('video_ui_test', '曲線測試');
    useVideoStore.getState().addVideoClip(createSampleClip());
    useVideoStore.getState().setClipSpeedCurveEnabled('clip-ui-1', true);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('adds nodes via button and direct SVG click, adjusts speed, deletes interior nodes, and applies presets', () => {
    const TestHost = () => {
      const clip = useVideoStore((s) => s.payload.clips[0]);
      const currentTimeMs = useVideoStore((s) => s.currentTimeMs);
      if (!clip) return null;
      return createElement(SpeedCurveEditor, { clip, currentTimeMs });
    };

    render(createElement(StrictMode, null, createElement(TestHost)));

    expect(screen.getByTestId('speed-curve-node-count').textContent).toContain('2/12');

    // 1. Add node via manual "+ 新增節點" button
    fireEvent.click(screen.getByTestId('add-speed-node-btn'));
    expect(screen.getByTestId('speed-curve-node-count').textContent).toContain('3/12');

    // 2. Add node by clicking directly on the SVG curve canvas (upper-right plot area -> fast speed)
    const svg = screen.getByTestId('speed-curve-svg');
    vi.spyOn(svg, 'getBoundingClientRect').mockReturnValue({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 280,
      bottom: 164,
      width: 280,
      height: 164,
      toJSON: () => ({}),
    });
    Object.defineProperty(svg, 'setPointerCapture', { value: vi.fn(), configurable: true });
    Object.defineProperty(svg, 'hasPointerCapture', { value: () => false, configurable: true });
    Object.defineProperty(svg, 'releasePointerCapture', { value: vi.fn(), configurable: true });

    fireEvent.pointerDown(svg, {
      clientX: 210,
      clientY: 36,
      button: 0,
      pointerId: 1,
      pointerType: 'mouse',
    });
    fireEvent.pointerUp(svg, {
      clientX: 210,
      clientY: 36,
      button: 0,
      pointerId: 1,
      pointerType: 'mouse',
    });
    expect(screen.getByTestId('speed-curve-node-count').textContent).toContain('4/12');

    // Fast node should shorten total effective clip duration below original 8000ms
    expect(useVideoStore.getState().totalDurationMs).toBeLessThan(8000);

    // 3. Delete the newly selected interior node
    fireEvent.click(screen.getByTestId('delete-speed-node-btn'));
    expect(screen.getByTestId('speed-curve-node-count').textContent).toContain('3/12');

    // 4. Apply "英雄時刻" preset (5 nodes)
    fireEvent.click(screen.getByRole('button', { name: '英雄時刻' }));
    expect(screen.getByTestId('speed-curve-node-count').textContent).toContain('5/12');
    expect(useVideoStore.getState().payload.clips[0].speedCurve?.presetId).toBe('hero');
  });

  it('mounts preview canvas onto VideoPlaybackEngine when first clip is imported into an empty project', () => {
    // Reset to empty project (0 clips -> dropzone rendered, canvas absent)
    useVideoStore.getState().initProject('video_empty_to_clip', '空專案匯入');
    const engine = new VideoPlaybackEngine();
    const mountSpy = vi.spyOn(engine, 'mount');
    const seekSpy = vi.spyOn(engine, 'seekTo').mockResolvedValue(undefined);

    render(
      createElement(
        StrictMode,
        null,
        createElement(VideoPreviewStage, {
          engine,
          isImporting: false,
          onImportFiles: vi.fn(),
          onRequestFilePicker: vi.fn(),
          onTogglePlay: vi.fn(),
          onStepFrame: vi.fn(),
        }),
      ),
    );

    // No clips yet -> canvas not in DOM, engine.mount not called
    expect(mountSpy).not.toHaveBeenCalled();

    // Import first clip -> hasClips flips false -> true -> canvas mounts onto engine!
    act(() => {
      useVideoStore.getState().addVideoClip(createSampleClip({ id: 'first-clip' }));
    });

    expect(mountSpy).toHaveBeenCalled();
    expect(seekSpy).toHaveBeenCalled();

    engine.dispose();
  });
});
