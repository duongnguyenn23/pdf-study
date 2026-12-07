import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { OutlineItem, PageTextData, ParagraphBlock, WordBox } from '../types';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export { pdfjsLib };

export async function loadPdfDocument(data: ArrayBuffer): Promise<pdfjsLib.PDFDocumentProxy> {
  // Clone buffer so pdf.js worker transfer does not detach the stored ArrayBuffer
  const copy = data.slice(0);
  const loadingTask = pdfjsLib.getDocument({ data: copy });
  return loadingTask.promise;
}

export async function renderCoverThumbnail(pdf: pdfjsLib.PDFDocumentProxy): Promise<string> {
  const page = await pdf.getPage(1);
  const viewport = page.getViewport({ scale: 0.45 });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  await page.render({ canvas, canvasContext: ctx, viewport }).promise;
  return canvas.toDataURL('image/jpeg', 0.78);
}

export async function extractOutline(pdf: pdfjsLib.PDFDocumentProxy): Promise<OutlineItem[]> {
  try {
    const rawOutline = await pdf.getOutline();
    if (!rawOutline || rawOutline.length === 0) return [];

    const convert = async (items: typeof rawOutline): Promise<OutlineItem[]> => {
      const result: OutlineItem[] = [];
      for (const item of items) {
        let pageNumber: number | null = null;
        try {
          let dest = item.dest;
          if (typeof dest === 'string') {
            dest = await pdf.getDestination(dest);
          }
          if (Array.isArray(dest) && dest[0]) {
            const pageIndex = await pdf.getPageIndex(dest[0]);
            pageNumber = pageIndex + 1;
          }
        } catch {
          pageNumber = null;
        }
        const children = item.items?.length ? await convert(item.items) : undefined;
        result.push({
          title: item.title || 'Mục không tên',
          pageNumber,
          items: children,
        });
      }
      return result;
    };

    return convert(rawOutline);
  } catch {
    return [];
  }
}

interface RawBox {
  str: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
  fontSize: number;
}

interface LineGroup {
  items: RawBox[];
  left: number;
  right: number;
  top: number;
  bottom: number;
  avgFontSize: number;
  text: string;
}

/**
 * Extracts normalized (0..1) WordBoxes and ParagraphBlocks from a PDF page's
 * embedded text layer.
 *
 * Crucially, this merges fragmented character/kerning chunks (very common in
 * Canva, Word, Chrome Print, and LaTeX PDFs) into whole words BEFORE building
 * interactive word hitboxes, and detects when a page is scanned/image-based
 * so OCR can take over automatically.
 */
export async function extractPageTextData(
  page: pdfjsLib.PDFPageProxy
): Promise<PageTextData> {
  const viewport = page.getViewport({ scale: 1 });
  const pw = Math.max(1, viewport.width);
  const ph = Math.max(1, viewport.height);

  const textContent = await page.getTextContent();
  const rawBoxes: RawBox[] = [];

  for (const raw of textContent.items) {
    if (!('str' in raw) || !raw.str) continue;
    const str = raw.str;
    if (!str.trim()) continue;

    const tx = pdfjsLib.Util.transform(viewport.transform, raw.transform);
    const fontHeight = Math.hypot(tx[2], tx[3]) || Math.abs(raw.height) || 12;
    const width =
      raw.width > 0 ? raw.width : Math.max(fontHeight * 0.45 * str.length, fontHeight * 0.35);
    const left = tx[4];
    const top = tx[5] - fontHeight * 0.88;

    rawBoxes.push({
      str,
      left,
      top,
      right: left + width,
      bottom: top + fontHeight * 1.15,
      fontSize: fontHeight,
    });
  }

  // Sort top-to-bottom, left-to-right
  rawBoxes.sort((a, b) => {
    const dy = a.top - b.top;
    if (Math.abs(dy) > Math.min(a.fontSize, b.fontSize) * 0.55) return dy;
    return a.left - b.left;
  });

  // 1. Group raw boxes into horizontal lines
  const lines: LineGroup[] = [];
  for (const box of rawBoxes) {
    const last = lines[lines.length - 1];
    if (
      last &&
      Math.abs(box.top - last.top) <= Math.max(last.avgFontSize, box.fontSize) * 0.62
    ) {
      last.items.push(box);
      last.left = Math.min(last.left, box.left);
      last.right = Math.max(last.right, box.right);
      last.top = Math.min(last.top, box.top);
      last.bottom = Math.max(last.bottom, box.bottom);
      last.avgFontSize =
        last.items.reduce((sum, it) => sum + it.fontSize, 0) / last.items.length;
    } else {
      lines.push({
        items: [box],
        left: box.left,
        right: box.right,
        top: box.top,
        bottom: box.bottom,
        avgFontSize: box.fontSize,
        text: '',
      });
    }
  }

  // 2. Within each line, merge adjacent fragments into true complete words!
  const words: WordBox[] = [];
  let wordIdx = 0;

  for (const line of lines) {
    line.items.sort((a, b) => a.left - b.left);

    // First split any multi-word RawBox proportionally into single-word sub-boxes
    const atomBoxes: RawBox[] = [];
    for (const item of line.items) {
      const trimmed = item.str;
      if (!/\s/.test(trimmed)) {
        atomBoxes.push(item);
        continue;
      }

      const totalLen = Math.max(1, trimmed.length);
      const itemW = item.right - item.left;
      const regex = /\S+/g;
      let match: RegExpExecArray | null;
      while ((match = regex.exec(trimmed)) !== null) {
        const startRatio = match.index / totalLen;
        const endRatio = (match.index + match[0].length) / totalLen;
        atomBoxes.push({
          str: match[0],
          left: item.left + startRatio * itemW,
          right: item.left + endRatio * itemW,
          top: item.top,
          bottom: item.bottom,
          fontSize: item.fontSize,
        });
      }
    }

    // Now merge adjacent atomBoxes that belong to the same word (small kerning gap)
    const mergedLineWords: RawBox[] = [];
    for (const atom of atomBoxes) {
      const prev = mergedLineWords[mergedLineWords.length - 1];
      if (prev) {
        const gap = atom.left - prev.right;
        const spaceThreshold = Math.min(prev.fontSize, atom.fontSize) * 0.2;
        if (gap < spaceThreshold) {
          prev.str += atom.str;
          prev.right = Math.max(prev.right, atom.right);
          prev.top = Math.min(prev.top, atom.top);
          prev.bottom = Math.max(prev.bottom, atom.bottom);
          continue;
        }
      }
      mergedLineWords.push({ ...atom });
    }

    line.text = mergedLineWords.map((w) => w.str).join(' ').trim();

    for (const mw of mergedLineWords) {
      const clean = mw.str.trim();
      if (!clean) continue;
      words.push({
        id: `pdf-w-${wordIdx++}`,
        text: clean,
        x: Math.max(0, mw.left / pw),
        y: Math.max(0, mw.top / ph),
        w: Math.max(0.005, (mw.right - mw.left) / pw),
        h: Math.max(0.008, (mw.bottom - mw.top) / ph),
      });
    }
  }

  // 3. Merge consecutive lines into visual paragraph blocks
  const paragraphs: ParagraphBlock[] = [];
  let currentGroup: LineGroup[] = [];

  const flushGroup = () => {
    if (currentGroup.length === 0) return;
    const left = Math.min(...currentGroup.map((l) => l.left));
    const right = Math.max(...currentGroup.map((l) => l.right));
    const top = Math.min(...currentGroup.map((l) => l.top));
    const bottom = Math.max(...currentGroup.map((l) => l.bottom));
    const text = currentGroup
      .map((l) => l.text)
      .filter(Boolean)
      .join(' ')
      .replace(/-\s+/g, '')
      .trim();

    if (text.length > 0) {
      paragraphs.push({
        id: `pdf-p-${paragraphs.length}`,
        text,
        x: Math.max(0, (left - 4) / pw),
        y: Math.max(0, (top - 3) / ph),
        w: Math.min(1, (right - left + 8) / pw),
        h: Math.min(1, (bottom - top + 6) / ph),
      });
    }
    currentGroup = [];
  };

  for (const line of lines) {
    if (!line.text) continue;
    if (currentGroup.length === 0) {
      currentGroup.push(line);
      continue;
    }

    const prev = currentGroup[currentGroup.length - 1];
    const verticalGap = line.top - prev.bottom;
    const refFont = Math.max(prev.avgFontSize, line.avgFontSize);
    const fontRatio =
      Math.max(prev.avgFontSize, line.avgFontSize) /
      Math.max(1, Math.min(prev.avgFontSize, line.avgFontSize));

    const isBullet = /^[-•*–—\d]+[.)]?\s/.test(line.text);
    const horizontallyAligned =
      Math.min(prev.right, line.right) - Math.max(prev.left, line.left) > -refFont * 2;

    if (
      verticalGap < refFont * 0.95 &&
      verticalGap > -refFont * 0.5 &&
      fontRatio < 1.35 &&
      horizontallyAligned &&
      !isBullet
    ) {
      currentGroup.push(line);
    } else {
      flushGroup();
      currentGroup.push(line);
    }
  }
  flushGroup();

  // Check if the page has enough real readable text; if not, flag for OCR!
  const readableChars = words
    .map((w) => w.text)
    .join('')
    .replace(/[^A-Za-z0-9\u00C0-\u1EF9]/g, '').length;

  const needsOcr = readableChars < 35;

  return {
    source: 'pdf',
    words,
    paragraphs,
    needsOcr,
  };
}
