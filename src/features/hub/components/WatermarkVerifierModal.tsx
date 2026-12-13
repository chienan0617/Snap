import { useCallback, useEffect, useRef, useState, type DragEvent, type JSX } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  FileSearch,
  Fingerprint,
  Layers,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import {
  verifyExportedFileWatermark,
  WORKSPACE_LABELS_ZH,
  type WatermarkLayerStatus,
  type WatermarkVerificationReport,
} from '../../../platform/watermark';

export interface WatermarkVerifierModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const ACCEPTED_EXTENSIONS =
  '.png,.jpg,.jpeg,.webp,.mp4,.webm,.mov,.wav,.mp3,.m4a,.pptx,.pdf,.zip,image/*,video/*,audio/*';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

function formatTimestampSec(timestampSec: number): string {
  try {
    const d = new Date(timestampSec * 1000);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    const ss = String(d.getSeconds()).padStart(2, '0');
    return `${yyyy}/${mm}/${dd} ${hh}:${min}:${ss}`;
  } catch {
    return String(timestampSec);
  }
}

function getLayerBadge(status: WatermarkLayerStatus): { label: string; className: string } {
  if (status === 'verified') {
    return {
      label: '已驗證',
      className: 'bg-[#7B9683]/18 border-[#7B9683]/45 text-[#CFE4D6]',
    };
  }
  if (status === 'unsupported') {
    return {
      label: '不適用',
      className: 'bg-white/[0.06] border-white/14 text-[#A6ABB8]',
    };
  }
  if (status === 'error') {
    return {
      label: '解析異常',
      className: 'bg-[#EF4444]/14 border-[#EF4444]/38 text-[#FECACA]',
    };
  }
  return {
    label: '未檢出',
    className: 'bg-[#D4A373]/14 border-[#D4A373]/38 text-[#F3DEC7]',
  };
}

function getVerdictSummary(report: WatermarkVerificationReport): {
  title: string;
  subtitle: string;
  tone: 'verified' | 'not-found';
} {
  if (report.verdict === 'verified-dual') {
    return {
      title: '已驗證 · CA Studio 雙層隱形浮水印',
      subtitle: '頻域強健浮水印與檔案容器簽章雙重通過 CRC-16 完整性校驗。',
      tone: 'verified',
    };
  }
  if (report.verdict === 'verified-signal') {
    return {
      title: '已驗證 · CA Studio 頻域隱形浮水印',
      subtitle: '即使檔案中繼資料已遭轉存或社群壓縮清除，仍由像素／聲學頻域成功還原來源簽章。',
      tone: 'verified',
    };
  }
  if (report.verdict === 'verified-metadata') {
    return {
      title: '已驗證 · CA Studio 容器簽章中繼資料',
      subtitle: '已透過檔案原生簽章區塊完成 CRC-16 來源驗證。',
      tone: 'verified',
    };
  }
  return {
    title: '未偵測到 CA Studio 隱形浮水印',
    subtitle: '此檔案可能並非由 CA Studio 匯出，或已經過大幅度縮放、裁切或重編碼破壞。',
    tone: 'not-found',
  };
}

export function WatermarkVerifierModal({
  isOpen,
  onClose,
}: WatermarkVerifierModalProps): JSX.Element | null {
  if (!isOpen) return null;
  return <WatermarkVerifierDialog onClose={onClose} />;
}

function WatermarkVerifierDialog({ onClose }: { onClose: () => void }): JSX.Element {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [report, setReport] = useState<WatermarkVerificationReport | null>(null);
  const [copiedHex, setCopiedHex] = useState(false);

  const inspectFile = useCallback(async (file: File) => {
    setScanning(true);
    setScanError(null);
    setCopiedHex(false);
    try {
      const result = await verifyExportedFileWatermark(file, file.name, file.type);
      setReport(result);
    } catch (err) {
      setReport(null);
      setScanError(err instanceof Error ? err.message : '檔案查驗過程發生未知錯誤。');
    } finally {
      setScanning(false);
    }
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Escape' && !scanning) {
        e.preventDefault();
        onClose();
      }
    };

    const onPaste = (e: ClipboardEvent) => {
      if (scanning) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        if (item.kind === 'file') {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            void inspectFile(file);
            return;
          }
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('paste', onPaste);
    };
  }, [scanning, onClose, inspectFile]);

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (scanning) return;
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void inspectFile(file);
    }
  };

  const handleCopyHex = async (hexId: string) => {
    try {
      await navigator.clipboard.writeText(hexId);
      setCopiedHex(true);
      window.setTimeout(() => setCopiedHex(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  const verdictInfo = report ? getVerdictSummary(report) : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="watermark-verifier-title"
      onClick={() => {
        if (!scanning) onClose();
      }}
      className="fixed inset-0 z-50 bg-[#050609]/76 backdrop-blur-md flex items-end sm:items-center justify-center sm:p-5 animate-backdrop-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-[540px] max-h-[90dvh] rounded-t-[28px] sm:rounded-[28px] glass-panel flex flex-col overflow-hidden safe-bottom animate-modal-in"
      >
        {/* Mobile grab bar */}
        <div
          aria-hidden="true"
          className="w-9 h-1 rounded-full bg-white/18 mx-auto mt-3 sm:hidden shrink-0"
        />

        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/[0.06] border border-white/12 flex items-center justify-center text-[#F4F5F7] shrink-0">
              <Fingerprint className="w-4 h-4" strokeWidth={1.8} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="watermark-verifier-title"
                className="text-[15px] font-semibold text-[#F4F5F7] truncate"
              >
                隱形浮水印查驗器
              </h2>
              <p className="text-xs text-[#A6ABB8] truncate">
                雙層鑑識：8×8 DCT／聲學頻域 ＋ 容器簽章（全本機解析）
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={scanning}
            onClick={onClose}
            aria-label="關閉浮水印查驗器"
            className="w-10 h-10 rounded-full glass-capsule flex items-center justify-center text-[#C5C9D4] hover:text-white disabled:opacity-40 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-5 space-y-4 overflow-y-auto studio-scroll">
          {/* Hidden File Input */}
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPTED_EXTENSIONS}
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) {
                void inspectFile(file);
              }
            }}
          />

          {/* Dropzone / Upload Area */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              if (!dragging) setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            onClick={() => {
              if (!scanning) inputRef.current?.click();
            }}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if ((e.key === 'Enter' || e.key === ' ') && !scanning) {
                e.preventDefault();
                inputRef.current?.click();
              }
            }}
            className={`rounded-2xl border border-dashed px-5 py-6 text-center transition-colors cursor-pointer ${
              dragging
                ? 'bg-white/[0.10] border-white/45'
                : 'bg-[#13151B]/85 border-white/16 hover:border-white/30 hover:bg-white/[0.04]'
            }`}
          >
            {scanning ? (
              <div className="flex flex-col items-center gap-2.5 py-2">
                <Loader2
                  className="w-6 h-6 animate-spin text-[#F4F5F7]"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <p className="text-sm font-medium text-[#F4F5F7]">
                  正在進行頻域展開與容器簽章掃描…
                </p>
                <p className="text-xs text-[#A6ABB8]">所有鑑識運算皆於本機瀏覽器內執行</p>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2">
                <div className="w-10 h-10 rounded-full bg-white/[0.06] border border-white/12 flex items-center justify-center text-[#F4F5F7]">
                  <Upload className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
                </div>
                <p className="text-sm font-medium text-[#F4F5F7]">
                  {report ? '拖放或選擇下一個檔案重新查驗' : '拖放檔案至此、點選上傳，或按 Ctrl+V 貼上圖片'}
                </p>
                <p className="text-xs text-[#A6ABB8] leading-relaxed">
                  支援修圖 PNG/JPG、去背貼圖、影片 MP4/WebM、音訊 WAV/MP3、簡報 PPTX/PDF/ZIP
                </p>
              </div>
            )}
          </div>

          {/* Scan Error */}
          {scanError && (
            <div
              role="alert"
              className="rounded-xl bg-[#EF4444]/12 border border-[#EF4444]/35 px-3.5 py-2.5 text-xs text-[#FECACA]"
            >
              {scanError}
            </div>
          )}

          {/* Verification Report */}
          {report && verdictInfo && (
            <div className="space-y-3.5">
              {/* Verdict Banner */}
              <div
                className={`rounded-2xl border p-4 space-y-2 ${
                  verdictInfo.tone === 'verified'
                    ? 'bg-[#7B9683]/14 border-[#7B9683]/42'
                    : 'bg-[#D4A373]/10 border-[#D4A373]/34'
                }`}
              >
                <div className="flex items-start gap-3">
                  {verdictInfo.tone === 'verified' ? (
                    <ShieldCheck
                      className="w-5 h-5 text-[#9BB6A3] shrink-0 mt-0.5"
                      strokeWidth={1.9}
                      aria-hidden="true"
                    />
                  ) : (
                    <ShieldAlert
                      className="w-5 h-5 text-[#E6C29F] shrink-0 mt-0.5"
                      strokeWidth={1.9}
                      aria-hidden="true"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-[#F4F5F7]">{verdictInfo.title}</p>
                    <p className="mt-1 text-xs text-[#C5C9D4] leading-relaxed">
                      {verdictInfo.subtitle}
                    </p>
                  </div>
                </div>

                {!report.layersConsistent && (
                  <div className="mt-2 rounded-xl bg-[#EF4444]/14 border border-[#EF4444]/38 px-3 py-2 flex items-center gap-2 text-xs text-[#FECACA]">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>注意：頻域層與容器簽章層的追蹤編號不一致，檔案可能曾遭二次封裝。</span>
                  </div>
                )}
              </div>

              {/* Decoded Forensic Fields */}
              {report.payload && (
                <div className="rounded-2xl bg-[#13151B] border border-white/12 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#F4F5F7] inline-flex items-center gap-1.5">
                      <FileSearch className="w-3.5 h-3.5 text-[#C5C9D4]" aria-hidden="true" />
                      <span>還原之隱形簽章資訊</span>
                    </span>
                    <span className="font-numeric text-[11px] text-[#A6ABB8]">
                      Protocol v{report.payload.version} · {report.elapsedMs}ms
                    </span>
                  </div>

                  <dl className="grid grid-cols-2 gap-2.5 text-xs">
                    <div className="rounded-xl bg-white/[0.03] border border-white/8 px-3 py-2.5">
                      <dt className="text-[11px] text-[#A6ABB8]">來源平台</dt>
                      <dd className="mt-0.5 font-semibold text-[#F4F5F7]">CA Studio</dd>
                    </div>

                    <div className="rounded-xl bg-white/[0.03] border border-white/8 px-3 py-2.5">
                      <dt className="text-[11px] text-[#A6ABB8]">創作工作區</dt>
                      <dd className="mt-0.5 font-semibold text-[#F4F5F7]">
                        {WORKSPACE_LABELS_ZH[report.payload.workspace]}
                      </dd>
                    </div>

                    <div className="rounded-xl bg-white/[0.03] border border-white/8 px-3 py-2.5">
                      <dt className="text-[11px] text-[#A6ABB8]">4 碼追蹤編號（Hex）</dt>
                      <dd className="mt-0.5 flex items-center justify-between gap-2">
                        <span className="font-numeric font-semibold text-[#F4F5F7] tracking-wider uppercase">
                          #{report.payload.hexId}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            if (report.payload) {
                              void handleCopyHex(report.payload.hexId);
                            }
                          }}
                          aria-label="複製 4 碼追蹤編號"
                          className="p-1 rounded-md text-[#A6ABB8] hover:text-white hover:bg-white/10 cursor-pointer"
                        >
                          {copiedHex ? (
                            <Check className="w-3.5 h-3.5 text-[#9BB6A3]" aria-hidden="true" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                        </button>
                      </dd>
                    </div>

                    <div className="rounded-xl bg-white/[0.03] border border-white/8 px-3 py-2.5">
                      <dt className="text-[11px] text-[#A6ABB8]">匯出時間</dt>
                      <dd className="mt-0.5 font-numeric font-medium text-[#F4F5F7]">
                        {formatTimestampSec(report.payload.timestampSec)}
                      </dd>
                    </div>
                  </dl>
                </div>
              )}

              {/* Dual-Layer Diagnostic Breakdown */}
              <div className="rounded-2xl bg-[#13151B] border border-white/10 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#F4F5F7] inline-flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-[#C5C9D4]" aria-hidden="true" />
                    <span>雙層檢驗明細</span>
                  </span>
                  <span className="font-numeric text-[11px] text-[#A6ABB8] truncate max-w-[220px]">
                    {report.fileName} ({formatBytes(report.fileSize)})
                  </span>
                </div>

                {/* Layer 1 */}
                <div className="rounded-xl bg-white/[0.03] border border-white/8 p-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#F4F5F7]">
                      第一層 · {report.signalLayer.method}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full border text-[11px] font-medium shrink-0 ${
                        getLayerBadge(report.signalLayer.status).className
                      }`}
                    >
                      {getLayerBadge(report.signalLayer.status).label}
                      {report.signalLayer.status === 'verified'
                        ? ` · ${report.signalLayer.confidence}%`
                        : ''}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#A6ABB8] leading-relaxed">
                    {report.signalLayer.detail}
                  </p>
                </div>

                {/* Layer 2 */}
                <div className="rounded-xl bg-white/[0.03] border border-white/8 p-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#F4F5F7]">
                      第二層 · {report.metadataLayer.method}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full border text-[11px] font-medium shrink-0 ${
                        getLayerBadge(report.metadataLayer.status).className
                      }`}
                    >
                      {getLayerBadge(report.metadataLayer.status).label}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#A6ABB8] leading-relaxed">
                    {report.metadataLayer.detail}
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-white/10 flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            disabled={scanning}
            onClick={() => inputRef.current?.click()}
            className="min-h-[42px] px-4 rounded-full glass-capsule text-xs font-medium text-[#F4F5F7] inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" strokeWidth={1.85} aria-hidden="true" />
            <span>選擇檔案</span>
          </button>
          <button
            type="button"
            disabled={scanning}
            onClick={onClose}
            className="min-h-[42px] px-5 rounded-full btn-primary-ivory text-xs font-semibold disabled:opacity-45 cursor-pointer"
          >
            完成
          </button>
        </div>
      </div>
    </div>
  );
}
