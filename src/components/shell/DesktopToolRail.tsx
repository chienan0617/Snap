import {
  Crop,
  Palette,
  PenTool,
  SlidersHorizontal,
  Sticker,
  Type,
  type LucideIcon,
} from 'lucide-react';
import { TOOL_REGISTRY, type ToolDefinition } from '../../registries/tools';
import { useEditorStore } from '../../store/useEditorStore';

const ICON_MAP: Record<ToolDefinition['iconName'], LucideIcon> = {
  Crop,
  Palette,
  Type,
  SlidersHorizontal,
  Sticker,
  PenTool,
};

export function DesktopToolRail() {
  const activeTool = useEditorStore((s) => s.activeTool);
  const hasCanvas = useEditorStore((s) => s.doc.hasCanvas);
  const setActiveTool = useEditorStore((s) => s.setActiveTool);
  const setPhase2Feature = useEditorStore((s) => s.setPhase2Feature);

  return (
    <aside
      aria-label="創作工具列"
      className="w-[76px] py-3 px-2 flex flex-col items-center gap-2 border-r border-white/10 bg-[#101116]/65 backdrop-blur-xl z-20 shrink-0"
    >
      {TOOL_REGISTRY.map((tool) => {
        const Icon = ICON_MAP[tool.iconName];
        const isPhase2 = tool.status === 'phase2';
        const isActive = !isPhase2 && activeTool === tool.id && hasCanvas;

        return (
          <button
            key={tool.id}
            type="button"
            disabled={!isPhase2 && !hasCanvas}
            aria-pressed={isActive}
            onClick={() => {
              if (isPhase2 && tool.phase2Key) {
                setPhase2Feature(tool.phase2Key);
              } else {
                setActiveTool(tool.id, false);
              }
            }}
            className={`relative w-full min-h-[58px] px-1 py-2 rounded-xl flex flex-col items-center justify-center gap-1 transition-all cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
              isActive
                ? 'glass-capsule-active text-white'
                : isPhase2
                  ? 'text-[#878C99] hover:text-[#B4B8C2] hover:bg-white/[0.05] border border-transparent'
                  : 'text-[#B4B8C2] hover:text-white hover:bg-white/[0.06] border border-transparent'
            }`}
          >
            <Icon className="w-[18px] h-[18px]" strokeWidth={1.75} aria-hidden="true" />
            <span className="text-[11px] font-medium leading-tight">{tool.shortLabel}</span>
            {isPhase2 && (
              <span className="absolute top-1 right-1 px-1 rounded bg-white/10 font-numeric text-[10px] text-[#878C99]">
                P2
              </span>
            )}
          </button>
        );
      })}
    </aside>
  );
}
