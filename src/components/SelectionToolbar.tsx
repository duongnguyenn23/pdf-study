import React, { useEffect, useState } from 'react';
import { Check, Copy, Loader2, RotateCcw, Square, Volume2, X } from 'lucide-react';
import { speakEnglish, stopSpeaking, translateTextDetailed } from '../services/dictionary';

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
  const [copiedTranslation, setCopiedTranslation] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const [translationState, setTranslationState] = useState<{
    source: string;
    result: string;
    error?: string;
    attempt: number;
  } | null>(null);
  const [speaking, setSpeaking] = useState(false);

  const trimmedText = text.trim();
  const activeTranslation =
    translationState &&
    translationState.source === trimmedText &&
    translationState.attempt === retryNonce
      ? translationState
      : null;
  const translatedText = activeTranslation?.result || null;
  const translationError = activeTranslation?.error || null;
  const translating = Boolean(trimmedText) && !activeTranslation;

  // Stop audio and auto-translate whenever selected text changes
  useEffect(() => {
    if (!trimmedText) return;

    let cancelled = false;

    const timer = window.setTimeout(async () => {
      try {
        const res = await translateTextDetailed(trimmedText);
        if (!cancelled) {
          setCopiedTranslation(false);
          setTranslationState({
            source: trimmedText,
            result: res.text,
            error: res.text ? undefined : res.error || 'Không thể dịch đoạn này lúc này. Vui lòng thử lại.',
            attempt: retryNonce,
          });
        }
      } catch {
        if (!cancelled) {
          setCopiedTranslation(false);
          setTranslationState({
            source: trimmedText,
            result: '',
            error: 'Không thể dịch đoạn này lúc này. Vui lòng thử lại.',
            attempt: retryNonce,
          });
        }
      }
    }, 450);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      stopSpeaking();
      setSpeaking(false);
    };
  }, [trimmedText, retryNonce]);

  if (!trimmedText) return null;

  const copyToClipboard = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      // Fallback for older iOS Safari contexts
      const ta = document.createElement('textarea');
      ta.value = value;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
  };

  const handleCopy = async () => {
    await copyToClipboard(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleCopyTranslation = async () => {
    if (!translatedText) return;
    await copyToClipboard(translatedText);
    setCopiedTranslation(true);
    setTimeout(() => setCopiedTranslation(false), 1800);
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 w-[min(92vw,540px)] flex flex-col gap-2"
    >
      {/* Auto-translated preview card */}
      {(translating || translatedText || translationError) && (
        <div className="ipad-glass rounded-2xl p-3.5 shadow-2xl text-zinc-100 max-h-52 overflow-y-auto">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-sky-300">
              Bản dịch tiếng Việt
            </span>
            {translatedText && (
              <button
                type="button"
                onClick={handleCopyTranslation}
                className="text-[11px] text-zinc-300 hover:text-white flex items-center gap-1 cursor-pointer"
              >
                {copiedTranslation ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-400" /> Đã copy bản dịch
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" /> Copy bản dịch
                  </>
                )}
              </button>
            )}
          </div>
          {translating ? (
            <div className="flex items-center gap-2 text-xs text-zinc-300 py-1">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-300" />
              <span>Đang dịch sang tiếng Việt...</span>
            </div>
          ) : translationError ? (
            <div className="flex items-center justify-between gap-3 py-0.5">
              <p className="text-xs leading-relaxed text-amber-300">
                {translationError}
              </p>
              <button
                type="button"
                onClick={() => setRetryNonce((n) => n + 1)}
                className="shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-xs font-medium text-white transition cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Thử lại</span>
              </button>
            </div>
          ) : (
            <p className="text-sm leading-relaxed text-zinc-100 whitespace-pre-wrap">
              {translatedText}
            </p>
          )}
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
              setTranslationState(null);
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
