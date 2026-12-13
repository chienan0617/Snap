import {
  useMemo,
  useRef,
  useState,
  type JSX,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { LocateFixed, Plus, RotateCcw, Trash2 } from 'lucide-react';
import {
  MAX_CLIP_SPEED,
  MAX_SPEED_CURVE_POINTS,
  MIN_CLIP_SPEED,
  MIN_SPEED_CURVE_NODE_GAP,
  SPEED_CURVE_PRESETS,
} from '../constants/videoConfig';
import {
  clampCurvePosition,
  clampCurveSpeed,
  createFlatSpeedCurve,
  evaluateSpeedCurveAtProgress,
  logNormalizedYToSpeed,
  mapLocalTimelineToSourceWithCurve,
  mapSourceProgressToLocalTimelineMs,
  sampleSpeedCurveForPlot,
  speedToLogNormalizedY,
} from '../engine/speedCurveMath';
import { formatTimecodeMs, getClipEffectiveDurationMs } from '../engine/timelineMath';
import { useVideoStore } from '../store/useVideoStore';
import type { SpeedCurvePoint, VideoClip } from '../types/video.types';

interface SpeedCurveEditorProps {
  clip: VideoClip;
  currentTimeMs: number;
  onSeek?: (timeMs: number) => void;
}

const SVG_WIDTH = 280;
const SVG_HEIGHT = 164;
const PAD_LEFT = 36;
const PAD_RIGHT = 14;
const PAD_TOP = 16;
const PAD_BOTTOM = 22;
const PLOT_W = SVG_WIDTH - PAD_LEFT - PAD_RIGHT;
const PLOT_H = SVG_HEIGHT - PAD_TOP - PAD_BOTTOM;

const Y_TICKS: readonly { speed: number; label: string; isBaseline?: boolean }[] = [
  { speed: 4, label: '4x' },
  { speed: 2, label: '2x' },
  { speed: 1, label: '1x', isBaseline: true },
  { speed: 0.5, label: '0.5x' },
  { speed: 0.25, label: '0.25x' },
];

const X_TICKS: readonly number[] = [0, 0.25, 0.5, 0.75, 1];

function posToSvgX(position: number): number {
  return PAD_LEFT + Math.min(1, Math.max(0, position)) * PLOT_W;
}

function speedToSvgY(speed: number): number {
  const yNorm = speedToLogNormalizedY(speed);
  return PAD_TOP + (1 - yNorm) * PLOT_H;
}

function svgToCurveCoords(svgX: number, svgY: number): { position: number; speed: number } {
  const position = clampCurvePosition((svgX - PAD_LEFT) / PLOT_W);
  const yNorm = Math.min(1, Math.max(0, 1 - (svgY - PAD_TOP) / PLOT_H));
  let speed = logNormalizedYToSpeed(yNorm);
  // Subtle magnetic snap to 1.0x baseline for crisp neutral return
  if (Math.abs(speed - 1) <= 0.04) {
    speed = 1;
  }
  return { position, speed: clampCurveSpeed(speed) };
}

function formatSpeedBadge(speed: number): string {
  return `${Number(speed.toFixed(2))}x`;
}

export function SpeedCurveEditor({
  clip,
  currentTimeMs,
  onSeek,
}: SpeedCurveEditorProps): JSX.Element {
  const applyClipSpeedCurvePreset = useVideoStore((s) => s.applyClipSpeedCurvePreset);
  const addClipSpeedCurvePoint = useVideoStore((s) => s.addClipSpeedCurvePoint);
  const updateClipSpeedCurvePoint = useVideoStore((s) => s.updateClipSpeedCurvePoint);
  const removeClipSpeedCurvePoint = useVideoStore((s) => s.removeClipSpeedCurvePoint);
  const resetClipSpeedCurve = useVideoStore((s) => s.resetClipSpeedCurve);
  const showToast = useVideoStore((s) => s.showToast);

  const curve = useMemo(
    () => clip.speedCurve ?? createFlatSpeedCurve(clip.speed, true),
    [clip.speed, clip.speedCurve],
  );
  const points = curve.points;

  const [selectedPointId, setSelectedPointId] = useState<string | null>(
    () => points[Math.floor(points.length / 2)]?.id ?? points[0]?.id ?? null,
  );
  const [draggingPointId, setDraggingPointId] = useState<string | null>(null);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<{
    pointId: string;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    recordedHistory: boolean;
  } | null>(null);
  const sliderHistoryCommittedRef = useRef(false);

  // Keep selectedPointId synced when clip changes or presets replace points
  const resolvedSelectedId = useMemo(() => {
    if (selectedPointId && points.some((p) => p.id === selectedPointId)) {
      return selectedPointId;
    }
    return points[Math.floor(points.length / 2)]?.id ?? points[0]?.id ?? null;
  }, [points, selectedPointId]);

  const selectedIndex = points.findIndex((p) => p.id === resolvedSelectedId);
  const selectedPoint: SpeedCurvePoint | null =
    selectedIndex >= 0 ? points[selectedIndex] : null;
  const isSelectedEndpoint =
    selectedIndex === 0 || selectedIndex === points.length - 1;

  const sourceSpanMs = Math.max(0, clip.trimEndMs - clip.trimStartMs);
  const effectiveDurationMs = getClipEffectiveDurationMs(clip);

  // Compute live playhead position inside this clip (if playhead is over this clip)
  const playheadInfo = useMemo(() => {
    const clipStart = clip.timelineStartMs;
    const clipEnd = clipStart + effectiveDurationMs;
    if (currentTimeMs < clipStart || currentTimeMs > clipEnd) {
      return null;
    }
    const localMs = Math.min(effectiveDurationMs, Math.max(0, currentTimeMs - clipStart));
    const mapped = mapLocalTimelineToSourceWithCurve(
      clip.trimStartMs,
      clip.trimEndMs,
      points,
      localMs,
    );
    return {
      progress: mapped.normalizedProgress,
      speed: mapped.instantaneousSpeed,
      svgX: posToSvgX(mapped.normalizedProgress),
      svgY: speedToSvgY(mapped.instantaneousSpeed),
    };
  }, [clip.timelineStartMs, clip.trimEndMs, clip.trimStartMs, currentTimeMs, effectiveDurationMs, points]);

  // Smooth SVG spline path + filled area polygon
  const { curvePathD, areaPathD } = useMemo(() => {
    const sampled = sampleSpeedCurveForPlot(points, 96);
    if (sampled.length === 0) return { curvePathD: '', areaPathD: '' };

    const cmds: string[] = [];
    for (let i = 0; i < sampled.length; i += 1) {
      const x = posToSvgX(sampled[i].position);
      const y = PAD_TOP + (1 - sampled[i].yNorm) * PLOT_H;
      cmds.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
    }
    const lineD = cmds.join(' ');
    const baseY = (PAD_TOP + PLOT_H).toFixed(1);
    const firstX = posToSvgX(sampled[0].position).toFixed(1);
    const lastX = posToSvgX(sampled[sampled.length - 1].position).toFixed(1);
    const fillD = `${lineD} L${lastX},${baseY} L${firstX},${baseY} Z`;
    return { curvePathD: lineD, areaPathD: fillD };
  }, [points]);

  const clientToSvgPoint = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = ((clientX - rect.left) / rect.width) * SVG_WIDTH;
    const y = ((clientY - rect.top) / rect.height) * SVG_HEIGHT;
    return { x, y };
  };

  const handleSvgPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const pt = clientToSvgPoint(e.clientX, e.clientY);
    if (!pt) return;

    // 1. Check hit against existing nodes first (generous 16 SVG-unit radius for touch comfort)
    let hitPoint: SpeedCurvePoint | null = null;
    let bestDistSq = 16 * 16;
    for (const node of points) {
      const nx = posToSvgX(node.position);
      const ny = speedToSvgY(node.speed);
      const dx = pt.x - nx;
      const dy = pt.y - ny;
      const dSq = dx * dx + dy * dy;
      if (dSq <= bestDistSq) {
        bestDistSq = dSq;
        hitPoint = node;
      }
    }

    if (hitPoint) {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      setSelectedPointId(hitPoint.id);
      setDraggingPointId(hitPoint.id);
      dragRef.current = {
        pointId: hitPoint.id,
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        recordedHistory: false,
      };
      return;
    }

    // 2. Clicked empty plot canvas -> manually insert a new node at clicked (position, speed) and drag it
    const insidePlot =
      pt.x >= PAD_LEFT - 4 &&
      pt.x <= PAD_LEFT + PLOT_W + 4 &&
      pt.y >= PAD_TOP - 6 &&
      pt.y <= PAD_TOP + PLOT_H + 6;
    if (!insidePlot) return;

    e.preventDefault();
    const { position, speed } = svgToCurveCoords(pt.x, pt.y);
    const res = addClipSpeedCurvePoint(clip.id, { position, speed });
    if (!res.ok) {
      showToast(res.error.message, 'error');
      return;
    }

    const added = res.value;
    setSelectedPointId(added.id);
    setDraggingPointId(added.id);
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointId: added.id,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      // Insertion already recorded an Undo history entry; drag adjustments merge cleanly
      recordedHistory: true,
    };
  };

  const handleSvgPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const movedDist = Math.hypot(e.clientX - drag.startClientX, e.clientY - drag.startClientY);
    if (movedDist < 1.5 && !drag.recordedHistory) return;

    const pt = clientToSvgPoint(e.clientX, e.clientY);
    if (!pt) return;

    const { position, speed } = svgToCurveCoords(pt.x, pt.y);
    const shouldRecord = !drag.recordedHistory;
    if (shouldRecord) {
      drag.recordedHistory = true;
    }

    const res = updateClipSpeedCurvePoint(
      clip.id,
      drag.pointId,
      { position, speed },
      shouldRecord,
    );
    if (!res.ok) {
      showToast(res.error.message, 'error');
    }
  };

  const finishDrag = (e: ReactPointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;
    setDraggingPointId(null);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleAddNodeButton = () => {
    // Prefer inserting right at the active playhead position if it lies inside this clip
    const preferredPos = playheadInfo?.progress;
    const res = addClipSpeedCurvePoint(clip.id, {
      position: preferredPos,
    });
    if (!res.ok) {
      showToast(res.error.message, 'error');
      return;
    }
    setSelectedPointId(res.value.id);
    showToast(`已新增變速節點（${Math.round(res.value.position * 100)}%）`, 'success');
  };

  const handleDeleteSelectedNode = () => {
    if (!selectedPoint || isSelectedEndpoint) return;
    const res = removeClipSpeedCurvePoint(clip.id, selectedPoint.id);
    if (!res.ok) {
      showToast(res.error.message, 'error');
      return;
    }
    showToast('已刪除變速節點');
  };

  const handleResetCurve = () => {
    const res = resetClipSpeedCurve(clip.id);
    if (!res.ok) {
      showToast(res.error.message, 'error');
      return;
    }
    showToast('已重設為等速曲線');
  };

  const handleJumpToSelectedNode = () => {
    if (!selectedPoint || !onSeek) return;
    const localMs = mapSourceProgressToLocalTimelineMs(
      sourceSpanMs,
      points,
      selectedPoint.position,
    );
    onSeek(clip.timelineStartMs + localMs);
  };

  const handleSvgKeyDown = (e: ReactKeyboardEvent<SVGSVGElement>) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (!selectedPoint) return;

    if ((e.key === 'Delete' || e.key === 'Backspace') && !isSelectedEndpoint) {
      e.preventDefault();
      handleDeleteSelectedNode();
      return;
    }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const delta = e.key === 'ArrowUp' ? 0.1 : -0.1;
      const res = updateClipSpeedCurvePoint(
        clip.id,
        selectedPoint.id,
        { speed: clampCurveSpeed(selectedPoint.speed + delta) },
        true,
      );
      if (!res.ok) showToast(res.error.message, 'error');
    } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !isSelectedEndpoint) {
      e.preventDefault();
      const delta = e.key === 'ArrowRight' ? 0.02 : -0.02;
      const res = updateClipSpeedCurvePoint(
        clip.id,
        selectedPoint.id,
        { position: selectedPoint.position + delta },
        true,
      );
      if (!res.ok) showToast(res.error.message, 'error');
    }
  };

  const minInteriorPos =
    selectedIndex > 0 && !isSelectedEndpoint
      ? points[selectedIndex - 1].position + MIN_SPEED_CURVE_NODE_GAP
      : 0;
  const maxInteriorPos =
    selectedIndex >= 0 && selectedIndex < points.length - 1 && !isSelectedEndpoint
      ? points[selectedIndex + 1].position - MIN_SPEED_CURVE_NODE_GAP
      : 1;

  const selectedLabel =
    selectedIndex === 0
      ? '起點'
      : selectedIndex === points.length - 1
        ? '終點'
        : `節點 ${selectedIndex + 1}`;

  const activeCalloutNode = selectedPoint
    ? {
        node: selectedPoint,
        x: posToSvgX(selectedPoint.position),
        y: speedToSvgY(selectedPoint.speed),
      }
    : null;

  return (
    <div className="space-y-3" data-testid="speed-curve-editor">
      {/* Duration & Node Counter Header */}
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-[#A6ABB8] font-numeric">
          {formatTimecodeMs(sourceSpanMs, true)} →{' '}
          <strong className="text-[#F4F5F7] font-semibold">
            {formatTimecodeMs(effectiveDurationMs, true)}
          </strong>
        </span>
        <span className="font-numeric text-[#C5C9D4]" data-testid="speed-curve-node-count">
          節點 {points.length}/{MAX_SPEED_CURVE_POINTS}
        </span>
      </div>

      {/* Curve Presets */}
      <div className="grid grid-cols-3 gap-1.5">
        {SPEED_CURVE_PRESETS.map((preset) => {
          const active = curve.presetId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              aria-pressed={active}
              title={preset.description}
              onClick={() => {
                const res = applyClipSpeedCurvePreset(clip.id, preset.id);
                if (!res.ok) showToast(res.error.message, 'error');
              }}
              className={`min-h-[32px] px-2 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                active
                  ? 'bg-white/22 text-white border border-white/35'
                  : 'bg-white/[0.05] text-[#C5C9D4] border border-white/10 hover:text-white'
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      {/* Interactive SVG Curve Graph */}
      <div className="rounded-xl bg-[#0D0F14] border border-white/12 p-1.5">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
          role="application"
          tabIndex={0}
          aria-label="影片變速曲線編輯畫布，點擊曲線空白處可新增節點，拖曳節點可調整速度"
          onPointerDown={handleSvgPointerDown}
          onPointerMove={handleSvgPointerMove}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          onKeyDown={handleSvgKeyDown}
          className="w-full h-auto block select-none touch-none cursor-crosshair focus:outline-none"
          data-testid="speed-curve-svg"
        >
          <defs>
            <linearGradient id={`speedCurveArea-${clip.id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#F4F5F7" stopOpacity="0.2" />
              <stop offset="100%" stopColor="#F4F5F7" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {/* Plot Background Frame */}
          <rect
            x={PAD_LEFT}
            y={PAD_TOP}
            width={PLOT_W}
            height={PLOT_H}
            rx={6}
            fill="rgba(255,255,255,0.02)"
            stroke="rgba(255,255,255,0.06)"
            strokeWidth={1}
          />

          {/* Vertical Reference Gridlines */}
          {X_TICKS.map((pos) => {
            const x = posToSvgX(pos);
            return (
              <g key={pos}>
                {pos > 0 && pos < 1 && (
                  <line
                    x1={x}
                    y1={PAD_TOP}
                    x2={x}
                    y2={PAD_TOP + PLOT_H}
                    stroke="rgba(255,255,255,0.06)"
                    strokeWidth={1}
                  />
                )}
                {(pos === 0 || pos === 0.5 || pos === 1) && (
                  <text
                    x={x}
                    y={SVG_HEIGHT - 6}
                    textAnchor={pos === 0 ? 'start' : pos === 1 ? 'end' : 'middle'}
                    fill="#A6ABB8"
                    fontSize={9}
                    fontFamily="JetBrains Mono, ui-monospace, monospace"
                  >
                    {Math.round(pos * 100)}%
                  </text>
                )}
              </g>
            );
          })}

          {/* Horizontal Logarithmic Speed Gridlines */}
          {Y_TICKS.map((tick) => {
            const y = speedToSvgY(tick.speed);
            return (
              <g key={tick.speed}>
                <line
                  x1={PAD_LEFT}
                  y1={y}
                  x2={PAD_LEFT + PLOT_W}
                  y2={y}
                  stroke={
                    tick.isBaseline ? 'rgba(244,245,247,0.28)' : 'rgba(255,255,255,0.08)'
                  }
                  strokeWidth={tick.isBaseline ? 1.1 : 1}
                  strokeDasharray={tick.isBaseline ? '3 3' : undefined}
                />
                <text
                  x={PAD_LEFT - 6}
                  y={y + 3}
                  textAnchor="end"
                  fill={tick.isBaseline ? '#F4F5F7' : '#A6ABB8'}
                  fontSize={9}
                  fontWeight={tick.isBaseline ? 600 : 500}
                  fontFamily="JetBrains Mono, ui-monospace, monospace"
                >
                  {tick.label}
                </text>
              </g>
            );
          })}

          {/* Area Fill & Monotone Cubic Hermite Curve */}
          {areaPathD && <path d={areaPathD} fill={`url(#speedCurveArea-${clip.id})`} />}
          {curvePathD && (
            <path
              d={curvePathD}
              fill="none"
              stroke="#F4F5F7"
              strokeWidth={2.2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Live Crimson Playhead Indicator on Curve */}
          {playheadInfo && (
            <g className="pointer-events-none">
              <line
                x1={playheadInfo.svgX}
                y1={PAD_TOP}
                x2={playheadInfo.svgX}
                y2={PAD_TOP + PLOT_H}
                stroke="#EF4444"
                strokeWidth={1.3}
                strokeOpacity={0.85}
              />
              <circle
                cx={playheadInfo.svgX}
                cy={playheadInfo.svgY}
                r={4}
                fill="#EF4444"
                stroke="#F4F5F7"
                strokeWidth={1.5}
              />
            </g>
          )}

          {/* Interactive Control Nodes */}
          {points.map((node, idx) => {
            const cx = posToSvgX(node.position);
            const cy = speedToSvgY(node.speed);
            const isSelected = node.id === resolvedSelectedId;
            const isDragging = node.id === draggingPointId;
            const isEndpoint = idx === 0 || idx === points.length - 1;

            return (
              <g
                key={node.id}
                data-testid={`speed-curve-node-${idx}`}
                className="cursor-grab active:cursor-grabbing"
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (!isEndpoint) {
                    const res = removeClipSpeedCurvePoint(clip.id, node.id);
                    if (!res.ok) showToast(res.error.message, 'error');
                    else showToast('已刪除變速節點');
                  }
                }}
              >
                {/* Invisible touch-friendly hit circle */}
                <circle cx={cx} cy={cy} r={14} fill="transparent" />

                {/* Selection halo */}
                {(isSelected || isDragging) && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={isDragging ? 11 : 9.5}
                    fill="rgba(244,245,247,0.16)"
                    stroke="rgba(244,245,247,0.45)"
                    strokeWidth={1}
                  />
                )}

                {/* Node core */}
                {isEndpoint ? (
                  <rect
                    x={cx - (isSelected ? 5 : 4)}
                    y={cy - (isSelected ? 5 : 4)}
                    width={isSelected ? 10 : 8}
                    height={isSelected ? 10 : 8}
                    rx={2.5}
                    fill={isSelected ? '#F4F5F7' : '#161922'}
                    stroke="#F4F5F7"
                    strokeWidth={1.8}
                  />
                ) : (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={isSelected ? 5.5 : 4.5}
                    fill={isSelected ? '#F4F5F7' : '#161922'}
                    stroke="#F4F5F7"
                    strokeWidth={1.8}
                  />
                )}
              </g>
            );
          })}

          {/* Floating Speed Value Badge above Selected/Dragged Node */}
          {activeCalloutNode && (
            <g className="pointer-events-none">
              {(() => {
                const badgeW = 46;
                const badgeH = 16;
                const bx = Math.min(
                  SVG_WIDTH - PAD_RIGHT - badgeW,
                  Math.max(PAD_LEFT, activeCalloutNode.x - badgeW / 2),
                );
                const placeBelow = activeCalloutNode.y < PAD_TOP + 24;
                const by = placeBelow
                  ? activeCalloutNode.y + 11
                  : activeCalloutNode.y - badgeH - 9;
                return (
                  <>
                    <rect
                      x={bx}
                      y={by}
                      width={badgeW}
                      height={badgeH}
                      rx={4}
                      fill="#181B24"
                      stroke="rgba(244,245,247,0.32)"
                      strokeWidth={0.9}
                    />
                    <text
                      x={bx + badgeW / 2}
                      y={by + 11}
                      textAnchor="middle"
                      fill="#F4F5F7"
                      fontSize={9.5}
                      fontWeight={600}
                      fontFamily="JetBrains Mono, ui-monospace, monospace"
                    >
                      {formatSpeedBadge(activeCalloutNode.node.speed)}
                    </text>
                  </>
                );
              })()}
            </g>
          )}
        </svg>
      </div>

      {/* Manual Node Actions Toolbar */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={points.length >= MAX_SPEED_CURVE_POINTS}
          onClick={handleAddNodeButton}
          data-testid="add-speed-node-btn"
          className="flex-1 min-h-[38px] px-2.5 rounded-xl btn-primary-ivory text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" strokeWidth={2.2} aria-hidden="true" />
          <span>新增節點</span>
        </button>

        <button
          type="button"
          disabled={!selectedPoint || isSelectedEndpoint}
          onClick={handleDeleteSelectedNode}
          data-testid="delete-speed-node-btn"
          aria-label="刪除選取的變速節點"
          title={isSelectedEndpoint ? '起點與終點不可刪除' : '刪除此節點'}
          className="min-h-[38px] px-2.5 rounded-xl bg-[#EF4444]/12 border border-[#EF4444]/30 text-xs font-medium text-[#FCA5A5] hover:bg-[#EF4444]/22 inline-flex items-center justify-center gap-1 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>刪除</span>
        </button>

        <button
          type="button"
          onClick={handleResetCurve}
          aria-label="重設變速曲線為 1x"
          title="重設曲線 (1x)"
          className="w-[38px] h-[38px] rounded-xl glass-capsule flex items-center justify-center text-[#C5C9D4] hover:text-white cursor-pointer shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Selected Node Precision Inspector (Single-Pointer Accessible Controls) */}
      {selectedPoint && (
        <div className="rounded-xl bg-[#161922] border border-white/10 p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="font-semibold text-[#F4F5F7]">{selectedLabel}</span>
              <span className="font-numeric text-[11px] text-[#A6ABB8]">
                {Math.round(selectedPoint.position * 100)}%
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="font-numeric text-xs font-semibold text-[#F4F5F7]">
                {formatSpeedBadge(selectedPoint.speed)}
              </span>
              {onSeek && (
                <button
                  type="button"
                  onClick={handleJumpToSelectedNode}
                  aria-label="移動播放頭至此節點位置"
                  title="播放頭跳至此節點"
                  className="p-1 rounded-md bg-white/[0.07] border border-white/12 text-[#C5C9D4] hover:text-white hover:bg-white/14 cursor-pointer"
                >
                  <LocateFixed className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          {/* Precision Speed Slider */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[#C5C9D4]">節點速度</span>
              <span className="font-numeric text-[#A6ABB8]">
                {MIN_CLIP_SPEED}x – {MAX_CLIP_SPEED}x
              </span>
            </div>
            <input
              type="range"
              min={MIN_CLIP_SPEED}
              max={MAX_CLIP_SPEED}
              step={0.05}
              value={selectedPoint.speed}
              aria-label="調整選取節點速度倍率"
              onPointerDown={() => {
                sliderHistoryCommittedRef.current = false;
              }}
              onPointerUp={() => {
                sliderHistoryCommittedRef.current = false;
              }}
              onBlur={() => {
                sliderHistoryCommittedRef.current = false;
              }}
              onChange={(e) => {
                const record = !sliderHistoryCommittedRef.current;
                sliderHistoryCommittedRef.current = true;
                const res = updateClipSpeedCurvePoint(
                  clip.id,
                  selectedPoint.id,
                  { speed: Number(e.target.value) },
                  record,
                );
                if (!res.ok) showToast(res.error.message, 'error');
              }}
              className="obsidian-slider"
            />
          </div>

          {/* Precision Position Slider (Interior Nodes Only) */}
          {!isSelectedEndpoint && maxInteriorPos > minInteriorPos && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#C5C9D4]">節點時間位置</span>
                <span className="font-numeric text-[#A6ABB8]">
                  {formatTimecodeMs(
                    Math.round(sourceSpanMs * selectedPoint.position),
                    true,
                  )}
                </span>
              </div>
              <input
                type="range"
                min={Math.round(minInteriorPos * 1000)}
                max={Math.round(maxInteriorPos * 1000)}
                step={5}
                value={Math.round(selectedPoint.position * 1000)}
                aria-label="調整選取節點位置百分比"
                onPointerDown={() => {
                  sliderHistoryCommittedRef.current = false;
                }}
                onPointerUp={() => {
                  sliderHistoryCommittedRef.current = false;
                }}
                onBlur={() => {
                  sliderHistoryCommittedRef.current = false;
                }}
                onChange={(e) => {
                  const record = !sliderHistoryCommittedRef.current;
                  sliderHistoryCommittedRef.current = true;
                  const res = updateClipSpeedCurvePoint(
                    clip.id,
                    selectedPoint.id,
                    { position: Number(e.target.value) / 1000 },
                    record,
                  );
                  if (!res.ok) showToast(res.error.message, 'error');
                }}
                className="obsidian-slider"
              />
            </div>
          )}
        </div>
      )}

      {/* Live Instantaneous Speed Hint */}
      <p className="text-[11px] text-[#A6ABB8] leading-relaxed">
        點擊曲線圖空白處或按「新增節點」手動加點，拖曳節點即時變速；雙擊節點可快速移除。
        {playheadInfo && (
          <span className="ml-1 font-numeric text-[#F4F5F7]">
            目前 {evaluateSpeedCurveAtProgress(points, playheadInfo.progress).toFixed(2)}x
          </span>
        )}
      </p>
    </div>
  );
}
