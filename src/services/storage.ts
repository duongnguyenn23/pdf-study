import type {
  BookMeta,
  BookRecord,
  FolderRecord,
  OcrCacheRecord,
  PageAnnotationRecord,
  ParagraphBlock,
  SavedWord,
  Stroke,
  WordBox,
} from '../types';

const DB_NAME = 'pdf-study-ipad-db';
const DB_VERSION = 3;

const STORE_BOOKS = 'books';
const STORE_FOLDERS = 'folders';
const STORE_ANNOTATIONS = 'annotations';
const STORE_VOCAB = 'vocab';
const STORE_OCR = 'ocrCache';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_BOOKS)) {
        db.createObjectStore(STORE_BOOKS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_FOLDERS)) {
        db.createObjectStore(STORE_FOLDERS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_ANNOTATIONS)) {
        const annStore = db.createObjectStore(STORE_ANNOTATIONS, { keyPath: 'key' });
        annStore.createIndex('bookId', 'bookId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_VOCAB)) {
        const vocabStore = db.createObjectStore(STORE_VOCAB, { keyPath: 'id' });
        vocabStore.createIndex('createdAt', 'createdAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_OCR)) {
        const ocrStore = db.createObjectStore(STORE_OCR, { keyPath: 'key' });
        ocrStore.createIndex('bookId', 'bookId', { unique: false });
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onclose = () => {
        dbPromise = null;
      };
      resolve(db);
    };
    request.onerror = () => {
      dbPromise = null;
      reject(request.error);
    };
  });

  return dbPromise;
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// ---------- BOOKS ----------

export async function saveBook(book: BookRecord): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_BOOKS, 'readwrite');
  await reqToPromise(tx.objectStore(STORE_BOOKS).put(book));
}

export async function getBook(id: string): Promise<BookRecord | undefined> {
  const db = await openDB();
  const tx = db.transaction(STORE_BOOKS, 'readonly');
  const result = await reqToPromise(tx.objectStore(STORE_BOOKS).get(id));
  return result as BookRecord | undefined;
}

export async function listBooksMeta(): Promise<BookMeta[]> {
  const db = await openDB();
  const tx = db.transaction(STORE_BOOKS, 'readonly');
  const all = (await reqToPromise(tx.objectStore(STORE_BOOKS).getAll())) as BookRecord[];
  return all
    .map(({ data: _data, ...meta }) => meta)
    .sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
}

export async function updateBookMeta(
  id: string,
  patch: Partial<
    Pick<
      BookRecord,
      | 'currentPage'
      | 'totalPages'
      | 'bookmarks'
      | 'lastOpenedAt'
      | 'coverDataUrl'
      | 'title'
      | 'folderId'
      | 'isFavorite'
    >
  >
): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_BOOKS, 'readwrite');
  const store = tx.objectStore(STORE_BOOKS);
  const existing = (await reqToPromise(store.get(id))) as BookRecord | undefined;
  if (existing) {
    await reqToPromise(store.put({ ...existing, ...patch }));
  }
}

export async function deleteBook(id: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction([STORE_BOOKS, STORE_ANNOTATIONS, STORE_OCR], 'readwrite');
  tx.objectStore(STORE_BOOKS).delete(id);

  for (const storeName of [STORE_ANNOTATIONS, STORE_OCR]) {
    const store = tx.objectStore(storeName);
    const idx = store.index('bookId');
    const keys = await reqToPromise(idx.getAllKeys(id));
    for (const key of keys) {
      store.delete(key);
    }
  }

  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// ---------- FOLDERS ----------

export async function listFolders(): Promise<FolderRecord[]> {
  const db = await openDB();
  const tx = db.transaction(STORE_FOLDERS, 'readonly');
  const all = (await reqToPromise(tx.objectStore(STORE_FOLDERS).getAll())) as FolderRecord[];
  return all.sort((a, b) => a.createdAt - b.createdAt);
}

export async function saveFolder(folder: FolderRecord): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_FOLDERS, 'readwrite');
  await reqToPromise(tx.objectStore(STORE_FOLDERS).put(folder));
}

export async function deleteFolder(id: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction([STORE_FOLDERS, STORE_BOOKS], 'readwrite');
  tx.objectStore(STORE_FOLDERS).delete(id);

  // Move any books inside this folder back to root (folderId: null) so files aren't lost
  const bookStore = tx.objectStore(STORE_BOOKS);
  const allBooks = (await reqToPromise(bookStore.getAll())) as BookRecord[];
  for (const b of allBooks) {
    if (b.folderId === id) {
      bookStore.put({ ...b, folderId: null });
    }
  }

  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// ---------- ANNOTATIONS ----------

export async function getBookAnnotations(bookId: string): Promise<Record<number, Stroke[]>> {
  const db = await openDB();
  const tx = db.transaction(STORE_ANNOTATIONS, 'readonly');
  const idx = tx.objectStore(STORE_ANNOTATIONS).index('bookId');
  const records = (await reqToPromise(idx.getAll(bookId))) as PageAnnotationRecord[];
  const map: Record<number, Stroke[]> = {};
  for (const rec of records) {
    map[rec.pageNumber] = rec.strokes;
  }
  return map;
}

export async function savePageAnnotations(
  bookId: string,
  pageNumber: number,
  strokes: Stroke[]
): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_ANNOTATIONS, 'readwrite');
  const record: PageAnnotationRecord = {
    key: `${bookId}_${pageNumber}`,
    bookId,
    pageNumber,
    strokes,
    updatedAt: Date.now(),
  };
  await reqToPromise(tx.objectStore(STORE_ANNOTATIONS).put(record));
}

// ---------- OCR CACHE ----------

export async function getPageOcrCache(
  bookId: string,
  pageNumber: number
): Promise<OcrCacheRecord | undefined> {
  const db = await openDB();
  const tx = db.transaction(STORE_OCR, 'readonly');
  const rec = await reqToPromise(tx.objectStore(STORE_OCR).get(`${bookId}_${pageNumber}`));
  return rec as OcrCacheRecord | undefined;
}

export async function savePageOcrCache(
  bookId: string,
  pageNumber: number,
  words: WordBox[],
  paragraphs: ParagraphBlock[]
): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_OCR, 'readwrite');
  const record: OcrCacheRecord = {
    key: `${bookId}_${pageNumber}`,
    bookId,
    pageNumber,
    words,
    paragraphs,
    updatedAt: Date.now(),
  };
  await reqToPromise(tx.objectStore(STORE_OCR).put(record));
}

// ---------- VOCABULARY ----------

export async function listSavedWords(): Promise<SavedWord[]> {
  const db = await openDB();
  const tx = db.transaction(STORE_VOCAB, 'readonly');
  const all = (await reqToPromise(tx.objectStore(STORE_VOCAB).getAll())) as SavedWord[];
  return all.sort((a, b) => b.createdAt - a.createdAt);
}

export async function saveWordRecord(word: SavedWord): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_VOCAB, 'readwrite');
  await reqToPromise(tx.objectStore(STORE_VOCAB).put(word));
}

export async function deleteWordRecord(id: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_VOCAB, 'readwrite');
  await reqToPromise(tx.objectStore(STORE_VOCAB).delete(id));
}
