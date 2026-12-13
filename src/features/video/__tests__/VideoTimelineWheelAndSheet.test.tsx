// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createProjectRepository } from '../../hub/storage/projectRepository';
import { VideoTimeline } from '../components/VideoTimeline';
import { VideoToolDock } from '../components/VideoToolDock';
import {
  cancelPendingVideoAutoSave,
  configureVideoStorePersistence,
  useVideoStore,
} from '../store/useVideoStore';

describe('VideoTimeline wheel zoom & non-blocking mobile bottom sheet', () => {
  beforeEach(() => {
    cancelPendingVideoAutoSave();
    const memoryRepo = createProjectRepository({ photoDraftsBridge: null, forceMemory: true });
    configureVideoStorePersistence({ repository: memoryRepo, autoSaveEnabled: false });
    useVideoStore.getState().initProject('video_ui_test', 'UI 測試');
    useVideoStore.getState().addVideoClip({
      id: 'c1',
      mediaAssetId: 'a1',
      fileName: 'clip1.mp4',
      sourceWidth: 1080,
      sourceHeight: 1920,
      sourceDurationMs: 10_000,
      trimStartMs: 0,
      trimEndMs: 10_000,
      speed: 1,
      volume: 1,
      muted: false,
      thumbnails: [],
    });
  });

  it('zooms timeline in and out on mouse wheel over timeline scroll viewport', () => {
    render(
      <VideoTimeline
        onSeek={vi.fn()}
        onRequestImportVideo={vi.fn()}
      />,
    );

    const viewport = screen.getByTestId('timeline-scroll-viewport');
    const initialZoom = useVideoStore.getState().timelineZoomPxPerSec;

    // Scroll up (negative deltaY) zooms in
    const wheelUp = new WheelEvent('wheel', {
      deltaY: -120,
      clientX: 180,
      bubbles: true,
      cancelable: true,
    });
    viewport.dispatchEvent(wheelUp);
    const zoomedIn = useVideoStore.getState().timelineZoomPxPerSec;
    expect(zoomedIn).toBeGreaterThan(initialZoom);
    expect(wheelUp.defaultPrevented).toBe(true);

    // Scroll down (positive deltaY) zooms out
    const wheelDown = new WheelEvent('wheel', {
      deltaY: 240,
      clientX: 180,
      bubbles: true,
      cancelable: true,
    });
    viewport.dispatchEvent(wheelDown);
    const zoomedOut = useVideoStore.getState().timelineZoomPxPerSec;
    expect(zoomedOut).toBeLessThan(zoomedIn);
  });

  it('renders mobile bottom sheet strictly in-flow (not position: fixed) so it never blocks preview', () => {
    const onToggleOpen = vi.fn();
    render(
      <VideoToolDock
        isMobile={true}
        isImporting={false}
        activeTab="edit"
        onChangeActiveTab={vi.fn()}
        mobileDrawerOpen={true}
        onChangeMobileDrawerOpen={onToggleOpen}
        mobileSheetHeightPx={260}
        mobileSheetMinHeightPx={180}
        mobileSheetMaxHeightPx={320}
        onChangeMobileSheetHeightPx={vi.fn()}
        cutoutStickers={[]}
        sharedBgmList={[]}
        onSelectSharedBgm={vi.fn()}
        onDeleteSharedBgm={vi.fn()}
        onReadSharedBgmUrl={vi.fn().mockResolvedValue(null)}
        onRequestImportVideo={vi.fn()}
        onRequestImportAudio={vi.fn()}
        onRequestImportStickerImage={vi.fn()}
        onOpenAdjustDarkroom={vi.fn()}
      />,
    );

    const sheet = screen.getByTestId('video-mobile-sheet');
    expect(sheet.className).not.toContain('fixed');
    expect(sheet.className).toContain('relative');
    expect(sheet.className).toContain('shrink-0');

    // Clicking collapse button closes sheet cleanly
    fireEvent.click(screen.getByLabelText('收合工具抽屜並顯示完整時間軸'));
    expect(onToggleOpen).toHaveBeenCalledWith(false);
  });
});
