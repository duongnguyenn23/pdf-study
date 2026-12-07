import React, { useEffect, useMemo } from 'react';
import { Bookmark, BookmarkCheck, Copy, Loader2, Volume2, X } from 'lucide-react';
import { speakEnglish, stopSpeaking } from '../services/dictionary';
import type { DictionaryResult } from '../types';

interface DictionaryPopoverProps {
  word: string;
  anchorRect: DOMRect;
  loading: boolean;
  result: DictionaryResult | null;
  isSaved: boolean;
  onSaveWord: (result: DictionaryResult) => void;
  onClose: () => void;
}

export const DictionaryPopover: React.FC<DictionaryPopoverProps> = ({
  word,
  anchorRect,
  loading,
  result,
  isSaved,
  onSaveWord,
  onClose,
}) => {
  const position = useMemo(() => {
    const popWidth = Math.min(340, window.innerWidth - 24);
    const estHeight = 290;

    let left = anchorRect.left + anchorRect.width / 2 - popWidth / 2;
    left = Math.max(12, Math.min(left, window.innerWidth - popWidth - 12));

    const spaceBelow = window.innerHeight - anchorRect.bottom;
    let top =
      spaceBelow > estHeight + 16
        ? anchorRect.bottom + 10
        : Math.max(70, anchorRect.top - estHeight - 10);

    // Clamp vertically
    top = Math.max(68, Math.min(top, window.innerHeight - 240));

    return { left, top, width: popWidth };
  }, [anchorRect]);

  useEffect(() => {
    return () => {
      stopSpeaking();
    };
  }, []);

  const handleCopy = () => {
    const textToCopy = result
      ? `${result.word}${result.phonetic ? ` ${result.phonetic}` : ''}: ${result.vietnameseMeaning}`
      : word;
    navigator.clipboard?.writeText(textToCopy);
  };

  return (
    <div
      style={{
        left: position.left,
        top: position.top,
        width: position.width,
      }}
      onClick={(e) => e.stopPropagation()}
      className="fixed z-50 ipad-glass rounded-2xl shadow-2xl text-zinc-100 overflow-hidden animate-in fade-in zoom-in-95 duration-150"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2 px-4 pt-3.5 pb-2.5 border-b border-white/10">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-lg font-bold tracking-tight text-white truncate">
              {result?.word || word}
            </h3>
            {result?.phonetic && (
              <span className="text-xs font-mono text-sky-300 bg-sky-500/15 px-2 py-0.5 rounded-full">
                {result.phonetic}
              </span>
            )}
          </div>
          {!loading && !result?.phonetic && (
            <p className="text-[11px] text-zinc-400 mt-0.5">Nhấn loa để nghe phát âm tiếng Anh</p>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => speakEnglish(result?.word || word, result?.audioUrl)}
            title="Nghe phát âm"
            className="p-1.5 rounded-full bg-sky-500/20 hover:bg-sky-500/35 text-sky-300 transition cursor-pointer"
          >
            <Volume2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleCopy}
            title="Copy từ & nghĩa"
            className="p-1.5 rounded-full hover:bg-white/10 text-zinc-300 transition cursor-pointer"
          >
            <Copy className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              stopSpeaking();
              onClose();
            }}
            title="Đóng"
            className="p-1.5 rounded-full hover:bg-white/10 text-zinc-400 hover:text-white transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="px-4 py-3 max-h-[260px] overflow-y-auto space-y-3">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-6 text-zinc-400 text-sm">
            <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
            <span>Đang tra từ & phiên âm...</span>
          </div>
        ) : result?.notFound ? (
          <p className="text-sm text-zinc-400 py-2">
            Không tìm thấy nghĩa cho từ <span className="text-white font-medium">"{word}"</span>.
          </p>
        ) : (
          <>
            {/* Vietnamese meaning */}
            {result?.vietnameseMeaning && (
              <div className="rounded-xl bg-amber-500/12 border border-amber-400/25 px-3 py-2">
                <div className="text-[10px] uppercase tracking-wider font-semibold text-amber-300/90 mb-0.5">
                  Nghĩa tiếng Việt
                </div>
                <div className="text-sm font-medium text-amber-100 leading-snug">
                  {result.vietnameseMeaning}
                </div>
              </div>
            )}

            {/* English definitions */}
            {result?.meanings && result.meanings.length > 0 && (
              <div className="space-y-2.5">
                {result.meanings.map((m, i) => (
                  <div key={i} className="space-y-1">
                    <span className="inline-block text-[11px] font-semibold italic text-sky-300 bg-sky-500/10 px-2 py-0.5 rounded">
                      {m.partOfSpeech}
                    </span>
                    <ul className="space-y-1.5 pl-1">
                      {m.definitions.map((d, j) => (
                        <li key={j} className="text-xs text-zinc-200 leading-relaxed">
                          <span>• {d.definition}</span>
                          {d.example && (
                            <p className="text-[11px] text-zinc-400 italic mt-0.5 pl-2.5 border-l border-white/15">
                              "{d.example}"
                            </p>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* Footer action */}
      {!loading && result && !result.notFound && (
        <div className="px-4 py-2.5 border-t border-white/10 bg-white/[0.03] flex items-center justify-between">
          <button
            type="button"
            onClick={() => onSaveWord(result)}
            className={`flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-full transition cursor-pointer ${
              isSaved
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                : 'bg-white/10 hover:bg-white/15 text-white'
            }`}
          >
            {isSaved ? (
              <>
                <BookmarkCheck className="w-3.5 h-3.5" />
                <span>Đã lưu từ vựng</span>
              </>
            ) : (
              <>
                <Bookmark className="w-3.5 h-3.5" />
                <span>Lưu từ vựng</span>
              </>
            )}
          </button>

          <span className="text-[10px] text-zinc-500">Chạm ra ngoài để đóng</span>
        </div>
      )}
    </div>
  );
};
