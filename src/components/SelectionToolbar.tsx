import React, { useEffect, useState } from 'react';
import { Check, Copy, Languages, Loader2, Square, Volume2, X } from 'lucide-react';
import { speakEnglish, stopSpeaking, translateToVietnamese } from '../services/dictionary';

interface SelectionToolbarProps {
  text: string;
  countLabel?: string;
  onClear: () => void;
}

export const SelectionToolbar: React.FC<SelectionToolbarProps> = ({
  text,
  countLabel,
  onClear,
}) => {
  const [copied, setCopied] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [translatedText, setTranslatedText] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState(false);

  // Always stop audio when toolbar unmounts or text changes
  useEffect(() => {
    return () => {
      stopSpeaking();
    };
  }, [text]);

  if (!text.trim()) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Fallback for older iOS Safari contexts
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleTranslate = async () => {
    if (translatedText) {
      setTranslatedText(null);
      return;
    }
    setTranslating(true);
    const res = await translateToVietnamese(text);
    setTranslatedText(res || 'Không thể dịch đoạn này lúc này.');
    setTranslating(false);
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 w-[min(92vw,540px)] flex flex-col gap-2"
    >
      {/* Translated preview card */}
      {translatedText && (
        <div className="ipad-glass rounded-2xl p-3.5 shadow-2xl text-zinc-100 max-h-48 overflow-y-auto">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-sky-300">
              Bản dịch tiếng Việt
            </span>
            <button
              type="button"
              onClick={() => navigator.clipboard?.writeText(translatedText)}
              className="text-[11px] text-zinc-300 hover:text-white flex items-center gap-1 cursor-pointer"
            >
              <Copy className="w-3 h-3" /> Copy bản dịch
            </button>
          </div>
          <p className="text-sm leading-relaxed text-zinc-100 whitespace-pre-wrap">
            {translatedText}
          </p>
        </div>
      )}

      {/* Action Pill */}
      <div className="ipad-glass rounded-full px-3 py-2 shadow-2xl flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 pl-1.5">
          {countLabel && (
            <span className="shrink-0 text-xs font-semibold px-2 py-0.5 rounded-full bg-blue-500/25 text-blue-200">
              {countLabel}
            </span>
          )}
          <span className="text-xs text-zinc-300 truncate">{text}</span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleCopy}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-blue-500 hover:bg-blue-400 text-white text-xs font-semibold transition cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>Đã copy</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copy đoạn</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleTranslate}
            disabled={translating}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white/10 hover:bg-white/15 text-zinc-100 text-xs font-medium transition cursor-pointer"
          >
            {translating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Languages className="w-3.5 h-3.5 text-sky-300" />
            )}
            <span className="hidden sm:inline">Dịch</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (speaking) {
                stopSpeaking();
                setSpeaking(false);
              } else {
                setSpeaking(true);
                speakEnglish(text.slice(0, 600), undefined, () => setSpeaking(false));
              }
            }}
            title={speaking ? 'Dừng đọc' : 'Đọc đoạn tiếng Anh'}
            className={`p-1.5 rounded-full transition cursor-pointer ${
              speaking
                ? 'bg-rose-500/25 text-rose-300 hover:bg-rose-500/35'
                : 'bg-white/10 hover:bg-white/15 text-zinc-200'
            }`}
          >
            {speaking ? <Square className="w-3.5 h-3.5 fill-current" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => {
              stopSpeaking();
              setSpeaking(false);
              setTranslatedText(null);
              onClear();
            }}
            title="Bỏ chọn"
            className="p-1.5 rounded-full hover:bg-white/10 text-zinc-400 hover:text-white transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
