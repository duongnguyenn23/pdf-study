export type ReaderMode = 'read' | 'paragraph' | 'draw';
export type ReadingTheme = 'light' | 'sepia' | 'dark';
export type PenToolType = 'pen' | 'marker' | 'highlighter' | 'eraser';

export interface FolderRecord {
  id: string;
  name: string;
  createdAt: number;
  deletedAt?: number | null;
}

export interface BookRecord {
  id: string;
  title: string;
  fileName: string;
  folderId?: string | null;
  isFavorite?: boolean;
  isHandwriting?: boolean;
  data: ArrayBuffer;
  coverDataUrl?: string;
  totalPages: number;
  currentPage: number;
  bookmarks: number[];
  addedAt: number;
  lastOpenedAt: number;
  fileSize: number;
  deletedAt?: number | null;
}

export type BookMeta = Omit<BookRecord, 'data'>;

export interface StrokePoint {
  /** Normalized X coordinate (0..1 relative to page width) */
  x: number;
  /** Normalized Y coordinate (0..1 relative to page height) */
  y: number;
  /** Stylus pressure (0..1) */
  pressure: number;
}

export interface Stroke {
  id: string;
  tool: Exclude<PenToolType, 'eraser'>;
  color: string;
  /** Normalized width relative to page width (e.g. 0.003) */
  width: number;
  opacity: number;
  points: StrokePoint[];
}

export interface PageAnnotationRecord {
  key: string; // `${bookId}_${pageNumber}`
  bookId: string;
  pageNumber: number;
  strokes: Stroke[];
  updatedAt: number;
}

export interface DictionaryMeaning {
  partOfSpeech: string;
  definitions: {
    definition: string;
    example?: string;
  }[];
}

export interface DictionaryResult {
  word: string;
  phonetic: string;
  audioUrl?: string;
  vietnameseMeaning: string;
  meanings: DictionaryMeaning[];
  notFound?: boolean;
}

export interface SavedWord {
  id: string;
  word: string;
  phonetic: string;
  vietnameseMeaning: string;
  englishDefinition?: string;
  audioUrl?: string;
  bookId?: string;
  bookTitle?: string;
  pageNumber?: number;
  createdAt: number;
}

/** Normalized 0..1 bounding box for a single selectable/clickable word */
export interface WordBox {
  id: string;
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Normalized 0..1 bounding box for a visual paragraph block */
export interface ParagraphBlock {
  id: string;
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PageTextData {
  source: 'pdf' | 'ocr';
  words: WordBox[];
  paragraphs: ParagraphBlock[];
  /** True when embedded PDF text is empty/scarce and page likely needs OCR */
  needsOcr: boolean;
}

export interface OcrCacheRecord {
  key: string; // `${bookId}_${pageNumber}`
  bookId: string;
  pageNumber: number;
  words: WordBox[];
  paragraphs: ParagraphBlock[];
  updatedAt: number;
}

export interface OutlineItem {
  title: string;
  pageNumber: number | null;
  items?: OutlineItem[];
}
