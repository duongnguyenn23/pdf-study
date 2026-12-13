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

export const TRASH_RETENTION_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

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
    .filter((b) => !b.deletedAt)
    .map(({ data: _data, ...meta }) => meta)
    .sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
}

export async function listTrashedBooksMeta(): Promise<BookMeta[]> {
  const db = await openDB();
  const tx = db.transaction(STORE_BOOKS, 'readonly');
  const all = (await reqToPromise(tx.objectStore(STORE_BOOKS).getAll())) as BookRecord[];
  const now = Date.now();
  return all
    .filter((b) => b.deletedAt != null && now - b.deletedAt <= TRASH_RETENTION_MS)
    .map(({ data: _data, ...meta }) => meta)
    .sort((a, b) => (b.deletedAt || 0) - (a.deletedAt || 0));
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

export async function softDeleteBook(id: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_BOOKS, 'readwrite');
  const store = tx.objectStore(STORE_BOOKS);
  const existing = (await reqToPromise(store.get(id))) as BookRecord | undefined;
  if (existing) {
    await reqToPromise(store.put({ ...existing, deletedAt: Date.now() }));
  }
}

export async function restoreBook(id: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction([STORE_BOOKS, STORE_FOLDERS], 'readwrite');
  const bookStore = tx.objectStore(STORE_BOOKS);
  const folderStore = tx.objectStore(STORE_FOLDERS);

  const existing = (await reqToPromise(bookStore.get(id))) as BookRecord | undefined;
  if (existing) {
    let nextFolderId = existing.folderId ?? null;
    if (nextFolderId) {
      const folder = (await reqToPromise(folderStore.get(nextFolderId))) as FolderRecord | undefined;
      if (!folder || folder.deletedAt) {
        nextFolderId = null;
      }
    }
    await reqToPromise(bookStore.put({ ...existing, deletedAt: null, folderId: nextFolderId }));
  }

  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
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
  return all.filter((f) => !f.deletedAt).sort((a, b) => a.createdAt - b.createdAt);
}

export async function listTrashedFolders(): Promise<FolderRecord[]> {
  const db = await openDB();
  const tx = db.transaction(STORE_FOLDERS, 'readonly');
  const all = (await reqToPromise(tx.objectStore(STORE_FOLDERS).getAll())) as FolderRecord[];
  const now = Date.now();
  return all
    .filter((f) => f.deletedAt != null && now - f.deletedAt <= TRASH_RETENTION_MS)
    .sort((a, b) => (b.deletedAt || 0) - (a.deletedAt || 0));
}

export async function saveFolder(folder: FolderRecord): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_FOLDERS, 'readwrite');
  await reqToPromise(tx.objectStore(STORE_FOLDERS).put(folder));
}

export async function softDeleteFolder(id: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction([STORE_FOLDERS, STORE_BOOKS], 'readwrite');
  const folderStore = tx.objectStore(STORE_FOLDERS);
  const bookStore = tx.objectStore(STORE_BOOKS);
  const now = Date.now();

  const folder = (await reqToPromise(folderStore.get(id))) as FolderRecord | undefined;
  if (folder) {
    folderStore.put({ ...folder, deletedAt: now });
  }

  const allBooks = (await reqToPromise(bookStore.getAll())) as BookRecord[];
  for (const b of allBooks) {
    if (b.folderId === id && !b.deletedAt) {
      bookStore.put({ ...b, deletedAt: now });
    }
  }

  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function restoreFolder(id: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction([STORE_FOLDERS, STORE_BOOKS], 'readwrite');
  const folderStore = tx.objectStore(STORE_FOLDERS);
  const bookStore = tx.objectStore(STORE_BOOKS);

  const folder = (await reqToPromise(folderStore.get(id))) as FolderRecord | undefined;
  if (folder) {
    folderStore.put({ ...folder, deletedAt: null });
  }

  const allBooks = (await reqToPromise(bookStore.getAll())) as BookRecord[];
  for (const b of allBooks) {
    if (b.folderId === id && b.deletedAt != null) {
      bookStore.put({ ...b, deletedAt: null });
    }
  }

  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function permanentlyDeleteFolder(id: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction([STORE_FOLDERS, STORE_BOOKS, STORE_ANNOTATIONS, STORE_OCR], 'readwrite');
  tx.objectStore(STORE_FOLDERS).delete(id);

  const bookStore = tx.objectStore(STORE_BOOKS);
  const allBooks = (await reqToPromise(bookStore.getAll())) as BookRecord[];
  for (const b of allBooks) {
    if (b.folderId === id) {
      bookStore.delete(b.id);
      for (const storeName of [STORE_ANNOTATIONS, STORE_OCR]) {
        const store = tx.objectStore(storeName);
        const keys = await reqToPromise(store.index('bookId').getAllKeys(b.id));
        for (const key of keys) {
          store.delete(key);
        }
      }
    }
  }

  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function emptyTrash(): Promise<void> {
  const db = await openDB();
  const tx = db.transaction([STORE_FOLDERS, STORE_BOOKS, STORE_ANNOTATIONS, STORE_OCR], 'readwrite');
  const folderStore = tx.objectStore(STORE_FOLDERS);
  const bookStore = tx.objectStore(STORE_BOOKS);

  const allFolders = (await reqToPromise(folderStore.getAll())) as FolderRecord[];
  for (const f of allFolders) {
    if (f.deletedAt != null) {
      folderStore.delete(f.id);
    }
  }

  const allBooks = (await reqToPromise(bookStore.getAll())) as BookRecord[];
  for (const b of allBooks) {
    if (b.deletedAt != null) {
      bookStore.delete(b.id);
      for (const storeName of [STORE_ANNOTATIONS, STORE_OCR]) {
        const store = tx.objectStore(storeName);
        const keys = await reqToPromise(store.index('bookId').getAllKeys(b.id));
        for (const key of keys) {
          store.delete(key);
        }
      }
    }
  }

  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function purgeExpiredTrash(): Promise<void> {
  const db = await openDB();
  const tx = db.transaction([STORE_FOLDERS, STORE_BOOKS, STORE_ANNOTATIONS, STORE_OCR], 'readwrite');
  const folderStore = tx.objectStore(STORE_FOLDERS);
  const bookStore = tx.objectStore(STORE_BOOKS);
  const cutoff = Date.now() - TRASH_RETENTION_MS;

  const allFolders = (await reqToPromise(folderStore.getAll())) as FolderRecord[];
  for (const f of allFolders) {
    if (f.deletedAt != null && f.deletedAt < cutoff) {
      folderStore.delete(f.id);
    }
  }

  const allBooks = (await reqToPromise(bookStore.getAll())) as BookRecord[];
  for (const b of allBooks) {
    if (b.deletedAt != null && b.deletedAt < cutoff) {
      bookStore.delete(b.id);
      for (const storeName of [STORE_ANNOTATIONS, STORE_OCR]) {
        const store = tx.objectStore(storeName);
        const keys = await reqToPromise(store.index('bookId').getAllKeys(b.id));
        for (const key of keys) {
          store.delete(key);
        }
      }
    }
  }

  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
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
