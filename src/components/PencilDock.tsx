import React, { useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Eraser,
  GripHorizontal,
  GripVertical,
  Highlighter,
  Pen,
  PenTool,
  Redo2,
  Trash2,
  Undo2,
} from 'lucide-react';
import type { PenToolType } from '../types';

export type DockEdge = 'bottom' | 'top' | 'left' | 'right';

interface PencilDockProps {
  activeTool: PenToolType;
  color: string;
  strokeWidth: number;
  canUndo: boolean;
  canRedo: boolean;
  onSelectTool: (tool: PenToolType) => void;
  onSelectColor: (color: string) => void;
  onChangeWidth: (w: number) => void;
  onUndo: () => void;
  onRedo: () => void;
  onClearPage: () => void;
}

const COLORS = [
  { hex: '#ef4444', label: 'Đỏ' },
  { hex: '#18181b', label: 'Đen' },
  { hex: '#2563eb', label: 'Xanh dương' },
  { hex: '#facc15', label: 'Vàng highlight' },
  { hex: '#22c55e', label: 'Xanh lá' },
  { hex: '#f97316', label: 'Cam' },
];

function getNearestEdge(clientX: number, clientY: number): DockEdge {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const distances: { edge: DockEdge; dist: number }[] = [
    { edge: 'top', dist: clientY },
    { edge: 'bottom', dist: h - clientY },
    { edge: 'left', dist: clientX },
    { edge: 'right', dist: w - clientX },
  ];
  distances.sort((a, b) => a.dist - b.dist);
  return distances[0].edge;
}

export const PencilDock: React.FC<PencilDockProps> = ({
  activeTool,
  color,
  strokeWidth,
  canUndo,
  canRedo,
  onSelectTool,
  onSelectColor,
  onChangeWidth,
  onUndo,
  onRedo,
  onClearPage,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [dockEdge, setDockEdge] = useState<DockEdge>('bottom');
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(null);
  const [previewEdge, setPreviewEdge] = useState<DockEdge | null>(null);

  const dragStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    hasMoved: boolean;
    fromCollapsed: boolean;
  } | null>(null);

  const isVertical = dockEdge === 'left' || dockEdge === 'right';

  const startDrag = (e: React.PointerEvent<HTMLElement>, fromCollapsed: boolean) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      hasMoved: false,
      fromCollapsed,
    };
  };

  const moveDrag = (e: React.PointerEvent<HTMLElement>) => {
    const state = dragStateRef.current;
    if (!state || state.pointerId !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();

    const dx = e.clientX - state.startX;
    const dy = e.clientY - state.startY;
    if (!state.hasMoved && dx * dx + dy * dy > 36) {
      state.hasMoved = true;
    }

    if (state.hasMoved) {
      const clampedX = Math.min(window.innerWidth - 28, Math.max(28, e.clientX));
      const clampedY = Math.min(window.innerHeight - 28, Math.max(28, e.clientY));
      setDragPos({ x: clampedX, y: clampedY });
      setPreviewEdge(getNearestEdge(clampedX, clampedY));
    }
  };

  const endDrag = (e: React.PointerEvent<HTMLElement>) => {
    const state = dragStateRef.current;
    if (!state || state.pointerId !== e.pointerId) return;
    dragStateRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    if (state.hasMoved) {
      const nextEdge = getNearestEdge(e.clientX, e.clientY);
      setDockEdge(nextEdge);
      setCollapsed(false);
    } else if (state.fromCollapsed) {
      setCollapsed(false);
    }

    setDragPos(null);
    setPreviewEdge(null);
  };

  const ActiveToolIcon =
    activeTool === 'eraser'
      ? Eraser
      : activeTool === 'highlighter'
      ? Highlighter
      : activeTool === 'marker'
      ? Pen
      : PenTool;

  const CollapseIcon =
    dockEdge === 'top'
      ? ChevronUp
      : dockEdge === 'left'
      ? ChevronLeft
      : dockEdge === 'right'
      ? ChevronRight
      : ChevronDown;

  const edgePositionClass: Record<DockEdge, string> = {
    bottom: 'bottom-5 left-1/2 -translate-x-1/2 pb-safe',
    top: 'top-16 left-1/2 -translate-x-1/2 pt-safe',
    left: 'left-3 top-1/2 -translate-y-1/2',
    right: 'right-3 top-1/2 -translate-y-1/2',
  };

  const previewIndicatorClass: Record<DockEdge, string> = {
    bottom: 'bottom-3 left-1/2 -translate-x-1/2 w-36 h-1.5',
    top: 'top-15 left-1/2 -translate-x-1/2 w-36 h-1.5',
    left: 'left-2 top-1/2 -translate-y-1/2 w-1.5 h-36',
    right: 'right-2 top-1/2 -translate-y-1/2 w-1.5 h-36',
  };

  // While dragging (from either collapsed pill or expanded handle), show floating pill + edge snap guide
  if (dragPos) {
    return (
      <>
        {previewEdge && (
          <div
            className={`fixed z-30 rounded-full bg-sky-400/70 shadow-[0_0_16px_rgba(56,189,248,0.8)] pointer-events-none transition-all duration-150 ${previewIndicatorClass[previewEdge]}`}
          />
        )}
        <div
          onClick={(e) => e.stopPropagation()}
          style={{ left: dragPos.x, top: dragPos.y, transform: 'translate(-50%, -50%)' }}
          className="fixed z-50 pointer-events-none"
        >
          <div className="w-12 h-12 rounded-full ipad-glass shadow-[0_12px_36px_rgba(0,0,0,0.65)] flex items-center justify-center ring-2 ring-sky-400/70 scale-110">
            <ActiveToolIcon className="w-5 h-5 text-white" />
            {activeTool !== 'eraser' && (
              <span
                className="absolute bottom-1.5 right-1.5 w-2.5 h-2.5 rounded-full ring-2 ring-zinc-900"
                style={{ backgroundColor: color }}
              />
            )}
          </div>
        </div>
      </>
    );
  }

  // Collapsed compact circular floating pen button
  if (collapsed) {
    return (
      <div
        onClick={(e) => e.stopPropagation()}
        className={`fixed z-40 ${edgePositionClass[dockEdge]}`}
      >
        <button
          type="button"
          onPointerDown={(e) => startDrag(e, true)}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          title="Mở thanh bút viết (kéo để gắn vào cạnh màn hình)"
          className="relative w-11 h-11 rounded-full ipad-glass shadow-[0_10px_30px_rgba(0,0,0,0.55)] flex items-center justify-center text-zinc-100 hover:scale-105 active:scale-95 transition touch-none cursor-grab active:cursor-grabbing"
        >
          <ActiveToolIcon className="w-5 h-5" />
          {activeTool !== 'eraser' && (
            <span
              className="absolute bottom-1.5 right-1.5 w-2.5 h-2.5 rounded-full ring-2 ring-zinc-900"
              style={{ backgroundColor: color }}
            />
          )}
        </button>
      </div>
    );
  }

  // Expanded full dock (adapts horizontally for top/bottom and vertically for left/right)
  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className={`fixed z-40 ${edgePositionClass[dockEdge]} ${
        isVertical ? 'max-h-[82vh]' : 'max-w-[96vw]'
      }`}
    >
      <div
        className={`ipad-glass rounded-full shadow-[0_12px_40px_rgba(0,0,0,0.55)] flex items-center gap-1 sm:gap-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
          isVertical
            ? 'flex-col px-1.5 py-2.5 overflow-y-auto max-h-[82vh]'
            : 'flex-row px-2.5 py-1.5 overflow-x-auto'
        }`}
      >
        {/* Drag Handle to reposition dock to any edge */}
        <button
          type="button"
          onPointerDown={(e) => startDrag(e, false)}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          title="Kéo để di chuyển thanh bút sang cạnh khác"
          className="p-1 rounded-full text-zinc-400 hover:text-zinc-100 hover:bg-white/10 transition touch-none cursor-grab active:cursor-grabbing shrink-0"
        >
          {isVertical ? (
            <GripHorizontal className="w-3.5 h-3.5" />
          ) : (
            <GripVertical className="w-3.5 h-3.5" />
          )}
        </button>

        {/* Undo / Redo */}
        <div
          className={`flex items-center gap-0.5 shrink-0 ${
            isVertical
              ? 'flex-col pb-1 border-b border-white/10'
              : 'flex-row pr-1 border-r border-white/10'
          }`}
        >
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title="Hoàn tác (Undo)"
            className="p-1.5 rounded-full text-zinc-200 hover:bg-white/10 disabled:opacity-30 transition cursor-pointer"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title="Làm lại (Redo)"
            className="p-1.5 rounded-full text-zinc-200 hover:bg-white/10 disabled:opacity-30 transition cursor-pointer"
          >
            <Redo2 className="w-4 h-4" />
          </button>
        </div>

        {/* Drawing Tools (iPad Pencil Dock style) */}
        <div
          className={`flex items-center gap-0.5 shrink-0 ${
            isVertical ? 'flex-col' : 'flex-row'
          }`}
        >
          <button
            type="button"
            onClick={() => onSelectTool('pen')}
            title="Bút mực (Apple Pencil)"
            className={`p-1.5 rounded-full transition cursor-pointer ${
              activeTool === 'pen'
                ? 'bg-blue-500 text-white shadow-md scale-105'
                : 'text-zinc-300 hover:bg-white/10'
            }`}
          >
            <PenTool className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => onSelectTool('marker')}
            title="Bút dạ"
            className={`p-1.5 rounded-full transition cursor-pointer ${
              activeTool === 'marker'
                ? 'bg-blue-500 text-white shadow-md scale-105'
                : 'text-zinc-300 hover:bg-white/10'
            }`}
          >
            <Pen className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              onSelectTool('highlighter');
              if (color === '#18181b') onSelectColor('#facc15');
            }}
            title="Bút highlight (dạ quang)"
            className={`p-1.5 rounded-full transition cursor-pointer ${
              activeTool === 'highlighter'
                ? 'bg-amber-400 text-zinc-950 shadow-md scale-105'
                : 'text-zinc-300 hover:bg-white/10'
            }`}
          >
            <Highlighter className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => onSelectTool('eraser')}
            title="Tẩy nét viết"
            className={`p-1.5 rounded-full transition cursor-pointer ${
              activeTool === 'eraser'
                ? 'bg-rose-500 text-white shadow-md scale-105'
                : 'text-zinc-300 hover:bg-white/10'
            }`}
          >
            <Eraser className="w-4 h-4" />
          </button>
        </div>

        {/* Color Swatches */}
        <div
          className={`flex items-center gap-1 shrink-0 ${
            isVertical
              ? 'flex-col py-1.5 border-t border-b border-white/10'
              : 'flex-row px-1.5 border-l border-r border-white/10'
          }`}
        >
          {COLORS.map((c) => (
            <button
              key={c.hex}
              type="button"
              onClick={() => {
                onSelectColor(c.hex);
                if (activeTool === 'eraser') onSelectTool('pen');
              }}
              title={c.label}
              style={{ backgroundColor: c.hex }}
              className={`w-4 h-4 sm:w-5 sm:h-5 rounded-full transition cursor-pointer shrink-0 ${
                color === c.hex && activeTool !== 'eraser'
                  ? 'ring-2 ring-white ring-offset-2 ring-offset-zinc-900 scale-110'
                  : 'opacity-80 hover:opacity-100 border border-white/25'
              }`}
            />
          ))}
        </div>

        {/* Width selector */}
        <div
          className={`hidden md:flex items-center gap-1 shrink-0 ${
            isVertical ? 'flex-col py-0.5' : 'flex-row px-1'
          }`}
        >
          {[2, 4, 7].map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => onChangeWidth(w)}
              title={`Độ dày ${w}px`}
              className={`w-6 h-6 rounded-full flex items-center justify-center transition cursor-pointer ${
                strokeWidth === w ? 'bg-white/20' : 'hover:bg-white/10'
              }`}
            >
              <span
                className="rounded-full bg-white"
                style={{ width: w + 3, height: w + 3 }}
              />
            </button>
          ))}
        </div>

        {/* Clear Page */}
        <button
          type="button"
          onClick={onClearPage}
          title="Xóa hết nét vẽ trang hiện tại"
          className="p-1.5 rounded-full text-zinc-400 hover:text-rose-400 hover:bg-rose-500/15 transition cursor-pointer shrink-0"
        >
          <Trash2 className="w-4 h-4" />
        </button>

        {/* Collapse Button */}
        <button
          type="button"
          onClick={() => setCollapsed(true)}
          title="Thu gọn thanh bút"
          className={`p-1.5 rounded-full text-zinc-300 hover:text-white hover:bg-white/15 transition cursor-pointer shrink-0 ${
            isVertical ? 'border-t border-white/10 pt-1.5' : 'border-l border-white/10 pl-1.5'
          }`}
        >
          <CollapseIcon className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
