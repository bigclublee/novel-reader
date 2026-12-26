export type BookFormat = 'txt' | 'epub';

export type ReadingMode = 'scroll' | 'single' | 'dual';

export type ThemeId = 'light' | 'cream' | 'warm' | 'parchment' | 'slate' | 'dark';

export type WindowLabel = 'main' | 'mini-reader' | 'character-float';

export type BookSortBy = 'lastRead' | 'title' | 'addedAt';

export interface Book {
  id: string;
  title: string;
  author: string;
  format: BookFormat;
  filePath: string;
  folderGroup: string;
  coverPath: string | null;
  encoding: string;
  totalChapters: number;
  currentChapter: number;
  progressRatio: number;
  fileMissing: boolean;
  addedAt: number;
  lastReadAt: number | null;
}

export interface Bookmark {
  id: string;
  bookId: string;
  chapterIndex: number;
  chapterTitle: string;
  progressRatio: number;
  note: string;
  createdAt: number;
}

export interface Character {
  id: string;
  bookId: string;
  name: string;
  alias: string;
  groupName: string;
  notes: string;
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
}

export interface CharacterImage {
  id: string;
  characterId: string;
  imagePath: string;
  label: string;
  isPrimary: boolean;
  sortOrder: number;
  createdAt: number;
}

export interface CharacterWithImages extends Character {
  images: CharacterImage[];
}

export interface ChapterSummary {
  index: number;
  title: string;
}

export interface ChapterContent {
  index: number;
  title: string;
  format: BookFormat;
  content: string;
  totalChapters: number;
}

export interface WindowBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface AppSettings {
  theme: ThemeId;
  readingMode: ReadingMode;
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  paragraphSpacing: number;
  pagePadding: number;
  maxWidth: number;
  miniOpacity: number;
  miniAlwaysOnTop: boolean;
  miniFontSize: number;
  miniBounds: WindowBounds | null;
  charFloatOpacity: number;
  charFloatAlwaysOnTop: boolean;
  charFloatBounds: WindowBounds | null;
}

export interface ActiveBookPayload {
  bookId: string | null;
}

export interface ProgressUpdatedPayload {
  bookId: string;
  chapterIndex: number;
  progressRatio: number;
  sourceWindow: string;
}

export interface CharactersUpdatedPayload {
  bookId: string;
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'cream',
  readingMode: 'scroll',
  fontFamily: 'Microsoft JhengHei, PingFang TC, Noto Sans TC, sans-serif',
  fontSize: 18,
  lineHeight: 1.8,
  paragraphSpacing: 14,
  pagePadding: 40,
  maxWidth: 760,
  miniOpacity: 0.92,
  miniAlwaysOnTop: true,
  miniFontSize: 15,
  miniBounds: null,
  charFloatOpacity: 0.95,
  charFloatAlwaysOnTop: true,
  charFloatBounds: null,
};
