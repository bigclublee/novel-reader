import type {
  Book,
  BookSortBy,
  CharacterImage,
  CharacterWithImages,
} from '../types/models';

export interface BookFilterOptions {
  view: 'all' | 'recent' | 'folder';
  folderGroup?: string;
  query?: string;
}

export interface FolderGroupSummary {
  name: string;
  count: number;
}

export interface CharacterFilterOptions {
  group?: string;
  query?: string;
}

export interface PageMetrics {
  totalPages: number;
  currentPage: number;
  progressRatio: number;
}

export function filterBooks(books: Book[], options: BookFilterOptions): Book[] {
  const normalizedQuery = options.query?.trim().toLowerCase() ?? '';

  return books.filter((book) => {
    if (options.view === 'recent' && book.lastReadAt === null) {
      return false;
    }
    if (options.view === 'folder' && options.folderGroup !== undefined) {
      const bookGroup = book.folderGroup.trim() || '未分類';
      if (bookGroup !== options.folderGroup) {
        return false;
      }
    }
    if (normalizedQuery.length > 0) {
      const titleMatch = book.title.toLowerCase().includes(normalizedQuery);
      const authorMatch = book.author.toLowerCase().includes(normalizedQuery);
      if (!titleMatch && !authorMatch) {
        return false;
      }
    }
    return true;
  });
}

export function sortBooks(books: Book[], sortBy: BookSortBy): Book[] {
  const copy = [...books];
  copy.sort((a, b) => {
    switch (sortBy) {
      case 'lastRead': {
        const aRead = a.lastReadAt ?? -1;
        const bRead = b.lastReadAt ?? -1;
        if (bRead !== aRead) {
          return bRead - aRead;
        }
        return b.addedAt - a.addedAt;
      }
      case 'title':
        return a.title.localeCompare(b.title, 'zh-Hant');
      case 'addedAt':
        return b.addedAt - a.addedAt;
    }
  });
  return copy;
}

export function getFolderGroups(books: Book[]): FolderGroupSummary[] {
  const counts = new Map<string, number>();
  for (const book of books) {
    const group = book.folderGroup.trim() || '未分類';
    counts.set(group, (counts.get(group) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant'));
}

export function filterCharacters(
  characters: CharacterWithImages[],
  options: CharacterFilterOptions,
): CharacterWithImages[] {
  const normalizedGroup = options.group?.trim() ?? '';
  const normalizedQuery = options.query?.trim().toLowerCase() ?? '';

  return characters.filter((character) => {
    if (normalizedGroup.length > 0 && character.groupName.trim() !== normalizedGroup) {
      return false;
    }
    if (normalizedQuery.length > 0) {
      const nameMatch = character.name.toLowerCase().includes(normalizedQuery);
      const aliasMatch = character.alias.toLowerCase().includes(normalizedQuery);
      const notesMatch = character.notes.toLowerCase().includes(normalizedQuery);
      if (!nameMatch && !aliasMatch && !notesMatch) {
        return false;
      }
    }
    return true;
  });
}

export function getCharacterGroups(characters: CharacterWithImages[]): string[] {
  const seen = new Set<string>();
  const groups: string[] = [];
  for (const character of characters) {
    const group = character.groupName.trim();
    if (group.length > 0 && !seen.has(group)) {
      seen.add(group);
      groups.push(group);
    }
  }
  return groups;
}

export function getPrimaryImage(character: CharacterWithImages): CharacterImage | null {
  if (!character.images || character.images.length === 0) {
    return null;
  }
  return character.images.find((img) => img.isPrimary) ?? character.images[0] ?? null;
}

export function computePageMetrics(
  scrollWidth: number,
  clientWidth: number,
  scrollLeft: number,
): PageMetrics {
  if (
    !Number.isFinite(clientWidth) ||
    clientWidth <= 0 ||
    !Number.isFinite(scrollWidth) ||
    scrollWidth <= clientWidth
  ) {
    return {
      totalPages: 1,
      currentPage: 0,
      progressRatio: 0,
    };
  }

  const totalPages = Math.max(1, Math.ceil(scrollWidth / clientWidth));
  const safeScrollLeft = Number.isFinite(scrollLeft) ? Math.max(0, scrollLeft) : 0;
  const maxPage = totalPages - 1;
  const rawPage = Math.round(safeScrollLeft / clientWidth);
  const currentPage = Math.min(maxPage, Math.max(0, rawPage));
  const progressRatio =
    maxPage > 0 ? Math.min(1, Math.max(0, currentPage / maxPage)) : 0;

  return {
    totalPages,
    currentPage,
    progressRatio,
  };
}

export function ratioToPage(progressRatio: number, totalPages: number): number {
  if (!Number.isFinite(totalPages) || totalPages <= 1) {
    return 0;
  }
  if (!Number.isFinite(progressRatio)) {
    return 0;
  }
  const clamped = Math.min(1, Math.max(0, progressRatio));
  const maxPage = Math.floor(totalPages) - 1;
  return Math.min(maxPage, Math.max(0, Math.round(clamped * maxPage)));
}

function decodeHtmlAttr(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

const UNSAFE_LOCAL_SRC_RE = /^(?:https?:\/\/|javascript:|data:|blob:|\/\/)/i;

export function hydrateEpubHtml(
  html: string,
  urlResolver: (localPath: string) => string,
): string {
  return html.replace(/<img\b[^>]*>/gi, (imgTag) => {
    const localSrcMatch = imgTag.match(
      /\bdata-local-src\s*=\s*(?:"([^"]*)"|'([^']*)')/i,
    );
    if (!localSrcMatch) {
      return imgTag;
    }

    const rawLocalPath = localSrcMatch[1] ?? localSrcMatch[2] ?? '';
    if (!rawLocalPath) {
      return imgTag;
    }

    const decodedPath = decodeHtmlAttr(rawLocalPath).trim();
    if (!decodedPath || UNSAFE_LOCAL_SRC_RE.test(decodedPath)) {
      return imgTag.replace(
        /\s*\bdata-local-src\s*=\s*(?:"[^"]*"|'[^']*')/gi,
        '',
      );
    }

    const resolvedUrl = escapeHtmlAttr(urlResolver(decodedPath));

    if (/\ssrc\s*=\s*(?:"[^"]*"|'[^']*')/i.test(imgTag)) {
      return imgTag.replace(
        /(\s)src\s*=\s*(?:"[^"]*"|'[^']*')/i,
        (_m, ws: string) => `${ws}src="${resolvedUrl}"`,
      );
    }

    return imgTag.replace(/^<img\b/i, () => `<img src="${resolvedUrl}"`);
  });
}
