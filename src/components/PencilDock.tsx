import React from 'react';
import {
  Eraser,
  Highlighter,
  Pen,
  PenTool,
  Redo2,
  Trash2,
  Undo2,
  Hand,
} from 'lucide-react';
import type { PenToolType } from '../types';

interface PencilDockProps {
  activeTool: PenToolType;
  color: string;
  strokeWidth: number;
  applePencilOnly: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onSelectTool: (tool: PenToolType) => void;
  onSelectColor: (color: string) => void;
  onChangeWidth: (w: number) => void;
  onToggleApplePencilOnly: () => void;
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

export const PencilDock: React.FC<PencilDockProps> = ({
  activeTool,
  color,
  strokeWidth,
  applePencilOnly,
  canUndo,
  canRedo,
  onSelectTool,
  onSelectColor,
  onChangeWidth,
  onToggleApplePencilOnly,
  onUndo,
  onRedo,
  onClearPage,
}) => {
  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 pb-safe max-w-[96vw]"
    >
      <div className="ipad-glass rounded-full px-2.5 py-1.5 shadow-[0_12px_40px_rgba(0,0,0,0.55)] flex items-center gap-1 sm:gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {/* Undo / Redo */}
        <div className="flex items-center gap-0.5 pr-1 border-r border-white/10 shrink-0">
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
        <div className="flex items-center gap-0.5 shrink-0">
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
        <div className="flex items-center gap-1 px-1.5 border-l border-r border-white/10 shrink-0">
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
        <div className="hidden md:flex items-center gap-1 px-1 shrink-0">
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

        {/* Palm Rejection (Apple Pencil Only) */}
        <button
          type="button"
          onClick={onToggleApplePencilOnly}
          title={
            applePencilOnly
              ? 'Đang bật: Chỉ vẽ bằng Apple Pencil (ngón tay dùng để cuộn trang)'
              : 'Đang tắt: Vẽ được bằng cả ngón tay, chuột và Apple Pencil'
          }
          className={`flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-medium transition cursor-pointer shrink-0 ${
            applePencilOnly
              ? 'bg-sky-500/25 text-sky-200 border border-sky-400/40'
              : 'bg-white/5 text-zinc-300 hover:bg-white/10'
          }`}
        >
          <Hand className="w-3.5 h-3.5" />
          <span className="hidden md:inline">
            {applePencilOnly ? 'Chỉ Pencil' : 'Chạm & Pencil'}
          </span>
        </button>

        {/* Clear Page */}
        <button
          type="button"
          onClick={onClearPage}
          title="Xóa hết nét vẽ trang hiện tại"
          className="p-1.5 rounded-full text-zinc-400 hover:text-rose-400 hover:bg-rose-500/15 transition cursor-pointer shrink-0"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
