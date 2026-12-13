import { useEffect, useRef, useState, type JSX } from 'react';
import {
  CheckCircle2,
  Download,
  FileArchive,
  FileSpreadsheet,
  FileText,
  Loader2,
  Share2,
  X,
} from 'lucide-react';
import { isNativePlatform } from '../../../platform/nativeBridge';
import { createWatermarkPayload } from '../../../platform/watermark';
import { exportDeckToPdf } from '../exporters/pdfExporter';
import { exportDeckToPngZip } from '../exporters/pngZipExporter';
import { exportDeckToPptx } from '../exporters/pptxExporter';
import {
  deliverExportedBlob,
  sanitizeExportFilename,
  type SlideRasterizerFn,
} from '../exporters/slideRasterizer';
import { useSlidesStore } from '../store/useSlidesStore';
import type { SlideDeckPayload, SlidesExportFormat } from '../types/slides.types';

export interface SlidesExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  rasterizeSlideById: SlideRasterizerFn;
}

const FORMAT_CARDS: ReadonlyArray<{
  id: SlidesExportFormat;
  label: string;
  ext: string;
  description: string;
  icon: typeof FileSpreadsheet;
}> = [
  {
    id: 'pptx',
    label: '可編輯 PPTX',
    ext: 'pptx',
    description: '轉出原生文字、形狀、表格、圖表與備忘稿，可直接於 PowerPoint 或 Google Slides 修改。',
    icon: FileSpreadsheet,
  },
  {
    id: 'pdf',
    label: '高清 PDF',
    ext: 'pdf',
    description: '2x 高解析逐頁封裝，100% 保留毛玻璃模糊質感、字體與版面精度。',
    icon: FileText,
  },
  {
    id: 'png-zip',
    label: '逐頁 PNG (ZIP)',
    ext: 'zip',
    description: '將全部投影片輸出為高解析圖片並打包為單一 ZIP 壓縮檔，適合社群發佈。',
    icon: FileArchive,
  },
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function SlidesExportModal(props: SlidesExportModalProps): JSX.Element | null {
  if (!props.isOpen) return null;
  return <SlidesExportModalDialog {...props} />;
}

function SlidesExportModalDialog({
  onClose,
  rasterizeSlideById,
}: SlidesExportModalProps): JSX.Element {
  const deckTitle = useSlidesStore((s) => s.title);
  const aspectRatio = useSlidesStore((s) => s.aspectRatio);
  const themeId = useSlidesStore((s) => s.themeId);
  const slides = useSlidesStore((s) => s.slides);
  const watermarkEnabled = useSlidesStore((s) => s.watermarkEnabled);
  const setWatermarkEnabled = useSlidesStore((s) => s.setWatermarkEnabled);

  const [format, setFormat] = useState<SlidesExportFormat>('pptx');
  const [fileNameInput, setFileNameInput] = useState(deckTitle || 'CA Studio 簡報');
  const [status, setStatus] = useState<'idle' | 'running' | 'done' | 'error' | 'cancelled'>('idle');
  const [progress, setProgress] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [exportedBlob, setExportedBlob] = useState<{ blob: Blob; fileName: string } | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const isRunning = status === 'running';

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Escape' && !isRunning) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isRunning, onClose]);

  const handleClose = () => {
    if (isRunning) return;
    onClose();
  };

  const handleCancel = () => {
    abortControllerRef.current?.abort();
  };

  const handleStartExport = async () => {
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setStatus('running');
    setProgress(2);
    setErrorMessage(null);
    setExportedBlob(null);

    const deck: SlideDeckPayload = {
      aspectRatio,
      themeId,
      slides,
      watermarkEnabled,
    };

    const targetMeta = FORMAT_CARDS.find((f) => f.id === format) ?? FORMAT_CARDS[0];
    const invisibleWatermark = createWatermarkPayload('slides');
    const finalName = sanitizeExportFilename(
      fileNameInput || deckTitle,
      targetMeta.ext,
      invisibleWatermark.hexId,
    );

    let result;
    if (format === 'pptx') {
      result = await exportDeckToPptx(
        deck,
        fileNameInput || deckTitle,
        (pct) => setProgress(pct),
        controller.signal,
        { watermarkPayload: invisibleWatermark },
      );
    } else if (format === 'pdf') {
      result = await exportDeckToPdf(
        deck,
        fileNameInput || deckTitle,
        rasterizeSlideById,
        (pct) => setProgress(pct),
        controller.signal,
        invisibleWatermark,
      );
    } else {
      result = await exportDeckToPngZip(
        deck,
        fileNameInput || deckTitle,
        rasterizeSlideById,
        (pct) => setProgress(pct),
        controller.signal,
        invisibleWatermark,
      );
    }

    abortControllerRef.current = null;

    if (!result.ok) {
      if (result.error.code === 'EXPORT_ABORTED') {
        setStatus('cancelled');
        setProgress(0);
      } else {
        setStatus('error');
        setErrorMessage(result.error.message);
      }
      return;
    }

    setExportedBlob({ blob: result.value, fileName: finalName });
    setStatus('done');
    setProgress(100);
    await deliverExportedBlob(result.value, finalName, fileNameInput || deckTitle, 'download');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="slides-export-modal-title"
      onClick={() => {
        if (!isRunning) onClose();
      }}
      className="fixed inset-0 z-50 bg-[#050609]/76 backdrop-blur-md flex items-center justify-center p-4 animate-backdrop-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl glass-panel overflow-hidden animate-modal-in max-h-[90dvh] flex flex-col"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2
              id="slides-export-modal-title"
              className="text-[16px] font-semibold text-[#F4F5F7]"
            >
              匯出簡報
            </h2>
            <p className="text-xs text-[#A6ABB8] mt-0.5 font-numeric">
              {slides.length} 頁 · {aspectRatio} · 純本機運算
            </p>
          </div>
          <button
            type="button"
            disabled={isRunning}
            onClick={handleClose}
            aria-label="關閉匯出視窗"
            className="w-10 h-10 rounded-full glass-capsule flex items-center justify-center text-[#C5C9D4] hover:text-white disabled:opacity-40 cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto studio-scroll">
          {/* File Name */}
          <div>
            <label
              htmlFor="slides-export-filename"
              className="block text-xs font-medium text-[#C5C9D4] mb-1.5"
            >
              檔案名稱
            </label>
            <input
              id="slides-export-filename"
              type="text"
              disabled={isRunning}
              value={fileNameInput}
              onChange={(e) => setFileNameInput(e.target.value)}
              maxLength={64}
              placeholder="輸入簡報檔名"
              className="w-full h-11 px-3.5 rounded-xl bg-[#13151B] border border-white/14 text-sm text-[#F4F5F7] placeholder:text-[#A6ABB8]/60 focus:border-white/35 focus:outline-none disabled:opacity-50"
            />
          </div>

          {/* Format Selection */}
          <div className="space-y-2" role="radiogroup" aria-label="選擇匯出格式">
            <span className="block text-xs font-medium text-[#C5C9D4]">匯出格式</span>
            {FORMAT_CARDS.map((card) => {
              const Icon = card.icon;
              const selected = format === card.id;
              return (
                <button
                  key={card.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={isRunning}
                  onClick={() => setFormat(card.id)}
                  className={`w-full text-left rounded-xl p-3.5 border transition-colors flex items-start gap-3 cursor-pointer disabled:opacity-50 ${
                    selected
                      ? 'bg-white/12 border-white/36'
                      : 'bg-[#13151B]/80 border-white/10 hover:border-white/22'
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border ${
                      selected
                        ? 'bg-[#F4F5F7] text-[#0B0C10] border-white/20'
                        : 'bg-white/[0.06] text-[#C5C9D4] border-white/10'
                    }`}
                  >
                    <Icon className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#F4F5F7]">{card.label}</span>
                      <span className="font-numeric text-[11px] uppercase px-2 py-0.5 rounded-md bg-white/[0.06] text-[#C5C9D4]">
                        .{card.ext}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#A6ABB8] leading-relaxed">
                      {card.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Optional CA Watermark Toggle */}
          <label className="flex items-center justify-between gap-3 rounded-xl bg-[#13151B]/80 border border-white/10 px-3.5 py-3 cursor-pointer">
            <div className="min-w-0">
              <span className="block text-xs font-semibold text-[#F4F5F7]">
                加上右下角 CA 品牌浮水印
              </span>
              <span className="block text-[11px] text-[#A6ABB8] mt-0.5">
                預設關閉；開啟後會依每頁背景明暗自動切換黑白透明標記
              </span>
            </div>
            <input
              type="checkbox"
              disabled={isRunning}
              checked={watermarkEnabled}
              onChange={(e) => setWatermarkEnabled(e.target.checked)}
              className="w-4 h-4 accent-[#F4F5F7] rounded cursor-pointer shrink-0"
            />
          </label>

          {/* Progress / Result Banner */}
          {isRunning && (
            <div className="rounded-xl bg-[#13151B] border border-white/14 p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-2 text-[#F4F5F7] font-medium">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  <span>
                    {format === 'pptx'
                      ? '正在建構原生可編輯 PPTX…'
                      : format === 'pdf'
                        ? '正在逐頁高解析光柵化並封裝 PDF…'
                        : '正在逐頁擷取 PNG 並打包 ZIP…'}
                  </span>
                </span>
                <span className="font-numeric text-[#C5C9D4]">{progress}%</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#F4F5F7] transition-[width] duration-150"
                  style={{ width: `${Math.max(4, progress)}%` }}
                />
              </div>
            </div>
          )}

          {status === 'cancelled' && (
            <div className="rounded-xl bg-white/[0.06] border border-white/14 px-3.5 py-2.5 text-xs text-[#C5C9D4]">
              已中止匯出並清除暫存資源，可重新調整設定後再匯出。
            </div>
          )}

          {status === 'error' && errorMessage && (
            <div
              role="alert"
              className="rounded-xl bg-[#EF4444]/12 border border-[#EF4444]/35 px-3.5 py-2.5 text-xs text-[#FECACA]"
            >
              {errorMessage}
            </div>
          )}

          {status === 'done' && exportedBlob && (
            <div className="rounded-xl bg-[#7B9683]/16 border border-[#7B9683]/40 px-3.5 py-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-[#9BB6A3] shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#F4F5F7] truncate">
                    匯出完成：{exportedBlob.fileName}
                  </p>
                  <p className="text-[11px] font-numeric text-[#C5C9D4]">
                    {formatBytes(exportedBlob.blob.size)}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    void deliverExportedBlob(
                      exportedBlob.blob,
                      exportedBlob.fileName,
                      fileNameInput || deckTitle,
                      'download',
                    )
                  }
                  className="min-h-[36px] px-3 rounded-lg glass-capsule text-xs font-medium text-[#F4F5F7] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>再次下載</span>
                </button>
                {isNativePlatform() && (
                  <button
                    type="button"
                    onClick={() =>
                      void deliverExportedBlob(
                        exportedBlob.blob,
                        exportedBlob.fileName,
                        fileNameInput || deckTitle,
                        'share',
                      )
                    }
                    className="min-h-[36px] px-3 rounded-lg glass-capsule text-xs font-medium text-[#F4F5F7] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>分享</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-4 border-t border-white/10 flex items-center justify-end gap-2.5 shrink-0">
          {isRunning ? (
            <button
              type="button"
              onClick={handleCancel}
              className="min-h-[44px] px-5 rounded-full bg-[#EF4444]/18 border border-[#EF4444]/45 text-xs font-semibold text-[#FECACA] hover:bg-[#EF4444]/28 cursor-pointer"
            >
              取消匯出
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={handleClose}
                className="min-h-[44px] px-4 rounded-full glass-capsule text-xs font-medium text-[#C5C9D4] hover:text-white cursor-pointer"
              >
                關閉
              </button>
              <button
                type="button"
                onClick={() => void handleStartExport()}
                className="min-h-[44px] px-5 rounded-full btn-primary-ivory text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                <span>開始匯出</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
