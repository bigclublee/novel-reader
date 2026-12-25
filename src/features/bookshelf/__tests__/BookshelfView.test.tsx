import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Book } from '../../../types/models';
import { BookshelfView } from '../BookshelfView';

const mockApi = vi.hoisted(() => ({
  listBooks: vi.fn<() => Promise<Book[]>>(),
  importFiles: vi.fn<(paths: string[]) => Promise<Book[]>>(),
  importFolder: vi.fn<(folderPath: string, recursive?: boolean) => Promise<Book[]>>(),
  relocateBook: vi.fn<(bookId: string, newFilePath: string) => Promise<Book>>(),
  updateBookMetadata: vi.fn(),
  deleteBook: vi.fn<(bookId: string) => Promise<void>>(),
}));

const mockPickBookFiles = vi.hoisted(() => vi.fn<() => Promise<string[]>>());
const mockPickBookFolder = vi.hoisted(() => vi.fn<() => Promise<string | null>>());
const mockPickSingleBookFile = vi.hoisted(() => vi.fn<() => Promise<string | null>>());
const mockPickImageFiles = vi.hoisted(() => vi.fn<() => Promise<string[]>>());
const mockToAssetUrl = vi.hoisted(() =>
  vi.fn((path: string | null | undefined) => (path ? `asset://${path}` : null)),
);

vi.mock('../../../lib/tauri', () => ({
  api: mockApi,
  pickBookFiles: mockPickBookFiles,
  pickBookFolder: mockPickBookFolder,
  pickSingleBookFile: mockPickSingleBookFile,
  pickImageFiles: mockPickImageFiles,
  toAssetUrl: mockToAssetUrl,
}));

const sampleBooks: Book[] = [
  {
    id: 'book-1',
    title: '雪國列車誌',
    author: '川端旅人',
    format: 'epub',
    filePath: 'D:\\Novels\\輕小說\\snow.epub',
    folderGroup: '輕小說',
    coverPath: null,
    encoding: 'utf-8',
    totalChapters: 20,
    currentChapter: 4,
    progressRatio: 0.5,
    fileMissing: false,
    addedAt: 1700000100,
    lastReadAt: 1700005000,
  },
  {
    id: 'book-2',
    title: '星海漫遊指南',
    author: '道格拉斯',
    format: 'txt',
    filePath: 'D:\\Novels\\科幻\\galaxy.txt',
    folderGroup: '科幻',
    coverPath: 'D:\\Covers\\galaxy.jpg',
    encoding: 'utf-8',
    totalChapters: 12,
    currentChapter: 0,
    progressRatio: 0,
    fileMissing: false,
    addedAt: 1700000200,
    lastReadAt: null,
  },
  {
    id: 'book-3',
    title: '遺失的古卷',
    author: '無名氏',
    format: 'txt',
    filePath: 'D:\\Novels\\科幻\\lost.txt',
    folderGroup: '科幻',
    coverPath: null,
    encoding: 'utf-8',
    totalChapters: 10,
    currentChapter: 2,
    progressRatio: 0.25,
    fileMissing: true,
    addedAt: 1700000300,
    lastReadAt: 1700004000,
  },
];

describe('BookshelfView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockApi.listBooks.mockResolvedValue(sampleBooks);
    mockApi.importFiles.mockResolvedValue([]);
    mockApi.importFolder.mockResolvedValue([]);
    mockApi.relocateBook.mockResolvedValue({
      ...sampleBooks[2],
      filePath: 'D:\\Novels\\科幻\\found.txt',
      fileMissing: false,
    });
    mockApi.deleteBook.mockResolvedValue();
    mockPickBookFiles.mockResolvedValue([]);
    mockPickBookFolder.mockResolvedValue(null);
    mockPickSingleBookFile.mockResolvedValue(null);
    mockPickImageFiles.mockResolvedValue([]);
  });

  it('renders folder sidebar groups and book cards from mocked api.listBooks()', async () => {
    render(<BookshelfView onOpenBook={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: '雪國列車誌' })).toBeInTheDocument();
    });

    expect(screen.getByRole('heading', { name: '星海漫遊指南' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '遺失的古卷' })).toBeInTheDocument();

    const sidebar = screen.getByRole('navigation', { name: '書架分類' });
    expect(within(sidebar).getByText('全部書籍')).toBeInTheDocument();
    expect(within(sidebar).getByText('最近閱讀')).toBeInTheDocument();
    expect(within(sidebar).getByText('輕小說')).toBeInTheDocument();
    expect(within(sidebar).getByText('科幻')).toBeInTheDocument();
  });

  it('filters books when typing in search box and when clicking a folder group in the sidebar', async () => {
    render(<BookshelfView onOpenBook={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: '雪國列車誌' })).toBeInTheDocument();
    });

    // Click folder group '科幻' in sidebar
    const sidebar = screen.getByRole('navigation', { name: '書架分類' });
    fireEvent.click(within(sidebar).getByRole('button', { name: /科幻/ }));

    expect(screen.queryByRole('heading', { name: '雪國列車誌' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '星海漫遊指南' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '遺失的古卷' })).toBeInTheDocument();

    // Type in search box to further filter by author or title
    const searchInput = screen.getByPlaceholderText(/搜尋書名或作者/);
    fireEvent.change(searchInput, { target: { value: '道格拉斯' } });

    expect(screen.getByRole('heading', { name: '星海漫遊指南' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '遺失的古卷' })).not.toBeInTheDocument();

    // Reset search and switch back to 全部書籍
    fireEvent.change(searchInput, { target: { value: '' } });
    fireEvent.click(within(sidebar).getByRole('button', { name: /全部書籍/ }));

    expect(screen.getByRole('heading', { name: '雪國列車誌' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '星海漫遊指南' })).toBeInTheDocument();
  });

  it('calls onOpenBook(book.id) when clicking a normal book card', async () => {
    const onOpenBook = vi.fn();
    render(<BookshelfView onOpenBook={onOpenBook} />);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: '雪國列車誌' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /開啟《雪國列車誌》/ }));
    expect(onOpenBook).toHaveBeenCalledTimes(1);
    expect(onOpenBook).toHaveBeenCalledWith('book-1');
  });

  it('renders 檔案遺失 badge and 重新定位 button for missing books and relocates on click', async () => {
    const onOpenBook = vi.fn();
    mockPickSingleBookFile.mockResolvedValue('D:\\Novels\\科幻\\found.txt');
    const relocatedBook: Book = {
      ...sampleBooks[2],
      filePath: 'D:\\Novels\\科幻\\found.txt',
      fileMissing: false,
    };
    mockApi.relocateBook.mockResolvedValue(relocatedBook);
    mockApi.listBooks
      .mockResolvedValueOnce(sampleBooks)
      .mockResolvedValueOnce([sampleBooks[0], sampleBooks[1], relocatedBook]);

    render(<BookshelfView onOpenBook={onOpenBook} />);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: '遺失的古卷' })).toBeInTheDocument();
    });

    expect(screen.getByText('檔案遺失')).toBeInTheDocument();
    const relocateBtn = screen.getByRole('button', { name: '重新定位' });
    fireEvent.click(relocateBtn);

    await waitFor(() => {
      expect(mockPickSingleBookFile).toHaveBeenCalledTimes(1);
      expect(mockApi.relocateBook).toHaveBeenCalledWith(
        'book-3',
        'D:\\Novels\\科幻\\found.txt',
      );
    });

    expect(onOpenBook).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.queryByText('檔案遺失')).not.toBeInTheDocument();
    });
  });

  it('imports files when clicking 選取書籍檔案 and refreshes displayed books', async () => {
    const importedBook: Book = {
      id: 'book-4',
      title: '新匯入的物語',
      author: '新作者',
      format: 'epub',
      filePath: 'D:\\Novels\\新分類\\new.epub',
      folderGroup: '新分類',
      coverPath: null,
      encoding: 'utf-8',
      totalChapters: 8,
      currentChapter: 0,
      progressRatio: 0,
      fileMissing: false,
      addedAt: 1700009999,
      lastReadAt: null,
    };

    mockPickBookFiles.mockResolvedValue(['D:\\Novels\\新分類\\new.epub']);
    mockApi.importFiles.mockResolvedValue([importedBook]);
    mockApi.listBooks
      .mockResolvedValueOnce(sampleBooks)
      .mockResolvedValueOnce([...sampleBooks, importedBook]);

    render(<BookshelfView onOpenBook={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: '雪國列車誌' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /選取書籍檔案/ }));

    await waitFor(() => {
      expect(mockPickBookFiles).toHaveBeenCalledTimes(1);
      expect(mockApi.importFiles).toHaveBeenCalledWith(['D:\\Novels\\新分類\\new.epub']);
      expect(screen.getByRole('heading', { name: '新匯入的物語' })).toBeInTheDocument();
    });
  });

  it('imports folder with recursive toggle when clicking 選取資料夾', async () => {
    mockPickBookFolder.mockResolvedValue('D:\\Novels\\武俠');
    mockApi.importFolder.mockResolvedValue([]);
    mockApi.listBooks.mockResolvedValue(sampleBooks);

    render(<BookshelfView onOpenBook={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: '雪國列車誌' })).toBeInTheDocument();
    });

    const recursiveCheckbox = screen.getByRole('checkbox', { name: /含子資料夾/ });
    expect(recursiveCheckbox).toBeChecked();

    fireEvent.click(recursiveCheckbox);
    expect(recursiveCheckbox).not.toBeChecked();

    fireEvent.click(screen.getByRole('button', { name: /選取資料夾/ }));

    await waitFor(() => {
      expect(mockPickBookFolder).toHaveBeenCalledTimes(1);
      expect(mockApi.importFolder).toHaveBeenCalledWith('D:\\Novels\\武俠', false);
    });
  });
});
