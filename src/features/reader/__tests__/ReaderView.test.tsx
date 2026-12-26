import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SETTINGS,
  type AppSettings,
  type Book,
  type Bookmark,
  type ChapterContent,
  type ChapterSummary,
  type ProgressUpdatedPayload,
} from '../../../types/models';
import { ReaderView } from '../ReaderView';

const mockApi = vi.hoisted(() => ({
  openBook: vi.fn<(bookId: string) => Promise<Book>>(),
  getChapters: vi.fn<(bookId: string) => Promise<ChapterSummary[]>>(),
  getChapterContent: vi.fn<(bookId: string, chapterIndex: number) => Promise<ChapterContent>>(),
  updateProgress: vi.fn<
    (bookId: string, chapterIndex: number, progressRatio: number, sourceWindow: string) => Promise<Book>
  >(),
  updateBookEncoding: vi.fn<(bookId: string, encoding: string) => Promise<Book>>(),
  listBookmarks: vi.fn<(bookId: string) => Promise<Bookmark[]>>(),
  addBookmark: vi.fn(),
  deleteBookmark: vi.fn<(bookmarkId: string) => Promise<void>>(),
  listCharacters: vi.fn(),
  openMiniReader: vi.fn<(minimizeMain?: boolean | null) => Promise<void>>(),
  openCharacterFloat: vi.fn<() => Promise<void>>(),
}));

const mockToAssetUrl = vi.hoisted(() =>
  vi.fn((path: string | null | undefined) => (path ? `asset://${path}` : null)),
);

let progressListener: ((payload: ProgressUpdatedPayload) => void) | null = null;
const mockUnlisten = vi.hoisted(() => vi.fn());
const mockOnProgressUpdated = vi.hoisted(() =>
  vi.fn(async (handler: (payload: ProgressUpdatedPayload) => void) => {
    progressListener = handler;
    return mockUnlisten;
  }),
);
const mockOnCharactersUpdated = vi.hoisted(() =>
  vi.fn(async () => () => {}),
);

vi.mock('../../../lib/tauri', () => ({
  api: mockApi,
  toAssetUrl: mockToAssetUrl,
  onAppEvent: {
    progressUpdated: mockOnProgressUpdated,
    charactersUpdated: mockOnCharactersUpdated,
  },
}));

const txtBook: Book = {
  id: 'book-txt-1',
  title: '山海異聞錄',
  author: '青嵐',
  format: 'txt',
  filePath: 'D:\\Novels\\shanhai.txt',
  folderGroup: '奇幻',
  coverPath: null,
  encoding: 'utf-8',
  totalChapters: 3,
  currentChapter: 0,
  progressRatio: 0,
  fileMissing: false,
  addedAt: 1700000100,
  lastReadAt: 1700005000,
};

const epubBook: Book = {
  ...txtBook,
  id: 'book-epub-1',
  title: '星辰插畫集',
  format: 'epub',
  filePath: 'D:\\Novels\\stars.epub',
};

const sampleChapters: ChapterSummary[] = [
  { index: 0, title: '第一章 初入山谷' },
  { index: 1, title: '第二章 霧中樓閣' },
  { index: 2, title: '第三章 歸途' },
];

const txtChapter0: ChapterContent = {
  index: 0,
  title: '第一章 初入山谷',
  format: 'txt',
  content: '晨霧未散，林清風站在山谷入口。\n\n遠處傳來一聲鐘鳴，驚起數隻白鶴。',
  totalChapters: 3,
};

const txtChapter1: ChapterContent = {
  index: 1,
  title: '第二章 霧中樓閣',
  format: 'txt',
  content: '石階蜿蜒向上，盡頭是一座古樸樓閣。',
  totalChapters: 3,
};

const epubChapter0: ChapterContent = {
  index: 0,
  title: '序章 星圖',
  format: 'epub',
  content:
    '<p>夜空中浮現古老星圖。</p><figure><img data-local-src="D:/Novels/cache/star-map.png" alt="古老星圖插畫" /></figure>',
  totalChapters: 2,
};

describe('ReaderView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    progressListener = null;
    mockApi.openBook.mockResolvedValue(txtBook);
    mockApi.getChapters.mockResolvedValue(sampleChapters);
    mockApi.getChapterContent.mockImplementation(async (_bookId, idx) =>
      idx === 1 ? txtChapter1 : txtChapter0,
    );
    mockApi.updateProgress.mockResolvedValue(txtBook);
    mockApi.updateBookEncoding.mockResolvedValue({ ...txtBook, encoding: 'big5' });
    mockApi.listBookmarks.mockResolvedValue([]);
    mockApi.addBookmark.mockImplementation(async (args) => ({
      id: 'bm-new-1',
      bookId: args.bookId,
      chapterIndex: args.chapterIndex,
      chapterTitle: args.chapterTitle,
      progressRatio: args.progressRatio,
      note: args.note,
      createdAt: 1700010000,
    }));
    mockApi.deleteBookmark.mockResolvedValue();
    mockApi.listCharacters.mockResolvedValue([]);
    mockApi.openMiniReader.mockResolvedValue();
    mockApi.openCharacterFloat.mockResolvedValue();
  });

  it('loads book, chapters, and current chapter content via mocked api and renders TXT paragraphs cleanly', async () => {
    render(
      <ReaderView
        bookId={txtBook.id}
        settings={DEFAULT_SETTINGS}
        onUpdateSettings={vi.fn()}
        onBackToShelf={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('晨霧未散，林清風站在山谷入口。')).toBeInTheDocument();
    });

    expect(mockApi.openBook).toHaveBeenCalledWith(txtBook.id);
    expect(mockApi.getChapters).toHaveBeenCalledWith(txtBook.id);
    expect(mockApi.getChapterContent).toHaveBeenCalledWith(txtBook.id, 0);
    expect(screen.getByText('遠處傳來一聲鐘鳴，驚起數隻白鶴。')).toBeInTheDocument();
    expect(screen.getByText('山海異聞錄')).toBeInTheDocument();
    expect(screen.getByText('第 1 / 3 章')).toBeInTheDocument();
  });

  it('switches theme and reading mode (scroll -> dual) via TypographyPopover and invokes onUpdateSettings', async () => {
    const onUpdateSettings = vi.fn<(next: AppSettings) => void>();
    render(
      <ReaderView
        bookId={txtBook.id}
        settings={DEFAULT_SETTINGS}
        onUpdateSettings={onUpdateSettings}
        onBackToShelf={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('晨霧未散，林清風站在山谷入口。')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /排版主題/ }));

    const darkThemeBtn = screen.getByRole('button', { name: /純黑夜間/ });
    fireEvent.click(darkThemeBtn);
    expect(onUpdateSettings).toHaveBeenCalledWith(
      expect.objectContaining({ theme: 'dark' }),
    );

    const dualModeBtn = screen.getByRole('button', { name: '雙頁對開' });
    fireEvent.click(dualModeBtn);
    expect(onUpdateSettings).toHaveBeenCalledWith(
      expect.objectContaining({ readingMode: 'dual' }),
    );
  });

  it('shows three-column layout by default, jumps to another chapter in left sidebar, and adds a bookmark via api.addBookmark', async () => {
    render(
      <ReaderView
        bookId={txtBook.id}
        settings={DEFAULT_SETTINGS}
        onUpdateSettings={vi.fn()}
        onBackToShelf={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('晨霧未散，林清風站在山谷入口。')).toBeInTheDocument();
    });

    // Left chapter sidebar is open by default
    const sidebar = screen.getByLabelText('作品章節與書籤');
    fireEvent.click(within(sidebar).getByRole('button', { name: /第二章 霧中樓閣/ }));

    await waitFor(() => {
      expect(mockApi.getChapterContent).toHaveBeenCalledWith(txtBook.id, 1);
      expect(screen.getByText('石階蜿蜒向上，盡頭是一座古樸樓閣。')).toBeInTheDocument();
    });

    // Switch to bookmarks tab in persistent left sidebar and add a bookmark
    fireEvent.click(within(sidebar).getByRole('tab', { name: /我的書籤/ }));

    const noteInput = within(sidebar).getByPlaceholderText(/書籤備註/);
    fireEvent.change(noteInput, { target: { value: '樓閣伏筆' } });
    fireEvent.click(within(sidebar).getByRole('button', { name: '新增書籤' }));

    await waitFor(() => {
      expect(mockApi.addBookmark).toHaveBeenCalledWith(
        expect.objectContaining({
          bookId: txtBook.id,
          chapterIndex: 1,
          chapterTitle: '第二章 霧中樓閣',
          note: '樓閣伏筆',
        }),
      );
      expect(within(sidebar).getByText('樓閣伏筆')).toBeInTheDocument();
    });
  });

  it('shows character panel by default, toggles on pressing C, and triggers floating windows from toolbar buttons', async () => {
    const renderCharacterPanel = vi.fn(({ bookId, onClose, onPopOut }) => (
      <div data-testid="character-panel-slot">
        <span>人物對照內容：{bookId}</span>
        <button type="button" onClick={onClose}>
          關閉人物面板
        </button>
        <button type="button" onClick={onPopOut}>
          獨立人物窗
        </button>
      </div>
    ));

    render(
      <ReaderView
        bookId={txtBook.id}
        settings={DEFAULT_SETTINGS}
        onUpdateSettings={vi.fn()}
        onBackToShelf={vi.fn()}
        renderCharacterPanel={renderCharacterPanel}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('晨霧未散，林清風站在山谷入口。')).toBeInTheDocument();
    });

    // Right character column is open by default in 3-column layout
    expect(screen.getByTestId('character-panel-slot')).toBeInTheDocument();
    expect(screen.getByText(`人物對照內容：${txtBook.id}`)).toBeInTheDocument();

    // Press 'c' to toggle closed
    fireEvent.keyDown(window, { key: 'c' });
    expect(screen.queryByTestId('character-panel-slot')).not.toBeInTheDocument();

    // Press 'C' again to toggle back open
    fireEvent.keyDown(window, { key: 'C' });
    expect(screen.getByTestId('character-panel-slot')).toBeInTheDocument();

    // Click mini floating window button (character float button removed per 3-column layout)
    fireEvent.click(screen.getByRole('button', { name: /迷你懸浮窗/ }));
    expect(mockApi.openMiniReader).toHaveBeenCalledWith(false);
    expect(screen.queryByRole('button', { name: /人物懸浮窗/ })).not.toBeInTheDocument();
  });

  it('renders hydrated EPUB HTML and opens ImageLightbox when clicking an EPUB illustration', async () => {
    mockApi.openBook.mockResolvedValue(epubBook);
    mockApi.getChapters.mockResolvedValue([{ index: 0, title: '序章 星圖' }]);
    mockApi.getChapterContent.mockResolvedValue(epubChapter0);

    render(
      <ReaderView
        bookId={epubBook.id}
        settings={DEFAULT_SETTINGS}
        onUpdateSettings={vi.fn()}
        onBackToShelf={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('夜空中浮現古老星圖。')).toBeInTheDocument();
    });

    const illustration = screen.getByAltText('古老星圖插畫') as HTMLImageElement;
    expect(illustration).toHaveAttribute('src', 'asset://D:/Novels/cache/star-map.png');

    fireEvent.click(illustration);

    const lightbox = screen.getByRole('dialog', { name: '圖片檢視' });
    expect(lightbox).toBeInTheDocument();
    expect(within(lightbox).getByText('古老星圖插畫')).toBeInTheDocument();

    // Close lightbox via Escape key
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: '圖片檢視' })).not.toBeInTheDocument();
  });

  it('syncs external progress update from mini-reader without triggering updateProgress echo even when DOM scroll fires and timers advance', async () => {
    vi.useFakeTimers();
    try {
      render(
        <ReaderView
          bookId={txtBook.id}
          settings={DEFAULT_SETTINGS}
          onUpdateSettings={vi.fn()}
          onBackToShelf={vi.fn()}
        />,
      );

      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(screen.getByText('晨霧未散，林清風站在山谷入口。')).toBeInTheDocument();
      expect(progressListener).not.toBeNull();

      const scrollEl = screen.getByTestId('reader-scroll-container');
      Object.defineProperty(scrollEl, 'scrollHeight', { value: 2000, configurable: true });
      Object.defineProperty(scrollEl, 'clientHeight', { value: 500, configurable: true });

      await act(async () => {
        progressListener?.({
          bookId: txtBook.id,
          chapterIndex: 1,
          progressRatio: 0.4,
          sourceWindow: 'mini-reader',
        });
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(screen.getByText('石階蜿蜒向上，盡頭是一座古樸樓閣。')).toBeInTheDocument();

      // Simulate browser firing DOM scroll event in response to programmatic scrollTop assignment
      fireEvent.scroll(scrollEl);

      // Advance past both programmatic guard (120ms) and save debounce (500ms)
      await act(async () => {
        vi.advanceTimersByTime(700);
      });

      expect(mockApi.updateProgress).not.toHaveBeenCalled();

      // Subsequent genuine user scroll should still save progress normally
      scrollEl.scrollTop = 900;
      fireEvent.scroll(scrollEl);

      await act(async () => {
        vi.advanceTimersByTime(600);
      });

      expect(mockApi.updateProgress).toHaveBeenCalledTimes(1);
      expect(mockApi.updateProgress).toHaveBeenCalledWith(txtBook.id, 1, 0.6, 'main');
    } finally {
      vi.useRealTimers();
    }
  });

  it('applies exact multi-column stride geometry (paddingInline: 0, marginInline: P, columnGap: 2*P) in single and dual modes', async () => {
    const singleSettings: AppSettings = {
      ...DEFAULT_SETTINGS,
      readingMode: 'single',
      pagePadding: 40,
    };

    const { rerender } = render(
      <ReaderView
        bookId={txtBook.id}
        settings={singleSettings}
        onUpdateSettings={vi.fn()}
        onBackToShelf={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('reader-paged-viewport')).toBeInTheDocument();
    });

    const card = screen.getByTestId('reader-paged-card');
    const viewport = screen.getByTestId('reader-paged-viewport');
    const article = screen.getByTestId('reader-paged-article');

    expect(card.style.maxWidth).toBe(`${singleSettings.maxWidth}px`);
    expect(viewport.style.paddingInline).toBe('0px');
    expect(viewport.style.paddingBlock).toBe('40px');
    expect(article.style.marginInline).toBe('40px');
    expect(article.style.columnGap).toBe('80px');
    expect(article.style.columnCount).toBe('1');

    // Switch to dual mode with different padding
    rerender(
      <ReaderView
        bookId={txtBook.id}
        settings={{ ...singleSettings, readingMode: 'dual', pagePadding: 56 }}
        onUpdateSettings={vi.fn()}
        onBackToShelf={vi.fn()}
      />,
    );

    expect(viewport.style.paddingInline).toBe('0px');
    expect(viewport.style.paddingBlock).toBe('56px');
    expect(article.style.marginInline).toBe('56px');
    expect(article.style.columnGap).toBe('112px');
    expect(article.style.columnCount).toBe('2');
  });

  it('renders a clean recovery state when openBook fails due to missing file', async () => {
    const onBackToShelf = vi.fn();
    mockApi.openBook.mockRejectedValue(new Error('找不到書籍檔案：D:\\Novels\\shanhai.txt'));

    render(
      <ReaderView
        bookId={txtBook.id}
        settings={DEFAULT_SETTINGS}
        onUpdateSettings={vi.fn()}
        onBackToShelf={onBackToShelf}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText(/找不到書籍檔案/)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /返回書架/ }));
    expect(onBackToShelf).toHaveBeenCalledTimes(1);
  });
});
