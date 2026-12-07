import { createWorker, type Worker } from 'tesseract.js';
import type * as pdfjsLib from 'pdfjs-dist';
import type { ParagraphBlock, WordBox } from '../types';

let workerPromise: Promise<Worker> | null = null;
let jobQueue: Promise<unknown> = Promise.resolve();

/** Lazily creates a single reusable English + Vietnamese OCR worker */
function getOcrWorker(): Promise<Worker> {
  if (!workerPromise) {
    workerPromise = createWorker(['eng', 'vie'], 1).catch((err) => {
      workerPromise = null;
      throw err;
    });
  }
  return workerPromise;
}

/** Serialize OCR jobs so the single Tesseract worker never races */
function enqueueOcr<T>(fn: (worker: Worker) => Promise<T>): Promise<T> {
  const next = jobQueue.then(async () => {
    const worker = await getOcrWorker();
    return fn(worker);
  });
  jobQueue = next.catch(() => {});
  return next;
}

/**
 * Renders a PDF page onto an offscreen canvas at high clarity (optimized for both
 * high-res and low-res scanned PDFs) and runs Tesseract OCR to extract exact
 * normalized WordBoxes and ParagraphBlocks.
 */
export async function runPageOcr(
  pdf: pdfjsLib.PDFDocumentProxy,
  pageNumber: number
): Promise<{ words: WordBox[]; paragraphs: ParagraphBlock[] }> {
  const page = await pdf.getPage(pageNumber);
  const baseViewport = page.getViewport({ scale: 1 });
  // Target ~1600px width for crisp OCR on both high-res and low-res scans without blowing up iPad RAM
  const targetScale = Math.min(2.6, Math.max(1.6, 1600 / Math.max(1, baseViewport.width)));
  const viewport = page.getViewport({ scale: targetScale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) return { words: [], paragraphs: [] };

  // Solid white background for transparent scans
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({ canvas, canvasContext: ctx, viewport }).promise;

  const result = await enqueueOcr((worker) =>
    worker.recognize(canvas, {}, { blocks: true })
  );

  const words: WordBox[] = [];
  const paragraphs: ParagraphBlock[] = [];
  const cw = Math.max(1, canvas.width);
  const ch = Math.max(1, canvas.height);

  let wordIdx = 0;
  let paraIdx = 0;

  for (const block of result.data.blocks || []) {
    for (const para of block.paragraphs || []) {
      const paraText = (para.text || '').replace(/\s+/g, ' ').trim();
      if (paraText.length > 0 && para.bbox) {
        paragraphs.push({
          id: `ocr-p-${paraIdx++}`,
          text: paraText,
          x: Math.max(0, (para.bbox.x0 - 4) / cw),
          y: Math.max(0, (para.bbox.y0 - 3) / ch),
          w: Math.min(1, (para.bbox.x1 - para.bbox.x0 + 8) / cw),
          h: Math.min(1, (para.bbox.y1 - para.bbox.y0 + 6) / ch),
        });
      }

      for (const line of para.lines || []) {
        for (const w of line.words || []) {
          const text = (w.text || '').trim();
          if (!text || !w.bbox) continue;
          const bw = w.bbox.x1 - w.bbox.x0;
          const bh = w.bbox.y1 - w.bbox.y0;
          if (bw <= 1 || bh <= 1) continue;

          words.push({
            id: `ocr-w-${wordIdx++}`,
            text,
            x: w.bbox.x0 / cw,
            y: w.bbox.y0 / ch,
            w: bw / cw,
            h: bh / ch,
          });
        }
      }
    }
  }

  return { words, paragraphs };
}

/**
 * Fast OCR on a cropped normalized rectangle (0..1) of a rendered PDF page.
 * Used when the user drags a selection box over any image/table/text region!
 */
export async function runRegionOcr(
  pdf: pdfjsLib.PDFDocumentProxy,
  pageNumber: number,
  region: { x: number; y: number; w: number; h: number }
): Promise<string> {
  const page = await pdf.getPage(pageNumber);
  const baseViewport = page.getViewport({ scale: 1 });
  const targetScale = Math.min(2.8, Math.max(1.8, 1700 / Math.max(1, baseViewport.width)));
  const viewport = page.getViewport({ scale: targetScale });

  const fullCanvas = document.createElement('canvas');
  fullCanvas.width = Math.floor(viewport.width);
  fullCanvas.height = Math.floor(viewport.height);
  const fullCtx = fullCanvas.getContext('2d');
  if (!fullCtx) return '';

  fullCtx.fillStyle = '#ffffff';
  fullCtx.fillRect(0, 0, fullCanvas.width, fullCanvas.height);
  await page.render({ canvas: fullCanvas, canvasContext: fullCtx, viewport }).promise;

  // Crop with small white padding so Tesseract reads edges cleanly
  const sx = Math.max(0, Math.floor(region.x * fullCanvas.width));
  const sy = Math.max(0, Math.floor(region.y * fullCanvas.height));
  const sw = Math.max(4, Math.min(fullCanvas.width - sx, Math.ceil(region.w * fullCanvas.width)));
  const sh = Math.max(4, Math.min(fullCanvas.height - sy, Math.ceil(region.h * fullCanvas.height)));

  const pad = 16;
  const cropCanvas = document.createElement('canvas');
  cropCanvas.width = sw + pad * 2;
  cropCanvas.height = sh + pad * 2;
  const cropCtx = cropCanvas.getContext('2d');
  if (!cropCtx) return '';

  cropCtx.fillStyle = '#ffffff';
  cropCtx.fillRect(0, 0, cropCanvas.width, cropCanvas.height);
  cropCtx.drawImage(fullCanvas, sx, sy, sw, sh, pad, pad, sw, sh);

  const result = await enqueueOcr((worker) => worker.recognize(cropCanvas));
  return (result.data.text || '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Ultra-fast lightweight OCR around a single tap point (normX, normY in 0..1)
 * on a scanned/image PDF page. Crops only a small strip around the tap so
 * looking up a single word takes ~0.5s without scanning the whole page!
 */
export async function runTapWordOcr(
  pdf: pdfjsLib.PDFDocumentProxy,
  pageNumber: number,
  normX: number,
  normY: number
): Promise<string | null> {
  const page = await pdf.getPage(pageNumber);
  const baseViewport = page.getViewport({ scale: 1 });
  const targetScale = Math.min(2.6, Math.max(1.8, 1600 / Math.max(1, baseViewport.width)));
  const viewport = page.getViewport({ scale: targetScale });

  const fullCanvas = document.createElement('canvas');
  fullCanvas.width = Math.floor(viewport.width);
  fullCanvas.height = Math.floor(viewport.height);
  const fullCtx = fullCanvas.getContext('2d');
  if (!fullCtx) return null;

  fullCtx.fillStyle = '#ffffff';
  fullCtx.fillRect(0, 0, fullCanvas.width, fullCanvas.height);
  await page.render({ canvas: fullCanvas, canvasContext: fullCtx, viewport }).promise;

  // Small horizontal strip around the tapped point
  const stripW = 0.28;
  const stripH = 0.065;
  const rx = Math.max(0, normX - stripW / 2);
  const ry = Math.max(0, normY - stripH / 2);
  const rw = Math.min(1 - rx, stripW);
  const rh = Math.min(1 - ry, stripH);

  const sx = Math.floor(rx * fullCanvas.width);
  const sy = Math.floor(ry * fullCanvas.height);
  const sw = Math.max(16, Math.ceil(rw * fullCanvas.width));
  const sh = Math.max(16, Math.ceil(rh * fullCanvas.height));

  const pad = 16;
  const cropCanvas = document.createElement('canvas');
  cropCanvas.width = sw + pad * 2;
  cropCanvas.height = sh + pad * 2;
  const cropCtx = cropCanvas.getContext('2d');
  if (!cropCtx) return null;

  cropCtx.fillStyle = '#ffffff';
  cropCtx.fillRect(0, 0, cropCanvas.width, cropCanvas.height);
  cropCtx.drawImage(fullCanvas, sx, sy, sw, sh, pad, pad, sw, sh);

  const tapXInCrop = normX * fullCanvas.width - sx + pad;
  const tapYInCrop = normY * fullCanvas.height - sy + pad;

  const result = await enqueueOcr((worker) =>
    worker.recognize(cropCanvas, {}, { blocks: true })
  );

  // Find the OCR word whose bounding box is closest to the exact tap point
  let bestWord: string | null = null;
  let bestDist = Infinity;

  for (const block of result.data.blocks || []) {
    for (const para of block.paragraphs || []) {
      for (const line of para.lines || []) {
        for (const w of line.words || []) {
          const text = (w.text || '').trim();
          if (!text || !w.bbox) continue;
          const cx = (w.bbox.x0 + w.bbox.x1) / 2;
          const cy = (w.bbox.y0 + w.bbox.y1) / 2;
          // Inside bbox gets priority (distance 0)
          const inside =
            tapXInCrop >= w.bbox.x0 - 6 &&
            tapXInCrop <= w.bbox.x1 + 6 &&
            tapYInCrop >= w.bbox.y0 - 6 &&
            tapYInCrop <= w.bbox.y1 + 6;
          const dist = inside ? 0 : Math.hypot(cx - tapXInCrop, (cy - tapYInCrop) * 2.5);
          if (dist < bestDist) {
            bestDist = dist;
            bestWord = text;
          }
        }
      }
    }
  }

  return bestWord;
}
