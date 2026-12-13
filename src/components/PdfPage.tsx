import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type * as pdfjsLib from 'pdfjs-dist';
import { Loader2, ScanText } from 'lucide-react';
import { runPageOcr, runRegionOcr, runTapWordOcr } from '../services/ocrService';
import { extractPageTextData } from '../services/pdfEngine';
import { getPageOcrCache, savePageOcrCache } from '../services/storage';
import type {
  ParagraphBlock,
  PenToolType,
  ReaderMode,
  Stroke,
  WordBox,
} from '../types';
import { AnnotationCanvas } from './AnnotationCanvas';

interface PdfPageProps {
  bookId: string;
  pdf: pdfjsLib.PDFDocumentProxy;
  pageNumber: number;
  scale: number;
  mode: ReaderMode;
  activeWordId: string | null;
  selectedParagraphIds: string[];
  strokes: Stroke[];
  penTool: PenToolType;
  penColor: string;
  penWidth: number;
  applePencilOnly: boolean;
  forceOcrToken: number;
  onWordTap: (word: string, wordId: string, rect: DOMRect, pageNumber: number) => void;
  onParagraphToggle: (block: ParagraphBlock, pageNumber: number) => void;
  onRegionTextExtracted: (text: string, label: string) => void;
  onAddStroke: (pageNumber: number, stroke: Stroke) => void;
  onEraseStroke: (pageNumber: number, strokeId: string) => void;
  onAutoSwitchDraw?: () => void;
  onVisible?: (pageNumber: number) => void;
}

const PdfPageInner: React.FC<PdfPageProps> = ({
  bookId,
  pdf,
  pageNumber,
  scale,
  mode,
  activeWordId,
  selectedParagraphIds,
  strokes,
  penTool,
  penColor,
  penWidth,
  applePencilOnly,
  forceOcrToken,
  onWordTap,
  onParagraphToggle,
  onRegionTextExtracted,
  onAddStroke,
  onEraseStroke,
  onAutoSwitchDraw,
  onVisible,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [isInView, setIsInView] = useState(pageNumber <= 2);
  const [baseSize, setBaseSize] = useState<{ width: number; height: number }>({
    width: 595,
    height: 842,
  });
  const pageSize = useMemo(
    () => ({
      width: Math.floor(baseSize.width * scale),
      height: Math.floor(baseSize.height * scale),
    }),
    [baseSize.width, baseSize.height, scale]
  );
  const [words, setWords] = useState<WordBox[]>([]);
  const [paragraphs, setParagraphs] = useState<ParagraphBlock[]>([]);
  const [textSource, setTextSource] = useState<'pdf' | 'ocr'>('pdf');
  const [ocrStatus, setOcrStatus] = useState<'idle' | 'running' | 'done' | 'error'>('idle');
  const [tapWordScanning, setTapWordScanning] = useState(false);
  const [rendered, setRendered] = useState(false);

  // Drag-box region selection state (in 'paragraph' mode)
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const [dragBox, setDragBox] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);
  const [regionScanning, setRegionScanning] = useState(false);

  const lastOcrTokenRef = useRef(forceOcrToken);
  const activeRenderTaskRef = useRef<pdfjsLib.RenderTask | null>(null);
  const textLoadedRef = useRef(false);

  // Reset textLoaded cache if book or page changes
  useEffect(() => {
    textLoadedRef.current = false;
  }, [bookId, pageNumber]);

  // Bi-directional viewport observer:
  // - Mounts & renders when within 900px of viewport
  // - Unloads canvas GPU memory when scrolled far away (prevents iPad Safari 384MB canvas crash!)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const loadObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          setIsInView(entry.isIntersecting);
        }
      },
      { rootMargin: '900px 0px' }
    );
    loadObserver.observe(el);

    const visibleObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.4) {
            onVisible?.(pageNumber);
          }
        }
      },
      { threshold: [0.4, 0.7] }
    );
    visibleObserver.observe(el);

    return () => {
      loadObserver.disconnect();
      visibleObserver.disconnect();
    };
  }, [pageNumber, onVisible]);

  const executeOcr = useCallback(async () => {
    setOcrStatus('running');
    try {
      const res = await runPageOcr(pdf, pageNumber);
      setWords(res.words);
      setParagraphs(res.paragraphs);
      setTextSource('ocr');
      setOcrStatus('done');
      await savePageOcrCache(bookId, pageNumber, res.words, res.paragraphs);
    } catch (err) {
      console.error(`OCR failed on page ${pageNumber}:`, err);
      setOcrStatus('error');
    }
  }, [bookId, pdf, pageNumber]);

  // Render PDF canvas with fast-scroll debounce, safe task cancellation, and GPU cleanup
  useEffect(() => {
    const canvas = canvasRef.current;

    // Immediately release GPU canvas memory when page scrolls far off-screen
    if (!isInView) {
      if (activeRenderTaskRef.current) {
        try {
          activeRenderTaskRef.current.cancel();
        } catch {
          // ignore
        }
        activeRenderTaskRef.current = null;
      }
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }
      setRendered(false);
      return;
    }

    let cancelled = false;

    // Small debounce (85ms) so flicking rapidly past 50+ pages skips intermediate pages completely!
    const debounceTimer = window.setTimeout(async () => {
      if (cancelled) return;

      // Cancel and wait for any previous in-flight render on this same canvas
      if (activeRenderTaskRef.current) {
        try {
          activeRenderTaskRef.current.cancel();
          await activeRenderTaskRef.current.promise.catch(() => {});
        } catch {
          // ignore
        }
        activeRenderTaskRef.current = null;
      }
      if (cancelled) return;

      try {
        const page = await pdf.getPage(pageNumber);
        if (cancelled) return;

        const viewport = page.getViewport({ scale });
        const unscaledW = viewport.width / scale;
        const unscaledH = viewport.height / scale;
        setBaseSize((prev) =>
          Math.abs(prev.width - unscaledW) > 0.5 || Math.abs(prev.height - unscaledH) > 0.5
            ? { width: unscaledW, height: unscaledH }
            : prev
        );
        const width = Math.floor(viewport.width);
        const height = Math.floor(viewport.height);

        const targetCanvas = canvasRef.current;
        if (!targetCanvas || cancelled) return;

        // Render into an offscreen canvas first so the visible page never flashes blank while zooming
        const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
        const offscreen = document.createElement('canvas');
        offscreen.width = Math.floor(width * dpr);
        offscreen.height = Math.floor(height * dpr);
        const offCtx = offscreen.getContext('2d');
        if (!offCtx || cancelled) return;

        offCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        offCtx.clearRect(0, 0, width, height);

        const task = page.render({ canvas: offscreen, canvasContext: offCtx, viewport });
        activeRenderTaskRef.current = task;
        await task.promise;

        if (activeRenderTaskRef.current === task) {
          activeRenderTaskRef.current = null;
        }
        if (cancelled) {
          offscreen.width = 0;
          offscreen.height = 0;
          return;
        }

        targetCanvas.width = offscreen.width;
        targetCanvas.height = offscreen.height;
        const targetCtx = targetCanvas.getContext('2d');
        if (targetCtx) {
          targetCtx.setTransform(1, 0, 0, 1, 0, 0);
          targetCtx.drawImage(offscreen, 0, 0);
        }
        offscreen.width = 0;
        offscreen.height = 0;

        setRendered(true);
      } catch (err) {
        const name = (err as { name?: string })?.name;
        if (name !== 'RenderingCancelledException' && !cancelled) {
          console.error(`Error rendering page ${pageNumber}:`, err);
        }
      }
    }, 85);

    return () => {
      cancelled = true;
      window.clearTimeout(debounceTimer);
      if (activeRenderTaskRef.current) {
        try {
          activeRenderTaskRef.current.cancel();
        } catch {
          // ignore
        }
      }
    };
  }, [pdf, pageNumber, scale, isInView]);

  // Extract text once per page (debounced so fast scrolling never floods pdf.js or IndexedDB)
  useEffect(() => {
    if (!isInView || textLoadedRef.current) return;

    let cancelled = false;

    const timer = window.setTimeout(async () => {
      if (cancelled) return;
      try {
        // 1. Check cached OCR in IndexedDB first
        const cachedOcr = await getPageOcrCache(bookId, pageNumber);
        if (cancelled) return;
        if (cachedOcr && cachedOcr.words.length > 0) {
          textLoadedRef.current = true;
          setWords(cachedOcr.words);
          setParagraphs(cachedOcr.paragraphs);
          setTextSource('ocr');
          setOcrStatus('done');
          return;
        }

        // 2. Extract embedded PDF text with smart word merging
        const page = await pdf.getPage(pageNumber);
        if (cancelled) return;
        const extracted = await extractPageTextData(page);
        if (cancelled) return;

        textLoadedRef.current = true;
        setWords(extracted.words);
        setParagraphs(extracted.paragraphs);
        setTextSource('pdf');
      } catch (err) {
        if (!cancelled) {
          console.error(`Text extraction failed on page ${pageNumber}:`, err);
        }
      }
    }, 140);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [bookId, pdf, pageNumber, isInView]);

  // Manual "Quét OCR" trigger from top toolbar
  useEffect(() => {
    if (forceOcrToken !== lastOcrTokenRef.current) {
      lastOcrTokenRef.current = forceOcrToken;
      if (isInView && ocrStatus !== 'running') {
        executeOcr();
      }
    }
  }, [forceOcrToken, isInView, ocrStatus, executeOcr]);

  const selectedSet = useMemo(() => new Set(selectedParagraphIds), [selectedParagraphIds]);

  const handleContainerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'pen' && mode !== 'draw') {
      onAutoSwitchDraw?.();
    }
  };

  // Lightweight tap-to-OCR fallback when tapping directly on an image/scanned PDF page
  const handleTextLayerBackgroundClick = async (e: React.MouseEvent<HTMLDivElement>) => {
    if (mode !== 'read' || tapWordScanning) return;
    // If a dictionary popup is already open, let tapping blank space simply close it
    if (activeWordId) return;
    const sel = window.getSelection();
    if (sel && sel.toString().trim().length > 0) return;

    // Only run tap-strip OCR if clicking directly on the background (not an already-recognized word)
    if (e.target !== e.currentTarget) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const normX = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const normY = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
    const clickRect = new DOMRect(e.clientX - 24, e.clientY - 12, 48, 24);

    e.stopPropagation();
    setTapWordScanning(true);
    try {
      const detected = await runTapWordOcr(pdf, pageNumber, normX, normY);
      if (detected) {
        onWordTap(detected, `tap-${pageNumber}-${Date.now()}`, clickRect, pageNumber);
      }
    } finally {
      setTapWordScanning(false);
    }
  };

  // Drag-box region selection handlers in 'paragraph' mode
  const handleRegionPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (!e.isPrimary) {
      dragStartRef.current = null;
      setDragBox(null);
      return;
    }
    // Only start drag-box if user starts dragging (not clicking a paragraph button directly unless they drag)
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const y = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
    dragStartRef.current = { x, y };
  };

  const handleRegionPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const cy = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
    const start = dragStartRef.current;
    const dx = Math.abs(cx - start.x) * rect.width;
    const dy = Math.abs(cy - start.y) * rect.height;

    if (dx > 12 || dy > 12) {
      setDragBox({
        x: Math.min(start.x, cx),
        y: Math.min(start.y, cy),
        w: Math.abs(cx - start.x),
        h: Math.abs(cy - start.y),
      });
    }
  };

  const handleRegionPointerUp = async () => {
    dragStartRef.current = null;
    if (!dragBox) return;

    const region = dragBox;
    setDragBox(null);

    // 1. Check if we already have words inside this region
    const rx2 = region.x + region.w;
    const ry2 = region.y + region.h;
    const insideWords = words.filter((w) => {
      const cx = w.x + w.w / 2;
      const cy = w.y + w.h / 2;
      return cx >= region.x && cx <= rx2 && cy >= region.y && cy <= ry2;
    });

    if (insideWords.length > 0) {
      // Sort top-to-bottom by lines, then left-to-right
      const sorted = [...insideWords].sort((a, b) => {
        if (Math.abs(a.y - b.y) > Math.max(a.h, b.h) * 0.55) return a.y - b.y;
        return a.x - b.x;
      });
      const text = sorted.map((w) => w.text).join(' ').replace(/\s+/g, ' ').trim();
      if (text) {
        onRegionTextExtracted(text, 'Vùng đã quét');
        return;
      }
    }

    // 2. Fallback: instant cropped OCR on just that box!
    setRegionScanning(true);
    try {
      const ocrText = await runRegionOcr(pdf, pageNumber, region);
      if (ocrText) {
        onRegionTextExtracted(ocrText, 'OCR vùng chọn');
      }
    } finally {
      setRegionScanning(false);
    }
  };

  return (
    <div
      ref={containerRef}
      data-page-number={pageNumber}
      onPointerDown={handleContainerPointerDown}
      style={{
        width: pageSize.width,
        height: pageSize.height,
      }}
      className="relative mx-auto my-4 bg-white shadow-[0_8px_32px_rgba(0,0,0,0.45)] rounded-[4px] overflow-hidden shrink-0 select-none"
    >
      {/* 1. Rendered PDF Canvas */}
      <canvas
        ref={canvasRef}
        style={{ width: pageSize.width, height: pageSize.height }}
        className="pdf-page-canvas block"
      />

      {!rendered && (
        <div className="absolute inset-0 flex items-center justify-center bg-zinc-100 text-zinc-400 text-sm">
          Đang tải trang {pageNumber}...
        </div>
      )}

      {/* OCR Status Pill */}
      {(ocrStatus === 'running' || regionScanning || tapWordScanning) && (
        <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 px-3 py-1.5 rounded-full bg-zinc-900/85 text-sky-200 text-xs font-medium shadow-lg backdrop-blur-md border border-sky-400/30">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />
          <span>
            {tapWordScanning
              ? 'Đang nhận dạng từ vừa chạm...'
              : regionScanning
              ? 'Đang nhận dạng chữ vùng chọn...'
              : `Đang quét chữ OCR trang ${pageNumber}...`}
          </span>
        </div>
      )}

      {/* 2. Interactive Word Layer (Read & Dictionary + Native Text Copy + Tap-to-OCR fallback) */}
      {rendered && mode === 'read' && (
        <div
          onClick={handleTextLayerBackgroundClick}
          className="pdf-text-layer absolute inset-0 z-10 overflow-hidden"
          style={{ width: pageSize.width, height: pageSize.height }}
        >
          {words.map((w) => {
            const wordId = `${pageNumber}-${w.id}`;
            const isActive = activeWordId === wordId;
            const left = w.x * pageSize.width;
            const top = w.y * pageSize.height;
            const width = Math.max(8, w.w * pageSize.width);
            const height = Math.max(10, w.h * pageSize.height);

            return (
              <span
                key={w.id}
                className={`pdf-word ${isActive ? 'active-word' : ''}`}
                style={{
                  position: 'absolute',
                  left,
                  top,
                  width,
                  height,
                  fontSize: Math.max(8, height * 0.82),
                  lineHeight: `${height}px`,
                  display: 'inline-block',
                  overflow: 'hidden',
                  whiteSpace: 'nowrap',
                }}
                onClick={(e) => {
                  const sel = window.getSelection();
                  if (sel && sel.toString().trim().length > 0) return;
                  e.stopPropagation();
                  onWordTap(
                    w.text,
                    wordId,
                    e.currentTarget.getBoundingClientRect(),
                    pageNumber
                  );
                }}
              >
                {w.text}{' '}
              </span>
            );
          })}
        </div>
      )}

      {/* 3. Smart Paragraph Tap + Drag-Box Region Copy Overlay */}
      {rendered && mode === 'paragraph' && (
        <div
          onPointerDown={handleRegionPointerDown}
          onPointerMove={handleRegionPointerMove}
          onPointerUp={handleRegionPointerUp}
          className="absolute inset-0 z-15 touch-none cursor-crosshair"
          style={{ width: pageSize.width, height: pageSize.height }}
        >
          {paragraphs.map((block) => {
            const globalId = `${pageNumber}:${block.id}`;
            const orderIdx = selectedParagraphIds.indexOf(globalId);
            const isSelected = selectedSet.has(globalId);
            return (
              <button
                key={block.id}
                type="button"
                onClick={(e) => {
                  if (dragBox) return;
                  e.stopPropagation();
                  onParagraphToggle(block, pageNumber);
                }}
                style={{
                  left: block.x * pageSize.width,
                  top: block.y * pageSize.height,
                  width: block.w * pageSize.width,
                  height: block.h * pageSize.height,
                }}
                title="Chạm để chọn đoạn này hoặc kéo khung để quét vùng bất kỳ"
                className={`absolute rounded-md transition-all duration-150 cursor-pointer text-left ${
                  isSelected
                    ? 'bg-blue-500/22 ring-2 ring-blue-500 shadow-sm'
                    : 'bg-blue-400/6 hover:bg-blue-400/16 border border-dashed border-blue-400/45'
                }`}
              >
                {isSelected && (
                  <span className="absolute -top-2.5 -right-2.5 w-5 h-5 rounded-full bg-blue-500 text-white text-[11px] font-bold flex items-center justify-center shadow">
                    {orderIdx + 1}
                  </span>
                )}
              </button>
            );
          })}

          {/* Active drag-box preview */}
          {dragBox && (
            <div
              style={{
                left: dragBox.x * pageSize.width,
                top: dragBox.y * pageSize.height,
                width: dragBox.w * pageSize.width,
                height: dragBox.h * pageSize.height,
              }}
              className="pointer-events-none absolute border-2 border-sky-400 bg-sky-400/20 rounded-md shadow-md"
            />
          )}
        </div>
      )}

      {/* 4. Apple Pencil / Stylus Annotation Layer (only mounted when in view & needed) */}
      {isInView && (strokes.length > 0 || mode === 'draw') && (
        <AnnotationCanvas
          width={pageSize.width}
          height={pageSize.height}
          strokes={strokes}
          activeTool={penTool}
          color={penColor}
          strokeWidthPx={penWidth}
          isDrawMode={mode === 'draw'}
          applePencilOnly={applePencilOnly}
          onAddStroke={(stroke) => onAddStroke(pageNumber, stroke)}
          onEraseStroke={(strokeId) => onEraseStroke(pageNumber, strokeId)}
        />
      )}

      {/* Page number & OCR badge */}
      <div className="pointer-events-none absolute bottom-2 right-2.5 z-30 flex items-center gap-1.5">
        {textSource === 'ocr' && (
          <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-600/80 text-white text-[10px] font-medium backdrop-blur-sm">
            <ScanText className="w-2.5 h-2.5" />
            OCR
          </span>
        )}
        <span className="px-2 py-0.5 rounded-full bg-black/55 text-white/90 text-[10px] font-medium backdrop-blur-sm">
          {pageNumber}
        </span>
      </div>
    </div>
  );
};

export const PdfPage = React.memo(PdfPageInner);
