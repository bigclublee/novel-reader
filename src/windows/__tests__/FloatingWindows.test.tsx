import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SETTINGS,
  type ActiveBookPayload,
  type AppSettings,
  type Book,
  type ChapterContent,
  type ChapterSummary,
  type CharactersUpdatedPayload,
  type CharacterWithImages,
  type ProgressUpdatedPayload,
} from '../../types/models';
import App from '../../App';
import { CharacterFloatWindow } from '../CharacterFloatWindow';
import { MiniReaderWindow } from '../MiniReaderWindow';

const mockApi = vi.hoisted(() => ({
  listBooks: vi.fn<() => Promise<Book[]>>(),
  getBook: vi.fn<(bookId: string) => Promise<Book>>(),
  openBook: vi.fn<(bookId: string) => Promise<Book>>(),
  getChapters: vi.fn<(bookId: string) => Promise<ChapterSummary[]>>(),
  getChapterContent: vi.fn<
    (bookId: string, chapterIndex: number) => Promise<ChapterContent>
  >(),
  updateProgress: vi.fn<
    (
      bookId: string,
      chapterIndex: number,
      progressRatio: number,
      sourceWindow: string,
    ) => Promise<Book>
  >(),
  listBookmarks: vi.fn(),
  listCharacters: vi.fn<(bookId: string) => Promise<CharacterWithImages[]>>(),
  getSettings: vi.fn<() => Promise<AppSettings>>(),
  saveSettings: vi.fn<(settings: AppSettings) => Promise<AppSettings>>(),
  getActiveBookId: vi.fn<() => Promise<string | null>>(),
  openMiniReader: vi.fn<(minimizeMain?: boolean | null) => Promise<void>>(),
  openCharacterFloat: vi.fn<() => Promise<void>>(),
  closeWindow: vi.fn<(label: string) => Promise<void>>(),
  focusMainWindow: vi.fn<() => Promise<void>>(),
  setWindowAlwaysOnTop: vi.fn<
    (label: string, alwaysOnTop: boolean) => Promise<void>
  >(),
  saveWindowBounds: vi.fn<() => Promise<void>>(),
}));

const mockToAssetUrl = vi.hoisted(() =>
  vi.fn((path: string | null | undefined) => (path ? `asset://${path}` : null)),
);

const listeners = vi.hoisted(() => ({
  activeBookChanged: new Set<(payload: ActiveBookPayload) => void>(),
  progressUpdated: new Set<(payload: ProgressUpdatedPayload) => void>(),
  charactersUpdated: new Set<(payload: CharactersUpdatedPayload) => void>(),
  settingsUpdated: new Set<(payload: AppSettings) => void>(),
}));

const mockOnAppEvent = vi.hoisted(() => ({
  activeBookChanged: vi.fn(
    async (handler: (payload: ActiveBookPayload) => void) => {
      listeners.activeBookChanged.add(handler);
      return () => {
        listeners.activeBookChanged.delete(handler);
      };
    },
  ),
  progressUpdated: vi.fn(
    async (handler: (payload: ProgressUpdatedPayload) => void) => {
      listeners.progressUpdated.add(handler);
      return () => {
        listeners.progressUpdated.delete(handler);
      };
    },
  ),
  charactersUpdated: vi.fn(
    async (handler: (payload: CharactersUpdatedPayload) => void) => {
      listeners.charactersUpdated.add(handler);
      return () => {
        listeners.charactersUpdated.delete(handler);
      };
    },
  ),
  settingsUpdated: vi.fn(async (handler: (payload: AppSettings) => void) => {
    listeners.settingsUpdated.add(handler);
    return () => {
      listeners.settingsUpdated.delete(handler);
    };
  }),
}));

vi.mock('../../lib/tauri', () => ({
  api: mockApi,
  toAssetUrl: mockToAssetUrl,
  onAppEvent: mockOnAppEvent,
  pickBookFiles: vi.fn(async () => []),
  pickBookFolder: vi.fn(async () => null),
  pickSingleBookFile: vi.fn(async () => null),
  pickImageFiles: vi.fn(async () => []),
}));

const bookA: Book = {
  id: 'book-a',
  title: '雪國紀行',
  author: '白川',
  format: 'txt',
  filePath: 'D:\\Novels\\snow.txt',
  folderGroup: '文學',
  coverPath: null,
  encoding: 'utf-8',
  totalChapters: 2,
  currentChapter: 0,
  progressRatio: 0,
  fileMissing: false,
  addedAt: 1700000100,
  lastReadAt: 1700005000,
};

const bookB: Book = {
  ...bookA,
  id: 'book-b',
  title: '蒼穹劍歌',
  author: '墨淵',
  filePath: 'D:\\Novels\\sword.txt',
  folderGroup: '奇幻',
};

const chaptersA: ChapterSummary[] = [
  { index: 0, title: '第一章 穿過長長的隧道' },
  { index: 1, title: '第二章 暮色雪原' },
];

const chaptersB: ChapterSummary[] = [
  { index: 0, title: '序章 劍鳴雲海' },
  { index: 1, title: '第一章 蒼穹試煉' },
];

const charactersA: CharacterWithImages[] = [
  {
    id: 'char-a1',
    bookId: 'book-a',
    name: '島村',
    alias: '旅人',
    groupName: '主角',
    notes: '來自東京的舞踊研究者',
    sortOrder: 0,
    createdAt: 1700000100,
    updatedAt: 1700000100,
    images: [],
  },
];

const charactersB: CharacterWithImages[] = [
  {
    id: 'char-b1',
    bookId: 'book-b',
    name: '沈青雲',
    alias: '青鋒',
    groupName: '劍宗',
    notes: '蒼穹劍派首席弟子',
    sortOrder: 0,
    createdAt: 1700000200,
    updatedAt: 1700000200,
    images: [],
  },
];

function emitActiveBookChanged(payload: ActiveBookPayload) {
  for (const fn of listeners.activeBookChanged) {
    fn(payload);
  }
}

function emitProgressUpdated(payload: ProgressUpdatedPayload) {
  for (const fn of listeners.progressUpdated) {
    fn(payload);
  }
}

beforeEach(() => {
  vi.clearAllMocks();
  listeners.activeBookChanged.clear();
  listeners.progressUpdated.clear();
  listeners.charactersUpdated.clear();
  listeners.settingsUpdated.clear();

  window.location.hash = '';

  mockApi.getSettings.mockResolvedValue({ ...DEFAULT_SETTINGS });
  mockApi.saveSettings.mockImplementation(async (next) => next);
  mockApi.listBooks.mockResolvedValue([bookA, bookB]);
  mockApi.getActiveBookId.mockResolvedValue(bookA.id);
  mockApi.getBook.mockImplementation(async (bookId) => {
    if (bookId === bookB.id) return bookB;
    return bookA;
  });
  mockApi.openBook.mockImplementation(async (bookId) => {
    if (bookId === bookB.id) return bookB;
    return bookA;
  });
  mockApi.getChapters.mockImplementation(async (bookId) => {
    if (bookId === bookB.id) return chaptersB;
    return chaptersA;
  });
  mockApi.getChapterContent.mockImplementation(async (bookId, chapterIndex) => {
    if (bookId === bookB.id) {
      return {
        index: chapterIndex,
        title: chaptersB[chapterIndex]?.title ?? '序章',
        format: 'txt',
        content: '雲海翻湧，古劍長鳴。\n少年推開宗門大殿。',
        totalChapters: chaptersB.length,
      };
    }
    return {
      index: chapterIndex,
      title: chaptersA[chapterIndex]?.title ?? '第一章',
      format: 'txt',
      content:
        chapterIndex === 1
          ? '暮色低垂，雪原一片靜謐。'
          : '穿過縣界長長的隧道，便是雪國。\n夜空下白茫茫一片。',
      totalChapters: chaptersA.length,
    };
  });
  mockApi.listBookmarks.mockResolvedValue([]);
  mockApi.listCharacters.mockImplementation(async (bookId) => {
    if (bookId === bookB.id) return charactersB;
    return charactersA;
  });
  mockApi.updateProgress.mockResolvedValue(bookA);
  mockApi.openMiniReader.mockResolvedValue();
  mockApi.openCharacterFloat.mockResolvedValue();
  mockApi.closeWindow.mockResolvedValue();
  mockApi.focusMainWindow.mockResolvedValue();
  mockApi.setWindowAlwaysOnTop.mockResolvedValue();
  mockApi.saveWindowBounds.mockResolvedValue();
});

afterEach(() => {
  window.location.hash = '';
});

describe('MiniReaderWindow', () => {
  it('loads active book & chapter content and renders paragraphs cleanly', async () => {
    render(<MiniReaderWindow />);

    expect(await screen.findByText('雪國紀行')).toBeInTheDocument();
    expect(
      await screen.findByText('穿過縣界長長的隧道，便是雪國。'),
    ).toBeInTheDocument();
    expect(screen.getByText('第 1 / 2 章')).toBeInTheDocument();
  });

  it('shows empty prompt and focuses main window when no active book is open', async () => {
    mockApi.getActiveBookId.mockResolvedValue(null);
    render(<MiniReaderWindow />);

    expect(
      await screen.findByText('請先在主視窗開啟一本小說'),
    ).toBeInTheDocument();

    fireEvent.click(
      within(screen.getByRole('main')).getByRole('button', {
        name: /返回主視窗/,
      }),
    );
    expect(mockApi.focusMainWindow).toHaveBeenCalledTimes(1);
  });

  it('switches displayed book when book:active-changed event fires', async () => {
    render(<MiniReaderWindow />);
    expect(await screen.findByText('雪國紀行')).toBeInTheDocument();

    await act(async () => {
      emitActiveBookChanged({ bookId: bookB.id });
    });

    expect(await screen.findByText('蒼穹劍歌')).toBeInTheDocument();
    expect(
      await screen.findByText('雲海翻湧，古劍長鳴。'),
    ).toBeInTheDocument();
  });

  it('syncs chapter when reader:progress-updated fires from another window', async () => {
    render(<MiniReaderWindow />);
    expect(
      await screen.findByText('穿過縣界長長的隧道，便是雪國。'),
    ).toBeInTheDocument();

    await act(async () => {
      emitProgressUpdated({
        bookId: bookA.id,
        chapterIndex: 1,
        progressRatio: 0.4,
        sourceWindow: 'main',
      });
    });

    expect(
      await screen.findByText('暮色低垂，雪原一片靜謐。'),
    ).toBeInTheDocument();
    expect(screen.getByText('第 2 / 2 章')).toBeInTheDocument();
  });

  it('toggles always-on-top, focuses main window, opens character float, and closes', async () => {
    render(<MiniReaderWindow />);
    expect(await screen.findByText('雪國紀行')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /置頂/ }));
    await waitFor(() => {
      expect(mockApi.setWindowAlwaysOnTop).toHaveBeenCalledWith(
        'mini-reader',
        false,
      );
    });

    fireEvent.click(screen.getByRole('button', { name: /返回主視窗/ }));
    expect(mockApi.focusMainWindow).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /人物對照/ }));
    expect(mockApi.openCharacterFloat).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /關閉/ }));
    expect(mockApi.closeWindow).toHaveBeenCalledWith('mini-reader');
  });
});

describe('CharacterFloatWindow', () => {
  it('loads active book and renders CharacterPanel with followed book title', async () => {
    render(<CharacterFloatWindow />);

    expect(await screen.findByText(/人物對照 · 雪國紀行/)).toBeInTheDocument();
    expect(await screen.findByText('島村')).toBeInTheDocument();
  });

  it('switches followed book when book:active-changed event fires', async () => {
    render(<CharacterFloatWindow />);
    expect(await screen.findByText('島村')).toBeInTheDocument();

    await act(async () => {
      emitActiveBookChanged({ bookId: bookB.id });
    });

    expect(await screen.findByText(/人物對照 · 蒼穹劍歌/)).toBeInTheDocument();
    expect(await screen.findByText('沈青雲')).toBeInTheDocument();
  });

  it('toggles always-on-top and controls window actions', async () => {
    render(<CharacterFloatWindow />);
    expect(await screen.findByText(/人物對照 · 雪國紀行/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /置頂/ }));
    await waitFor(() => {
      expect(mockApi.setWindowAlwaysOnTop).toHaveBeenCalledWith(
        'character-float',
        false,
      );
    });

    fireEvent.click(screen.getByRole('button', { name: /返回主視窗/ }));
    expect(mockApi.focusMainWindow).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /關閉/ }));
    expect(mockApi.closeWindow).toHaveBeenCalledWith('character-float');
  });
});

describe('App hash router', () => {
  it('routes #/mini-reader to MiniReaderWindow', async () => {
    window.location.hash = '#/mini-reader';
    render(<App />);

    expect(await screen.findByTestId('mini-reader-window')).toBeInTheDocument();
  });

  it('routes #/character-float to CharacterFloatWindow', async () => {
    window.location.hash = '#/character-float';
    render(<App />);

    expect(
      await screen.findByTestId('character-float-window'),
    ).toBeInTheDocument();
  });

  it('routes #/ (default) to MainWindow', async () => {
    window.location.hash = '#/';
    render(<App />);

    expect(await screen.findByTestId('main-window')).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { name: '全部書籍' }),
    ).toBeInTheDocument();
  });
});
