import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { drawBrushStroke } from '../../engine/brushRenderer';
import { useEditorStore } from '../../store/useEditorStore';
import type { StrokePoint } from '../../types/editor';

interface DrawingOverlayProps {
  width: number;
  height: number;
}

export function DrawingOverlay({ width, height }: DrawingOverlayProps) {
  const brushSettings = useEditorStore((s) => s.brushSettings);
  const addBrushStroke = useEditorStore((s) => s.addBrushStroke);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointsRef = useRef<StrokePoint[]>([]);
  const drawingRef = useRef(false);
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
  }, [width, height]);

  const redrawPreview = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (pointsRef.current.length === 0) return;

    if (brushSettings.mode === 'eraser') {
      // Subtle translucent guide trail while dragging eraser before committing destination-out
      ctx.save();
      ctx.globalAlpha = 0.24;
      drawBrushStroke(
        ctx,
        {
          mode: 'marker',
          color: '#F4F5F7',
          size: Math.round(brushSettings.size * 1.4),
          points: pointsRef.current,
        },
        canvas.width,
        canvas.height,
      );
      ctx.restore();
      return;
    }

    drawBrushStroke(
      ctx,
      {
        mode: brushSettings.mode,
        color: brushSettings.color,
        size: brushSettings.size,
        points: pointsRef.current,
      },
      canvas.width,
      canvas.height,
    );
  };

  const toNormalizedPoint = (e: PointerEvent<HTMLCanvasElement>): StrokePoint => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = Math.min(1, Math.max(0, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const ny = Math.min(1, Math.max(0, (e.clientY - rect.top) / Math.max(1, rect.height)));
    const pressure = e.pressure > 0 ? e.pressure : 0.5;
    return [nx, ny, pressure];
  };

  const handlePointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    pointsRef.current = [toNormalizedPoint(e)];
    redrawPreview();
  };

  const handlePointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setCursorPos({ x: e.clientX - rect.left, y: e.clientY - rect.top });
    if (!drawingRef.current) return;
    e.preventDefault();
    pointsRef.current.push(toNormalizedPoint(e));
    redrawPreview();
  };

  const finishStroke = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const committed = [...pointsRef.current];
    pointsRef.current = [];

    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }

    if (committed.length > 0) {
      addBrushStroke({
        mode: brushSettings.mode,
        color: brushSettings.color,
        size: brushSettings.size,
        points: committed,
      });
    }
  };

  const brushDotDiameter = Math.max(
    8,
    Math.round((brushSettings.size / 1080) * Math.min(width, height) * (brushSettings.mode === 'eraser' ? 1.75 : 1)),
  );

  return (
    <div
      style={{ width, height }}
      className="absolute inset-0 z-20 touch-none cursor-crosshair"
    >
      <canvas
        ref={canvasRef}
        aria-label="平滑手繪筆刷圖層"
        style={{ width, height }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishStroke}
        onPointerCancel={finishStroke}
        onPointerLeave={() => setCursorPos(null)}
        className="block w-full h-full touch-none"
      />
      {cursorPos && (
        <div
          aria-hidden="true"
          style={{
            left: cursorPos.x,
            top: cursorPos.y,
            width: brushDotDiameter,
            height: brushDotDiameter,
          }}
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/80 bg-white/10"
        />
      )}
    </div>
  );
}
