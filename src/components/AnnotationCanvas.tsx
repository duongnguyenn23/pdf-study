import React, { useEffect, useRef } from 'react';
import type { PenToolType, Stroke, StrokePoint } from '../types';

interface AnnotationCanvasProps {
  width: number;
  height: number;
  strokes: Stroke[];
  activeTool: PenToolType;
  color: string;
  strokeWidthPx: number;
  isDrawMode: boolean;
  onAddStroke: (stroke: Stroke) => void;
  onEraseStroke: (strokeId: string) => void;
}

function drawStrokeOnCtx(
  ctx: CanvasRenderingContext2D,
  stroke: Stroke,
  width: number,
  height: number
) {
  if (stroke.points.length === 0) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = stroke.color;
  ctx.globalAlpha = stroke.opacity;

  if (stroke.tool === 'highlighter') {
    ctx.globalCompositeOperation = 'multiply';
    ctx.lineCap = 'butt';
  } else {
    ctx.globalCompositeOperation = 'source-over';
  }

  const baseWidth = Math.max(1, stroke.width * width);

  if (stroke.points.length === 1) {
    const p = stroke.points[0];
    ctx.fillStyle = stroke.color;
    ctx.beginPath();
    ctx.arc(p.x * width, p.y * height, baseWidth / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  // Smooth quadratic Bezier curve with gentle pressure modulation for Apple Pencil
  ctx.beginPath();
  const p0 = stroke.points[0];
  ctx.moveTo(p0.x * width, p0.y * height);

  if (stroke.tool === 'pen') {
    // Variable pressure segments for natural handwriting feel
    for (let i = 1; i < stroke.points.length; i++) {
      const prev = stroke.points[i - 1];
      const curr = stroke.points[i];
      const midX = ((prev.x + curr.x) / 2) * width;
      const midY = ((prev.y + curr.y) / 2) * height;
      const pressureFactor = 0.65 + (curr.pressure || 0.5) * 0.7;
      ctx.lineWidth = Math.max(1, baseWidth * pressureFactor);
      ctx.beginPath();
      ctx.moveTo(prev.x * width, prev.y * height);
      ctx.quadraticCurveTo(prev.x * width, prev.y * height, midX, midY);
      ctx.lineTo(curr.x * width, curr.y * height);
      ctx.stroke();
    }
  } else {
    ctx.lineWidth = baseWidth;
    for (let i = 1; i < stroke.points.length - 1; i++) {
      const curr = stroke.points[i];
      const next = stroke.points[i + 1];
      const midX = ((curr.x + next.x) / 2) * width;
      const midY = ((curr.y + next.y) / 2) * height;
      ctx.quadraticCurveTo(curr.x * width, curr.y * height, midX, midY);
    }
    const last = stroke.points[stroke.points.length - 1];
    ctx.lineTo(last.x * width, last.y * height);
    ctx.stroke();
  }

  ctx.restore();
}

function hitTestStroke(
  stroke: Stroke,
  normX: number,
  normY: number,
  width: number,
  height: number,
  thresholdPx = 14
): boolean {
  const px = normX * width;
  const py = normY * height;
  const tol = Math.max(thresholdPx, (stroke.width * width) / 2 + 8);
  const tolSq = tol * tol;

  for (const pt of stroke.points) {
    const dx = pt.x * width - px;
    const dy = pt.y * height - py;
    if (dx * dx + dy * dy <= tolSq) return true;
  }
  return false;
}

export const AnnotationCanvas: React.FC<AnnotationCanvasProps> = ({
  width,
  height,
  strokes,
  activeTool,
  color,
  strokeWidthPx,
  isDrawMode,
  onAddStroke,
  onEraseStroke,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeStrokeRef = useRef<Stroke | null>(null);
  const activePointerIdRef = useRef<number | null>(null);

  // Redraw all persisted strokes whenever strokes or dimensions change.
  // Skip allocating GPU canvas memory when there are no strokes and not drawing!
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || width <= 0 || height <= 0) return;

    if (strokes.length === 0 && !isDrawMode && !activeStrokeRef.current) {
      canvas.width = 0;
      canvas.height = 0;
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    for (const stroke of strokes) {
      drawStrokeOnCtx(ctx, stroke, width, height);
    }
    if (activeStrokeRef.current) {
      drawStrokeOnCtx(ctx, activeStrokeRef.current, width, height);
    }

    return () => {
      // Release GPU memory cleanly on unmount
      if (!canvasRef.current) {
        canvas.width = 0;
        canvas.height = 0;
      }
    };
  }, [strokes, width, height, isDrawMode]);

  // Prevent iPadOS Safari from scrolling when dragging Apple Pencil (touchType === 'stylus'),
  // while keeping finger/palm touch scrolling and pinch-zoom completely unaffected.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !isDrawMode) return;

    const preventStylusScroll = (e: TouchEvent) => {
      for (let i = 0; i < e.touches.length; i++) {
        const touch = e.touches[i] as Touch & { touchType?: string };
        if (touch.touchType === 'stylus') {
          e.preventDefault();
          return;
        }
      }
    };

    canvas.addEventListener('touchstart', preventStylusScroll, { passive: false });
    canvas.addEventListener('touchmove', preventStylusScroll, { passive: false });
    return () => {
      canvas.removeEventListener('touchstart', preventStylusScroll);
      canvas.removeEventListener('touchmove', preventStylusScroll);
    };
  }, [isDrawMode]);

  const getNormalizedPoint = (e: React.PointerEvent<HTMLCanvasElement>): StrokePoint => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height)),
      pressure: e.pointerType === 'pen' ? e.pressure || 0.5 : 0.5,
    };
  };

  const shouldAcceptPointer = (e: React.PointerEvent<HTMLCanvasElement>): boolean => {
    // Always reject touch (finger / palm) so accidental hand touches never draw
    if (e.pointerType === 'touch') return false;
    if (!isDrawMode) return false;
    // Accept Apple Pencil / stylus and desktop mouse
    return e.pointerType === 'pen' || e.pointerType === 'mouse';
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!shouldAcceptPointer(e)) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    activePointerIdRef.current = e.pointerId;

    const pt = getNormalizedPoint(e);

    if (activeTool === 'eraser') {
      const hit = strokes.find((s) => hitTestStroke(s, pt.x, pt.y, width, height));
      if (hit) onEraseStroke(hit.id);
      return;
    }

    const effectiveWidthPx =
      activeTool === 'highlighter'
        ? Math.max(14, strokeWidthPx * 4.5)
        : activeTool === 'marker'
        ? Math.max(4, strokeWidthPx * 1.8)
        : strokeWidthPx;

    const newStroke: Stroke = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      tool: activeTool,
      color,
      width: effectiveWidthPx / Math.max(1, width),
      opacity: activeTool === 'highlighter' ? 0.38 : activeTool === 'marker' ? 0.88 : 0.96,
      points: [pt],
    };

    activeStrokeRef.current = newStroke;
    renderLiveStroke();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();

    const pt = getNormalizedPoint(e);

    if (activeTool === 'eraser') {
      const hit = strokes.find((s) => hitTestStroke(s, pt.x, pt.y, width, height));
      if (hit) onEraseStroke(hit.id);
      return;
    }

    if (!activeStrokeRef.current) return;
    activeStrokeRef.current.points.push(pt);
    renderLiveStroke();
  };

  const finishPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    activePointerIdRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    if (activeStrokeRef.current) {
      const finished = activeStrokeRef.current;
      activeStrokeRef.current = null;
      onAddStroke(finished);
    }
  };

  const renderLiveStroke = () => {
    const canvas = canvasRef.current;
    if (!canvas || !activeStrokeRef.current) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    for (const stroke of strokes) {
      drawStrokeOnCtx(ctx, stroke, width, height);
    }
    drawStrokeOnCtx(ctx, activeStrokeRef.current, width, height);
  };

  const interactive = isDrawMode;

  return (
    <canvas
      ref={canvasRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishPointer}
      onPointerCancel={finishPointer}
      style={{
        width,
        height,
        touchAction: 'pan-x pan-y',
        pointerEvents: interactive ? 'auto' : 'none',
        cursor:
          interactive
            ? activeTool === 'eraser'
              ? 'cell'
              : 'crosshair'
            : 'default',
      }}
      className="absolute inset-0 z-20"
    />
  );
};
