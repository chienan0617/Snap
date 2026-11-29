import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  Image as ImageIcon,
  LayoutGrid,
  Lock,
  PenTool,
  Scissors,
  Trash2,
  Type,
  Unlock,
} from 'lucide-react';
import { COPY } from '../../constants/copy.zh-TW';
import { getStickerDefinition } from '../../registries/stickers';
import { useEditorStore } from '../../store/useEditorStore';

export function LayersPanel() {
  const layerOrder = useEditorStore((s) => s.doc.layerOrder);
  const textLayers = useEditorStore((s) => s.doc.textLayers);
  const stickerLayers = useEditorStore((s) => s.doc.stickerLayers);
  const pipLayers = useEditorStore((s) => s.doc.pipLayers);
  const brushStrokes = useEditorStore((s) => s.doc.brushStrokes);
  const drawingVisible = useEditorStore((s) => s.doc.drawingVisible);
  const selectedLayer = useEditorStore((s) => s.selectedLayer);

  const setSelectedLayer = useEditorStore((s) => s.setSelectedLayer);
  const moveLayerOrder = useEditorStore((s) => s.moveLayerOrder);
  const toggleLayerVisibility = useEditorStore((s) => s.toggleLayerVisibility);
  const toggleLayerLock = useEditorStore((s) => s.toggleLayerLock);
  const deleteLayerByRef = useEditorStore((s) => s.deleteLayerByRef);
  const setDrawingVisible = useEditorStore((s) => s.setDrawingVisible);
  const clearBrushStrokes = useEditorStore((s) => s.clearBrushStrokes);

  // Display top-most layer first
  const visualOrder = [...layerOrder].reverse();

  return (
    <div className="space-y-4">
      <h3 className="text-[13px] font-semibold text-[#F4F5F7]">{COPY.layers.title}</h3>

      {brushStrokes.length > 0 && (
        <div className="p-2.5 rounded-xl bg-white/[0.05] border border-white/12 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <PenTool className="w-4 h-4 text-[#F4F5F7] shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <div className="min-w-0">
              <span className="block text-xs font-medium text-[#F4F5F7] truncate">
                {COPY.layers.drawingLayer}
              </span>
              <span className="block font-numeric text-[11px] text-[#A6ABB8]">
                {brushStrokes.length} 筆
              </span>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label={drawingVisible ? COPY.layers.hide : COPY.layers.show}
              onClick={() => setDrawingVisible(!drawingVisible)}
              className="w-8 h-8 rounded-lg glass-capsule flex items-center justify-center text-[#B4B8C2] cursor-pointer"
            >
              {drawingVisible ? (
                <Eye className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <EyeOff className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              aria-label={COPY.draw.clearAll}
              onClick={clearBrushStrokes}
              className="w-8 h-8 rounded-lg glass-capsule flex items-center justify-center text-[#EF4444] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {visualOrder.length === 0 ? (
        <p className="text-xs leading-relaxed text-[#A6ABB8]">{COPY.layers.empty}</p>
      ) : (
        <ul className="space-y-2">
          {visualOrder.map((ref, visualIdx) => {
            const isTop = visualIdx === 0;
            const isBottom = visualIdx === visualOrder.length - 1;
            const isSelected =
              selectedLayer?.id === ref.id && selectedLayer?.kind === ref.kind;

            let title = '';
            let visible = true;
            let locked = false;

            let isCutoutPip = false;
            if (ref.kind === 'text') {
              const item = textLayers.find((l) => l.id === ref.id);
              if (!item) return null;
              title = item.text.replace(/\s+/g, ' ').trim() || '文字圖層';
              visible = item.visible;
              locked = item.locked;
            } else if (ref.kind === 'sticker') {
              const item = stickerLayers.find((l) => l.id === ref.id);
              if (!item) return null;
              title = item.title || getStickerDefinition(item.kind).label;
              visible = item.visible;
              locked = item.locked;
            } else {
              const item = pipLayers.find((l) => l.id === ref.id);
              if (!item) return null;
              isCutoutPip = item.mask === 'cutout';
              title = COPY.sticker.pipMasks[item.mask];
              visible = item.visible;
              locked = item.locked;
            }

            const Icon =
              ref.kind === 'text'
                ? Type
                : ref.kind === 'sticker'
                  ? LayoutGrid
                  : isCutoutPip
                    ? Scissors
                    : ImageIcon;

            return (
              <li
                key={`${ref.kind}:${ref.id}`}
                className={`p-2 rounded-xl border transition-colors ${
                  isSelected
                    ? 'bg-white/12 border-white/30'
                    : 'bg-white/[0.04] border-white/10'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedLayer(ref)}
                    className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer py-1"
                  >
                    <Icon
                      className="w-4 h-4 text-[#B4B8C2] shrink-0"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <span
                        className={`block text-xs font-medium truncate ${
                          visible ? 'text-[#F4F5F7]' : 'text-[#A6ABB8] line-through'
                        }`}
                      >
                        {title}
                      </span>
                      <span className="block text-[11px] text-[#A6ABB8]">
                        {COPY.layers.kindLabels[ref.kind]}
                      </span>
                    </div>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={isTop}
                      aria-label={COPY.layers.moveUp}
                      onClick={() => moveLayerOrder(ref.id, ref.kind, 'up')}
                      className="w-7 h-7 rounded-lg glass-capsule flex items-center justify-center text-[#B4B8C2] disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={isBottom}
                      aria-label={COPY.layers.moveDown}
                      onClick={() => moveLayerOrder(ref.id, ref.kind, 'down')}
                      className="w-7 h-7 rounded-lg glass-capsule flex items-center justify-center text-[#B4B8C2] disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={locked ? COPY.layers.unlock : COPY.layers.lock}
                      aria-pressed={locked}
                      onClick={() => toggleLayerLock(ref.id, ref.kind)}
                      className={`w-7 h-7 rounded-lg glass-capsule flex items-center justify-center cursor-pointer ${
                        locked ? 'glass-capsule-active text-white' : 'text-[#B4B8C2]'
                      }`}
                    >
                      {locked ? (
                        <Lock className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                      ) : (
                        <Unlock className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                      )}
                    </button>
                    <button
                      type="button"
                      aria-label={visible ? COPY.layers.hide : COPY.layers.show}
                      aria-pressed={!visible}
                      onClick={() => toggleLayerVisibility(ref.id, ref.kind)}
                      className="w-7 h-7 rounded-lg glass-capsule flex items-center justify-center text-[#B4B8C2] cursor-pointer"
                    >
                      {visible ? (
                        <Eye className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                      ) : (
                        <EyeOff className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                      )}
                    </button>
                    <button
                      type="button"
                      aria-label={COPY.layers.delete}
                      onClick={() => deleteLayerByRef(ref)}
                      className="w-7 h-7 rounded-lg glass-capsule flex items-center justify-center text-[#EF4444] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
