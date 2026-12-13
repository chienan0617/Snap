import { useEffect, useRef, useState, type JSX } from 'react';
import {
  AudioLines,
  Copy,
  Play,
  Plus,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import type { SharedBgmRecord } from '../../../hub/types/project.types';
import { BUILTIN_BGM_CATALOG, MAX_AUDIO_FADE_MS } from '../../constants/videoConfig';
import { generateBuiltinAudioWavBlob } from '../../engine/builtinAudioSynth';
import { formatTimecodeMs } from '../../engine/timelineMath';
import { useVideoStore } from '../../store/useVideoStore';

interface MusicToolPanelProps {
  isImporting: boolean;
  sharedBgmList: SharedBgmRecord[];
  initialSubTab?: 'local' | 'shared' | 'builtin';
  onSelectSharedBgm: (record: SharedBgmRecord) => void;
  onDeleteSharedBgm: (id: string) => void;
  onReadSharedBgmUrl: (record: SharedBgmRecord) => Promise<string | null>;
  onImportBuiltinPreset: (presetId: string) => void;
  onRequestImportAudio: () => void;
}

export function MusicToolPanel({
  isImporting,
  sharedBgmList,
  initialSubTab = 'local',
  onSelectSharedBgm,
  onDeleteSharedBgm,
  onReadSharedBgmUrl,
  onImportBuiltinPreset,
  onRequestImportAudio,
}: MusicToolPanelProps): JSX.Element {
  const [bgmSubTab, setBgmSubTab] = useState<'local' | 'shared' | 'builtin'>(initialSubTab);
  const [builtinFilter, setBuiltinFilter] = useState<'all' | 'bgm' | 'sfx'>('all');
  const [auditioningId, setAuditioningId] = useState<string | null>(null);
  const auditionAudioRef = useRef<HTMLAudioElement | null>(null);
  const auditionUrlRef = useRef<string | null>(null);

  const audioClips = useVideoStore((s) => s.payload.audioClips);
  const totalDurationMs = useVideoStore((s) => s.totalDurationMs);
  const selectedItem = useVideoStore((s) => s.selectedItem);

  const updateAudioClip = useVideoStore((s) => s.updateAudioClip);
  const duplicateAudioClip = useVideoStore((s) => s.duplicateAudioClip);
  const removeAudioClip = useVideoStore((s) => s.removeAudioClip);
  const setSelectedItem = useVideoStore((s) => s.setSelectedItem);
  const showToast = useVideoStore((s) => s.showToast);

  const stopAudition = () => {
    if (auditionAudioRef.current) {
      auditionAudioRef.current.pause();
      auditionAudioRef.current.removeAttribute('src');
      auditionAudioRef.current = null;
    }
    if (auditionUrlRef.current) {
      URL.revokeObjectURL(auditionUrlRef.current);
      auditionUrlRef.current = null;
    }
    setAuditioningId(null);
  };

  useEffect(() => () => stopAudition(), []);

  const playUrlAudition = (id: string, url: string) => {
    stopAudition();
    const el = new Audio(url);
    auditionAudioRef.current = el;
    auditionUrlRef.current = url;
    el.onended = () => stopAudition();
    setAuditioningId(id);
    void el.play().catch(() => stopAudition());
  };

  const handleToggleAuditionSharedBgm = async (record: SharedBgmRecord) => {
    if (auditioningId === record.id) {
      stopAudition();
      return;
    }
    stopAudition();
    const url = await onReadSharedBgmUrl(record);
    if (!url) return;
    playUrlAudition(record.id, url);
  };

  const handleToggleAuditionBuiltin = (presetId: string) => {
    if (auditioningId === presetId) {
      stopAudition();
      return;
    }
    const blob = generateBuiltinAudioWavBlob(presetId);
    const url = URL.createObjectURL(blob);
    playUrlAudition(presetId, url);
  };

  const selectedAudio =
    selectedItem?.kind === 'audio'
      ? (audioClips.find((a) => a.id === selectedItem.id) ?? audioClips[0] ?? null)
      : (audioClips[0] ?? null);

  const filteredBuiltins =
    builtinFilter === 'all'
      ? BUILTIN_BGM_CATALOG
      : BUILTIN_BGM_CATALOG.filter((item) => item.category === builtinFilter);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#161922] border border-white/10">
        <button
          type="button"
          aria-pressed={bgmSubTab === 'local'}
          onClick={() => setBgmSubTab('local')}
          className={`min-h-[34px] rounded-lg text-[11px] font-medium cursor-pointer ${
            bgmSubTab === 'local' ? 'bg-white/18 text-white' : 'text-[#A6ABB8] hover:text-white'
          }`}
        >
          本地音訊
        </button>
        <button
          type="button"
          aria-pressed={bgmSubTab === 'shared'}
          onClick={() => setBgmSubTab('shared')}
          className={`min-h-[34px] rounded-lg text-[11px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer ${
            bgmSubTab === 'shared'
              ? 'bg-white/18 text-white'
              : 'text-[#A6ABB8] hover:text-white'
          }`}
        >
          <span>音樂剪輯</span>
          {sharedBgmList.length > 0 && (
            <span className="font-numeric text-[10px] opacity-80">{sharedBgmList.length}</span>
          )}
        </button>
        <button
          type="button"
          aria-pressed={bgmSubTab === 'builtin'}
          onClick={() => setBgmSubTab('builtin')}
          className={`min-h-[34px] rounded-lg text-[11px] font-medium cursor-pointer ${
            bgmSubTab === 'builtin'
              ? 'bg-white/18 text-white'
              : 'text-[#A6ABB8] hover:text-white'
          }`}
        >
          配樂／音效
        </button>
      </div>

      {bgmSubTab === 'shared' ? (
        sharedBgmList.length === 0 ? (
          <div className="rounded-xl bg-[#161922] border border-white/10 p-4 text-center space-y-2">
            <AudioLines
              className="w-6 h-6 text-[#D4A373] mx-auto"
              strokeWidth={1.6}
              aria-hidden="true"
            />
            <p className="text-xs font-medium text-[#F4F5F7]">尚無來自音樂剪輯的配樂</p>
            <p className="text-xs text-[#A6ABB8] leading-relaxed">
              在「音樂剪輯」完成混音並勾選「同時存為 CA Studio 影片配樂」匯出後，作品會立即出現在此清單供一鍵套用。
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {sharedBgmList.map((bgm) => {
              const isAuditioning = auditioningId === bgm.id;
              const formatTag = bgm.mimeType === 'audio/wav' ? 'WAV' : 'MP3';
              return (
                <div
                  key={bgm.id}
                  className="rounded-xl bg-[#161922] border border-white/12 p-3 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#F4F5F7] truncate">{bgm.title}</p>
                      <div className="mt-0.5 flex items-center gap-2 text-[11px] font-numeric text-[#A6ABB8]">
                        <span>{formatTimecodeMs(bgm.durationMs)}</span>
                        <span>{formatTag}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label={`刪除共享配樂 ${bgm.title}`}
                      onClick={() => {
                        if (isAuditioning) stopAudition();
                        onDeleteSharedBgm(bgm.id);
                      }}
                      className="p-1.5 rounded-lg text-[#A6ABB8] hover:text-[#FCA5A5] hover:bg-[#EF4444]/20 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleToggleAuditionSharedBgm(bgm)}
                      className="min-h-[36px] px-3 rounded-lg glass-capsule text-xs font-medium text-[#F4F5F7] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {isAuditioning ? (
                        <>
                          <Square className="w-3 h-3 fill-current" aria-hidden="true" />
                          <span>停止</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                          <span>試聽</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={isImporting}
                      onClick={() => {
                        stopAudition();
                        onSelectSharedBgm(bgm);
                      }}
                      className="flex-1 min-h-[36px] px-3 rounded-lg btn-primary-ivory text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                      <span>加入配樂軌</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : bgmSubTab === 'builtin' ? (
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: 'all', label: '全部' },
                { id: 'bgm', label: '氛圍配樂' },
                { id: 'sfx', label: '轉場音效' },
              ] as const
            ).map((cat) => (
              <button
                key={cat.id}
                type="button"
                aria-pressed={builtinFilter === cat.id}
                onClick={() => setBuiltinFilter(cat.id)}
                className={`min-h-[32px] rounded-full text-[11px] font-medium glass-capsule cursor-pointer ${
                  builtinFilter === cat.id ? 'glass-capsule-active text-white' : 'text-[#C5C9D4]'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="space-y-2">
            {filteredBuiltins.map((track) => {
              const isAuditioning = auditioningId === track.id;
              return (
                <div
                  key={track.id}
                  className="rounded-xl bg-[#161922] border border-white/10 p-3 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#F4F5F7] truncate">{track.title}</p>
                    <p className="mt-0.5 text-[11px] text-[#A6ABB8] flex items-center gap-2">
                      <span>{track.moodTag}</span>
                      <span className="font-numeric">{formatTimecodeMs(track.durationMs, true)}</span>
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      aria-label={isAuditioning ? `停止試聽 ${track.title}` : `試聽 ${track.title}`}
                      onClick={() => handleToggleAuditionBuiltin(track.id)}
                      className="w-8 h-8 rounded-lg glass-capsule flex items-center justify-center text-[#F4F5F7] cursor-pointer"
                    >
                      {isAuditioning ? (
                        <Square className="w-3 h-3 fill-current" aria-hidden="true" />
                      ) : (
                        <Play className="w-3 h-3 fill-current ml-0.5" aria-hidden="true" />
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={isImporting}
                      aria-label={`加入 ${track.title} 到時間軸`}
                      onClick={() => {
                        stopAudition();
                        onImportBuiltinPreset(track.id);
                      }}
                      className="h-8 px-2.5 rounded-lg btn-primary-ivory text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" strokeWidth={2.2} aria-hidden="true" />
                      <span>加入</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <button
          type="button"
          disabled={isImporting}
          onClick={onRequestImportAudio}
          className="w-full min-h-[42px] px-3 rounded-xl btn-primary-ivory text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
          <span>匯入本地配樂（MP3 / WAV / M4A）</span>
        </button>
      )}

      {/* Active Timeline Audio Clips Inspector (always accessible across sub-tabs) */}
      <section className="pt-3 border-t border-white/10 space-y-2.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-[#F4F5F7]">時間軸音樂軌</span>
          <span className="font-numeric text-[11px] text-[#A6ABB8]">{audioClips.length} 段</span>
        </div>

        {audioClips.length === 0 ? (
          <p className="text-xs text-[#A6ABB8] leading-relaxed">
            尚未加入音樂或音效。匯入音訊後可分別微調音量、起始時間與淡入淡出。
          </p>
        ) : (
          <div className="space-y-3">
            {audioClips.map((audio) => {
              const active = selectedAudio?.id === audio.id;
              return (
                <div
                  key={audio.id}
                  onClick={() => setSelectedItem({ kind: 'audio', id: audio.id })}
                  className={`rounded-xl p-3 border space-y-3 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#D4A373]/12 border-[#D4A373]/45'
                      : 'bg-[#161922] border-white/10'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#F3DEC7] truncate">
                      {audio.title}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        aria-label={`複製配樂 ${audio.title}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          duplicateAudioClip(audio.id);
                          showToast('已複製配樂段落', 'success');
                        }}
                        className="p-1.5 rounded-lg text-[#E6C29F] hover:bg-white/10 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={`移除配樂 ${audio.title}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          removeAudioClip(audio.id);
                        }}
                        className="p-1.5 rounded-lg text-[#FCA5A5] hover:bg-[#EF4444]/20 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[#E6C29F]">配樂音量</span>
                      <div className="flex items-center gap-2">
                        <span className="font-numeric text-[#F4F5F7]">
                          {audio.muted ? '靜音' : `${Math.round(audio.volume * 100)}%`}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            updateAudioClip(audio.id, { muted: !audio.muted });
                          }}
                          className="px-2 py-0.5 rounded bg-white/10 text-[11px] text-[#F4F5F7] cursor-pointer"
                        >
                          {audio.muted ? '取消靜音' : '靜音'}
                        </button>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={200}
                      step={5}
                      disabled={audio.muted}
                      value={Math.round(audio.volume * 100)}
                      aria-label={`${audio.title} 音量`}
                      onChange={(e) =>
                        updateAudioClip(audio.id, { volume: Number(e.target.value) / 100 })
                      }
                      className="obsidian-slider disabled:opacity-40"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[#C5C9D4]">起始時間</span>
                      <span className="font-numeric text-[#F4F5F7]">
                        {formatTimecodeMs(audio.timelineStartMs, true)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={Math.max(1000, totalDurationMs)}
                      step={100}
                      value={audio.timelineStartMs}
                      aria-label="配樂開始時間"
                      onChange={(e) =>
                        updateAudioClip(audio.id, {
                          timelineStartMs: Number(e.target.value),
                        })
                      }
                      className="obsidian-slider"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-0.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-[#C5C9D4]">淡入</span>
                        <span className="font-numeric text-[#F4F5F7]">
                          {((audio.fadeInMs ?? 0) / 1000).toFixed(1)}s
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={MAX_AUDIO_FADE_MS}
                        step={100}
                        value={audio.fadeInMs ?? 0}
                        aria-label={`${audio.title} 淡入時間`}
                        onChange={(e) =>
                          updateAudioClip(audio.id, { fadeInMs: Number(e.target.value) })
                        }
                        className="obsidian-slider"
                      />
                    </div>
                    <div className="space-y-0.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-[#C5C9D4]">淡出</span>
                        <span className="font-numeric text-[#F4F5F7]">
                          {((audio.fadeOutMs ?? 0) / 1000).toFixed(1)}s
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={MAX_AUDIO_FADE_MS}
                        step={100}
                        value={audio.fadeOutMs ?? 0}
                        aria-label={`${audio.title} 淡出時間`}
                        onChange={(e) =>
                          updateAudioClip(audio.id, { fadeOutMs: Number(e.target.value) })
                        }
                        className="obsidian-slider"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
