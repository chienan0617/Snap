import { useRef, useState, type ChangeEvent, type JSX } from 'react';
import {
  Captions,
  Download,
  FileText,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { StudioColorTrigger } from '../../../../components/ui/StudioColorPicker';
import { triggerBlobDownload } from '../../../../engine/exportPipeline';
import { FONT_REGISTRY } from '../../../../registries/fonts';
import { SUBTITLE_STYLE_PRESETS } from '../../constants/videoConfig';
import {
  formatCuesToSrt,
  parseSrtToCues,
  splitScriptToCues,
} from '../../engine/subtitleEngine';
import { formatTimecodeMs } from '../../engine/timelineMath';
import { useVideoStore } from '../../store/useVideoStore';

interface SubtitlesToolPanelProps {
  onSeek?: (timeMs: number) => void;
}

function makeSubId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `sub_${crypto.randomUUID()}`;
  }
  return `sub_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function SubtitlesToolPanel({ onSeek }: SubtitlesToolPanelProps): JSX.Element {
  const [subTab, setSubTab] = useState<'cues' | 'style'>('cues');
  const [batchOpen, setBatchOpen] = useState(false);
  const [batchText, setBatchText] = useState('');
  const srtInputRef = useRef<HTMLInputElement | null>(null);

  const subtitles = useVideoStore((s) => s.payload.subtitles);
  const subtitleStyle = useVideoStore((s) => s.payload.subtitleStyle);
  const currentTimeMs = useVideoStore((s) => s.currentTimeMs);
  const totalDurationMs = useVideoStore((s) => s.totalDurationMs);
  const selectedItem = useVideoStore((s) => s.selectedItem);
  const title = useVideoStore((s) => s.title);

  const addSubtitleCue = useVideoStore((s) => s.addSubtitleCue);
  const updateSubtitleCue = useVideoStore((s) => s.updateSubtitleCue);
  const removeSubtitleCue = useVideoStore((s) => s.removeSubtitleCue);
  const importSubtitleCues = useVideoStore((s) => s.importSubtitleCues);
  const clearSubtitles = useVideoStore((s) => s.clearSubtitles);
  const setSubtitleStyle = useVideoStore((s) => s.setSubtitleStyle);
  const setSelectedItem = useVideoStore((s) => s.setSelectedItem);
  const showToast = useVideoStore((s) => s.showToast);

  const selectedCue =
    selectedItem?.kind === 'subtitle'
      ? (subtitles.find((s) => s.id === selectedItem.id) ?? null)
      : null;

  const handleAddSubtitleAtPlayhead = () => {
    const startMs = Math.min(currentTimeMs, Math.max(0, totalDurationMs - 300));
    const endMs = Math.min(Math.max(totalDurationMs, startMs + 2500), startMs + 2500);
    addSubtitleCue({
      id: makeSubId(),
      text: '輸入字幕內容',
      startMs,
      endMs: Math.max(startMs + 300, endMs),
    });
    showToast('已於目前時間新增字幕', 'success');
  };

  const handleGenerateBatch = () => {
    const generated = splitScriptToCues(batchText, currentTimeMs, totalDurationMs);
    if (generated.length === 0) {
      showToast('請輸入至少一行字幕腳本。', 'error');
      return;
    }
    importSubtitleCues(generated, subtitles.length > 0 ? 'append' : 'replace');
    setBatchText('');
    setBatchOpen(false);
    showToast(`已自動切分並產生 ${generated.length} 句字幕`, 'success');
  };

  const handleImportSrtFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseSrtToCues(text);
      if (parsed.length === 0) {
        showToast('無法解析 SRT 內容，請確認為標準 .srt 字幕檔。', 'error');
        return;
      }
      importSubtitleCues(parsed, 'replace');
      showToast(`已匯入 ${parsed.length} 句 SRT 字幕`, 'success');
    } catch {
      showToast('讀取 SRT 檔案失敗。', 'error');
    }
  };

  const handleExportSrt = () => {
    if (subtitles.length === 0) {
      showToast('目前沒有可匯出的字幕。', 'error');
      return;
    }
    const content = formatCuesToSrt(subtitles);
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const safeTitle = (title.trim() || 'ca-studio-subtitles').replace(/[\\/:*?"<>|]/g, '_');
    triggerBlobDownload(blob, `${safeTitle}.srt`);
    showToast('已匯出 SRT 字幕檔', 'success');
  };

  return (
    <div className="space-y-4">
      <input
        ref={srtInputRef}
        type="file"
        accept=".srt,text/plain"
        onChange={(e) => void handleImportSrtFile(e)}
        className="sr-only"
        aria-label="匯入 SRT 字幕檔"
      />

      {/* Sub-tabs: Cue Editor vs Global Style */}
      <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#161922] border border-white/10">
        <button
          type="button"
          aria-pressed={subTab === 'cues'}
          onClick={() => setSubTab('cues')}
          className={`min-h-[34px] rounded-lg text-xs font-medium cursor-pointer ${
            subTab === 'cues' ? 'bg-white/18 text-white' : 'text-[#A6ABB8] hover:text-white'
          }`}
        >
          字幕列表 ({subtitles.length})
        </button>
        <button
          type="button"
          aria-pressed={subTab === 'style'}
          onClick={() => setSubTab('style')}
          className={`min-h-[34px] rounded-lg text-xs font-medium cursor-pointer ${
            subTab === 'style' ? 'bg-white/18 text-white' : 'text-[#A6ABB8] hover:text-white'
          }`}
        >
          全域樣式
        </button>
      </div>

      {subTab === 'cues' ? (
        <div className="space-y-3.5">
          {/* Primary Add & Batch / SRT Actions */}
          <button
            type="button"
            onClick={handleAddSubtitleAtPlayhead}
            className="w-full min-h-[42px] px-3 rounded-xl btn-primary-ivory text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
            <span>於目前時間新增字幕</span>
          </button>

          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              aria-pressed={batchOpen}
              onClick={() => setBatchOpen((v) => !v)}
              className={`min-h-[36px] px-2 rounded-lg text-[11px] font-medium inline-flex items-center justify-center gap-1 glass-capsule cursor-pointer ${
                batchOpen ? 'glass-capsule-active text-white' : 'text-[#F4F5F7]'
              }`}
            >
              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
              <span>批次腳本</span>
            </button>
            <button
              type="button"
              onClick={() => srtInputRef.current?.click()}
              className="min-h-[36px] px-2 rounded-lg text-[11px] font-medium text-[#F4F5F7] inline-flex items-center justify-center gap-1 glass-capsule cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>匯入 SRT</span>
            </button>
            <button
              type="button"
              disabled={subtitles.length === 0}
              onClick={handleExportSrt}
              className="min-h-[36px] px-2 rounded-lg text-[11px] font-medium text-[#F4F5F7] inline-flex items-center justify-center gap-1 glass-capsule disabled:opacity-40 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>匯出 SRT</span>
            </button>
          </div>

          {batchOpen && (
            <div className="rounded-xl bg-[#161922] border border-white/15 p-3 space-y-2.5">
              <p className="text-[11px] text-[#C5C9D4] leading-relaxed">
                每行一句台詞，系統將從播放頭開始依影片剩餘長度自動均分時間軸字幕。
              </p>
              <textarea
                rows={4}
                value={batchText}
                onChange={(e) => setBatchText(e.target.value)}
                placeholder={'第一句台詞\n第二句台詞\n第三句台詞'}
                aria-label="批次字幕腳本輸入"
                className="w-full rounded-lg bg-[#0E1015] border border-white/15 px-2.5 py-2 text-xs text-[#F4F5F7] resize-none focus:outline-none focus:border-white/40"
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBatchOpen(false)}
                  className="flex-1 min-h-[34px] rounded-lg glass-capsule text-xs text-[#C5C9D4] cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={handleGenerateBatch}
                  className="flex-1 min-h-[34px] rounded-lg btn-primary-ivory text-xs font-semibold cursor-pointer"
                >
                  自動切分產生
                </button>
              </div>
            </div>
          )}

          {/* Subtitle Cues List */}
          {subtitles.length === 0 ? (
            <div className="rounded-xl bg-[#161922] border border-white/10 p-4 text-center space-y-2">
              <Captions className="w-6 h-6 text-[#C8BFA8] mx-auto" strokeWidth={1.6} aria-hidden="true" />
              <p className="text-xs font-medium text-[#F4F5F7]">尚未建立字幕</p>
              <p className="text-xs text-[#A6ABB8] leading-relaxed">
                支援單句新增、批次貼上台詞自動排時，或直接匯入標準 .srt 字幕檔並同步套用統一風格。
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#A6ABB8]">點擊時間碼可直接跳轉預覽</span>
                <button
                  type="button"
                  onClick={() => {
                    clearSubtitles();
                    showToast('已清空所有字幕');
                  }}
                  className="text-[#FCA5A5] hover:text-[#FECACA] cursor-pointer"
                >
                  全部清空
                </button>
              </div>

              {subtitles.map((cue) => {
                const active = selectedCue?.id === cue.id;
                return (
                  <div
                    key={cue.id}
                    onClick={() => setSelectedItem({ kind: 'subtitle', id: cue.id })}
                    className={`rounded-xl p-2.5 border space-y-2 transition-colors ${
                      active
                        ? 'bg-[#C8BFA8]/12 border-[#C8BFA8]/45'
                        : 'bg-[#161922] border-white/10'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedItem({ kind: 'subtitle', id: cue.id });
                          onSeek?.(cue.startMs);
                        }}
                        className="font-numeric text-[11px] text-[#E6DFCE] hover:text-white cursor-pointer"
                      >
                        {formatTimecodeMs(cue.startMs, true)} → {formatTimecodeMs(cue.endMs, true)}
                      </button>
                      <button
                        type="button"
                        aria-label="刪除此字幕"
                        onClick={(e) => {
                          e.stopPropagation();
                          removeSubtitleCue(cue.id);
                        }}
                        className="p-1 rounded-md text-[#FCA5A5] hover:bg-[#EF4444]/20 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>

                    <input
                      type="text"
                      value={cue.text}
                      aria-label="字幕文字內容"
                      onChange={(e) => updateSubtitleCue(cue.id, { text: e.target.value })}
                      className="w-full h-9 px-2.5 rounded-lg bg-[#0E1015] border border-white/14 text-xs text-[#F4F5F7] focus:outline-none focus:border-white/40"
                    />

                    {active && (
                      <div className="grid grid-cols-2 gap-2 pt-0.5">
                        <label className="space-y-0.5">
                          <span className="block text-[10px] text-[#A6ABB8]">開始 (秒)</span>
                          <input
                            type="number"
                            min={0}
                            step={0.1}
                            value={Number((cue.startMs / 1000).toFixed(1))}
                            onChange={(e) => {
                              const sec = Number(e.target.value);
                              if (Number.isFinite(sec)) {
                                updateSubtitleCue(cue.id, { startMs: Math.round(sec * 1000) });
                              }
                            }}
                            className="w-full h-8 px-2 rounded-lg bg-[#0E1015] border border-white/15 font-numeric text-xs text-[#F4F5F7]"
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span className="block text-[10px] text-[#A6ABB8]">結束 (秒)</span>
                          <input
                            type="number"
                            min={0.3}
                            step={0.1}
                            value={Number((cue.endMs / 1000).toFixed(1))}
                            onChange={(e) => {
                              const sec = Number(e.target.value);
                              if (Number.isFinite(sec)) {
                                updateSubtitleCue(cue.id, { endMs: Math.round(sec * 1000) });
                              }
                            }}
                            className="w-full h-8 px-2 rounded-lg bg-[#0E1015] border border-white/15 font-numeric text-xs text-[#F4F5F7]"
                          />
                        </label>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* Global Subtitle Style Controls */
        <div className="space-y-4">
          <section className="space-y-2">
            <span className="block text-xs font-semibold text-[#F4F5F7]">字幕風格預設</span>
            <div className="grid grid-cols-3 gap-1.5">
              {SUBTITLE_STYLE_PRESETS.map((preset) => {
                const active = subtitleStyle.preset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSubtitleStyle(preset.patch)}
                    className={`min-h-[36px] px-2 rounded-xl text-[11px] font-medium cursor-pointer ${
                      active
                        ? 'bg-white/22 text-white border border-white/35'
                        : 'bg-[#161922] text-[#C5C9D4] border border-white/10 hover:text-white'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </section>

          <section className="space-y-2.5">
            <div className="space-y-1">
              <label htmlFor="subtitle-font-select" className="block text-[11px] text-[#C5C9D4]">
                字幕字體
              </label>
              <select
                id="subtitle-font-select"
                value={subtitleStyle.fontId}
                onChange={(e) => setSubtitleStyle({ fontId: e.target.value })}
                className="w-full h-9 rounded-lg bg-[#0E1015] border border-white/15 px-2.5 text-xs text-[#F4F5F7]"
              >
                {FONT_REGISTRY.map((f) => (
                  <option key={f.id} value={f.id} className="bg-[#13151B]">
                    {f.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-[#C5C9D4]">文字色</span>
                <StudioColorTrigger
                  value={subtitleStyle.textColor}
                  title="字幕文字顏色"
                  ariaLabel="字幕文字顏色"
                  sizeClass="w-7 h-7"
                  onChange={(hex) => setSubtitleStyle({ textColor: hex })}
                />
              </div>
              <button
                type="button"
                aria-pressed={subtitleStyle.bold}
                onClick={() => setSubtitleStyle({ bold: !subtitleStyle.bold })}
                className={`min-h-[32px] px-3 rounded-lg text-xs font-medium cursor-pointer ${
                  subtitleStyle.bold
                    ? 'bg-white/22 text-white border border-white/35'
                    : 'bg-white/[0.06] text-[#C5C9D4] border border-white/10'
                }`}
              >
                粗體：{subtitleStyle.bold ? '開' : '關'}
              </button>
            </div>

            <div className="space-y-0.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#C5C9D4]">字幕字級</span>
                <span className="font-numeric text-[#F4F5F7]">{subtitleStyle.fontSize}px</span>
              </div>
              <input
                type="range"
                min={24}
                max={72}
                step={2}
                value={subtitleStyle.fontSize}
                aria-label="字幕字級"
                onChange={(e) => setSubtitleStyle({ fontSize: Number(e.target.value) })}
                className="obsidian-slider"
              />
            </div>

            <div className="space-y-0.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#C5C9D4]">垂直位置（底部安全區）</span>
                <span className="font-numeric text-[#F4F5F7]">
                  {Math.round(subtitleStyle.yPosition * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={12}
                max={94}
                step={1}
                value={Math.round(subtitleStyle.yPosition * 100)}
                aria-label="字幕垂直位置"
                onChange={(e) => setSubtitleStyle({ yPosition: Number(e.target.value) / 100 })}
                className="obsidian-slider"
              />
            </div>

            <div className="space-y-0.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#C5C9D4]">底條透明度</span>
                <span className="font-numeric text-[#F4F5F7]">
                  {Math.round(subtitleStyle.bgOpacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={2}
                value={Math.round(subtitleStyle.bgOpacity * 100)}
                aria-label="字幕底條透明度"
                onChange={(e) => setSubtitleStyle({ bgOpacity: Number(e.target.value) / 100 })}
                className="obsidian-slider"
              />
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
