// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createProjectRepository } from '../../hub/storage/projectRepository';
import { VideoTimeline } from '../components/VideoTimeline';
import { VideoDesktopToolRail, VideoToolDock } from '../components/VideoToolDock';
import { VIDEO_TOOL_TABS } from '../constants/videoConfig';
import {
  cancelPendingVideoAutoSave,
  configureVideoStorePersistence,
  useVideoStore,
} from '../store/useVideoStore';
import type { VideoToolTab } from '../types/video.types';

function Harness({ isMobile = false }: { isMobile?: boolean }) {
  const [activeTab, setActiveTab] = useState<VideoToolTab>('edit');
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <div>
      {!isMobile && (
        <VideoDesktopToolRail activeTab={activeTab} onSelectTab={setActiveTab} />
      )}
      <VideoTimeline onSeek={vi.fn()} onRequestImportVideo={vi.fn()} />
      <VideoToolDock
        isMobile={isMobile}
        activeTab={activeTab}
        mobileDrawerOpen={drawerOpen}
        onChangeActiveTab={setActiveTab}
        onChangeMobileDrawerOpen={setDrawerOpen}
        isImporting={false}
        cutoutStickers={[
          {
            id: 'cut-shared-1',
            previewUrl: 'data:image/png;base64,iVBORw0KGgo=',
            width: 256,
            height: 256,
          },
        ]}
        sharedBgmList={[]}
        vaultPhotos={[]}
        onSelectSharedBgm={vi.fn()}
        onDeleteSharedBgm={vi.fn()}
        onReadSharedBgmUrl={vi.fn().mockResolvedValue(null)}
        onImportBuiltinPreset={vi.fn()}
        onRequestImportVideo={vi.fn()}
        onRequestImportAudio={vi.fn()}
        onRequestImportPipVideo={vi.fn()}
        onRequestImportPipImage={vi.fn()}
        onSelectVaultPhoto={vi.fn()}
        onRequestCreateCutout={vi.fn()}
        onRequestImportStickerImage={vi.fn()}
        onDeleteCutoutFromLibrary={vi.fn()}
        onReadImageAsDataUrl={vi.fn().mockResolvedValue(null)}
        onOpenAdjustDarkroom={vi.fn()}
        onSeek={vi.fn()}
      />
    </div>
  );
}

describe('Video Studio 9-tool rail, panels, and photo sticker library integration', () => {
  beforeEach(() => {
    cancelPendingVideoAutoSave();
    const memoryRepo = createProjectRepository({ photoDraftsBridge: null, forceMemory: true });
    configureVideoStorePersistence({ repository: memoryRepo, autoSaveEnabled: false });
    useVideoStore.getState().initProject('video_9tools_test', '九工具測試');
    useVideoStore.getState().addVideoClip({
      id: 'clip-main',
      mediaAssetId: 'asset-main',
      fileName: 'intro.mp4',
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

  it('renders all 9 requested tools in exact order on desktop and exercises core flows', () => {
    render(<Harness isMobile={false} />);

    const expectedLabels = ['編輯', '音樂', '文字', '特效', '重疊', '字幕', '濾鏡', '調整', '貼圖'];
    expect(VIDEO_TOOL_TABS.map((t) => t.label)).toEqual(expectedLabels);

    for (const tab of VIDEO_TOOL_TABS) {
      expect(screen.getByTestId(`video-tool-tab-${tab.id}`)).toBeTruthy();
    }

    // 1. 音樂 -> Built-in BGM & SFX catalog
    fireEvent.click(screen.getByTestId('video-tool-tab-music'));
    fireEvent.click(screen.getByRole('button', { name: '配樂／音效' }));
    expect(screen.getByText('暗房微光氛圍')).toBeTruthy();
    expect(screen.getByText('轉場氣流 Whoosh')).toBeTruthy();

    // 2. 文字 -> Add text overlay
    fireEvent.click(screen.getByTestId('video-tool-tab-text'));
    fireEvent.click(screen.getByRole('button', { name: '新增標題文字' }));
    expect(useVideoStore.getState().payload.overlays).toHaveLength(1);
    expect(useVideoStore.getState().payload.overlays[0].kind).toBe('text');

    // 3. 特效 -> Apply visual effect onto timeline
    fireEvent.click(screen.getByTestId('video-tool-tab-effects'));
    fireEvent.click(screen.getByText('復古 VHS'));
    expect(useVideoStore.getState().payload.effects).toHaveLength(1);
    expect(useVideoStore.getState().payload.effects[0].effectId).toBe('vhs');

    // 4. 重疊 -> PiP video & image buttons present
    fireEvent.click(screen.getByTestId('video-tool-tab-pip'));
    expect(screen.getByRole('button', { name: '新增重疊影片' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '新增重疊圖片' })).toBeTruthy();

    // 5. 字幕 -> Quick add subtitle cue + style presets
    fireEvent.click(screen.getByTestId('video-tool-tab-subtitles'));
    fireEvent.click(screen.getByRole('button', { name: '於目前時間新增字幕' }));
    expect(useVideoStore.getState().payload.subtitles).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: '全域樣式' }));
    fireEvent.click(screen.getByRole('button', { name: '復古黃字' }));
    expect(useVideoStore.getState().payload.subtitleStyle.preset).toBe('yellow-cinema');

    // 6. 濾鏡 -> Apply filter preset
    fireEvent.click(screen.getByTestId('video-tool-tab-filter'));
    fireEvent.click(screen.getByText('底片暖調'));
    expect(useVideoStore.getState().payload.styleFilterId).toBe('warm-film');

    // 7. 調整 -> Inline 15-param sliders & darkroom launcher
    fireEvent.click(screen.getByTestId('video-tool-tab-adjust'));
    expect(screen.getByRole('button', { name: '開啟全螢幕調色暗房' })).toBeTruthy();
    expect(screen.getByLabelText('曝光')).toBeTruthy();

    // 8. 貼圖 -> Shared Photo Editor Cutout Library + Interactive Sticker Cards
    fireEvent.click(screen.getByTestId('video-tool-tab-sticker'));
    expect(screen.getByText('我的去背貼圖（共用修圖庫）')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('套用去背貼圖 1'));
    expect(useVideoStore.getState().payload.overlays).toHaveLength(2);
    expect(useVideoStore.getState().payload.overlays[1].kind).toBe('sticker');

    fireEvent.click(screen.getByRole('button', { name: '互動貼圖卡片' }));
    fireEvent.click(screen.getByText('地點標籤'));
    expect(useVideoStore.getState().payload.overlays).toHaveLength(3);
    expect(useVideoStore.getState().payload.overlays[2].kind).toBe('widget-sticker');
  });

  it('renders all 9 tools in the mobile bottom dock and toggles the in-flow sheet', () => {
    render(<Harness isMobile={true} />);

    for (const tab of VIDEO_TOOL_TABS) {
      expect(screen.getByTestId(`mobile-video-tool-tab-${tab.id}`)).toBeTruthy();
    }

    fireEvent.click(screen.getByTestId('mobile-video-tool-tab-sticker'));
    const sheet = screen.getByTestId('video-mobile-sheet');
    expect(sheet.className).not.toContain('fixed');
    expect(screen.getByText('我的去背貼圖（共用修圖庫）')).toBeTruthy();

    // Tapping the same tab collapses the sheet
    fireEvent.click(screen.getByTestId('mobile-video-tool-tab-sticker'));
    expect(screen.queryByTestId('video-mobile-sheet')).toBeNull();
  });
});
