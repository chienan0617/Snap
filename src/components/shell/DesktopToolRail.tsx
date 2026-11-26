import {
  Crop,
  Layers,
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
  Sticker,
  PenTool,
  SlidersHorizontal,
  Layers,
};

export function DesktopToolRail() {
  const activeTool = useEditorStore((s) => s.activeTool);
  const hasCanvas = useEditorStore((s) => s.doc.hasCanvas);
  const setActiveTool = useEditorStore((s) => s.setActiveTool);

  return (
    <aside
      aria-label="創作工具列"
      className="w-[76px] py-3 px-2 flex flex-col items-center gap-1.5 border-r border-white/10 bg-[#101116]/65 backdrop-blur-xl z-20 shrink-0 overflow-y-auto scrollbar-none"
    >
      {TOOL_REGISTRY.map((tool) => {
        const Icon = ICON_MAP[tool.iconName];
        const isActive = activeTool === tool.id && hasCanvas;

        return (
          <button
            key={tool.id}
            type="button"
            disabled={!hasCanvas}
            aria-pressed={isActive}
            onClick={() => setActiveTool(tool.id, false)}
            className={`w-full min-h-[56px] px-1 py-2 rounded-xl flex flex-col items-center justify-center gap-1 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              isActive
                ? 'glass-capsule-active text-white'
                : 'text-[#B4B8C2] hover:text-white hover:bg-white/[0.06] border border-transparent'
            }`}
          >
            <Icon className="w-[18px] h-[18px]" strokeWidth={1.75} aria-hidden="true" />
            <span className="text-[11px] font-medium leading-tight">{tool.shortLabel}</span>
          </button>
        );
      })}
    </aside>
  );
}
