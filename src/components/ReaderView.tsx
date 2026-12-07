import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type * as pdfjsLib from 'pdfjs-dist';
import {
  Bookmark,
  BookOpen,
  ChevronLeft,
  CopyCheck,
  List,
  Loader2,
  Moon,
  PenTool,
  ScanText,
  Sun,
  Sunset,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { lookupEnglishWord } from '../services/dictionary';
import { extractOutline, loadPdfDocument } from '../services/pdfEngine';
import {
  getBookAnnotations,
  savePageAnnotations,
  updateBookMeta,
} from '../services/storage';
import type {
  BookRecord,
  DictionaryResult,
  OutlineItem,
  ParagraphBlock,
  PenToolType,
  ReaderMode,
  ReadingTheme,
  SavedWord,
  Stroke,
} from '../types';
import { DictionaryPopover } from './DictionaryPopover';
import { PdfPage } from './PdfPage';
import { PencilDock } from './PencilDock';
import { ReaderSidebar } from './ReaderSidebar';
import { SelectionToolbar } from './SelectionToolbar';

const EMPTY_STROKES: Stroke[] = [];

interface ReaderViewProps {
  book: BookRecord;
  initialMode?: ReaderMode;
  savedWords: SavedWord[];
  onBack: () => void;
  onSaveWord: (word: SavedWord) => Promise<void>;
  onDeleteWord: (id: string) => Promise<void>;
  onBookMetaUpdated: () => void;
}

export const ReaderView: React.FC<ReaderViewProps> = ({
  book,
  initialMode,
  savedWords,
  onBack,
  onSaveWord,
  onDeleteWord,
  onBookMetaUpdated,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  const [pdf, setPdf] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [loadingPdf, setLoadingPdf] = useState(true);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [totalPages, setTotalPages] = useState(book.totalPages || 1);
  const [currentPage, setCurrentPage] = useState(book.currentPage || 1);
  const [outline, setOutline] = useState<OutlineItem[]>([]);
  const [bookmarks, setBookmarks] = useState<number[]>(book.bookmarks || []);

  // Reader UI modes
  const [mode, setMode] = useState<ReaderMode>(
    initialMode || (book.isHandwriting ? 'draw' : 'read')
  );
  const [theme, setTheme] = useState<ReadingTheme>('light');
  const [scale, setScale] = useState<number>(() => {
    const w = typeof window !== 'undefined' ? window.innerWidth : 900;
    return w < 768 ? Math.max(0.6, (w - 32) / 595) : Math.min(1.35, (w - 96) / 595);
  });

  // Sidebar
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarTab, setSidebarTab] = useState<'outline' | 'bookmarks' | 'vocab'>('outline');

  // Dictionary popup state
  const [activeWord, setActiveWord] = useState<{
    word: string;
    wordId: string;
    rect: DOMRect;
    pageNumber: number;
  } | null>(null);
  const [dictLoading, setDictLoading] = useState(false);
  const [dictResult, setDictResult] = useState<DictionaryResult | null>(null);

  // Native text selection, Smart Paragraph selection & Drag-box Region selection
  const [nativeSelectedText, setNativeSelectedText] = useState('');
  const [selectedParagraphs, setSelectedParagraphs] = useState<
    { globalId: string; text: string }[]
  >([]);
  const [regionSelection, setRegionSelection] = useState<{
    text: string;
    label: string;
  } | null>(null);
  const [forceOcrTokens, setForceOcrTokens] = useState<Record<number, number>>({});

  // Apple Pencil / Drawing state
  const [annotations, setAnnotations] = useState<Record<number, Stroke[]>>({});
  const [redoStacks, setRedoStacks] = useState<Record<number, Stroke[]>>({});
  const [penTool, setPenTool] = useState<PenToolType>('pen');
  const [penColor, setPenColor] = useState<string>('#ef4444');
  const [penWidth, setPenWidth] = useState<number>(3);
  const [applePencilOnly, setApplePencilOnly] = useState<boolean>(false);

  const initialPageRef = useRef(book.currentPage);

  // Load PDF document & persisted annotations (once per book.id)
  useEffect(() => {
    let cancelled = false;
    setLoadingPdf(true);
    setPdfError(null);

    async function init() {
      try {
        const [doc, savedAnns] = await Promise.all([
          loadPdfDocument(book.data),
          getBookAnnotations(book.id),
        ]);
        if (cancelled) {
          doc.cleanup();
          return;
        }
        setPdf(doc);
        setTotalPages(doc.numPages);
        setAnnotations(savedAnns);
        setLoadingPdf(false);

        const toc = await extractOutline(doc);
        if (!cancelled) setOutline(toc);

        // Scroll to last read page if > 1
        const startPage = initialPageRef.current;
        if (startPage > 1 && startPage <= doc.numPages) {
          setTimeout(() => {
            const target = scrollContainerRef.current?.querySelector(
              `[data-page-number="${startPage}"]`
            );
            target?.scrollIntoView({ behavior: 'auto', block: 'start' });
          }, 150);
        }
      } catch (err) {
        if (!cancelled) {
          console.error(err);
          setPdfError('Không thể đọc file PDF này. File có thể bị hỏng hoặc được bảo vệ mật khẩu.');
          setLoadingPdf(false);
        }
      }
    }

    init();

    return () => {
      cancelled = true;
    };
  }, [book.id, book.data]);

  // Quietly persist currentPage changes in IndexedDB without re-rendering parent App
  useEffect(() => {
    const timer = setTimeout(() => {
      updateBookMeta(book.id, {
        currentPage,
        totalPages,
        lastOpenedAt: Date.now(),
      });
    }, 700);
    return () => clearTimeout(timer);
  }, [book.id, currentPage, totalPages]);

  // Stable callbacks so PdfPage (React.memo) never re-renders or resets IntersectionObservers on scroll
  const handlePageVisible = useCallback((p: number) => {
    setCurrentPage(p);
  }, []);

  const handleAutoSwitchDraw = useCallback(() => {
    setMode('draw');
  }, []);

  // Listen for native text selection in 'read' mode
  useEffect(() => {
    if (mode !== 'read') {
      setNativeSelectedText('');
      return;
    }

    const handleSelection = () => {
      const sel = window.getSelection();
      const text = sel ? sel.toString().replace(/\s+/g, ' ').trim() : '';
      if (text.length > 0) {
        setNativeSelectedText(text);
        setActiveWord(null);
      } else {
        setNativeSelectedText('');
      }
    };

    document.addEventListener('selectionchange', handleSelection);
    return () => document.removeEventListener('selectionchange', handleSelection);
  }, [mode]);

  const handleGoToPage = useCallback(
    (page: number) => {
      const clamped = Math.max(1, Math.min(totalPages, page));
      setCurrentPage(clamped);
      setSidebarOpen(false);
      setTimeout(() => {
        const target = scrollContainerRef.current?.querySelector(
          `[data-page-number="${clamped}"]`
        );
        target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 50);
    },
    [totalPages]
  );

  const handleToggleBookmark = useCallback(
    (page: number) => {
      setBookmarks((prev) => {
        const next = prev.includes(page)
          ? prev.filter((p) => p !== page)
          : [...prev, page];
        updateBookMeta(book.id, { bookmarks: next }).then(onBookMetaUpdated);
        return next;
      });
    },
    [book.id, onBookMetaUpdated]
  );

  // Dictionary lookup on word tap
  const handleWordTap = useCallback(
    async (word: string, wordId: string, rect: DOMRect, pageNumber: number) => {
      setActiveWord({ word, wordId, rect, pageNumber });
      setDictLoading(true);
      setDictResult(null);
      const res = await lookupEnglishWord(word);
      setDictResult(res);
      setDictLoading(false);
    },
    []
  );

  const handleSaveDictionaryWord = async (res: DictionaryResult) => {
    const firstDef = res.meanings[0]?.definitions[0]?.definition;
    const record: SavedWord = {
      id: res.word.toLowerCase(),
      word: res.word,
      phonetic: res.phonetic,
      vietnameseMeaning: res.vietnameseMeaning,
      englishDefinition: firstDef,
      audioUrl: res.audioUrl,
      bookId: book.id,
      bookTitle: book.title,
      pageNumber: activeWord?.pageNumber || currentPage,
      createdAt: Date.now(),
    };
    await onSaveWord(record);
  };

  // Paragraph selection toggle
  const handleParagraphToggle = useCallback((block: ParagraphBlock, pageNumber: number) => {
    setRegionSelection(null);
    const globalId = `${pageNumber}:${block.id}`;
    setSelectedParagraphs((prev) => {
      const exists = prev.some((p) => p.globalId === globalId);
      if (exists) {
        return prev.filter((p) => p.globalId !== globalId);
      }
      return [...prev, { globalId, text: block.text }];
    });
  }, []);

  const handleRegionTextExtracted = useCallback((text: string, label: string) => {
    setSelectedParagraphs([]);
    setRegionSelection({ text, label });
  }, []);

  const handleTriggerCurrentPageOcr = () => {
    setForceOcrTokens((prev) => ({
      ...prev,
      [currentPage]: (prev[currentPage] || 0) + 1,
    }));
  };

  // Drawing handlers with IndexedDB persistence & Undo/Redo
  const handleAddStroke = useCallback(
    (pageNumber: number, stroke: Stroke) => {
      setAnnotations((prev) => {
        const nextPageStrokes = [...(prev[pageNumber] || []), stroke];
        savePageAnnotations(book.id, pageNumber, nextPageStrokes);
        return { ...prev, [pageNumber]: nextPageStrokes };
      });
      setRedoStacks((prev) => ({ ...prev, [pageNumber]: [] }));
    },
    [book.id]
  );

  const handleEraseStroke = useCallback(
    (pageNumber: number, strokeId: string) => {
      setAnnotations((prev) => {
        const current = prev[pageNumber] || [];
        const removed = current.find((s) => s.id === strokeId);
        if (!removed) return prev;
        const nextPageStrokes = current.filter((s) => s.id !== strokeId);
        savePageAnnotations(book.id, pageNumber, nextPageStrokes);
        return { ...prev, [pageNumber]: nextPageStrokes };
      });
    },
    [book.id]
  );

  const handleUndo = () => {
    const pageStrokes = annotations[currentPage] || [];
    if (pageStrokes.length === 0) return;
    const popped = pageStrokes[pageStrokes.length - 1];
    const next = pageStrokes.slice(0, -1);
    setAnnotations((prev) => ({ ...prev, [currentPage]: next }));
    setRedoStacks((prev) => ({
      ...prev,
      [currentPage]: [...(prev[currentPage] || []), popped],
    }));
    savePageAnnotations(book.id, currentPage, next);
  };

  const handleRedo = () => {
    const redo = redoStacks[currentPage] || [];
    if (redo.length === 0) return;
    const restored = redo[redo.length - 1];
    const nextRedo = redo.slice(0, -1);
    const nextStrokes = [...(annotations[currentPage] || []), restored];
    setAnnotations((prev) => ({ ...prev, [currentPage]: nextStrokes }));
    setRedoStacks((prev) => ({ ...prev, [currentPage]: nextRedo }));
    savePageAnnotations(book.id, currentPage, nextStrokes);
  };

  const handleClearCurrentPage = () => {
    const pageStrokes = annotations[currentPage] || [];
    if (pageStrokes.length === 0) return;
    setAnnotations((prev) => ({ ...prev, [currentPage]: [] }));
    setRedoStacks((prev) => ({ ...prev, [currentPage]: [] }));
    savePageAnnotations(book.id, currentPage, []);
  };

  const cycleTheme = () => {
    setTheme((t) => (t === 'light' ? 'sepia' : t === 'sepia' ? 'dark' : 'light'));
  };

  const isCurrentBookmarked = bookmarks.includes(currentPage);
  const combinedParagraphText = useMemo(
    () => selectedParagraphs.map((p) => p.text).join('\n\n'),
    [selectedParagraphs]
  );
  const selectedParagraphIds = useMemo(
    () => selectedParagraphs.map((p) => p.globalId),
    [selectedParagraphs]
  );

  const isActiveWordSaved = useMemo(() => {
    if (!dictResult) return false;
    const id = dictResult.word.toLowerCase();
    return savedWords.some((w) => w.id === id);
  }, [dictResult, savedWords]);

  const pageNumbersToRender = useMemo(
    () => Array.from({ length: totalPages }, (_, i) => i + 1),
    [totalPages]
  );

  const bgSurfaceClass =
    theme === 'sepia'
      ? 'bg-[#2a241c]'
      : theme === 'dark'
      ? 'bg-[#0b0b0d]'
      : 'bg-[#1c1c1e]';

  return (
    <div
      onClick={() => setActiveWord(null)}
      className={`h-full w-full flex flex-col overflow-hidden ${bgSurfaceClass} pdf-theme-${theme}`}
    >
      {/* Top iPadOS Floating Glass Toolbar (matching reference screenshot) */}
      <header className="shrink-0 z-30 pt-safe ipad-glass border-b border-white/10 px-2.5 sm:px-4 py-2">
        <div className="flex items-center justify-between gap-2">
          {/* Left cluster: Back, Sidebar, Title */}
          <div className="flex items-center gap-1 sm:gap-2 min-w-0">
            <button
              type="button"
              onClick={onBack}
              title="Quay lại tủ sách"
              className="p-2 rounded-full hover:bg-white/10 text-zinc-200 transition cursor-pointer shrink-0"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => {
                setSidebarTab('outline');
                setSidebarOpen(true);
              }}
              title="Mục lục, Trang & Từ vựng"
              className="p-2 rounded-full hover:bg-white/10 text-zinc-200 transition cursor-pointer shrink-0"
            >
              <List className="w-4 h-4" />
            </button>

            <div className="hidden md:flex flex-col min-w-0 max-w-[200px]">
              <span className="text-xs font-semibold text-white truncate">{book.title}</span>
              <span className="text-[10px] text-zinc-400">
                Trang {currentPage} / {totalPages}
              </span>
            </div>
          </div>

          {/* Center Segmented Mode Pill (Tài liệu / Chọn đoạn / Bút viết) */}
          <div className="flex items-center bg-black/35 border border-white/10 rounded-full p-1 gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setMode('read');
                setSelectedParagraphs([]);
                setRegionSelection(null);
              }}
              className={`flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-full text-xs font-medium transition cursor-pointer ${
                mode === 'read'
                  ? 'bg-white/16 text-sky-300 shadow-sm'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Đọc & Tra từ</span>
              <span className="sm:hidden">Đọc</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMode('paragraph');
                setActiveWord(null);
              }}
              className={`flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-full text-xs font-medium transition cursor-pointer ${
                mode === 'paragraph'
                  ? 'bg-white/16 text-sky-300 shadow-sm'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              <CopyCheck className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Chọn đoạn</span>
              <span className="sm:hidden">Đoạn</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMode('draw');
                setActiveWord(null);
                setSelectedParagraphs([]);
                setRegionSelection(null);
              }}
              className={`flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-full text-xs font-medium transition cursor-pointer ${
                mode === 'draw'
                  ? 'bg-white/16 text-sky-300 shadow-sm'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              <PenTool className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Bút viết</span>
              <span className="sm:hidden">Bút</span>
            </button>
          </div>

          {/* Right cluster: OCR, Bookmark, Theme, Layout, Zoom, Vocab */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleTriggerCurrentPageOcr}
              title="Quét nhận dạng chữ (OCR) cho trang hiện tại — dùng cho PDF ảnh/scan hoặc PDF không chọn được chữ"
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/25 text-sky-200 text-xs font-medium transition cursor-pointer"
            >
              <ScanText className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Quét OCR</span>
            </button>

            <button
              type="button"
              onClick={() => handleToggleBookmark(currentPage)}
              title={isCurrentBookmarked ? 'Bỏ đánh dấu trang này' : 'Đánh dấu trang này'}
              className={`p-2 rounded-full transition cursor-pointer ${
                isCurrentBookmarked
                  ? 'text-amber-400 bg-amber-500/15'
                  : 'text-zinc-300 hover:bg-white/10'
              }`}
            >
              <Bookmark
                className={`w-4 h-4 ${isCurrentBookmarked ? 'fill-amber-400' : ''}`}
              />
            </button>

            <button
              type="button"
              onClick={cycleTheme}
              title={`Chế độ đọc: ${
                theme === 'light' ? 'Sáng' : theme === 'sepia' ? 'Sepia giấy sách' : 'Tối bảo vệ mắt'
              }`}
              className="p-2 rounded-full text-zinc-300 hover:bg-white/10 transition cursor-pointer"
            >
              {theme === 'light' ? (
                <Sun className="w-4 h-4" />
              ) : theme === 'sepia' ? (
                <Sunset className="w-4 h-4 text-amber-300" />
              ) : (
                <Moon className="w-4 h-4 text-sky-300" />
              )}
            </button>

            {/* Zoom controls */}
            <div className="hidden sm:flex items-center bg-white/6 rounded-full px-1 py-0.5 ml-1">
              <button
                type="button"
                onClick={() => setScale((s) => Math.max(0.5, Number((s - 0.15).toFixed(2))))}
                title="Thu nhỏ"
                className="p-1.5 rounded-full hover:bg-white/10 text-zinc-300 cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="text-[11px] font-medium text-zinc-200 px-1.5 min-w-[42px] text-center">
                {Math.round(scale * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setScale((s) => Math.min(2.5, Number((s + 0.15).toFixed(2))))}
                title="Phóng to"
                className="p-1.5 rounded-full hover:bg-white/10 text-zinc-300 cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Saved Vocabulary shortcut */}
            <button
              type="button"
              onClick={() => {
                setSidebarTab('vocab');
                setSidebarOpen(true);
              }}
              title="Từ vựng tiếng Anh đã lưu"
              className="hidden lg:flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white/8 hover:bg-white/14 text-xs text-zinc-200 transition cursor-pointer ml-1"
            >
              <span>Từ ({savedWords.length})</span>
            </button>
          </div>
        </div>

        {/* Contextual Mode Hint Banner */}
        {mode === 'paragraph' && (
          <div className="mt-1.5 text-center text-[11px] text-sky-200/90">
            Chạm vào từng đoạn văn để chọn, hoặc{' '}
            <span className="font-semibold text-white">kéo khung chọn vùng bất kỳ</span> (tự quét chữ OCR nếu là ảnh).
          </div>
        )}
      </header>

      {/* Main PDF Viewport */}
      <div
        ref={scrollContainerRef}
        className="flex-1 overflow-auto relative px-3 sm:px-6 pb-28 pt-2"
      >
        {loadingPdf ? (
          <div className="h-full flex flex-col items-center justify-center gap-3 text-zinc-400">
            <Loader2 className="w-7 h-7 animate-spin text-blue-400" />
            <p className="text-sm">Đang mở tài liệu PDF...</p>
          </div>
        ) : pdfError ? (
          <div className="h-full flex flex-col items-center justify-center gap-3 text-center px-6">
            <p className="text-sm text-rose-300 max-w-md">{pdfError}</p>
            <button
              type="button"
              onClick={onBack}
              className="px-4 py-2 rounded-full bg-white/10 hover:bg-white/15 text-xs text-white cursor-pointer"
            >
              Quay lại tủ sách
            </button>
          </div>
        ) : (
          pdf && (
            <div className="flex flex-col items-center">
              {pageNumbersToRender.map((pageNum) => (
                <PdfPage
                  key={pageNum}
                  bookId={book.id}
                  pdf={pdf}
                  pageNumber={pageNum}
                  scale={scale}
                  mode={mode}
                  activeWordId={activeWord?.wordId || null}
                  selectedParagraphIds={selectedParagraphIds}
                  strokes={annotations[pageNum] ?? EMPTY_STROKES}
                  penTool={penTool}
                  penColor={penColor}
                  penWidth={penWidth}
                  applePencilOnly={applePencilOnly}
                  forceOcrToken={forceOcrTokens[pageNum] || 0}
                  onWordTap={handleWordTap}
                  onParagraphToggle={handleParagraphToggle}
                  onRegionTextExtracted={handleRegionTextExtracted}
                  onAddStroke={handleAddStroke}
                  onEraseStroke={handleEraseStroke}
                  onAutoSwitchDraw={handleAutoSwitchDraw}
                  onVisible={handlePageVisible}
                />
              ))}
            </div>
          )
        )}
      </div>

      {/* Dictionary & IPA Popover */}
      {activeWord && (
        <DictionaryPopover
          word={activeWord.word}
          anchorRect={activeWord.rect}
          loading={dictLoading}
          result={dictResult}
          isSaved={isActiveWordSaved}
          onSaveWord={handleSaveDictionaryWord}
          onClose={() => setActiveWord(null)}
        />
      )}

      {/* Copy & Translate Floating Bar (for Native Selection or Paragraph Selection) */}
      {mode === 'read' && nativeSelectedText && (
        <SelectionToolbar
          text={nativeSelectedText}
          onClear={() => {
            window.getSelection()?.removeAllRanges();
            setNativeSelectedText('');
          }}
        />
      )}

      {mode === 'paragraph' && selectedParagraphs.length > 0 && (
        <SelectionToolbar
          text={combinedParagraphText}
          countLabel={`${selectedParagraphs.length} đoạn`}
          onClear={() => setSelectedParagraphs([])}
        />
      )}

      {mode === 'paragraph' && regionSelection && (
        <SelectionToolbar
          text={regionSelection.text}
          countLabel={regionSelection.label}
          onClear={() => setRegionSelection(null)}
        />
      )}

      {/* Apple Pencil Floating Bottom Dock */}
      {mode === 'draw' && (
        <PencilDock
          activeTool={penTool}
          color={penColor}
          strokeWidth={penWidth}
          applePencilOnly={applePencilOnly}
          canUndo={(annotations[currentPage]?.length || 0) > 0}
          canRedo={(redoStacks[currentPage]?.length || 0) > 0}
          onSelectTool={setPenTool}
          onSelectColor={setPenColor}
          onChangeWidth={setPenWidth}
          onToggleApplePencilOnly={() => setApplePencilOnly((v) => !v)}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onClearPage={handleClearCurrentPage}
        />
      )}

      {/* Sidebar Drawer (Outline / Bookmarks / Saved Vocabulary) */}
      <ReaderSidebar
        open={sidebarOpen}
        initialTab={sidebarTab}
        totalPages={totalPages}
        currentPage={currentPage}
        outline={outline}
        bookmarks={bookmarks}
        savedWords={savedWords}
        onClose={() => setSidebarOpen(false)}
        onGoToPage={handleGoToPage}
        onToggleBookmark={handleToggleBookmark}
        onDeleteWord={onDeleteWord}
      />
    </div>
  );
};
