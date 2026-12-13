import { useEffect, useRef, useState, type CSSProperties, type JSX } from 'react';
import { AlertCircle, Film, Music, Pause, Play } from 'lucide-react';
import { resolveStudioMediaUrl } from '../../hub/storage/studioAssetVault';
import {
  buildBarChartGeometry,
  buildLineChartPath,
  buildPieChartSlices,
} from '../engine/chartSvgBuilder';
import { readSlideMediaBlob } from '../engine/slidesMediaStorage';
import { useSlidesStore } from '../store/useSlidesStore';
import type {
  ChartSlideElement,
  ElementAnimationType,
  MediaSlideElement,
  ShapeSlideElement,
  SlideElement,
  TableSlideElement,
  TextSlideElement,
} from '../types/slides.types';

export interface SlideElementViewProps {
  element: SlideElement;
  projectId: string | null;
  isPresentMode: boolean;
  isEditingInline: boolean;
  isStaticPreview?: boolean;
  /** When click-to-reveal is active in Present Mode, animations above this order stay hidden */
  revealOrderLimit?: number | null;
  onFinishInlineEdit?: () => void;
}

function getAnimationName(type: ElementAnimationType): string | undefined {
  if (type === 'fade-in') return 'slideElFadeIn';
  if (type === 'rise') return 'slideElRise';
  if (type === 'pop') return 'slideElPop';
  if (type === 'slide-in') return 'slideElSlideIn';
  return undefined;
}

function formatTextWithList(text: string, listStyle?: TextSlideElement['listStyle']): string {
  if (!listStyle || listStyle === 'none') return text;
  const lines = text.split('\n');
  if (listStyle === 'bullet') {
    return lines.map((line) => (line.trim().length > 0 ? `•  ${line}` : '')).join('\n');
  }
  let counter = 0;
  return lines
    .map((line) => {
      if (line.trim().length === 0) return '';
      counter += 1;
      return `${counter}.  ${line}`;
    })
    .join('\n');
}

function TextElementRenderer({
  element,
  isEditingInline,
  onFinishInlineEdit,
}: {
  element: TextSlideElement;
  isEditingInline: boolean;
  onFinishInlineEdit?: () => void;
}): JSX.Element {
  const updateElement = useSlidesStore((s) => s.updateElement);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (isEditingInline && textareaRef.current) {
      textareaRef.current.focus();
      textareaRef.current.select();
    }
  }, [isEditingInline]);

  const sharedStyle: CSSProperties = {
    fontFamily: element.fontFamily,
    fontSize: `${element.fontSize}px`,
    fontWeight: element.fontWeight,
    fontStyle: element.italic ? 'italic' : 'normal',
    textDecoration: element.underline ? 'underline' : 'none',
    textAlign: element.align,
    color: element.color,
    backgroundColor: element.backgroundColor ?? 'transparent',
    lineHeight: element.lineHeight,
    textShadow: element.shadow ? '0 4px 18px rgba(0, 0, 0, 0.55)' : undefined,
    borderRadius: element.backgroundColor ? '12px' : undefined,
    padding: element.backgroundColor ? '12px 16px' : '4px 6px',
  };

  if (isEditingInline) {
    return (
      <textarea
        ref={textareaRef}
        value={element.text}
        onChange={(e) =>
          updateElement(element.id, { text: e.target.value }, { recordHistory: false })
        }
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing || e.keyCode === 229) return;
          if (e.key === 'Escape') {
            e.stopPropagation();
            onFinishInlineEdit?.();
          }
        }}
        onBlur={() => onFinishInlineEdit?.()}
        style={sharedStyle}
        aria-label="編輯文字內容"
        className="w-full h-full resize-none bg-transparent outline-none ring-2 ring-[#F4F5F7]/70 rounded-lg overflow-hidden"
      />
    );
  }

  return (
    <div
      style={sharedStyle}
      className="w-full h-full whitespace-pre-wrap break-words overflow-hidden select-none"
    >
      {formatTextWithList(element.text, element.listStyle)}
    </div>
  );
}

function ShapeElementRenderer({ element }: { element: ShapeSlideElement }): JSX.Element {
  if (element.shapeKind === 'line') {
    const strokeH = Math.max(2, element.strokeWidth);
    return (
      <svg
        viewBox={`0 0 ${Math.max(10, element.width)} ${Math.max(10, element.height)}`}
        className="w-full h-full overflow-visible"
        aria-hidden="true"
      >
        <line
          x1={0}
          y1={Math.max(10, element.height) / 2}
          x2={Math.max(10, element.width)}
          y2={Math.max(10, element.height) / 2}
          stroke={element.strokeColor || element.fillColor}
          strokeWidth={strokeH}
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (element.shapeKind === 'arrow') {
    const w = Math.max(40, element.width);
    const h = Math.max(24, element.height);
    const headW = Math.min(w * 0.35, h * 0.9);
    const shaftY1 = h * 0.32;
    const shaftY2 = h * 0.68;
    const pts = `0,${shaftY1} ${w - headW},${shaftY1} ${w - headW},0 ${w},${h / 2} ${w - headW},${h} ${w - headW},${shaftY2} 0,${shaftY2}`;
    return (
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-full" aria-hidden="true">
        <polygon
          points={pts}
          fill={element.fillColor}
          stroke={element.strokeWidth > 0 ? element.strokeColor : 'none'}
          strokeWidth={element.strokeWidth}
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  const isCircle = element.shapeKind === 'circle';
  const isGlass = element.shapeKind === 'glass-card';

  return (
    <div
      style={{
        backgroundColor: element.fillColor,
        border:
          element.strokeWidth > 0
            ? `${element.strokeWidth}px solid ${element.strokeColor}`
            : undefined,
        borderRadius: isCircle
          ? '9999px'
          : element.shapeKind === 'rect'
            ? '0px'
            : `${element.borderRadius}px`,
        backdropFilter: isGlass
          ? `blur(${element.glassBlurPx ?? 20}px) saturate(165%)`
          : undefined,
        WebkitBackdropFilter: isGlass
          ? `blur(${element.glassBlurPx ?? 20}px) saturate(165%)`
          : undefined,
        boxShadow: isGlass
          ? 'inset 0 1px 0 rgba(255,255,255,0.18), 0 18px 42px -18px rgba(0,0,0,0.55)'
          : undefined,
      }}
      className="w-full h-full"
    />
  );
}

function TableElementRenderer({
  element,
  isPresentMode,
  isStaticPreview,
}: {
  element: TableSlideElement;
  isPresentMode: boolean;
  isStaticPreview?: boolean;
}): JSX.Element {
  const updateTableCell = useSlidesStore((s) => s.updateTableCell);
  const pushUndoSnapshot = useSlidesStore((s) => s.pushUndoSnapshot);
  const [editingCell, setEditingCell] = useState<{ r: number; c: number } | null>(null);

  const fontSize = Math.max(14, Math.min(24, Math.round(element.height / Math.max(3, element.rows * 2.2))));

  return (
    <div
      className="w-full h-full overflow-hidden rounded-xl"
      style={{
        border: `1.5px solid ${element.borderColor}`,
      }}
    >
      <table className="w-full h-full border-collapse table-fixed">
        <tbody>
          {Array.from({ length: element.rows }).map((_, rIdx) => {
            const isHeader = element.headerRow && rIdx === 0;
            return (
              <tr key={rIdx}>
                {Array.from({ length: element.cols }).map((__, cIdx) => {
                  const cellValue = element.cells[rIdx]?.[cIdx] ?? '';
                  const isCellEditing =
                    !isPresentMode &&
                    !isStaticPreview &&
                    !element.locked &&
                    editingCell?.r === rIdx &&
                    editingCell?.c === cIdx;

                  return (
                    <td
                      key={cIdx}
                      onDoubleClick={(e) => {
                        if (isPresentMode || isStaticPreview || element.locked) return;
                        e.stopPropagation();
                        pushUndoSnapshot();
                        setEditingCell({ r: rIdx, c: cIdx });
                      }}
                      style={{
                        backgroundColor: isHeader ? element.headerBgColor : element.cellBgColor,
                        color: element.textColor,
                        border: `1px solid ${element.borderColor}`,
                        fontSize: `${fontSize}px`,
                        fontWeight: isHeader ? 700 : 400,
                      }}
                      className="px-3 py-2 align-middle truncate"
                    >
                      {isCellEditing ? (
                        <input
                          type="text"
                          autoFocus
                          value={cellValue}
                          onPointerDown={(e) => e.stopPropagation()}
                          onChange={(e) => updateTableCell(element.id, rIdx, cIdx, e.target.value)}
                          onKeyDown={(e) => {
                            if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                            if (e.key === 'Enter' || e.key === 'Escape') {
                              e.stopPropagation();
                              setEditingCell(null);
                            }
                          }}
                          onBlur={() => setEditingCell(null)}
                          aria-label={`表格第 ${rIdx + 1} 列第 ${cIdx + 1} 欄`}
                          className="w-full bg-transparent outline-none ring-1 ring-white/60 rounded px-1"
                        />
                      ) : (
                        <span>{cellValue}</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function ChartElementRenderer({ element }: { element: ChartSlideElement }): JSX.Element {
  const titleH = element.title.trim() ? 42 : 0;
  const legendH = element.showLegend ? 36 : 0;
  const svgW = Math.max(180, Math.round(element.width));
  const svgH = Math.max(120, Math.round(element.height - titleH - legendH));
  const fg = element.labelColor ?? '#C5C9D4';
  const palette =
    element.colors.length > 0 ? element.colors : ['#D4A373', '#7B9683', '#9FB3C8', '#E6C29F'];

  return (
    <div className="w-full h-full flex flex-col justify-between select-none overflow-hidden p-2">
      {element.title.trim() && (
        <div
          style={{ color: fg }}
          className="text-[22px] font-semibold tracking-tight px-3 pt-1 truncate"
        >
          {element.title}
        </div>
      )}

      <div className="flex-1 min-h-0 w-full flex items-center justify-center">
        {element.chartKind === 'bar' && (() => {
          const bars = buildBarChartGeometry(element.labels, element.values, svgW, svgH);
          const baselineY = svgH - 44;
          return (
            <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-full">
              <line
                x1={44}
                y1={baselineY}
                x2={svgW - 24}
                y2={baselineY}
                stroke={fg}
                strokeOpacity={0.25}
                strokeWidth={1.5}
              />
              {bars.map((bar) => (
                <g key={bar.index}>
                  <rect
                    x={bar.x}
                    y={bar.y}
                    width={bar.width}
                    height={bar.height}
                    rx={6}
                    fill={palette[bar.index % palette.length]}
                  />
                  <text
                    x={bar.centerX}
                    y={Math.max(18, bar.y - 8)}
                    textAnchor="middle"
                    fill={fg}
                    fontSize={16}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {bar.value}
                  </text>
                  <text
                    x={bar.centerX}
                    y={svgH - 16}
                    textAnchor="middle"
                    fill={fg}
                    fontSize={16}
                  >
                    {bar.label}
                  </text>
                </g>
              ))}
            </svg>
          );
        })()}

        {element.chartKind === 'line' && (() => {
          const line = buildLineChartPath(element.values, svgW, svgH);
          const baselineY = svgH - 44;
          const strokeColor = palette[0];
          return (
            <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-full">
              <line
                x1={44}
                y1={baselineY}
                x2={svgW - 24}
                y2={baselineY}
                stroke={fg}
                strokeOpacity={0.25}
                strokeWidth={1.5}
              />
              {line.areaPoints && (
                <polygon points={line.areaPoints} fill={strokeColor} fillOpacity={0.16} />
              )}
              {line.polylinePoints && (
                <polyline
                  points={line.polylinePoints}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={4}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              {line.dots.map((dot) => (
                <g key={dot.index}>
                  <circle cx={dot.cx} cy={dot.cy} r={7} fill={strokeColor} />
                  <text
                    x={dot.cx}
                    y={Math.max(18, dot.cy - 14)}
                    textAnchor="middle"
                    fill={fg}
                    fontSize={15}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {dot.value}
                  </text>
                  <text
                    x={dot.cx}
                    y={svgH - 16}
                    textAnchor="middle"
                    fill={fg}
                    fontSize={15}
                  >
                    {element.labels[dot.index] ?? `#${dot.index + 1}`}
                  </text>
                </g>
              ))}
            </svg>
          );
        })()}

        {element.chartKind === 'pie' && (() => {
          const cx = svgW / 2;
          const cy = svgH / 2;
          const radius = Math.max(24, Math.min(svgW, svgH) * 0.4);
          const slices = buildPieChartSlices(element.values, cx, cy, radius);
          return (
            <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-full">
              {slices.length === 0 ? (
                <g>
                  <circle
                    cx={cx}
                    cy={cy}
                    r={radius}
                    fill="none"
                    stroke={fg}
                    strokeOpacity={0.3}
                    strokeDasharray="6 6"
                    strokeWidth={2}
                  />
                  <text x={cx} y={cy + 6} textAnchor="middle" fill={fg} fontSize={18}>
                    尚無大於 0 的數據
                  </text>
                </g>
              ) : (
                slices.map((slice) => (
                  <g key={slice.index}>
                    <path
                      d={slice.d}
                      fill={palette[slice.index % palette.length]}
                      stroke="rgba(11,12,16,0.45)"
                      strokeWidth={2}
                    />
                    {slice.percentage >= 8 && (
                      <text
                        x={slice.labelX}
                        y={slice.labelY}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fill="#FFFFFF"
                        fontSize={16}
                        fontWeight={600}
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {Math.round(slice.percentage)}%
                      </text>
                    )}
                  </g>
                ))
              )}
            </svg>
          );
        })()}
      </div>

      {element.showLegend && (
        <div className="flex items-center justify-center flex-wrap gap-x-4 gap-y-1 px-2 pt-1">
          {element.labels.map((lbl, idx) => (
            <div key={`${lbl}-${idx}`} className="inline-flex items-center gap-1.5 text-[14px]" style={{ color: fg }}>
              <span
                className="w-3 h-3 rounded-sm shrink-0"
                style={{ backgroundColor: palette[idx % palette.length] }}
              />
              <span>{lbl}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function MediaElementRenderer({
  element,
  projectId,
  isPresentMode,
  isStaticPreview,
}: {
  element: MediaSlideElement;
  projectId: string | null;
  isPresentMode: boolean;
  isStaticPreview?: boolean;
}): JSX.Element {
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(null);
  const [missingAsset, setMissingAsset] = useState(false);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (isStaticPreview) return;
    let active = true;
    let createdObjectUrl: string | null = null;

    const load = async () => {
      let url: string | null = null;
      if (element.mediaOrigin === 'slides-opfs' && projectId) {
        const blob = await readSlideMediaBlob(projectId, element.mediaAssetId);
        if (blob) {
          url = URL.createObjectURL(blob);
          createdObjectUrl = url;
        }
      } else if (element.mediaOrigin === 'vault-video' && element.sourceProjectId) {
        url = await resolveStudioMediaUrl({
          origin: 'vault-video',
          mediaAssetId: element.mediaAssetId,
          sourceProjectId: element.sourceProjectId,
        });
        createdObjectUrl = url;
      } else if (element.mediaOrigin === 'vault-audio') {
        url = await resolveStudioMediaUrl({
          origin: 'vault-audio',
          mediaAssetId: element.mediaAssetId,
        });
        createdObjectUrl = url;
      }

      if (!active) {
        if (createdObjectUrl) URL.revokeObjectURL(createdObjectUrl);
        return;
      }
      if (url) {
        setResolvedUrl(url);
        setMissingAsset(false);
      } else {
        setResolvedUrl(null);
        setMissingAsset(true);
      }
    };

    void load();
    return () => {
      active = false;
      if (createdObjectUrl) URL.revokeObjectURL(createdObjectUrl);
    };
  }, [
    element.mediaAssetId,
    element.mediaOrigin,
    element.sourceProjectId,
    isStaticPreview,
    projectId,
  ]);

  // EC-07: Guarantee embedded video & audio stop and reset cleanly whenever leaving Present Mode
  useEffect(() => {
    const v = videoRef.current;
    const a = audioRef.current;

    if (isPresentMode && element.autoplayInPresent) {
      if (v) {
        void v.play().catch(() => undefined);
      }
      if (a) {
        void a.play().catch(() => undefined);
      }
    } else {
      if (v) {
        v.pause();
        v.currentTime = 0;
      }
      if (a) {
        a.pause();
        a.currentTime = 0;
      }
    }

    return () => {
      if (v) {
        v.pause();
        v.currentTime = 0;
      }
      if (a) {
        a.pause();
        a.currentTime = 0;
      }
    };
  }, [isPresentMode, element.autoplayInPresent, resolvedUrl]);

  // EC-06: Missing asset graceful glass placeholder
  if (missingAsset && !isStaticPreview && !element.posterDataUrl) {
    return (
      <div className="w-full h-full rounded-2xl bg-[#13151B]/90 border border-white/18 backdrop-blur-md flex flex-col items-center justify-center gap-2 p-4 text-center">
        <AlertCircle className="w-8 h-8 text-[#D4A373]" strokeWidth={1.75} aria-hidden="true" />
        <p className="text-[18px] font-semibold text-[#F4F5F7]">素材已移除</p>
        <p className="text-[14px] text-[#A6ABB8] truncate max-w-full">{element.fileName}</p>
      </div>
    );
  }

  if (element.type === 'video') {
    return (
      <div className="relative w-full h-full rounded-2xl overflow-hidden bg-[#0E1016] border border-white/16">
        {resolvedUrl && !isStaticPreview ? (
          <video
            ref={videoRef}
            src={resolvedUrl}
            poster={element.posterDataUrl ?? undefined}
            controls={isPresentMode}
            loop={element.loop}
            muted={element.muted}
            playsInline
            className="w-full h-full object-contain bg-black"
          />
        ) : element.posterDataUrl ? (
          <img
            src={element.posterDataUrl}
            alt={element.fileName}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-[#C5C9D4]">
            <Film className="w-10 h-10" strokeWidth={1.5} aria-hidden="true" />
            <span className="text-[16px] px-4 truncate max-w-full">{element.fileName}</span>
          </div>
        )}

        {!isPresentMode && (
          <div className="absolute top-3 left-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#0B0C10]/80 backdrop-blur-md border border-white/20 text-[13px] font-medium text-[#F4F5F7]">
            <Film className="w-3.5 h-3.5 text-[#D4A373]" aria-hidden="true" />
            <span className="max-w-[200px] truncate">{element.fileName}</span>
          </div>
        )}
      </div>
    );
  }

  // Audio element
  return (
    <div className="w-full h-full rounded-2xl bg-[#13151B]/86 backdrop-blur-xl border border-white/20 px-5 flex items-center gap-4">
      {resolvedUrl && !isStaticPreview && (
        <audio
          ref={audioRef}
          src={resolvedUrl}
          loop={element.loop}
          muted={element.muted}
          onPlay={() => setAudioPlaying(true)}
          onPause={() => setAudioPlaying(false)}
          onEnded={() => setAudioPlaying(false)}
        />
      )}
      <button
        type="button"
        disabled={!resolvedUrl || isStaticPreview}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          const a = audioRef.current;
          if (!a) return;
          if (a.paused) {
            void a.play().catch(() => undefined);
          } else {
            a.pause();
          }
        }}
        aria-label={audioPlaying ? '暫停背景音訊' : '播放背景音訊'}
        className="w-12 h-12 rounded-full bg-[#F4F5F7] text-[#0B0C10] flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40"
      >
        {audioPlaying ? (
          <Pause className="w-5 h-5" aria-hidden="true" />
        ) : (
          <Play className="w-5 h-5 ml-0.5" aria-hidden="true" />
        )}
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 text-[14px] text-[#D4A373] font-medium">
          <Music className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>投影片背景音樂</span>
        </div>
        <p className="text-[18px] font-semibold text-[#F4F5F7] truncate mt-0.5">
          {element.fileName}
        </p>
      </div>
    </div>
  );
}

export function SlideElementView({
  element,
  projectId,
  isPresentMode,
  isEditingInline,
  isStaticPreview = false,
  revealOrderLimit = null,
  onFinishInlineEdit,
}: SlideElementViewProps): JSX.Element | null {
  if (element.hidden) return null;

  const hasAnim = isPresentMode && element.animation.type !== 'none';
  const isWaitingForClick =
    hasAnim && revealOrderLimit !== null && element.animation.order > revealOrderLimit;

  const animName = hasAnim && !isWaitingForClick ? getAnimationName(element.animation.type) : undefined;
  const animDelay =
    revealOrderLimit !== null ? 0 : element.animation.delayMs;

  const outerStyle: CSSProperties = {
    position: 'absolute',
    left: `${element.x}px`,
    top: `${element.y}px`,
    width: `${element.width}px`,
    height: `${element.height}px`,
    zIndex: element.zIndex,
    transform: element.rotationDeg !== 0 ? `rotate(${element.rotationDeg}deg)` : undefined,
    opacity: isWaitingForClick ? 0 : element.opacity,
    pointerEvents: isWaitingForClick ? 'none' : undefined,
    animation: animName
      ? `${animName} ${element.animation.durationMs}ms var(--ease-obsidian) ${animDelay}ms both`
      : undefined,
  };

  return (
    <div style={outerStyle} data-slide-element-id={element.id}>
      {element.type === 'text' && (
        <TextElementRenderer
          element={element}
          isEditingInline={isEditingInline}
          onFinishInlineEdit={onFinishInlineEdit}
        />
      )}
      {element.type === 'shape' && <ShapeElementRenderer element={element} />}
      {element.type === 'image' && (
        <img
          src={element.src}
          alt={element.name ?? '投影片圖片'}
          draggable={false}
          style={{
            objectFit: element.fit,
            borderRadius: `${element.borderRadius}px`,
          }}
          className="w-full h-full select-none"
        />
      )}
      {element.type === 'table' && (
        <TableElementRenderer
          element={element}
          isPresentMode={isPresentMode}
          isStaticPreview={isStaticPreview}
        />
      )}
      {element.type === 'chart' && <ChartElementRenderer element={element} />}
      {(element.type === 'video' || element.type === 'audio') && (
        <MediaElementRenderer
          element={element}
          projectId={projectId}
          isPresentMode={isPresentMode}
          isStaticPreview={isStaticPreview}
        />
      )}
    </div>
  );
}
