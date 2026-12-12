import { useState, type JSX } from 'react';
import { SlidersHorizontal, Trash2 } from 'lucide-react';
import { useAudioStore } from '../store/useAudioStore';
import type { AudioTrack } from '../types/audio.types';

interface AudioTrackHeaderProps {
  track: AudioTrack;
  trackIndex: number;
  clipCount: number;
  isSelected: boolean;
  isCompact: boolean;
  hasAnySolo: boolean;
  canDeleteTrack: boolean;
  onSelectTrack: () => void;
  onOpenTrackEq: () => void;
}

function formatPanLabel(pan: number): string {
  if (Math.abs(pan) < 0.04) return 'C';
  const pct = Math.round(Math.abs(pan) * 100);
  return pan < 0 ? `L${pct}` : `R${pct}`;
}

export function AudioTrackHeader({
  track,
  trackIndex,
  clipCount,
  isSelected,
  isCompact,
  hasAnySolo,
  canDeleteTrack,
  onSelectTrack,
  onOpenTrackEq,
}: AudioTrackHeaderProps): JSX.Element {
  const [renaming, setRenaming] = useState(false);

  const renameTrack = useAudioStore((s) => s.renameTrack);
  const toggleTrackMute = useAudioStore((s) => s.toggleTrackMute);
  const toggleTrackSolo = useAudioStore((s) => s.toggleTrackSolo);
  const updateTrackMixer = useAudioStore((s) => s.updateTrackMixer);
  const removeTrack = useAudioStore((s) => s.removeTrack);

  const isEqActive =
    Math.abs(track.eq.lowDb) >= 0.1 ||
    Math.abs(track.eq.midDb) >= 0.1 ||
    Math.abs(track.eq.highDb) >= 0.1;

  const isEffectivelySilenced = track.muted || (hasAnySolo && !track.solo);

  // Compact Mobile Header (96px width)
  if (isCompact) {
    return (
      <div
        onClick={onSelectTrack}
        className={`w-[96px] shrink-0 sticky left-0 z-10 h-[84px] px-2 py-2 border-r border-b border-white/10 flex flex-col justify-between transition-colors cursor-pointer ${
          isSelected ? 'bg-[#181B24]' : 'bg-[#111319]'
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            style={{ backgroundColor: track.colorHex }}
            className={`w-2 h-2 rounded-full shrink-0 ${isEffectivelySilenced ? 'opacity-35' : ''}`}
            aria-hidden="true"
          />
          <span className="text-[11px] font-medium text-[#F4F5F7] truncate">
            {track.name}
          </span>
        </div>

        <div className="flex items-center justify-between gap-1">
          <button
            type="button"
            aria-pressed={track.muted}
            aria-label={`${track.name} 靜音`}
            onClick={(e) => {
              e.stopPropagation();
              toggleTrackMute(track.id);
            }}
            className={`w-7 h-7 rounded-md font-numeric text-[11px] font-semibold border transition-colors cursor-pointer ${
              track.muted
                ? 'bg-[#EF4444]/25 border-[#EF4444]/55 text-[#FCA5A5]'
                : 'bg-white/[0.05] border-white/12 text-[#C5C9D4]'
            }`}
          >
            M
          </button>

          <button
            type="button"
            aria-pressed={track.solo}
            aria-label={`${track.name} 獨奏`}
            onClick={(e) => {
              e.stopPropagation();
              toggleTrackSolo(track.id);
            }}
            className={`w-7 h-7 rounded-md font-numeric text-[11px] font-semibold border transition-colors cursor-pointer ${
              track.solo
                ? 'bg-[#D4A373]/28 border-[#D4A373]/65 text-[#F3DEC7]'
                : 'bg-white/[0.05] border-white/12 text-[#C5C9D4]'
            }`}
          >
            S
          </button>

          <button
            type="button"
            aria-label={`調整 ${track.name} 混音與 3 段 EQ`}
            onClick={(e) => {
              e.stopPropagation();
              onSelectTrack();
              onOpenTrackEq();
            }}
            className={`w-7 h-7 rounded-md border flex items-center justify-center transition-colors cursor-pointer ${
              isEqActive
                ? 'bg-white/18 border-white/35 text-[#F4F5F7]'
                : 'bg-white/[0.05] border-white/12 text-[#A6ABB8]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    );
  }

  // Desktop Header (180px width)
  return (
    <div
      onClick={onSelectTrack}
      className={`w-[180px] shrink-0 sticky left-0 z-10 h-[96px] px-3 py-2 border-r border-b border-white/10 flex flex-col justify-between transition-colors cursor-pointer ${
        isSelected ? 'bg-[#181B24]' : 'bg-[#111319] hover:bg-[#141720]'
      }`}
    >
      {/* Top Row: Color Dot + Name + Delete */}
      <div className="flex items-center justify-between gap-1.5 min-w-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            style={{ backgroundColor: track.colorHex }}
            className={`w-2.5 h-2.5 rounded-full shrink-0 transition-opacity ${
              isEffectivelySilenced ? 'opacity-30' : 'opacity-100'
            }`}
            aria-hidden="true"
          />
          {renaming ? (
            <input
              type="text"
              value={track.name}
              autoFocus
              maxLength={32}
              aria-label={`重新命名音軌 ${trackIndex + 1}`}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => renameTrack(track.id, e.target.value)}
              onBlur={() => setRenaming(false)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                if (e.key === 'Enter' || e.key === 'Escape') {
                  setRenaming(false);
                }
              }}
              className="w-full h-5 px-1.5 rounded bg-[#0D0F14] border border-white/25 text-[11px] text-[#F4F5F7] focus:outline-none"
            />
          ) : (
            <button
              type="button"
              onDoubleClick={(e) => {
                e.stopPropagation();
                setRenaming(true);
              }}
              title="雙擊重新命名音軌"
              className="text-left text-xs font-semibold text-[#F4F5F7] truncate cursor-pointer"
            >
              {track.name}
            </button>
          )}
        </div>

        <button
          type="button"
          disabled={!canDeleteTrack && clipCount === 0}
          onClick={(e) => {
            e.stopPropagation();
            removeTrack(track.id);
          }}
          aria-label={canDeleteTrack ? `刪除 ${track.name}` : `清空 ${track.name} 片段`}
          title={canDeleteTrack ? '刪除音軌' : '清空音軌片段'}
          className="p-1 rounded-md text-[#A6ABB8] hover:text-[#FCA5A5] hover:bg-[#EF4444]/18 disabled:opacity-25 cursor-pointer shrink-0"
        >
          <Trash2 className="w-3 h-3" aria-hidden="true" />
        </button>
      </div>

      {/* Middle Row: Mute / Solo / EQ Buttons */}
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-pressed={track.muted}
          aria-label={`${track.name} 靜音`}
          title="靜音 (Mute)"
          onClick={(e) => {
            e.stopPropagation();
            toggleTrackMute(track.id);
          }}
          className={`h-6 px-2 rounded-md font-numeric text-[11px] font-semibold border transition-colors cursor-pointer ${
            track.muted
              ? 'bg-[#EF4444]/25 border-[#EF4444]/55 text-[#FCA5A5]'
              : 'bg-white/[0.05] border-white/12 text-[#C5C9D4] hover:text-white'
          }`}
        >
          M
        </button>

        <button
          type="button"
          aria-pressed={track.solo}
          aria-label={`${track.name} 獨奏`}
          title="獨奏 (Solo)"
          onClick={(e) => {
            e.stopPropagation();
            toggleTrackSolo(track.id);
          }}
          className={`h-6 px-2 rounded-md font-numeric text-[11px] font-semibold border transition-colors cursor-pointer ${
            track.solo
              ? 'bg-[#D4A373]/28 border-[#D4A373]/65 text-[#F3DEC7]'
              : 'bg-white/[0.05] border-white/12 text-[#C5C9D4] hover:text-white'
          }`}
        >
          S
        </button>

        <button
          type="button"
          aria-label={`調整 ${track.name} 3 段 EQ`}
          title="開啟 3 段 EQ 細調"
          onClick={(e) => {
            e.stopPropagation();
            onSelectTrack();
            onOpenTrackEq();
          }}
          className={`h-6 px-2 rounded-md font-numeric text-[10px] font-medium border transition-colors cursor-pointer ${
            isEqActive
              ? 'bg-white/18 border-white/35 text-[#F4F5F7]'
              : 'bg-white/[0.04] border-white/10 text-[#A6ABB8] hover:text-white'
          }`}
        >
          EQ
        </button>

        <span className="ml-auto font-numeric text-[10px] text-[#A6ABB8]">
          {formatPanLabel(track.pan)}
        </span>
      </div>

      {/* Bottom Row: Inline Volume & Pan Sliders */}
      <div
        className="grid grid-cols-2 gap-2 items-center"
        onClick={(e) => e.stopPropagation()}
      >
        <input
          type="range"
          min={0}
          max={200}
          step={5}
          value={Math.round(track.volume * 100)}
          aria-label={`${track.name} 音量`}
          title={`音量 ${Math.round(track.volume * 100)}%`}
          onChange={(e) =>
            updateTrackMixer(track.id, { volume: Number(e.target.value) / 100 }, false)
          }
          onPointerUp={(e) =>
            updateTrackMixer(track.id, { volume: Number(e.currentTarget.value) / 100 }, true)
          }
          className="obsidian-slider !h-4"
        />
        <input
          type="range"
          min={-100}
          max={100}
          step={5}
          value={Math.round(track.pan * 100)}
          aria-label={`${track.name} 左右聲道 Pan`}
          title={`聲像 ${formatPanLabel(track.pan)}`}
          onChange={(e) =>
            updateTrackMixer(track.id, { pan: Number(e.target.value) / 100 }, false)
          }
          onPointerUp={(e) =>
            updateTrackMixer(track.id, { pan: Number(e.currentTarget.value) / 100 }, true)
          }
          className="obsidian-slider !h-4"
        />
      </div>
    </div>
  );
}
