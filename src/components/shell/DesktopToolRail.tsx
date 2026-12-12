import {
  Crop,
  ImagePlus,
  Layers,
  LayoutGrid,
  Palette,
  PenTool,
  SlidersHorizontal,
  Sparkles,
  Sticker,
  Type,
  type LucideIcon,
} from 'lucide-react';
import { countModifiedParams } from '../../features/adjustment';
import { TOOL_REGISTRY, type ToolDefinition } from '../../registries/tools';
import { useEditorStore } from '../../store/useEditorStore';

const ICON_MAP: Record<ToolDefinition['iconName'], LucideIcon> = {
  Crop,
  Palette,
  Type,
  ImagePlus,
  Sticker,
  LayoutGrid,
  PenTool,
  Sparkles,
  SlidersHorizontal,
  Layers,
};

interface DesktopToolRailProps {
  onOpenAdjustmentMode: () => void;
}

export function DesktopToolRail({ onOpenAdjustmentMode }: DesktopToolRailProps) {
  const activeTool = useEditorStore((s) => s.activeTool);
  const desktopInspectorOpen = useEditorStore((s) => s.desktopInspectorOpen);
  const hasCanvas = useEditorStore((s) => s.doc.hasCanvas);
  const hasPhoto = useEditorStore((s) => Boolean(s.doc.photoSrc));
  const adjustments = useEditorStore((s) => s.doc.adjustments);
  const textLayersCount = useEditorStore((s) => s.doc.textLayers.length);
  const setActiveTool = useEditorStore((s) => s.setActiveTool);
  const setDesktopInspectorOpen = useEditorStore((s) => s.setDesktopInspectorOpen);
  const addTextLayer = useEditorStore((s) => s.addTextLayer);
  const hasModifiedAdjustments = countModifiedParams(adjustments) > 0;

  return (
    <aside
      aria-label="創作工具列"
      className="w-[78px] py-3 px-2 flex flex-col items-center gap-2 border-r border-white/14 glass-chrome z-20 shrink-0 overflow-y-auto scrollbar-none"
    >
      {TOOL_REGISTRY.map((tool) => {
        const Icon = ICON_MAP[tool.iconName];
        const isAdjustTool = tool.id === 'adjust';
        const isActive = !isAdjustTool && desktopInspectorOpen && activeTool === tool.id && hasCanvas;

        return (
          <button
            key={tool.id}
            type="button"
            data-testid={isAdjustTool ? 'tool-adjust-btn' : `tool-${tool.id}-btn`}
            disabled={!hasCanvas || (isAdjustTool && !hasPhoto)}
            aria-pressed={isActive}
            title={isAdjustTool && !hasPhoto ? '匯入照片後即可調整參數' : tool.label}
            onClick={() => {
              if (isAdjustTool) {
                onOpenAdjustmentMode();
                return;
              }
              if (tool.id === 'text' && textLayersCount === 0) {
                setActiveTool('text', false);
                addTextLayer('輸入文字');
                return;
              }
              if (isActive) {
                setDesktopInspectorOpen(false);
              } else {
                setActiveTool(tool.id, false);
              }
            }}
            className={`relative w-full min-h-[54px] px-1 py-1.5 rounded-xl flex flex-col items-center justify-center gap-1 transition-all cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
              isActive
                ? 'glass-capsule glass-capsule-active text-white'
                : 'text-[#C5C9D4] hover:text-white hover:bg-white/[0.06] border border-transparent'
            }`}
          >
            <Icon className="w-[18px] h-[18px]" strokeWidth={1.75} aria-hidden="true" />
            <span className="text-[11px] font-medium leading-tight">{tool.shortLabel}</span>
            {isAdjustTool && hasModifiedAdjustments && (
              <span
                aria-hidden="true"
                className="absolute top-1.5 right-2 w-1.5 h-1.5 rounded-full bg-[#F59E0B]"
              />
            )}
          </button>
        );
      })}
    </aside>
  );
}
