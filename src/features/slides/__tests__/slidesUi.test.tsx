// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createProjectRepository } from '../../hub/storage/projectRepository';
import { SlideElementView } from '../components/SlideElementView';
import { SlidePresentOverlay } from '../components/SlidePresentOverlay';
import { SlidesExportModal } from '../components/SlidesExportModal';
import { DEFAULT_ELEMENT_ANIMATION } from '../constants/slideConfig';
import { configureSlidesRepository, useSlidesStore } from '../store/useSlidesStore';
import type { ChartSlideElement, MediaSlideElement } from '../types/slides.types';

afterEach(() => {
  cleanup();
});

describe('Slides Studio UI Components (jsdom integration)', () => {
  beforeEach(() => {
    const repo = createProjectRepository({ photoDraftsBridge: null, forceMemory: true });
    configureSlidesRepository(repo);
    useSlidesStore.getState().initNewDeck('slides_ui_test');
  });

  it('renders SlidesExportModal with 3 formats and watermark defaulting to OFF', () => {
    const onClose = vi.fn();
    render(
      <SlidesExportModal
        isOpen
        onClose={onClose}
        rasterizeSlideById={async () => 'data:image/png;base64,abc'}
      />,
    );

    expect(screen.getByText('匯出簡報')).toBeTruthy();
    expect(screen.getByText('可編輯 PPTX')).toBeTruthy();
    expect(screen.getByText('高清 PDF')).toBeTruthy();
    expect(screen.getByText('逐頁 PNG (ZIP)')).toBeTruthy();

    const watermarkCheckbox = screen.getByRole('checkbox') as HTMLInputElement;
    expect(watermarkCheckbox.checked).toBe(false);

    fireEvent.click(watermarkCheckbox);
    expect(useSlidesStore.getState().watermarkEnabled).toBe(true);
  });

  it('renders SlidePresentOverlay, toggles laser & notes, navigates slides, and exits cleanly on Escape', () => {
    useSlidesStore.getState().addSlideFromTemplate('data-chart');
    useSlidesStore.getState().updateSpeakerNotes('這是第二頁備忘提示');
    const firstId = useSlidesStore.getState().slides[0].id;
    useSlidesStore.getState().selectSlide(firstId);

    const onClose = vi.fn();
    render(<SlidePresentOverlay isOpen onClose={onClose} />);

    expect(screen.getByText('1 / 2')).toBeTruthy();

    // Advance via ArrowRight
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(screen.getByText('2 / 2')).toBeTruthy();

    // Toggle speaker notes & verify content appears
    fireEvent.click(screen.getByTitle('檢視講者備忘稿 (N)'));
    expect(screen.getByText('這是第二頁備忘提示')).toBeTruthy();

    // Toggle laser pointer
    const laserBtn = screen.getByTitle('雷射指示點 (L)');
    fireEvent.click(laserBtn);
    expect(laserBtn.getAttribute('aria-pressed')).toBe('true');

    // Escape exits cleanly
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('renders zero-data pie chart cleanly (EC-05) and missing-media fallback card safely (EC-06)', async () => {
    const zeroPie: ChartSlideElement = {
      id: 'cht_zero',
      type: 'chart',
      groupId: null,
      x: 0,
      y: 0,
      width: 500,
      height: 360,
      rotationDeg: 0,
      opacity: 1,
      zIndex: 1,
      locked: false,
      hidden: false,
      animation: { ...DEFAULT_ELEMENT_ANIMATION },
      chartKind: 'pie',
      title: '空數據圓餅圖',
      labels: ['A', 'B'],
      values: [0, 0],
      colors: ['#D4A373', '#7B9683'],
      showLegend: true,
      labelColor: '#C5C9D4',
    };

    render(
      <SlideElementView
        element={zeroPie}
        projectId="slides_ui_test"
        isPresentMode={false}
        isEditingInline={false}
      />,
    );
    expect(screen.getByText('尚無大於 0 的數據')).toBeTruthy();

    const missingVideo: MediaSlideElement = {
      id: 'vid_missing',
      type: 'video',
      groupId: null,
      x: 0,
      y: 0,
      width: 400,
      height: 240,
      rotationDeg: 0,
      opacity: 1,
      zIndex: 2,
      locked: false,
      hidden: false,
      animation: { ...DEFAULT_ELEMENT_ANIMATION },
      mediaAssetId: 'nonexistent_asset_id',
      mediaOrigin: 'slides-opfs',
      sourceProjectId: 'slides_ui_test',
      fileName: 'deleted-clip.mp4',
      autoplayInPresent: false,
      loop: false,
      muted: true,
    };

    render(
      <SlideElementView
        element={missingVideo}
        projectId="slides_ui_test"
        isPresentMode={false}
        isEditingInline={false}
      />,
    );
    expect(await screen.findByText('素材已移除')).toBeTruthy();
  });
});
