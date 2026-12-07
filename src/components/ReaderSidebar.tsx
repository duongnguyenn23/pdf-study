import React, { useState } from 'react';
import {
  Bookmark,
  BookOpen,
  List,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { speakEnglish } from '../services/dictionary';
import type { OutlineItem, SavedWord } from '../types';

type SidebarTab = 'outline' | 'bookmarks' | 'vocab';

interface ReaderSidebarProps {
  open: boolean;
  initialTab?: SidebarTab;
  totalPages: number;
  currentPage: number;
  outline: OutlineItem[];
  bookmarks: number[];
  savedWords: SavedWord[];
  onClose: () => void;
  onGoToPage: (page: number) => void;
  onToggleBookmark: (page: number) => void;
  onDeleteWord: (id: string) => void;
}

export const ReaderSidebar: React.FC<ReaderSidebarProps> = ({
  open,
  initialTab = 'outline',
  totalPages,
  currentPage,
  outline,
  bookmarks,
  savedWords,
  onClose,
  onGoToPage,
  onToggleBookmark,
  onDeleteWord,
}) => {
  const [tab, setTab] = useState<SidebarTab>(initialTab);
  const [pageInput, setPageInput] = useState('');

  React.useEffect(() => {
    setTab(initialTab);
  }, [initialTab, open]);

  if (!open) return null;

  const handlePageJump = (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseInt(pageInput, 10);
    if (!isNaN(num) && num >= 1 && num <= totalPages) {
      onGoToPage(num);
      setPageInput('');
    }
  };

  const renderOutlineItems = (items: OutlineItem[], depth = 0) => (
    <ul className="space-y-0.5">
      {items.map((item, idx) => (
        <li key={`${depth}-${idx}`}>
          <button
            type="button"
            disabled={!item.pageNumber}
            onClick={() => item.pageNumber && onGoToPage(item.pageNumber)}
            style={{ paddingLeft: `${12 + depth * 14}px` }}
            className="w-full text-left pr-3 py-2 rounded-lg text-xs text-zinc-200 hover:bg-white/10 transition flex items-center justify-between gap-2 disabled:opacity-45 cursor-pointer"
          >
            <span className="truncate">{item.title}</span>
            {item.pageNumber && (
              <span className="text-[11px] text-zinc-400 shrink-0">{item.pageNumber}</span>
            )}
          </button>
          {item.items && item.items.length > 0 && renderOutlineItems(item.items, depth + 1)}
        </li>
      ))}
    </ul>
  );

  return (
    <div className="fixed inset-0 z-50 flex">
      {/* Backdrop */}
      <div
        onClick={onClose}
        className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
      />

      {/* Drawer */}
      <aside className="relative z-10 w-[min(86vw,340px)] h-full ipad-glass border-r border-white/10 flex flex-col pt-safe pb-safe shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
          <div className="flex items-center gap-1 bg-white/8 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setTab('outline')}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                tab === 'outline' ? 'bg-blue-500 text-white' : 'text-zinc-300 hover:text-white'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>Mục lục</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('bookmarks')}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                tab === 'bookmarks' ? 'bg-blue-500 text-white' : 'text-zinc-300 hover:text-white'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5" />
              <span>Đánh dấu</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('vocab')}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                tab === 'vocab' ? 'bg-blue-500 text-white' : 'text-zinc-300 hover:text-white'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Từ ({savedWords.length})</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-white/10 text-zinc-400 hover:text-white transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-3">
          {tab === 'outline' && (
            <div className="space-y-4">
              {/* Quick page jump */}
              <form onSubmit={handlePageJump} className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={totalPages}
                  value={pageInput}
                  onChange={(e) => setPageInput(e.target.value)}
                  placeholder={`Đi tới trang (1 - ${totalPages})`}
                  className="flex-1 bg-white/8 border border-white/12 rounded-xl px-3 py-2 text-xs text-white placeholder-zinc-400 focus:outline-none focus:border-blue-400"
                />
                <button
                  type="submit"
                  className="px-3 py-2 rounded-xl bg-blue-500 hover:bg-blue-400 text-white text-xs font-medium transition cursor-pointer"
                >
                  Đi tới
                </button>
              </form>

              {outline.length > 0 ? (
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-zinc-400 font-semibold px-2 mb-1.5">
                    Mục lục tài liệu
                  </div>
                  {renderOutlineItems(outline)}
                </div>
              ) : (
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-zinc-400 font-semibold px-2 mb-2">
                    Danh sách trang ({totalPages})
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => onGoToPage(p)}
                        className={`py-2 rounded-xl text-xs font-medium transition cursor-pointer ${
                          p === currentPage
                            ? 'bg-blue-500 text-white shadow'
                            : 'bg-white/6 hover:bg-white/12 text-zinc-300'
                        }`}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'bookmarks' && (
            <div className="space-y-2">
              {bookmarks.length === 0 ? (
                <div className="text-center py-10 text-zinc-400 text-xs space-y-2">
                  <Bookmark className="w-7 h-7 mx-auto opacity-40" />
                  <p>Chưa có trang nào được đánh dấu.</p>
                  <p className="text-zinc-500">
                    Nhấn biểu tượng đánh dấu ở thanh trên để lưu trang đang đọc.
                  </p>
                </div>
              ) : (
                bookmarks
                  .slice()
                  .sort((a, b) => a - b)
                  .map((p) => (
                    <div
                      key={p}
                      className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-white/6 hover:bg-white/10 transition"
                    >
                      <button
                        type="button"
                        onClick={() => onGoToPage(p)}
                        className="flex items-center gap-2 text-xs text-zinc-100 font-medium flex-1 text-left cursor-pointer"
                      >
                        <Bookmark className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                        <span>Trang {p}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleBookmark(p)}
                        className="p-1 rounded-lg hover:bg-rose-500/20 text-zinc-400 hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
              )}
            </div>
          )}

          {tab === 'vocab' && (
            <div className="space-y-2.5">
              {savedWords.length === 0 ? (
                <div className="text-center py-10 text-zinc-400 text-xs space-y-2">
                  <BookOpen className="w-7 h-7 mx-auto opacity-40" />
                  <p>Chưa lưu từ vựng tiếng Anh nào.</p>
                  <p className="text-zinc-500">
                    Chạm vào bất kỳ từ tiếng Anh nào trên PDF để tra nghĩa, phiên âm và lưu lại.
                  </p>
                </div>
              ) : (
                savedWords.map((w) => (
                  <div
                    key={w.id}
                    className="rounded-xl bg-white/6 border border-white/8 p-3 space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-semibold text-sm text-white">{w.word}</span>
                          {w.phonetic && (
                            <span className="text-[11px] font-mono text-sky-300">
                              {w.phonetic}
                            </span>
                          )}
                        </div>
                        {w.vietnameseMeaning && (
                          <p className="text-xs text-amber-200 mt-0.5">{w.vietnameseMeaning}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => speakEnglish(w.word, w.audioUrl)}
                          className="p-1.5 rounded-full bg-sky-500/15 hover:bg-sky-500/30 text-sky-300 cursor-pointer"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteWord(w.id)}
                          className="p-1.5 rounded-full hover:bg-rose-500/20 text-zinc-400 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    {w.englishDefinition && (
                      <p className="text-[11px] text-zinc-400 line-clamp-2">
                        {w.englishDefinition}
                      </p>
                    )}
                    {w.pageNumber && (
                      <button
                        type="button"
                        onClick={() => onGoToPage(w.pageNumber!)}
                        className="text-[10px] text-blue-300 hover:underline cursor-pointer"
                      >
                        Xem ở trang {w.pageNumber}
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};
