import { useEffect, useRef, useState, type JSX } from 'react';
import {
  AudioLines,
  Image,
  Pause,
  Play,
  Scissors,
} from 'lucide-react';
import type { StudioAssetItem } from '../../hub/storage/studioAssetVault';
import type { ProjectKind } from '../../hub/types/project.types';
import type { AssetVaultTab, CreatorAssetSnapshot } from '../types/profile.types';

interface CreatorAssetShelfProps {
  assets: CreatorAssetSnapshot;
  isLoading: boolean;
  onOpenProject: (id: string, kind: ProjectKind) => void;
  onCreateProject: (kind: ProjectKind) => void;
}

function formatDurationMs(durationMs?: number): string {
  if (typeof durationMs !== 'number' || !Number.isFinite(durationMs)) return '--:--';
  const totalSec = Math.max(0, Math.floor(durationMs / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function CreatorAssetShelf({
  assets,
  isLoading,
  onOpenProject,
  onCreateProject,
}: CreatorAssetShelfProps): JSX.Element {
  const [activeTab, setActiveTab] = useState<AssetVaultTab>('stickers');
  const [playingAudioId, setPlayingAudioId] = useState<string | null>(null);
  const [audioErrorId, setAudioErrorId] = useState<string | null>(null);

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const activeObjectUrlRef = useRef<string | null>(null);

  const stopAudioPreview = () => {
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current.src = '';
      audioElRef.current = null;
    }
    if (activeObjectUrlRef.current) {
      URL.revokeObjectURL(activeObjectUrlRef.current);
      activeObjectUrlRef.current = null;
    }
    setPlayingAudioId(null);
  };

  useEffect(() => {
    return () => {
      if (audioElRef.current) {
        audioElRef.current.pause();
        audioElRef.current.src = '';
        audioElRef.current = null;
      }
      if (activeObjectUrlRef.current) {
        URL.revokeObjectURL(activeObjectUrlRef.current);
        activeObjectUrlRef.current = null;
      }
    };
  }, []);

  const handleSwitchTab = (tab: AssetVaultTab) => {
    if (tab !== 'audio' && playingAudioId) {
      stopAudioPreview();
    }
    setActiveTab(tab);
  };

  const handleToggleAudio = async (item: StudioAssetItem) => {
    setAudioErrorId(null);
    if (playingAudioId === item.id) {
      stopAudioPreview();
      return;
    }

    stopAudioPreview();
    try {
      const url = await item.resolveMediaUrl();
      if (!url) {
        setAudioErrorId(item.id);
        return;
      }
      if (url.startsWith('blob:')) {
        activeObjectUrlRef.current = url;
      }
      const audio = new Audio(url);
      audioElRef.current = audio;
      audio.onended = () => {
        stopAudioPreview();
      };
      audio.onerror = () => {
        stopAudioPreview();
        setAudioErrorId(item.id);
      };
      await audio.play();
      setPlayingAudioId(item.id);
    } catch {
      stopAudioPreview();
      setAudioErrorId(item.id);
    }
  };

  const tabs: { id: AssetVaultTab; label: string; count: number }[] = [
    { id: 'stickers', label: '去背貼圖', count: assets.stickers.length },
    { id: 'audio', label: '共享配樂', count: assets.audio.length },
    { id: 'photos', label: '修圖底片', count: assets.photos.length },
  ];

  const totalAssetCount =
    assets.stickers.length + assets.audio.length + assets.photos.length;

  return (
    <section aria-labelledby="profile-assets-heading" className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-baseline gap-2.5">
          <h2
            id="profile-assets-heading"
            className="text-[18px] font-semibold tracking-[-0.015em] text-[#F4F5F7]"
          >
            本機素材庫
          </h2>
          <span className="font-numeric text-xs text-[#A6ABB8]">{totalAssetCount} 項</span>
        </div>

        <div
          role="tablist"
          aria-label="切換本機素材分類"
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#13151B] border border-white/12 self-start sm:self-auto"
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleSwitchTab(tab.id)}
                className={`min-h-[36px] px-3 sm:px-3.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  active
                    ? 'bg-white/16 text-[#F4F5F7]'
                    : 'text-[#A6ABB8] hover:text-[#F4F5F7]'
                }`}
              >
                <span>{tab.label}</span>
                <span className="font-numeric text-[11px] opacity-80">{tab.count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="aspect-square rounded-xl bg-[#13151B] border border-white/8 animate-pulse"
            />
          ))}
        </div>
      ) : activeTab === 'stickers' ? (
        assets.stickers.length === 0 ? (
          <div className="rounded-2xl bg-[#13151B] border border-white/10 px-5 py-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-white/[0.06] border border-white/12 flex items-center justify-center text-[#C5C9D4] shrink-0">
                <Scissors className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-medium text-[#F4F5F7]">尚未儲存去背貼圖</p>
                <p className="text-xs text-[#A6ABB8] mt-0.5">
                  在修圖工作室完成主體去背後，貼圖將自動收藏至此供所有工作區複用。
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onCreateProject('photo')}
              className="min-h-[40px] px-4 rounded-full glass-capsule text-xs font-medium text-[#F4F5F7] self-start sm:self-auto shrink-0 cursor-pointer"
            >
              前往修圖工作室
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-3">
            {assets.stickers.map((sticker) => (
              <div
                key={sticker.id}
                className="rounded-xl bg-[#13151B] border border-white/12 overflow-hidden flex flex-col"
              >
                <div className="aspect-square cutout-checkerboard p-2.5 flex items-center justify-center">
                  {sticker.thumbnailUrl ? (
                    <img
                      src={sticker.thumbnailUrl}
                      alt={sticker.title}
                      loading="lazy"
                      className="max-w-full max-h-full object-contain"
                    />
                  ) : (
                    <Scissors className="w-5 h-5 text-[#A6ABB8]" strokeWidth={1.5} aria-hidden="true" />
                  )}
                </div>
                <span className="px-2.5 py-2 text-[11px] font-medium text-[#C5C9D4] truncate border-t border-white/8">
                  {sticker.title}
                </span>
              </div>
            ))}
          </div>
        )
      ) : activeTab === 'audio' ? (
        assets.audio.length === 0 ? (
          <div className="rounded-2xl bg-[#13151B] border border-white/10 px-5 py-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-white/[0.06] border border-white/12 flex items-center justify-center text-[#C5C9D4] shrink-0">
                <AudioLines className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-medium text-[#F4F5F7]">尚未儲存共享配樂</p>
                <p className="text-xs text-[#A6ABB8] mt-0.5">
                  在音樂剪輯工作台匯出時選擇「存為共享配樂」，即可於此即時試聽與管理。
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onCreateProject('audio')}
              className="min-h-[40px] px-4 rounded-full glass-capsule text-xs font-medium text-[#F4F5F7] self-start sm:self-auto shrink-0 cursor-pointer"
            >
              前往音樂剪輯
            </button>
          </div>
        ) : (
          <div className="rounded-2xl bg-[#13151B] border border-white/12 divide-y divide-white/8 overflow-hidden">
            {assets.audio.map((track) => {
              const isPlaying = playingAudioId === track.id;
              const hasError = audioErrorId === track.id;
              const formatBadge = track.mimeType.includes('wav') ? 'WAV' : 'MP3';
              return (
                <div
                  key={track.id}
                  className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-white/[0.03] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => void handleToggleAudio(track)}
                      aria-label={isPlaying ? `暫停試聽 ${track.title}` : `試聽 ${track.title}`}
                      className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                        isPlaying
                          ? 'bg-[#F4F5F7] text-[#0B0C10]'
                          : 'bg-white/[0.08] border border-white/15 text-[#F4F5F7] hover:bg-white/[0.15]'
                      }`}
                    >
                      {isPlaying ? (
                        <Pause className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
                      ) : (
                        <Play className="w-4 h-4 translate-x-[1px]" strokeWidth={2} aria-hidden="true" />
                      )}
                    </button>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#F4F5F7] truncate">{track.title}</p>
                      {hasError ? (
                        <p className="text-xs text-[#FCA5A5]">無法載入音訊檔，原檔可能已移除。</p>
                      ) : (
                        <p className="text-xs text-[#A6ABB8]">
                          {isPlaying ? '正在試聽本機配樂' : '點選左側按鈕即時試聽'}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <span className="px-2 py-0.5 rounded-md bg-white/[0.06] border border-white/10 font-numeric text-[11px] text-[#C5C9D4]">
                      {formatBadge}
                    </span>
                    <span className="font-numeric text-xs text-[#A6ABB8] min-w-[40px] text-right">
                      {formatDurationMs(track.durationMs)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : assets.photos.length === 0 ? (
        <div className="rounded-2xl bg-[#13151B] border border-white/10 px-5 py-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-white/[0.06] border border-white/12 flex items-center justify-center text-[#C5C9D4] shrink-0">
              <Image className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm font-medium text-[#F4F5F7]">尚未保存修圖底片</p>
              <p className="text-xs text-[#A6ABB8] mt-0.5">
                在修圖工作室匯入照片並編輯後，縮圖將以接觸印相表形式呈現於此。
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onCreateProject('photo')}
            className="min-h-[40px] px-4 rounded-full glass-capsule text-xs font-medium text-[#F4F5F7] self-start sm:self-auto shrink-0 cursor-pointer"
          >
            前往修圖工作室
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-3">
          {assets.photos.map((photo) => (
            <button
              key={photo.id}
              type="button"
              onClick={() => onOpenProject(photo.mediaAssetId, 'photo')}
              aria-label={`開啟修圖作品：${photo.title}`}
              className="group rounded-xl bg-[#13151B] border border-white/12 overflow-hidden text-left hover:border-white/28 transition-colors cursor-pointer"
            >
              <div className="aspect-square bg-[#0E1015] overflow-hidden">
                {photo.thumbnailUrl ? (
                  <img
                    src={photo.thumbnailUrl}
                    alt={photo.title}
                    loading="lazy"
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-[#A6ABB8]">
                    <Image className="w-5 h-5" strokeWidth={1.5} aria-hidden="true" />
                  </div>
                )}
              </div>
              <span className="block px-2.5 py-2 text-[11px] font-medium text-[#C5C9D4] truncate border-t border-white/8">
                {photo.title}
              </span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
