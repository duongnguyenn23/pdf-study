import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Clock,
  FilePlus2,
  FileText,
  Folder,
  FolderInput,
  FolderPlus,
  LayoutGrid,
  List,
  Loader2,
  PanelLeft,
  PenTool,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { BookMeta, FolderRecord } from '../types';

type ActiveSection =
  | { type: 'recent' }
  | { type: 'folder'; folderId: string }
  | { type: 'trash' };

interface LibraryViewProps {
  books: BookMeta[];
  folders: FolderRecord[];
  trashedBooks: BookMeta[];
  trashedFolders: FolderRecord[];
  loading: boolean;
  onOpenBook: (id: string) => void;
  onUploadFiles: (files: FileList | File[], folderId?: string | null) => Promise<void>;
  onCreateBlankPdf: (title: string, pageCount: number, folderId?: string | null) => Promise<void>;
  onDeleteBooks: (ids: string[]) => Promise<void>;
  onRestoreBooks: (ids: string[]) => Promise<void>;
  onPermanentDeleteBooks: (ids: string[]) => Promise<void>;
  onMoveBooksToFolder: (ids: string[], folderId: string | null) => Promise<void>;
  onCreateFolder: (name: string) => Promise<FolderRecord>;
  onDeleteFolder: (id: string) => Promise<void>;
  onRestoreFolder: (id: string) => Promise<void>;
  onPermanentDeleteFolder: (id: string) => Promise<void>;
  onEmptyTrash: () => Promise<void>;
}

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

function formatRemainingDays(deletedAt?: number | null): string {
  if (!deletedAt) return 'Còn 30 ngày';
  const remainingMs = Math.max(0, THIRTY_DAYS_MS - (Date.now() - deletedAt));
  const days = Math.max(1, Math.ceil(remainingMs / (24 * 60 * 60 * 1000)));
  return `Còn ${days} ngày`;
}

function formatDeletedDate(deletedAt?: number | null): string {
  if (!deletedAt) return '';
  const d = new Date(deletedAt);
  return `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  books,
  folders,
  trashedBooks,
  trashedFolders,
  loading,
  onOpenBook,
  onUploadFiles,
  onCreateBlankPdf,
  onDeleteBooks,
  onRestoreBooks,
  onPermanentDeleteBooks,
  onMoveBooksToFolder,
  onCreateFolder,
  onDeleteFolder,
  onRestoreFolder,
  onPermanentDeleteFolder,
  onEmptyTrash,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [activeSection, setActiveSection] = useState<ActiveSection>({ type: 'recent' });
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [dragging, setDragging] = useState(false);

  // Modals
  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');

  const [blankModalOpen, setBlankModalOpen] = useState(false);
  const [blankTitle, setBlankTitle] = useState('');
  const [blankPages, setBlankPages] = useState(5);
  const [creatingBlank, setCreatingBlank] = useState(false);

  const [moveModalOpen, setMoveModalOpen] = useState(false);
  const [confirmEmptyTrash, setConfirmEmptyTrash] = useState(false);

  const isTrashView = activeSection.type === 'trash';
  const currentFolderId =
    activeSection.type === 'folder' ? activeSection.folderId : null;

  const filteredTrashedFolders = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return trashedFolders;
    return trashedFolders.filter((f) => f.name.toLowerCase().includes(q));
  }, [trashedFolders, search]);

  const filteredTrashedBooks = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return trashedBooks;
    return trashedBooks.filter((b) => b.title.toLowerCase().includes(q));
  }, [trashedBooks, search]);

  const trashTotalCount = trashedFolders.length + trashedBooks.length;

  const displayedBooks = useMemo(() => {
    let list = books;
    if (activeSection.type === 'folder') {
      list = books.filter((b) => b.folderId === activeSection.folderId);
    }

    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter((b) => b.title.toLowerCase().includes(q));
    }
    return list;
  }, [books, activeSection, search]);

  const totalSize = useMemo(
    () => displayedBooks.reduce((sum, b) => sum + (b.fileSize || 0), 0),
    [displayedBooks]
  );

  const folderCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const b of books) {
      if (b.folderId) {
        map[b.folderId] = (map[b.folderId] || 0) + 1;
      }
    }
    return map;
  }, [books]);

  const sectionHeading = useMemo(() => {
    if (activeSection.type === 'recent') return 'Ghi chú của tôi';
    if (activeSection.type === 'trash') return 'Thùng rác';
    const f = folders.find((item) => item.id === activeSection.folderId);
    return f ? f.name : 'Ghi chú của tôi';
  }, [activeSection, folders]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      await onUploadFiles(e.target.files, currentFolderId);
      e.target.value = '';
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const files = Array.from(e.dataTransfer.files).filter(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
    );
    if (files.length > 0) {
      await onUploadFiles(files, currentFolderId);
    }
  };

  const handleSubmitFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    const created = await onCreateFolder(trimmed);
    setNewFolderName('');
    setFolderModalOpen(false);
    setActiveSection({ type: 'folder', folderId: created.id });
  };

  const handleSubmitBlankPdf = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingBlank(true);
    try {
      const now = new Date();
      const defaultTitle = `Ghi chú ${now.getDate()}/${now.getMonth() + 1} ${now
        .getHours()
        .toString()
        .padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
      await onCreateBlankPdf(
        blankTitle.trim() || defaultTitle,
        Math.max(1, Math.min(50, blankPages)),
        currentFolderId
      );
      setBlankTitle('');
      setBlankPages(5);
      setBlankModalOpen(false);
    } finally {
      setCreatingBlank(false);
    }
  };

  const toggleSelectItem = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const exitSelectMode = () => {
    setSelectMode(false);
    setSelectedIds([]);
  };

  const handleBulkDelete = async () => {
    if (selectedIds.length === 0) return;
    await onDeleteBooks(selectedIds);
    exitSelectMode();
  };

  const handleBulkMove = async (targetFolderId: string | null) => {
    if (selectedIds.length === 0) return;
    await onMoveBooksToFolder(selectedIds, targetFolderId);
    setMoveModalOpen(false);
    exitSelectMode();
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      className="h-full w-full flex bg-black text-zinc-100 pt-safe pb-safe overflow-hidden"
    >
      {/* Hidden PDF File Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        onChange={handleFileChange}
        className="hidden"
      />

      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 bg-black/60 z-30 md:hidden"
        />
      )}

      {/* LEFT SIDEBAR (iPadOS Dark Rounded Panel) */}
      <aside
        className={`${
          sidebarOpen ? 'translate-x-0 w-[264px]' : '-translate-x-full w-0 md:w-0'
        } fixed md:static inset-y-0 left-0 z-40 shrink-0 transition-all duration-200 overflow-hidden p-2.5 pr-0 md:pr-2.5`}
      >
        <div className="h-full w-[252px] rounded-2xl bg-[#1c1c1e] border border-white/[0.06] flex flex-col overflow-hidden">
          {/* Sidebar Header */}
          <div className="flex items-center justify-between px-4 pt-3.5 pb-2.5">
            <span className="text-[15px] font-semibold tracking-tight text-white">
              PDF Study
            </span>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              title="Thu gọn thanh bên"
              className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-300 transition cursor-pointer"
            >
              <PanelLeft className="w-4 h-4" />
            </button>
          </div>

          {/* Primary Filters */}
          <div className="px-2.5 space-y-0.5">
            <button
              type="button"
              onClick={() => {
                setActiveSection({ type: 'recent' });
                exitSelectMode();
              }}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-[13.5px] font-medium transition cursor-pointer ${
                activeSection.type === 'recent'
                  ? 'bg-[#0a84ff] text-white'
                  : 'text-zinc-200 hover:bg-white/[0.06]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Clock className="w-4 h-4 opacity-90" />
                <span>Gần đây</span>
              </span>
              <span
                className={`text-xs ${
                  activeSection.type === 'recent' ? 'text-white/85' : 'text-zinc-500'
                }`}
              >
                {books.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveSection({ type: 'trash' });
                setConfirmEmptyTrash(false);
                exitSelectMode();
              }}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-[13.5px] font-medium transition cursor-pointer ${
                activeSection.type === 'trash'
                  ? 'bg-[#0a84ff] text-white'
                  : 'text-zinc-200 hover:bg-white/[0.06]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Trash2 className="w-4 h-4 opacity-90" />
                <span>Thùng rác</span>
              </span>
              <span
                className={`text-xs ${
                  activeSection.type === 'trash' ? 'text-white/85' : 'text-zinc-500'
                }`}
              >
                {trashTotalCount}
              </span>
            </button>
          </div>

          {/* Folders Section */}
          <div className="mt-5 px-4 pb-1.5 flex items-center justify-between">
            <span className="text-[13px] font-semibold text-zinc-300">Thư mục</span>
          </div>

          <div className="flex-1 overflow-y-auto px-2.5 space-y-0.5 pb-3">
            {folders.length === 0 ? (
              <p className="px-3 py-2 text-xs text-zinc-500">
                Chưa có thư mục. Nhấn nút bên dưới để tạo.
              </p>
            ) : (
              folders.map((folder) => {
                const isActive =
                  activeSection.type === 'folder' && activeSection.folderId === folder.id;
                const count = folderCounts[folder.id] || 0;

                return (
                  <div
                    key={folder.id}
                    className={`group flex items-center justify-between rounded-xl transition ${
                      isActive
                        ? 'bg-[#0a84ff] text-white'
                        : 'text-zinc-200 hover:bg-white/[0.06]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setActiveSection({ type: 'folder', folderId: folder.id });
                        exitSelectMode();
                      }}
                      className="flex-1 min-w-0 flex items-center gap-2.5 px-3 py-2 text-[13.5px] font-medium text-left cursor-pointer"
                    >
                      <Folder className="w-4 h-4 shrink-0 opacity-90" />
                      <span className="truncate">{folder.name}</span>
                    </button>

                    <div className="flex items-center gap-1 pr-2.5 shrink-0">
                      <button
                        type="button"
                        title="Xóa thư mục"
                        onClick={async (e) => {
                          e.stopPropagation();
                          if (isActive) setActiveSection({ type: 'recent' });
                          await onDeleteFolder(folder.id);
                        }}
                        className={`p-1 rounded-md opacity-0 group-hover:opacity-100 transition cursor-pointer ${
                          isActive
                            ? 'hover:bg-white/20 text-white'
                            : 'hover:bg-rose-500/20 text-zinc-400 hover:text-rose-400'
                        }`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                      <span
                        className={`text-xs min-w-[14px] text-right ${
                          isActive ? 'text-white/90' : 'text-zinc-500'
                        }`}
                      >
                        {count}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Sidebar Bottom Action: Create Folder */}
          <div className="border-t border-white/[0.08] px-3 py-2.5">
            <button
              type="button"
              onClick={() => setFolderModalOpen(true)}
              className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-xs font-medium text-zinc-300 hover:text-white hover:bg-white/[0.06] transition cursor-pointer"
            >
              <FolderPlus className="w-4 h-4 text-zinc-300" />
              <span>Tạo thư mục mới</span>
            </button>
          </div>
        </div>
      </aside>

      {/* RIGHT MAIN AREA */}
      <div className="flex-1 min-w-0 flex flex-col h-full bg-black">
        {/* Top Action Bar */}
        <header className="shrink-0 px-4 sm:px-6 pt-3 pb-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {!sidebarOpen && (
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                title="Mở thanh bên"
                className="w-9 h-9 rounded-full bg-[#1c1c1e] hover:bg-[#2c2c2e] border border-white/[0.08] flex items-center justify-center text-zinc-200 transition cursor-pointer"
              >
                <PanelLeft className="w-4 h-4" />
              </button>
            )}

            {!isTrashView && (
              <>
                <button
                  type="button"
                  onClick={() => setViewMode((v) => (v === 'grid' ? 'list' : 'grid'))}
                  title={viewMode === 'grid' ? 'Chuyển sang dạng danh sách' : 'Chuyển sang dạng lưới'}
                  className="w-9 h-9 rounded-full bg-[#1c1c1e] hover:bg-[#2c2c2e] border border-white/[0.08] flex items-center justify-center text-zinc-200 transition cursor-pointer"
                >
                  {viewMode === 'grid' ? (
                    <LayoutGrid className="w-4 h-4" />
                  ) : (
                    <List className="w-4 h-4" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => (selectMode ? exitSelectMode() : setSelectMode(true))}
                  className={`px-4 h-9 rounded-full text-xs sm:text-[13px] font-medium border transition cursor-pointer ${
                    selectMode
                      ? 'bg-[#0a84ff] border-[#0a84ff] text-white'
                      : 'bg-[#1c1c1e] hover:bg-[#2c2c2e] border-white/[0.08] text-zinc-100'
                  }`}
                >
                  {selectMode ? 'Xong' : 'Lựa chọn'}
                </button>
              </>
            )}

            {isTrashView && trashTotalCount > 0 && (
              confirmEmptyTrash ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={async () => {
                      await onEmptyTrash();
                      setConfirmEmptyTrash(false);
                    }}
                    className="px-3.5 h-9 rounded-full bg-rose-500 hover:bg-rose-400 text-white text-xs font-semibold transition cursor-pointer"
                  >
                    Xác nhận xoá tất cả
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmEmptyTrash(false)}
                    className="px-3 h-9 rounded-full bg-[#1c1c1e] hover:bg-[#2c2c2e] border border-white/[0.08] text-zinc-200 text-xs transition cursor-pointer"
                  >
                    Huỷ
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmEmptyTrash(true)}
                  className="flex items-center gap-1.5 px-3.5 h-9 rounded-full bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-xs font-medium text-rose-300 transition cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Dọn sạch thùng rác</span>
                </button>
              )
            )}

            {/* Bulk actions when selecting */}
            {selectMode && selectedIds.length > 0 && (
              <div className="flex items-center gap-1.5 ml-1">
                <button
                  type="button"
                  onClick={() => setMoveModalOpen(true)}
                  className="flex items-center gap-1.5 px-3 h-9 rounded-full bg-[#1c1c1e] hover:bg-[#2c2c2e] border border-white/[0.1] text-xs font-medium text-sky-300 transition cursor-pointer"
                >
                  <FolderInput className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Chuyển thư mục</span>
                  <span>({selectedIds.length})</span>
                </button>
                <button
                  type="button"
                  onClick={handleBulkDelete}
                  className="flex items-center gap-1.5 px-3 h-9 rounded-full bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-xs font-medium text-rose-300 transition cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Xóa</span>
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            {searchOpen && (
              <div className="relative">
                <input
                  type="text"
                  autoFocus
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Tìm tài liệu..."
                  className="w-40 sm:w-56 h-9 bg-[#1c1c1e] border border-white/[0.12] rounded-full pl-3.5 pr-8 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-[#0a84ff]"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => setFolderModalOpen(true)}
              title="Tạo thư mục mới"
              className="w-9 h-9 rounded-full bg-[#1c1c1e] hover:bg-[#2c2c2e] border border-white/[0.08] flex items-center justify-center text-zinc-200 transition cursor-pointer"
            >
              <FolderPlus className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                setSearchOpen((v) => !v);
                if (searchOpen) setSearch('');
              }}
              title="Tìm kiếm"
              className={`w-9 h-9 rounded-full border flex items-center justify-center transition cursor-pointer ${
                searchOpen
                  ? 'bg-[#0a84ff] border-[#0a84ff] text-white'
                  : 'bg-[#1c1c1e] hover:bg-[#2c2c2e] border-white/[0.08] text-zinc-200'
              }`}
            >
              <Search className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Scrollable Workspace Body */}
        <main className="flex-1 overflow-y-auto px-4 sm:px-6 pt-3 pb-8 space-y-7">
          {/* Drag-drop indicator */}
          {dragging && !isTrashView && (
            <div className="rounded-2xl border-2 border-dashed border-[#0a84ff] bg-[#0a84ff]/10 p-8 text-center">
              <Upload className="w-7 h-7 text-[#0a84ff] mx-auto mb-2" />
              <p className="text-sm font-medium text-sky-200">
                Thả file PDF vào đây để nhập vào{' '}
                {currentFolderId ? `thư mục "${sectionHeading}"` : 'thư viện'}
              </p>
            </div>
          )}

          {isTrashView ? (
            <section className="space-y-6">
              <div>
                <h2 className="text-[15px] font-bold text-white tracking-tight">
                  Thùng rác (30 ngày gần đây)
                </h2>
                <p className="text-xs text-zinc-400 mt-1">
                  Các tệp và thư mục đã xoá sẽ được giữ lại trong 30 ngày trước khi bị xoá vĩnh viễn.
                </p>
              </div>

              {filteredTrashedFolders.length === 0 && filteredTrashedBooks.length === 0 ? (
                <div className="rounded-2xl border border-white/[0.07] bg-[#141416] p-10 text-center space-y-3 max-w-xl">
                  <Trash2 className="w-10 h-10 text-zinc-600 mx-auto" />
                  <p className="text-sm font-medium text-zinc-300">
                    {search.trim() ? 'Không tìm thấy mục nào phù hợp trong thùng rác' : 'Thùng rác trống'}
                  </p>
                  <p className="text-xs text-zinc-500">
                    Các tệp hoặc thư mục bạn xoá trong 30 ngày qua sẽ xuất hiện tại đây để bạn có thể khôi phục.
                  </p>
                </div>
              ) : (
                <div className="space-y-6">
                  {filteredTrashedFolders.length > 0 && (
                    <div className="space-y-2.5">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                        Thư mục đã xoá ({filteredTrashedFolders.length})
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {filteredTrashedFolders.map((folder) => (
                          <div
                            key={folder.id}
                            className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-[#1c1c1e] border border-white/[0.07]"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-10 h-10 rounded-xl bg-white/[0.06] flex items-center justify-center shrink-0 text-zinc-300">
                                <Folder className="w-5 h-5" />
                              </div>
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-zinc-100 truncate">
                                  {folder.name}
                                </p>
                                <p className="text-[11px] text-zinc-400">
                                  Xoá {formatDeletedDate(folder.deletedAt)} ·{' '}
                                  <span className="text-amber-300/90">
                                    {formatRemainingDays(folder.deletedAt)}
                                  </span>
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => onRestoreFolder(folder.id)}
                                title="Khôi phục thư mục"
                                className="flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-[#0a84ff]/15 hover:bg-[#0a84ff]/25 text-[#409cff] text-xs font-medium transition cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span className="hidden sm:inline">Khôi phục</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onPermanentDeleteFolder(folder.id)}
                                title="Xoá vĩnh viễn"
                                className="p-1.5 rounded-full hover:bg-rose-500/20 text-zinc-400 hover:text-rose-400 transition cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {filteredTrashedBooks.length > 0 && (
                    <div className="space-y-2.5">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                        Tệp đã xoá ({filteredTrashedBooks.length})
                      </h3>
                      <div className="space-y-2">
                        {filteredTrashedBooks.map((book) => (
                          <div
                            key={book.id}
                            className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-[#1c1c1e] border border-white/[0.07]"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-10 h-13 rounded-lg overflow-hidden bg-white shrink-0 border border-white/10">
                                {book.coverDataUrl ? (
                                  <img
                                    src={book.coverDataUrl}
                                    alt={book.title}
                                    className="w-full h-full object-cover object-top"
                                  />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center text-zinc-300">
                                    <FileText className="w-5 h-5" />
                                  </div>
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-zinc-100 truncate">
                                  {book.title}
                                </p>
                                <p className="text-[11px] text-zinc-400">
                                  {book.totalPages} trang · {formatBytes(book.fileSize)} · Xoá{' '}
                                  {formatDeletedDate(book.deletedAt)} ·{' '}
                                  <span className="text-amber-300/90">
                                    {formatRemainingDays(book.deletedAt)}
                                  </span>
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => onRestoreBooks([book.id])}
                                title="Khôi phục tệp"
                                className="flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-[#0a84ff]/15 hover:bg-[#0a84ff]/25 text-[#409cff] text-xs font-medium transition cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span className="hidden sm:inline">Khôi phục</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onPermanentDeleteBooks([book.id])}
                                title="Xoá vĩnh viễn"
                                className="p-1.5 rounded-full hover:bg-rose-500/20 text-zinc-400 hover:text-rose-400 transition cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>
          ) : (
          <>
          {/* Section 1: Tạo Ghi chú (2 clean pill actions: Nhập tài liệu + Viết tay) */}
          <section className="space-y-3">
            <h2 className="text-[15px] font-bold text-white tracking-tight">Tạo Ghi chú</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 max-w-2xl gap-2.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-3 px-4 py-3 rounded-full bg-[#1c1c1e] hover:bg-[#28282c] border border-white/[0.06] text-left transition cursor-pointer"
              >
                <span className="w-7 h-7 rounded-lg bg-[#0a84ff]/20 text-[#0a84ff] flex items-center justify-center shrink-0">
                  <FilePlus2 className="w-4 h-4" />
                </span>
                <span className="text-[13.5px] font-medium text-zinc-100">
                  Nhập tài liệu PDF
                </span>
              </button>

              <button
                type="button"
                onClick={() => setBlankModalOpen(true)}
                className="flex items-center gap-3 px-4 py-3 rounded-full bg-[#1c1c1e] hover:bg-[#28282c] border border-white/[0.06] text-left transition cursor-pointer"
              >
                <span className="w-7 h-7 rounded-full bg-white/10 text-white flex items-center justify-center shrink-0">
                  <PenTool className="w-3.5 h-3.5" />
                </span>
                <span className="text-[13.5px] font-medium text-zinc-100">
                  Viết tay (PDF giấy trắng)
                </span>
              </button>
            </div>
          </section>

          {/* Section 2: Ghi chú của tôi / Current Folder */}
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-bold text-white tracking-tight">
                {sectionHeading}
              </h2>
            </div>

            {loading ? (
              <div className="flex items-center justify-center py-20 text-zinc-400 gap-2">
                <Loader2 className="w-5 h-5 animate-spin text-[#0a84ff]" />
                <span className="text-sm">Đang tải tài liệu...</span>
              </div>
            ) : displayedBooks.length === 0 ? (
              <div className="rounded-2xl border border-white/[0.07] bg-[#141416] p-10 text-center space-y-3 max-w-xl">
                <FileText className="w-10 h-10 text-zinc-600 mx-auto" />
                <p className="text-sm font-medium text-zinc-300">
                  Chưa có tài liệu nào trong mục này
                </p>
                <p className="text-xs text-zinc-500">
                  Nhấn <span className="text-zinc-300">Nhập tài liệu PDF</span> hoặc{' '}
                  <span className="text-zinc-300">Viết tay (PDF giấy trắng)</span> ở phía trên để bắt đầu.
                </p>
              </div>
            ) : viewMode === 'grid' ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-x-5 gap-y-6">
                {displayedBooks.map((book) => {
                  const isSelected = selectedIds.includes(book.id);

                  return (
                    <div
                      key={book.id}
                      onClick={() =>
                        selectMode ? toggleSelectItem(book.id) : onOpenBook(book.id)
                      }
                      className="group flex flex-col items-center cursor-pointer"
                    >
                      {/* Vertical Document Thumbnail */}
                      <div
                        className={`relative w-full aspect-[3/4] rounded-xl overflow-hidden bg-white shadow-md transition-all duration-150 ${
                          isSelected
                            ? 'ring-3 ring-[#0a84ff] scale-[0.97]'
                            : 'group-hover:scale-[1.02] ring-1 ring-white/10'
                        }`}
                      >
                        {book.coverDataUrl ? (
                          <img
                            src={book.coverDataUrl}
                            alt={book.title}
                            className="w-full h-full object-cover object-top"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center bg-white text-zinc-300">
                            <FileText className="w-10 h-10" />
                          </div>
                        )}

                        {/* Handwriting badge for blank white PDFs */}
                        {book.isHandwriting && (
                          <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded-full bg-zinc-900/75 text-white text-[10px] font-medium flex items-center gap-1">
                            <PenTool className="w-2.5 h-2.5" />
                            Viết tay
                          </span>
                        )}

                        {/* Selection Checkbox */}
                        {selectMode && (
                          <div
                            className={`absolute top-2 right-2 w-6 h-6 rounded-full flex items-center justify-center border-2 transition ${
                              isSelected
                                ? 'bg-[#0a84ff] border-[#0a84ff] text-white'
                                : 'bg-black/45 border-white/80'
                            }`}
                          >
                            {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                          </div>
                        )}
                      </div>

                      {/* Centered Title & Subtitle */}
                      <h3 className="mt-2.5 text-[13px] font-medium text-zinc-100 text-center line-clamp-2 leading-snug w-full px-1">
                        {book.title}
                      </h3>
                      <span className="mt-0.5 text-[11px] text-zinc-500">
                        Trang {book.currentPage}/{book.totalPages}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              /* List View */
              <div className="space-y-1.5 max-w-3xl">
                {displayedBooks.map((book) => {
                  const isSelected = selectedIds.includes(book.id);
                  return (
                    <div
                      key={book.id}
                      onClick={() =>
                        selectMode ? toggleSelectItem(book.id) : onOpenBook(book.id)
                      }
                      className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl border transition cursor-pointer ${
                        isSelected
                          ? 'bg-[#0a84ff]/15 border-[#0a84ff]/50'
                          : 'bg-[#1c1c1e] hover:bg-[#262629] border-white/[0.06]'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {selectMode && (
                          <div
                            className={`w-5 h-5 rounded-full flex items-center justify-center border-2 shrink-0 ${
                              isSelected
                                ? 'bg-[#0a84ff] border-[#0a84ff] text-white'
                                : 'border-zinc-500'
                            }`}
                          >
                            {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                          </div>
                        )}
                        <div className="w-9 h-12 rounded-md overflow-hidden bg-white shrink-0">
                          {book.coverDataUrl && (
                            <img
                              src={book.coverDataUrl}
                              alt={book.title}
                              className="w-full h-full object-cover object-top"
                            />
                          )}
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-sm font-medium text-white truncate">
                            {book.title}
                          </h3>
                          <p className="text-xs text-zinc-400">
                            Trang {book.currentPage}/{book.totalPages} · {formatBytes(book.fileSize)}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
          </>
          )}
        </main>

        {/* Bottom Status Footer */}
        <footer className="shrink-0 py-2.5 text-center text-[12px] text-zinc-400 border-t border-white/[0.05]">
          {isTrashView
            ? `${filteredTrashedFolders.length + filteredTrashedBooks.length} Hạng mục trong thùng rác`
            : `${displayedBooks.length} Hạng mục, ${formatBytes(totalSize)}`}
        </footer>
      </div>

      {/* MODAL 1: Create Folder */}
      {folderModalOpen && (
        <div
          onClick={() => setFolderModalOpen(false)}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-[#1c1c1e] border border-white/10 p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">Tạo thư mục mới</h3>
              <button
                type="button"
                onClick={() => setFolderModalOpen(false)}
                className="p-1 rounded-full hover:bg-white/10 text-zinc-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmitFolder} className="space-y-3.5">
              <input
                type="text"
                autoFocus
                required
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="VD: Book, TOEIC, Ghi chú..."
                className="w-full bg-black/50 border border-white/15 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-[#0a84ff]"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setFolderModalOpen(false)}
                  className="px-4 py-2 rounded-full bg-white/8 hover:bg-white/12 text-xs font-medium text-zinc-200 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-full bg-[#0a84ff] hover:bg-blue-500 text-xs font-semibold text-white cursor-pointer"
                >
                  Tạo thư mục
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: Create Blank White PDF for Handwriting */}
      {blankModalOpen && (
        <div
          onClick={() => setBlankModalOpen(false)}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-[#1c1c1e] border border-white/10 p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <PenTool className="w-4 h-4 text-[#0a84ff]" />
                <h3 className="text-base font-bold text-white">Tạo giấy trắng viết tay</h3>
              </div>
              <button
                type="button"
                onClick={() => setBlankModalOpen(false)}
                className="p-1 rounded-full hover:bg-white/10 text-zinc-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmitBlankPdf} className="space-y-3.5">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Tên sổ ghi chú</label>
                <input
                  type="text"
                  autoFocus
                  value={blankTitle}
                  onChange={(e) => setBlankTitle(e.target.value)}
                  placeholder="VD: Ghi chú ngữ pháp, Nháp bài tập..."
                  className="w-full bg-black/50 border border-white/15 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-[#0a84ff]"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Số trang giấy trắng (A4)</label>
                <div className="flex items-center gap-2">
                  {[1, 3, 5, 10, 20].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setBlankPages(n)}
                      className={`flex-1 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
                        blankPages === n
                          ? 'bg-[#0a84ff] text-white'
                          : 'bg-black/45 text-zinc-300 hover:bg-white/10'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setBlankModalOpen(false)}
                  className="px-4 py-2 rounded-full bg-white/8 hover:bg-white/12 text-xs font-medium text-zinc-200 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={creatingBlank}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#0a84ff] hover:bg-blue-500 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
                >
                  {creatingBlank && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Tạo & Viết ngay</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: Move Selected Books to Folder */}
      {moveModalOpen && (
        <div
          onClick={() => setMoveModalOpen(false)}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-[#1c1c1e] border border-white/10 p-5 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">
                Chuyển {selectedIds.length} tài liệu vào thư mục
              </h3>
              <button
                type="button"
                onClick={() => setMoveModalOpen(false)}
                className="p-1 rounded-full hover:bg-white/10 text-zinc-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1 max-h-64 overflow-y-auto">
              <button
                type="button"
                onClick={() => handleBulkMove(null)}
                className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-white/[0.05] hover:bg-white/10 text-sm text-zinc-200 text-left cursor-pointer"
              >
                <Clock className="w-4 h-4 text-zinc-400" />
                <span>Ngoài thư mục (Gần đây)</span>
              </button>
              {folders.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => handleBulkMove(f.id)}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-white/[0.05] hover:bg-[#0a84ff] text-sm text-zinc-100 text-left transition cursor-pointer"
                >
                  <Folder className="w-4 h-4" />
                  <span className="truncate">{f.name}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
