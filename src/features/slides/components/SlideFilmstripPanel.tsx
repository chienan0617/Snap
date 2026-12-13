import { useEffect, useRef, useState, type JSX } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { MAX_SLIDES_PER_DECK } from '../constants/slideConfig';
import { getSlideLogicalSize } from '../engine/slideGeometry';
import { useSlidesStore } from '../store/useSlidesStore';
import { SlideStaticStageView } from './SlideCanvasStage';

export interface SlideFilmstripPanelProps {
  gridOverviewOpen?: boolean;
  onCloseGridOverview?: () => void;
}

export function SlideFilmstripPanel({
  gridOverviewOpen = false,
  onCloseGridOverview,
}: SlideFilmstripPanelProps): JSX.Element {
  const projectId = useSlidesStore((s) => s.projectId);
  const slides = useSlidesStore((s) => s.slides);
  const activeSlideId = useSlidesStore((s) => s.activeSlideId);
  const aspectRatio = useSlidesStore((s) => s.aspectRatio);
  const watermarkEnabled = useSlidesStore((s) => s.watermarkEnabled);

  const selectSlide = useSlidesStore((s) => s.selectSlide);
  const addBlankSlide = useSlidesStore((s) => s.addBlankSlide);
  const duplicateSlide = useSlidesStore((s) => s.duplicateSlide);
  const deleteSlide = useSlidesStore((s) => s.deleteSlide);
  const reorderSlides = useSlidesStore((s) => s.reorderSlides);

  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const activeThumbRef = useRef<HTMLDivElement | null>(null);

  const logicalSize = getSlideLogicalSize(aspectRatio);
  const thumbH = 62;
  const thumbScale = thumbH / logicalSize.height;
  const thumbW = Math.round(logicalSize.width * thumbScale);
  const isAtLimit = slides.length >= MAX_SLIDES_PER_DECK;

  useEffect(() => {
    if (activeThumbRef.current && typeof activeThumbRef.current.scrollIntoView === 'function') {
      activeThumbRef.current.scrollIntoView({
        behavior: 'smooth',
        inline: 'nearest',
        block: 'nearest',
      });
    }
  }, [activeSlideId]);

  return (
    <>
      {/* Horizontal Canva-Style Filmstrip */}
      <section
        aria-label="投影片縮圖列"
        className="h-[96px] border-t border-white/10 glass-chrome px-3 flex items-center gap-2.5 overflow-x-auto studio-scroll shrink-0"
      >
        {slides.map((slide, idx) => {
          const isActive = slide.id === activeSlideId;
          return (
            <div
              key={slide.id}
              ref={isActive ? activeThumbRef : null}
              draggable
              onDragStart={() => setDragIndex(idx)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (dragIndex !== null && dragIndex !== idx) {
                  reorderSlides(dragIndex, idx);
                }
                setDragIndex(null);
              }}
              onDragEnd={() => setDragIndex(null)}
              className={`group relative shrink-0 rounded-xl p-1 border transition-colors ${
                isActive
                  ? 'bg-white/12 border-[#F4F5F7]'
                  : 'bg-[#0B0C10]/70 border-white/12 hover:border-white/28'
              }`}
            >
              <button
                type="button"
                onClick={() => selectSlide(slide.id)}
                aria-label={`切換至第 ${idx + 1} 頁投影片`}
                aria-current={isActive ? 'page' : undefined}
                style={{ width: `${thumbW}px`, height: `${thumbH}px` }}
                className="relative block rounded-md overflow-hidden cursor-pointer bg-[#0B0C10]"
              >
                <div
                  style={{
                    width: `${logicalSize.width}px`,
                    height: `${logicalSize.height}px`,
                    transform: `scale(${thumbScale})`,
                    transformOrigin: 'top left',
                    pointerEvents: 'none',
                  }}
                >
                  <SlideStaticStageView
                    slide={slide}
                    aspectRatio={aspectRatio}
                    watermarkEnabled={watermarkEnabled}
                    projectId={projectId}
                    isStaticPreview
                  />
                </div>
                <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-[#0B0C10]/82 font-numeric text-[10px] font-semibold text-[#F4F5F7]">
                  {idx + 1}
                </span>
              </button>

              {/* Single-pointer WCAG 2.2 AA actions (reorder / duplicate / delete) */}
              <div className="absolute -top-2 -right-1.5 flex items-center gap-0.5 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
                {idx > 0 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      reorderSlides(idx, idx - 1);
                    }}
                    aria-label={`將第 ${idx + 1} 頁往前移`}
                    className="w-5 h-5 rounded-full bg-[#13151B] border border-white/24 flex items-center justify-center text-[#F4F5F7] hover:bg-white/20 cursor-pointer"
                  >
                    <ChevronLeft className="w-3 h-3" aria-hidden="true" />
                  </button>
                )}
                {idx < slides.length - 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      reorderSlides(idx, idx + 1);
                    }}
                    aria-label={`將第 ${idx + 1} 頁往後移`}
                    className="w-5 h-5 rounded-full bg-[#13151B] border border-white/24 flex items-center justify-center text-[#F4F5F7] hover:bg-white/20 cursor-pointer"
                  >
                    <ChevronRight className="w-3 h-3" aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  disabled={isAtLimit}
                  onClick={(e) => {
                    e.stopPropagation();
                    duplicateSlide(slide.id);
                  }}
                  aria-label={`複製第 ${idx + 1} 頁`}
                  className="w-5 h-5 rounded-full bg-[#13151B] border border-white/24 flex items-center justify-center text-[#F4F5F7] hover:bg-white/20 disabled:opacity-35 cursor-pointer"
                >
                  <Copy className="w-2.5 h-2.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteSlide(slide.id);
                  }}
                  aria-label={`刪除第 ${idx + 1} 頁`}
                  className="w-5 h-5 rounded-full bg-[#13151B] border border-white/24 flex items-center justify-center text-[#FECACA] hover:bg-[#EF4444] hover:text-white cursor-pointer"
                >
                  <Trash2 className="w-2.5 h-2.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          );
        })}

        {/* Add Blank Slide Button */}
        <button
          type="button"
          disabled={isAtLimit}
          onClick={() => addBlankSlide()}
          aria-label="新增空白投影片"
          title={isAtLimit ? `已達上限 ${MAX_SLIDES_PER_DECK} 頁` : '新增投影片'}
          className="h-[70px] min-w-[76px] px-3 rounded-xl border border-dashed border-white/24 hover:border-white/45 bg-white/[0.03] hover:bg-white/[0.08] flex flex-col items-center justify-center gap-1 text-xs text-[#C5C9D4] hover:text-white disabled:opacity-35 shrink-0 cursor-pointer transition-colors"
        >
          <Plus className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
          <span className="font-numeric text-[11px]">
            {slides.length}/{MAX_SLIDES_PER_DECK}
          </span>
        </button>
      </section>

      {/* Optional Grid Overview Modal for large decks */}
      {gridOverviewOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="slides-grid-overview-title"
          onClick={onCloseGridOverview}
          className="fixed inset-0 z-50 bg-[#050609]/80 backdrop-blur-md flex items-center justify-center p-4 animate-backdrop-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl max-h-[85dvh] rounded-2xl glass-panel flex flex-col overflow-hidden animate-modal-in"
          >
            <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3">
              <div>
                <h2 id="slides-grid-overview-title" className="text-[16px] font-semibold text-[#F4F5F7]">
                  投影片總覽排序
                </h2>
                <p className="text-xs text-[#A6ABB8] mt-0.5">
                  拖曳卡片或點擊方向鍵重新排序，點選投影片立即跳轉編輯。
                </p>
              </div>
              <button
                type="button"
                onClick={onCloseGridOverview}
                aria-label="關閉投影片總覽"
                className="w-10 h-10 rounded-full glass-capsule flex items-center justify-center text-[#C5C9D4] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto studio-scroll grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
              {slides.map((slide, idx) => {
                const isActive = slide.id === activeSlideId;
                const gridW = 192;
                const gridScale = gridW / logicalSize.width;
                const gridH = Math.round(logicalSize.height * gridScale);

                return (
                  <div
                    key={slide.id}
                    draggable
                    onDragStart={() => setDragIndex(idx)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragIndex !== null && dragIndex !== idx) {
                        reorderSlides(dragIndex, idx);
                      }
                      setDragIndex(null);
                    }}
                    className={`rounded-xl p-2 border bg-[#13151B] flex flex-col gap-2 ${
                      isActive ? 'border-[#F4F5F7]' : 'border-white/12'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        selectSlide(slide.id);
                        onCloseGridOverview?.();
                      }}
                      className="w-full flex items-center justify-center rounded-lg overflow-hidden bg-[#0B0C10] cursor-pointer"
                      style={{ height: `${Math.min(140, gridH)}px` }}
                    >
                      <div
                        style={{
                          width: `${gridW}px`,
                          height: `${gridH}px`,
                          position: 'relative',
                        }}
                      >
                        <div
                          style={{
                            width: `${logicalSize.width}px`,
                            height: `${logicalSize.height}px`,
                            transform: `scale(${gridScale})`,
                            transformOrigin: 'top left',
                            pointerEvents: 'none',
                          }}
                        >
                          <SlideStaticStageView
                            slide={slide}
                            aspectRatio={aspectRatio}
                            watermarkEnabled={watermarkEnabled}
                            projectId={projectId}
                            isStaticPreview
                          />
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center justify-between text-xs">
                      <span className="font-numeric text-[#C5C9D4]">第 {idx + 1} 頁</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => reorderSlides(idx, idx - 1)}
                          aria-label={`第 ${idx + 1} 頁往前移`}
                          className="w-7 h-7 rounded-lg glass-capsule flex items-center justify-center disabled:opacity-30 cursor-pointer"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === slides.length - 1}
                          onClick={() => reorderSlides(idx, idx + 1)}
                          aria-label={`第 ${idx + 1} 頁往後移`}
                          className="w-7 h-7 rounded-lg glass-capsule flex items-center justify-center disabled:opacity-30 cursor-pointer"
                        >
                          <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteSlide(slide.id)}
                          aria-label={`刪除第 ${idx + 1} 頁`}
                          className="w-7 h-7 rounded-lg glass-capsule text-[#FECACA] hover:bg-[#EF4444] hover:text-white flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
