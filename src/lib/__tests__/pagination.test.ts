import { describe, expect, it } from 'vitest';
import type { Book, CharacterWithImages } from '../../types/models';
import {
  computePageMetrics,
  filterBooks,
  filterCharacters,
  getCharacterGroups,
  getFolderGroups,
  getPrimaryImage,
  hydrateEpubHtml,
  ratioToPage,
  sortBooks,
} from '../pagination';
import { getTheme, hexToRgba, THEME_LIST, THEMES } from '../themes';

const sampleBooks: Book[] = [
  {
    id: 'b1',
    title: '詭秘之主',
    author: '愛潛水的烏賊',
    format: 'epub',
    filePath: 'C:\\Novels\\奇幻\\詭秘之主.epub',
    folderGroup: '奇幻',
    coverPath: null,
    encoding: 'UTF-8',
    totalChapters: 120,
    currentChapter: 10,
    progressRatio: 0.4,
    fileMissing: false,
    addedAt: 1000,
    lastReadAt: 5000,
  },
  {
    id: 'b2',
    title: 'Dune',
    author: 'Frank Herbert',
    format: 'txt',
    filePath: 'C:\\Novels\\科幻\\Dune.txt',
    folderGroup: '科幻',
    coverPath: null,
    encoding: 'UTF-8',
    totalChapters: 50,
    currentChapter: 0,
    progressRatio: 0,
    fileMissing: false,
    addedAt: 3000,
    lastReadAt: null,
  },
  {
    id: 'b3',
    title: '宿命之環',
    author: '愛潛水的烏賊',
    format: 'epub',
    filePath: 'C:\\Novels\\奇幻\\宿命之環.epub',
    folderGroup: '奇幻',
    coverPath: null,
    encoding: 'UTF-8',
    totalChapters: 80,
    currentChapter: 5,
    progressRatio: 0.25,
    fileMissing: false,
    addedAt: 2000,
    lastReadAt: 4000,
  },
];

const sampleCharacters: CharacterWithImages[] = [
  {
    id: 'c1',
    bookId: 'b1',
    name: '克萊恩·莫雷蒂',
    alias: '愚者, 周明瑞',
    groupName: '塔羅會',
    notes: '占卜家途徑序列零',
    sortOrder: 0,
    createdAt: 100,
    updatedAt: 100,
    images: [
      {
        id: 'img1',
        characterId: 'c1',
        imagePath: 'C:\\chars\\klein_1.png',
        label: '常服',
        isPrimary: false,
        sortOrder: 0,
        createdAt: 100,
      },
      {
        id: 'img2',
        characterId: 'c1',
        imagePath: 'C:\\chars\\klein_2.png',
        label: '愚者禮服',
        isPrimary: true,
        sortOrder: 1,
        createdAt: 101,
      },
    ],
  },
  {
    id: 'c2',
    bookId: 'b1',
    name: '奧黛麗·霍爾',
    alias: '正義',
    groupName: '塔羅會',
    notes: '觀眾途徑貴族少女',
    sortOrder: 1,
    createdAt: 102,
    updatedAt: 102,
    images: [
      {
        id: 'img3',
        characterId: 'c2',
        imagePath: 'C:\\chars\\audrey.png',
        label: '立繪',
        isPrimary: false,
        sortOrder: 0,
        createdAt: 102,
      },
    ],
  },
  {
    id: 'c3',
    bookId: 'b1',
    name: '阿蒙',
    alias: '時天使',
    groupName: '敵對陣營',
    notes: '單片眼鏡',
    sortOrder: 2,
    createdAt: 103,
    updatedAt: 103,
    images: [],
  },
];

describe('book filtering, sorting, and folder groups', () => {
  it('filters books by view (all / recent / folder) and case-insensitive title or author query', () => {
    expect(filterBooks(sampleBooks, { view: 'all' })).toHaveLength(3);

    const recent = filterBooks(sampleBooks, { view: 'recent' });
    expect(recent.map((b) => b.id)).toEqual(['b1', 'b3']);

    const fantasy = filterBooks(sampleBooks, { view: 'folder', folderGroup: '奇幻' });
    expect(fantasy.map((b) => b.id)).toEqual(['b1', 'b3']);

    const byTitle = filterBooks(sampleBooks, { view: 'all', query: '  dune ' });
    expect(byTitle.map((b) => b.id)).toEqual(['b2']);

    const byAuthor = filterBooks(sampleBooks, { view: 'all', query: 'HERBERT' });
    expect(byAuthor.map((b) => b.id)).toEqual(['b2']);

    const combined = filterBooks(sampleBooks, {
      view: 'folder',
      folderGroup: '奇幻',
      query: '詭秘',
    });
    expect(combined.map((b) => b.id)).toEqual(['b1']);
  });

  it('sorts books by lastRead, title, and addedAt without mutating input', () => {
    const byLastRead = sortBooks(sampleBooks, 'lastRead');
    expect(byLastRead.map((b) => b.id)).toEqual(['b1', 'b3', 'b2']);

    const byAddedAt = sortBooks(sampleBooks, 'addedAt');
    expect(byAddedAt.map((b) => b.id)).toEqual(['b2', 'b3', 'b1']);

    const byTitle = sortBooks(sampleBooks, 'title');
    expect(byTitle).toHaveLength(3);
    const expectedTitleIds = [...sampleBooks]
      .sort((a, b) => a.title.localeCompare(b.title, 'zh-Hant'))
      .map((b) => b.id);
    expect(byTitle.map((b) => b.id)).toEqual(expectedTitleIds);
    // Original array untouched
    expect(sampleBooks.map((b) => b.id)).toEqual(['b1', 'b2', 'b3']);
  });

  it('computes folder groups with accurate counts', () => {
    const groups = getFolderGroups(sampleBooks);
    expect(groups).toEqual([
      { name: '奇幻', count: 2 },
      { name: '科幻', count: 1 },
    ]);
  });
});

describe('character filtering, groups, and primary image', () => {
  it('filters characters by group and name/alias/notes query', () => {
    expect(filterCharacters(sampleCharacters, {})).toHaveLength(3);

    const tarot = filterCharacters(sampleCharacters, { group: '塔羅會' });
    expect(tarot.map((c) => c.id)).toEqual(['c1', 'c2']);

    const byAlias = filterCharacters(sampleCharacters, { query: '周明瑞' });
    expect(byAlias.map((c) => c.id)).toEqual(['c1']);

    const byNotes = filterCharacters(sampleCharacters, { query: '單片眼鏡' });
    expect(byNotes.map((c) => c.id)).toEqual(['c3']);

    const byGroupAndQuery = filterCharacters(sampleCharacters, {
      group: '塔羅會',
      query: '正義',
    });
    expect(byGroupAndQuery.map((c) => c.id)).toEqual(['c2']);
  });

  it('extracts unique non-empty character groups', () => {
    expect(getCharacterGroups(sampleCharacters)).toEqual(['塔羅會', '敵對陣營']);
  });

  it('returns primary image, falling back to first image or null', () => {
    expect(getPrimaryImage(sampleCharacters[0])?.id).toBe('img2');
    expect(getPrimaryImage(sampleCharacters[1])?.id).toBe('img3');
    expect(getPrimaryImage(sampleCharacters[2])).toBeNull();
  });
});

describe('pagination metrics and ratio conversion', () => {
  it('handles zero or negative clientWidth safely without NaN', () => {
    expect(computePageMetrics(1200, 0, 0)).toEqual({
      totalPages: 1,
      currentPage: 0,
      progressRatio: 0,
    });
    expect(computePageMetrics(1200, -100, 50)).toEqual({
      totalPages: 1,
      currentPage: 0,
      progressRatio: 0,
    });
  });

  it('handles single-page content cleanly without NaN', () => {
    expect(computePageMetrics(800, 800, 0)).toEqual({
      totalPages: 1,
      currentPage: 0,
      progressRatio: 0,
    });
    expect(computePageMetrics(600, 800, 0)).toEqual({
      totalPages: 1,
      currentPage: 0,
      progressRatio: 0,
    });
  });

  it('computes multi-page metrics and clamps boundaries to [0, 1]', () => {
    expect(computePageMetrics(2400, 800, 0)).toEqual({
      totalPages: 3,
      currentPage: 0,
      progressRatio: 0,
    });
    expect(computePageMetrics(2400, 800, 800)).toEqual({
      totalPages: 3,
      currentPage: 1,
      progressRatio: 0.5,
    });
    expect(computePageMetrics(2400, 800, 1600)).toEqual({
      totalPages: 3,
      currentPage: 2,
      progressRatio: 1,
    });
    // Out-of-bounds scrollLeft clamped
    expect(computePageMetrics(2400, 800, 9999)).toEqual({
      totalPages: 3,
      currentPage: 2,
      progressRatio: 1,
    });
  });

  it('converts progressRatio to valid page index without NaN', () => {
    expect(ratioToPage(0, 1)).toBe(0);
    expect(ratioToPage(1, 1)).toBe(0);
    expect(ratioToPage(0, 5)).toBe(0);
    expect(ratioToPage(0.5, 5)).toBe(2);
    expect(ratioToPage(1, 5)).toBe(4);
    expect(ratioToPage(-0.5, 5)).toBe(0);
    expect(ratioToPage(1.8, 5)).toBe(4);
    expect(ratioToPage(Number.NaN, 5)).toBe(0);
    expect(ratioToPage(0.5, 0)).toBe(0);
  });
});

describe('hydrateEpubHtml', () => {
  it('rewrites data-local-src into src while preserving data-local-src', () => {
    const input =
      '<p>Hello</p><img src="" data-local-src="C:\\cache\\pic.png" alt="cover" /><img data-local-src="C:\\cache\\scene&amp;1.jpg">';
    const output = hydrateEpubHtml(
      input,
      (localPath) => `asset://localhost/${encodeURIComponent(localPath)}`,
    );

    expect(output).toContain(
      'src="asset://localhost/C%3A%5Ccache%5Cpic.png"',
    );
    expect(output).toContain('data-local-src="C:\\cache\\pic.png"');
    expect(output).toContain(
      'src="asset://localhost/C%3A%5Ccache%5Cscene%261.jpg"',
    );
    expect(output).toContain('data-local-src="C:\\cache\\scene&amp;1.jpg"');
  });

  it('rejects remote URLs in data-local-src and prevents $ replacement breakout', () => {
    const remotePayload =
      '<img src="" alt="x onerror=alert(1) y" data-local-src="https://evil/$\'.png">';
    const remoteOut = hydrateEpubHtml(remotePayload, (p) => p);
    expect(remoteOut).not.toContain('https://evil');
    expect(remoteOut).not.toContain('data-local-src');
    expect(remoteOut).toContain('src=""');
    expect(remoteOut).toContain('alt="x onerror=alert(1) y"');
    expect(remoteOut).not.toMatch(/"\s+onerror=/i);

    const localDollarPayload =
      '<img src="" alt="x onerror=alert(1) y" data-local-src="C:\\cache\\$\'pic.png">';
    const localOut = hydrateEpubHtml(
      localDollarPayload,
      (p) => `asset://localhost/${p}`,
    );
    expect(localOut).toContain('src="asset://localhost/C:\\cache\\$\'pic.png"');
    expect(localOut).toContain('alt="x onerror=alert(1) y"');
    // Ensure $' was NOT expanded to duplicate the trailing alt attribute outside quotes
    expect(localOut.match(/onerror=alert\(1\)/g)).toHaveLength(1);
    expect(localOut).not.toMatch(/"\s+onerror=/i);
  });
});

describe('themes and hexToRgba', () => {
  it('provides all 6 theme definitions and falls back unknown IDs to cream', () => {
    expect(THEME_LIST).toHaveLength(6);
    expect(Object.keys(THEMES)).toEqual([
      'light',
      'cream',
      'warm',
      'parchment',
      'slate',
      'dark',
    ]);
    expect(getTheme('slate').id).toBe('slate');
    expect(getTheme('slate').isDark).toBe(true);
    expect(getTheme('nonexistent').id).toBe('cream');
    expect(getTheme('').id).toBe('cream');
  });

  it('clamps opacity to [0.3, 1.0] in hexToRgba', () => {
    expect(hexToRgba('248, 245, 240', 0.92)).toBe('rgba(248, 245, 240, 0.92)');
    expect(hexToRgba('18, 18, 18', 0.1)).toBe('rgba(18, 18, 18, 0.3)');
    expect(hexToRgba('18, 18, 18', -2)).toBe('rgba(18, 18, 18, 0.3)');
    expect(hexToRgba('255, 255, 255', 1.5)).toBe('rgba(255, 255, 255, 1)');
    expect(hexToRgba('255, 255, 255', Number.NaN)).toBe('rgba(255, 255, 255, 1)');
  });
});
