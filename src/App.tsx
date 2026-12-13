import { useCallback, useEffect, useState } from 'react';
import { LibraryView } from './components/LibraryView';
import { ReaderView } from './components/ReaderView';
import { loadPdfDocument, renderCoverThumbnail } from './services/pdfEngine';
import { createBlankWhitePdf, createSampleStudyPdf } from './services/samplePdf';
import {
  deleteBook,
  deleteWordRecord,
  emptyTrash,
  getBook,
  listBooksMeta,
  listFolders,
  listSavedWords,
  listTrashedBooksMeta,
  listTrashedFolders,
  permanentlyDeleteFolder,
  purgeExpiredTrash,
  restoreBook,
  restoreFolder,
  saveBook,
  saveFolder,
  saveWordRecord,
  softDeleteBook,
  softDeleteFolder,
  updateBookMeta,
} from './services/storage';
import type { BookMeta, BookRecord, FolderRecord, ReaderMode, SavedWord } from './types';

export function App() {
  const [books, setBooks] = useState<BookMeta[]>([]);
  const [folders, setFolders] = useState<FolderRecord[]>([]);
  const [trashedBooks, setTrashedBooks] = useState<BookMeta[]>([]);
  const [trashedFolders, setTrashedFolders] = useState<FolderRecord[]>([]);
  const [activeBook, setActiveBook] = useState<BookRecord | null>(null);
  const [initialReaderMode, setInitialReaderMode] = useState<ReaderMode | undefined>(undefined);
  const [savedWords, setSavedWords] = useState<SavedWord[]>([]);
  const [loading, setLoading] = useState(true);

  const refreshLibrary = useCallback(async () => {
    const [bookList, folderList, trashedBookList, trashedFolderList, words] = await Promise.all([
      listBooksMeta(),
      listFolders(),
      listTrashedBooksMeta(),
      listTrashedFolders(),
      listSavedWords(),
    ]);
    setBooks(bookList);
    setFolders(folderList);
    setTrashedBooks(trashedBookList);
    setTrashedFolders(trashedFolderList);
    setSavedWords(words);
  }, []);

  const addPdfArrayBuffer = useCallback(
    async (
      buffer: ArrayBuffer,
      title: string,
      fileName: string,
      options?: {
        folderId?: string | null;
        isHandwriting?: boolean;
        fixedId?: string;
      }
    ): Promise<BookRecord> => {
      const pdf = await loadPdfDocument(buffer);
      const totalPages = pdf.numPages;
      const coverDataUrl = await renderCoverThumbnail(pdf);
      await pdf.cleanup();

      const now = Date.now();
      const record: BookRecord = {
        id: options?.fixedId || `book-${now}-${Math.random().toString(36).slice(2, 7)}`,
        title,
        fileName,
        folderId: options?.folderId ?? null,
        isFavorite: false,
        isHandwriting: options?.isHandwriting ?? false,
        data: buffer,
        coverDataUrl,
        totalPages,
        currentPage: 1,
        bookmarks: [],
        addedAt: now,
        lastOpenedAt: now,
        fileSize: buffer.byteLength,
      };

      await saveBook(record);
      await refreshLibrary();
      return record;
    },
    [refreshLibrary]
  );

  // Initial load & seed default folder + sample PDF on very first visit
  useEffect(() => {
    async function boot() {
      setLoading(true);
      try {
        await purgeExpiredTrash();
        const [bookList, folderList, trashedBookList, trashedFolderList, words] = await Promise.all([
          listBooksMeta(),
          listFolders(),
          listTrashedBooksMeta(),
          listTrashedFolders(),
          listSavedWords(),
        ]);
        setTrashedBooks(trashedBookList);
        setTrashedFolders(trashedFolderList);
        setSavedWords(words);

        let currentFolders = folderList;
        const folderSeeded = localStorage.getItem('pdf-study-folders-seeded-v1');
        if (currentFolders.length === 0 && !folderSeeded) {
          localStorage.setItem('pdf-study-folders-seeded-v1', '1');
          const defaultFolder: FolderRecord = {
            id: 'folder-book-default',
            name: 'Book',
            createdAt: Date.now(),
          };
          await saveFolder(defaultFolder);
          currentFolders = [defaultFolder];
        }
        setFolders(currentFolders);

        const seededFlag = localStorage.getItem('pdf-study-seeded-v1');
        if (bookList.length === 0 && !seededFlag) {
          localStorage.setItem('pdf-study-seeded-v1', '1');
          const sampleBuffer = await createSampleStudyPdf();
          await addPdfArrayBuffer(
            sampleBuffer,
            'English Study & Reading Sample',
            'english-study-sample.pdf',
            {
              folderId: currentFolders[0]?.id ?? null,
              fixedId: 'sample-english-study-v1',
            }
          );
        } else {
          setBooks(bookList);
        }
      } catch (err) {
        console.error('Failed to initialize library:', err);
      } finally {
        setLoading(false);
      }
    }

    boot();
  }, [addPdfArrayBuffer]);

  const handleOpenBook = async (id: string) => {
    const record = await getBook(id);
    if (record) {
      setInitialReaderMode(record.isHandwriting ? 'draw' : 'read');
      setActiveBook(record);
    }
  };

  const handleUploadFiles = async (files: FileList | File[], folderId?: string | null) => {
    const arr = Array.from(files);
    let lastAdded: BookRecord | null = null;
    for (const file of arr) {
      const buffer = await file.arrayBuffer();
      const cleanTitle = file.name.replace(/\.pdf$/i, '');
      lastAdded = await addPdfArrayBuffer(buffer, cleanTitle, file.name, { folderId });
    }
    if (lastAdded && arr.length === 1) {
      setInitialReaderMode('read');
      setActiveBook(lastAdded);
    }
  };

  const handleCreateBlankPdf = async (
    title: string,
    pageCount: number,
    folderId?: string | null
  ) => {
    const buffer = await createBlankWhitePdf(pageCount);
    const added = await addPdfArrayBuffer(buffer, title, `${title}.pdf`, {
      folderId,
      isHandwriting: true,
    });
    setInitialReaderMode('draw');
    setActiveBook(added);
  };

  const handleDeleteBooks = async (ids: string[]) => {
    for (const id of ids) {
      await softDeleteBook(id);
    }
    await refreshLibrary();
  };

  const handleRestoreBooks = async (ids: string[]) => {
    for (const id of ids) {
      await restoreBook(id);
    }
    await refreshLibrary();
  };

  const handlePermanentDeleteBooks = async (ids: string[]) => {
    for (const id of ids) {
      await deleteBook(id);
    }
    await refreshLibrary();
  };

  const handleMoveBooksToFolder = async (ids: string[], folderId: string | null) => {
    for (const id of ids) {
      await updateBookMeta(id, { folderId });
    }
    await refreshLibrary();
  };

  const handleCreateFolder = async (name: string): Promise<FolderRecord> => {
    const folder: FolderRecord = {
      id: `folder-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      createdAt: Date.now(),
    };
    await saveFolder(folder);
    await refreshLibrary();
    return folder;
  };

  const handleDeleteFolder = async (id: string) => {
    await softDeleteFolder(id);
    await refreshLibrary();
  };

  const handleRestoreFolder = async (id: string) => {
    await restoreFolder(id);
    await refreshLibrary();
  };

  const handlePermanentDeleteFolder = async (id: string) => {
    await permanentlyDeleteFolder(id);
    await refreshLibrary();
  };

  const handleEmptyTrash = async () => {
    await emptyTrash();
    await refreshLibrary();
  };

  const handleSaveWord = async (word: SavedWord) => {
    await saveWordRecord(word);
    const words = await listSavedWords();
    setSavedWords(words);
  };

  const handleDeleteWord = async (id: string) => {
    await deleteWordRecord(id);
    const words = await listSavedWords();
    setSavedWords(words);
  };

  if (activeBook) {
    return (
      <ReaderView
        book={activeBook}
        initialMode={initialReaderMode}
        savedWords={savedWords}
        onBack={() => {
          setActiveBook(null);
          refreshLibrary();
        }}
        onSaveWord={handleSaveWord}
        onDeleteWord={handleDeleteWord}
        onBookMetaUpdated={refreshLibrary}
      />
    );
  }

  return (
    <LibraryView
      books={books}
      folders={folders}
      trashedBooks={trashedBooks}
      trashedFolders={trashedFolders}
      loading={loading}
      onOpenBook={handleOpenBook}
      onUploadFiles={handleUploadFiles}
      onCreateBlankPdf={handleCreateBlankPdf}
      onDeleteBooks={handleDeleteBooks}
      onRestoreBooks={handleRestoreBooks}
      onPermanentDeleteBooks={handlePermanentDeleteBooks}
      onMoveBooksToFolder={handleMoveBooksToFolder}
      onCreateFolder={handleCreateFolder}
      onDeleteFolder={handleDeleteFolder}
      onRestoreFolder={handleRestoreFolder}
      onPermanentDeleteFolder={handlePermanentDeleteFolder}
      onEmptyTrash={handleEmptyTrash}
    />
  );
}

export default App;
