import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { open } from '@tauri-apps/plugin-dialog';
import type {
  ActiveBookPayload,
  AppSettings,
  Book,
  Bookmark,
  ChapterContent,
  ChapterSummary,
  Character,
  CharacterImage,
  CharactersUpdatedPayload,
  CharacterWithImages,
  ProgressUpdatedPayload,
  WindowBounds,
} from '../types/models';

export const EVENT_ACTIVE_BOOK_CHANGED = 'book:active-changed';
export const EVENT_PROGRESS_UPDATED = 'reader:progress-updated';
export const EVENT_CHARACTERS_UPDATED = 'characters:updated';
export const EVENT_SETTINGS_UPDATED = 'settings:updated';

export interface UpdateBookMetadataArgs {
  bookId: string;
  title?: string | null;
  author?: string | null;
  folderGroup?: string | null;
  coverImagePath?: string | null;
}

export interface AddBookmarkArgs {
  bookId: string;
  chapterIndex: number;
  chapterTitle: string;
  progressRatio: number;
  note: string;
}

export interface CreateCharacterArgs {
  bookId: string;
  name: string;
  alias: string;
  groupName: string;
  notes: string;
}

export interface UpdateCharacterArgs {
  characterId: string;
  bookId: string;
  name: string;
  alias: string;
  groupName: string;
  notes: string;
}

export interface AddCharacterImageFromPathArgs {
  characterId: string;
  bookId: string;
  sourcePath: string;
  label: string;
  isPrimary: boolean;
}

export interface AddCharacterImageFromBytesArgs {
  characterId: string;
  bookId: string;
  bytes: number[];
  extHint: string;
  label: string;
  isPrimary: boolean;
}

export const api = {
  // ---- books (15 commands) ----
  importFiles: (paths: string[]): Promise<Book[]> =>
    invoke<Book[]>('import_files', { paths }),

  importFolder: (folderPath: string, recursive = true): Promise<Book[]> =>
    invoke<Book[]>('import_folder', { folderPath, recursive }),

  listBooks: (): Promise<Book[]> => invoke<Book[]>('list_books'),

  getBook: (bookId: string): Promise<Book> =>
    invoke<Book>('get_book', { bookId }),

  openBook: (bookId: string): Promise<Book> =>
    invoke<Book>('open_book', { bookId }),

  getChapters: (bookId: string): Promise<ChapterSummary[]> =>
    invoke<ChapterSummary[]>('get_chapters', { bookId }),

  getChapterContent: (
    bookId: string,
    chapterIndex: number,
  ): Promise<ChapterContent> =>
    invoke<ChapterContent>('get_chapter_content', { bookId, chapterIndex }),

  updateProgress: (
    bookId: string,
    chapterIndex: number,
    progressRatio: number,
    sourceWindow: string,
  ): Promise<Book> =>
    invoke<Book>('update_progress', {
      bookId,
      chapterIndex,
      progressRatio,
      sourceWindow,
    }),

  updateBookEncoding: (bookId: string, encoding: string): Promise<Book> =>
    invoke<Book>('update_book_encoding', { bookId, encoding }),

  updateBookMetadata: (args: UpdateBookMetadataArgs): Promise<Book> =>
    invoke<Book>('update_book_metadata', {
      bookId: args.bookId,
      title: args.title ?? null,
      author: args.author ?? null,
      folderGroup: args.folderGroup ?? null,
      coverImagePath: args.coverImagePath ?? null,
    }),

  relocateBook: (bookId: string, newFilePath: string): Promise<Book> =>
    invoke<Book>('relocate_book', { bookId, newFilePath }),

  deleteBook: (bookId: string): Promise<void> =>
    invoke<void>('delete_book', { bookId }),

  listBookmarks: (bookId: string): Promise<Bookmark[]> =>
    invoke<Bookmark[]>('list_bookmarks', { bookId }),

  addBookmark: (args: AddBookmarkArgs): Promise<Bookmark> =>
    invoke<Bookmark>('add_bookmark', {
      bookId: args.bookId,
      chapterIndex: args.chapterIndex,
      chapterTitle: args.chapterTitle,
      progressRatio: args.progressRatio,
      note: args.note,
    }),

  deleteBookmark: (bookmarkId: string): Promise<void> =>
    invoke<void>('delete_bookmark', { bookmarkId }),

  // ---- characters (8 commands) ----
  listCharacters: (bookId: string): Promise<CharacterWithImages[]> =>
    invoke<CharacterWithImages[]>('list_characters', { bookId }),

  createCharacter: (args: CreateCharacterArgs): Promise<Character> =>
    invoke<Character>('create_character', {
      bookId: args.bookId,
      name: args.name,
      alias: args.alias,
      groupName: args.groupName,
      notes: args.notes,
    }),

  updateCharacter: (args: UpdateCharacterArgs): Promise<Character> =>
    invoke<Character>('update_character', {
      characterId: args.characterId,
      bookId: args.bookId,
      name: args.name,
      alias: args.alias,
      groupName: args.groupName,
      notes: args.notes,
    }),

  deleteCharacter: (characterId: string, bookId: string): Promise<void> =>
    invoke<void>('delete_character', { characterId, bookId }),

  addCharacterImageFromPath: (
    args: AddCharacterImageFromPathArgs,
  ): Promise<CharacterImage> =>
    invoke<CharacterImage>('add_character_image_from_path', {
      characterId: args.characterId,
      bookId: args.bookId,
      sourcePath: args.sourcePath,
      label: args.label,
      isPrimary: args.isPrimary,
    }),

  addCharacterImageFromBytes: (
    args: AddCharacterImageFromBytesArgs,
  ): Promise<CharacterImage> =>
    invoke<CharacterImage>('add_character_image_from_bytes', {
      characterId: args.characterId,
      bookId: args.bookId,
      bytes: args.bytes,
      extHint: args.extHint,
      label: args.label,
      isPrimary: args.isPrimary,
    }),

  setPrimaryCharacterImage: (
    characterId: string,
    bookId: string,
    imageId: string,
  ): Promise<void> =>
    invoke<void>('set_primary_character_image', {
      characterId,
      bookId,
      imageId,
    }),

  deleteCharacterImage: (imageId: string, bookId: string): Promise<void> =>
    invoke<void>('delete_character_image', { imageId, bookId }),

  // ---- app & windows (9 commands) ----
  getSettings: (): Promise<AppSettings> => invoke<AppSettings>('get_settings'),

  saveSettings: (settings: AppSettings): Promise<AppSettings> =>
    invoke<AppSettings>('save_settings', { settings }),

  getActiveBookId: (): Promise<string | null> =>
    invoke<string | null>('get_active_book_id'),

  openMiniReader: (minimizeMain?: boolean | null): Promise<void> =>
    invoke<void>('open_mini_reader', { minimizeMain: minimizeMain ?? null }),

  openCharacterFloat: (): Promise<void> => invoke<void>('open_character_float'),

  closeWindow: (label: string): Promise<void> =>
    invoke<void>('close_window', { label }),

  focusMainWindow: (): Promise<void> => invoke<void>('focus_main_window'),

  setWindowAlwaysOnTop: (label: string, alwaysOnTop: boolean): Promise<void> =>
    invoke<void>('set_window_always_on_top', { label, alwaysOnTop }),

  saveWindowBounds: (label: string, bounds: WindowBounds): Promise<void> =>
    invoke<void>('save_window_bounds', { label, bounds }),
};

// ---- File & Folder Dialog Helpers ----

export async function pickBookFiles(): Promise<string[]> {
  const selected = await open({
    multiple: true,
    directory: false,
    title: '選擇小說檔案',
    filters: [{ name: '小說檔案', extensions: ['txt', 'epub'] }],
  });
  if (!selected) {
    return [];
  }
  return Array.isArray(selected) ? selected : [selected];
}

export async function pickSingleBookFile(): Promise<string | null> {
  const selected = await open({
    multiple: false,
    directory: false,
    title: '重新指定小說檔案',
    filters: [{ name: '小說檔案', extensions: ['txt', 'epub'] }],
  });
  if (!selected) {
    return null;
  }
  return Array.isArray(selected) ? (selected[0] ?? null) : selected;
}

export async function pickBookFolder(): Promise<string | null> {
  const selected = await open({
    multiple: false,
    directory: true,
    title: '選擇小說資料夾',
  });
  if (!selected) {
    return null;
  }
  return Array.isArray(selected) ? (selected[0] ?? null) : selected;
}

export async function pickImageFiles(): Promise<string[]> {
  const selected = await open({
    multiple: true,
    directory: false,
    title: '選擇圖片',
    filters: [
      {
        name: '圖片檔案',
        extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'],
      },
    ],
  });
  if (!selected) {
    return [];
  }
  return Array.isArray(selected) ? selected : [selected];
}

// ---- Asset URL Helper ----

export function toAssetUrl(filePath: string | null | undefined): string | null {
  if (!filePath || !filePath.trim()) {
    return null;
  }
  if (/^(https?:|asset:|data:|blob:)/i.test(filePath)) {
    return filePath;
  }
  try {
    return convertFileSrc(filePath);
  } catch {
    return filePath;
  }
}

// ---- Cross-Window Event Listeners ----

export const onAppEvent = {
  activeBookChanged: (
    handler: (payload: ActiveBookPayload) => void,
  ): Promise<UnlistenFn> =>
    listen<ActiveBookPayload>(EVENT_ACTIVE_BOOK_CHANGED, (event) =>
      handler(event.payload),
    ),

  progressUpdated: (
    handler: (payload: ProgressUpdatedPayload) => void,
  ): Promise<UnlistenFn> =>
    listen<ProgressUpdatedPayload>(EVENT_PROGRESS_UPDATED, (event) =>
      handler(event.payload),
    ),

  charactersUpdated: (
    handler: (payload: CharactersUpdatedPayload) => void,
  ): Promise<UnlistenFn> =>
    listen<CharactersUpdatedPayload>(EVENT_CHARACTERS_UPDATED, (event) =>
      handler(event.payload),
    ),

  settingsUpdated: (
    handler: (payload: AppSettings) => void,
  ): Promise<UnlistenFn> =>
    listen<AppSettings>(EVENT_SETTINGS_UPDATED, (event) =>
      handler(event.payload),
    ),
};
