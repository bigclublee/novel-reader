import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  Character,
  CharacterImage,
  CharactersUpdatedPayload,
  CharacterWithImages,
} from '../../../types/models';
import { CharacterPanel } from '../CharacterPanel';

const mockApi = vi.hoisted(() => ({
  listCharacters: vi.fn<(bookId: string) => Promise<CharacterWithImages[]>>(),
  createCharacter: vi.fn<
    (args: {
      bookId: string;
      name: string;
      alias: string;
      groupName: string;
      notes: string;
    }) => Promise<Character>
  >(),
  updateCharacter: vi.fn<
    (args: {
      characterId: string;
      bookId: string;
      name: string;
      alias: string;
      groupName: string;
      notes: string;
    }) => Promise<Character>
  >(),
  deleteCharacter: vi.fn<(characterId: string, bookId: string) => Promise<void>>(),
  addCharacterImageFromPath: vi.fn<
    (args: {
      characterId: string;
      bookId: string;
      sourcePath: string;
      label: string;
      isPrimary: boolean;
    }) => Promise<CharacterImage>
  >(),
  addCharacterImageFromBytes: vi.fn<
    (args: {
      characterId: string;
      bookId: string;
      bytes: number[];
      extHint: string;
      label: string;
      isPrimary: boolean;
    }) => Promise<CharacterImage>
  >(),
  setPrimaryCharacterImage: vi.fn<
    (characterId: string, bookId: string, imageId: string) => Promise<void>
  >(),
  deleteCharacterImage: vi.fn<(imageId: string, bookId: string) => Promise<void>>(),
  openCharacterFloat: vi.fn<() => Promise<void>>(),
}));

const mockPickImageFiles = vi.hoisted(() => vi.fn<() => Promise<string[]>>());
const mockToAssetUrl = vi.hoisted(() =>
  vi.fn((path: string | null | undefined) => (path ? `asset://${path}` : null)),
);

let charactersUpdatedListener: ((payload: CharactersUpdatedPayload) => void) | null = null;
const mockUnlisten = vi.hoisted(() => vi.fn());
const mockOnCharactersUpdated = vi.hoisted(() =>
  vi.fn(async (handler: (payload: CharactersUpdatedPayload) => void) => {
    charactersUpdatedListener = handler;
    return mockUnlisten;
  }),
);

vi.mock('../../../lib/tauri', () => ({
  api: mockApi,
  pickImageFiles: mockPickImageFiles,
  toAssetUrl: mockToAssetUrl,
  onAppEvent: {
    charactersUpdated: mockOnCharactersUpdated,
  },
}));

const sampleCharacters: CharacterWithImages[] = [
  {
    id: 'char-1',
    bookId: 'book-1',
    name: '林清風',
    alias: '青衣劍客',
    groupName: '主要角色',
    notes: '出身江南劍派。\n隨身配戴一把古銅長劍。',
    sortOrder: 0,
    createdAt: 1700000100,
    updatedAt: 1700000100,
    images: [
      {
        id: 'img-1',
        characterId: 'char-1',
        imagePath: 'D:/AppData/chars/lin-casual.png',
        label: '常服',
        isPrimary: true,
        sortOrder: 0,
        createdAt: 1700000101,
      },
      {
        id: 'img-2',
        characterId: 'char-1',
        imagePath: 'D:/AppData/chars/lin-battle.jpg',
        label: '戰鬥',
        isPrimary: false,
        sortOrder: 1,
        createdAt: 1700000102,
      },
    ],
  },
  {
    id: 'char-2',
    bookId: 'book-1',
    name: '墨淵',
    alias: '幽冥閣主',
    groupName: '反派',
    notes: '神秘組織首領，擅長陣法。',
    sortOrder: 1,
    createdAt: 1700000200,
    updatedAt: 1700000200,
    images: [],
  },
];

describe('CharacterPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    charactersUpdatedListener = null;
    mockApi.listCharacters.mockResolvedValue(sampleCharacters);
    mockApi.createCharacter.mockImplementation(async (args) => ({
      id: 'char-new-1',
      bookId: args.bookId,
      name: args.name,
      alias: args.alias,
      groupName: args.groupName,
      notes: args.notes,
      sortOrder: 2,
      createdAt: 1700000300,
      updatedAt: 1700000300,
    }));
    mockApi.updateCharacter.mockImplementation(async (args) => ({
      id: args.characterId,
      bookId: args.bookId,
      name: args.name,
      alias: args.alias,
      groupName: args.groupName,
      notes: args.notes,
      sortOrder: 0,
      createdAt: 1700000100,
      updatedAt: 1700000400,
    }));
    mockApi.deleteCharacter.mockResolvedValue();
    mockApi.addCharacterImageFromPath.mockResolvedValue({
      id: 'img-path-1',
      characterId: 'char-new-1',
      imagePath: 'D:/AppData/chars/picked.png',
      label: '',
      isPrimary: true,
      sortOrder: 0,
      createdAt: 1700000500,
    });
    mockApi.addCharacterImageFromBytes.mockResolvedValue({
      id: 'img-bytes-1',
      characterId: 'char-new-1',
      imagePath: 'D:/AppData/chars/pasted.png',
      label: '貼上立繪',
      isPrimary: true,
      sortOrder: 0,
      createdAt: 1700000501,
    });
    mockApi.setPrimaryCharacterImage.mockResolvedValue();
    mockApi.deleteCharacterImage.mockResolvedValue();
    mockApi.openCharacterFloat.mockResolvedValue();
    mockPickImageFiles.mockResolvedValue([]);
  });

  it('shows an empty hint when bookId is null', () => {
    render(<CharacterPanel bookId={null} layout="float" />);
    expect(screen.getByText('尚未開啟書籍，請先在主視窗開啟小說')).toBeInTheDocument();
    expect(mockApi.listCharacters).not.toHaveBeenCalled();
  });

  it('loads and renders characters for bookId, and filters by group pill and search input', async () => {
    render(<CharacterPanel bookId="book-1" layout="sidebar" />);

    await waitFor(() => {
      expect(screen.getByText('林清風')).toBeInTheDocument();
      expect(screen.getByText('墨淵')).toBeInTheDocument();
    });

    expect(mockApi.listCharacters).toHaveBeenCalledWith('book-1');
    expect(screen.getByText('2 張')).toBeInTheDocument();

    // Filter by group pill "反派"
    fireEvent.click(screen.getByRole('button', { name: '反派' }));
    expect(screen.queryByText('林清風')).not.toBeInTheDocument();
    expect(screen.getByText('墨淵')).toBeInTheDocument();

    // Reset to "全部"
    fireEvent.click(screen.getByRole('button', { name: '全部' }));
    expect(screen.getByText('林清風')).toBeInTheDocument();
    expect(screen.getByText('墨淵')).toBeInTheDocument();

    // Filter by search input (alias match)
    const searchInput = screen.getByPlaceholderText(/搜尋角色/);
    fireEvent.change(searchInput, { target: { value: '劍客' } });
    expect(screen.getByText('林清風')).toBeInTheDocument();
    expect(screen.queryByText('墨淵')).not.toBeInTheDocument();
  });

  it('opens CharacterGallery on click, switches between multiple images, and sets primary image', async () => {
    render(<CharacterPanel bookId="book-1" layout="sidebar" />);

    await waitFor(() => {
      expect(screen.getByText('林清風')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /林清風/ }));

    // Gallery shows character notes and primary image label
    expect(screen.getByText(/出身江南劍派/)).toBeInTheDocument();
    expect(screen.getByText('常服')).toBeInTheDocument();

    // Switch to next image ("戰鬥")
    fireEvent.click(screen.getByRole('button', { name: '下一張圖片' }));
    expect(screen.getByText('戰鬥')).toBeInTheDocument();

    // Set second image as primary
    fireEvent.click(screen.getByRole('button', { name: /設為主圖/ }));
    await waitFor(() => {
      expect(mockApi.setPrimaryCharacterImage).toHaveBeenCalledWith('char-1', 'book-1', 'img-2');
    });
  });

  it('attaches a pasted image in CharacterEditorModal and calls addCharacterImageFromBytes on save', async () => {
    render(<CharacterPanel bookId="book-1" layout="sidebar" />);

    await waitFor(() => {
      expect(screen.getByText('林清風')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /新增角色/ }));

    const dialog = screen.getByRole('dialog', { name: '新增角色' });
    fireEvent.change(within(dialog).getByLabelText(/角色名稱/), {
      target: { value: '蘇瑤' },
    });
    fireEvent.change(within(dialog).getByLabelText(/別名/), {
      target: { value: '藥王谷傳人' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: '配角' }));
    fireEvent.change(within(dialog).getByLabelText(/角色筆記/), {
      target: { value: '精通醫術與毒理。' },
    });

    const imageBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    const pastedFile = new File([imageBytes], 'suyao.png', { type: 'image/png' });

    await act(async () => {
      fireEvent.paste(window, {
        clipboardData: {
          items: [
            {
              kind: 'file',
              type: 'image/png',
              getAsFile: () => pastedFile,
            },
          ],
          files: [pastedFile],
        },
      });
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(within(dialog).getByPlaceholderText(/圖片標籤/)).toBeInTheDocument();
    });

    fireEvent.change(within(dialog).getByPlaceholderText(/圖片標籤/), {
      target: { value: '常服立繪' },
    });

    fireEvent.click(within(dialog).getByRole('button', { name: '儲存角色' }));

    await waitFor(() => {
      expect(mockApi.createCharacter).toHaveBeenCalledWith({
        bookId: 'book-1',
        name: '蘇瑤',
        alias: '藥王谷傳人',
        groupName: '配角',
        notes: '精通醫術與毒理。',
      });
      expect(mockApi.addCharacterImageFromBytes).toHaveBeenCalledWith({
        characterId: 'char-new-1',
        bookId: 'book-1',
        bytes: [137, 80, 78, 71, 13, 10, 26, 10],
        extHint: 'png',
        label: '常服立繪',
        isPrimary: true,
      });
    });
  });

  it('refreshes the character list when onAppEvent.charactersUpdated fires for the same bookId', async () => {
    render(<CharacterPanel bookId="book-1" layout="sidebar" />);

    await waitFor(() => {
      expect(screen.getByText('林清風')).toBeInTheDocument();
    });
    expect(mockApi.listCharacters).toHaveBeenCalledTimes(1);
    expect(charactersUpdatedListener).not.toBeNull();

    // Event for a different book should be ignored
    await act(async () => {
      charactersUpdatedListener?.({ bookId: 'other-book' });
      await Promise.resolve();
    });
    expect(mockApi.listCharacters).toHaveBeenCalledTimes(1);

    // Event for the active book reloads characters
    const updatedList: CharacterWithImages[] = [
      ...sampleCharacters,
      {
        id: 'char-3',
        bookId: 'book-1',
        name: '白羽',
        alias: '神機閣少主',
        groupName: '配角',
        notes: '情報網遍布九州。',
        sortOrder: 2,
        createdAt: 1700000900,
        updatedAt: 1700000900,
        images: [],
      },
    ];
    mockApi.listCharacters.mockResolvedValueOnce(updatedList);

    await act(async () => {
      charactersUpdatedListener?.({ bookId: 'book-1' });
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(mockApi.listCharacters).toHaveBeenCalledTimes(2);
      expect(screen.getByText('白羽')).toBeInTheDocument();
    });
  });

  it('does not duplicate character creation when an image upload fails and the user retries saving', async () => {
    mockApi.addCharacterImageFromBytes
      .mockResolvedValueOnce({
        id: 'img-ok-1',
        characterId: 'char-new-1',
        imagePath: 'D:/AppData/chars/first.png',
        label: '圖一',
        isPrimary: true,
        sortOrder: 0,
        createdAt: 1700000600,
      })
      .mockRejectedValueOnce(new Error('磁碟寫入失敗'))
      .mockResolvedValueOnce({
        id: 'img-ok-2',
        characterId: 'char-new-1',
        imagePath: 'D:/AppData/chars/second.jpg',
        label: '圖二',
        isPrimary: false,
        sortOrder: 1,
        createdAt: 1700000601,
      });

    render(<CharacterPanel bookId="book-1" layout="sidebar" />);

    await waitFor(() => {
      expect(screen.getByText('林清風')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /新增角色/ }));
    const dialog = screen.getByRole('dialog', { name: '新增角色' });

    fireEvent.change(within(dialog).getByLabelText(/角色名稱/), {
      target: { value: '葉無塵' },
    });

    const firstFile = new File([new Uint8Array([1, 2, 3])], 'first.png', {
      type: 'image/png',
    });
    const secondFile = new File([new Uint8Array([4, 5, 6])], 'second.jpg', {
      type: 'image/jpeg',
    });

    await act(async () => {
      fireEvent.paste(window, {
        clipboardData: {
          items: [
            { kind: 'file', type: 'image/png', getAsFile: () => firstFile },
            { kind: 'file', type: 'image/jpeg', getAsFile: () => secondFile },
          ],
          files: [firstFile, secondFile],
        },
      });
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(within(dialog).getAllByPlaceholderText(/圖片標籤/)).toHaveLength(2);
    });

    // First submit: creates character, uploads image 1, fails on image 2
    fireEvent.click(within(dialog).getByRole('button', { name: '儲存角色' }));

    await waitFor(() => {
      expect(within(dialog).getByText('磁碟寫入失敗')).toBeInTheDocument();
    });

    expect(mockApi.createCharacter).toHaveBeenCalledTimes(1);
    expect(mockApi.addCharacterImageFromBytes).toHaveBeenCalledTimes(2);
    // Only the failed second image should remain pending
    expect(within(dialog).getAllByPlaceholderText(/圖片標籤/)).toHaveLength(1);

    // Retry submit: must NOT call createCharacter again; updates existing character & uploads remaining image
    fireEvent.click(within(dialog).getByRole('button', { name: '儲存角色' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: '新增角色' })).not.toBeInTheDocument();
    });

    expect(mockApi.createCharacter).toHaveBeenCalledTimes(1);
    expect(mockApi.updateCharacter).toHaveBeenCalledTimes(1);
    expect(mockApi.updateCharacter).toHaveBeenCalledWith(
      expect.objectContaining({
        characterId: 'char-new-1',
        bookId: 'book-1',
        name: '葉無塵',
      }),
    );
    expect(mockApi.addCharacterImageFromBytes).toHaveBeenCalledTimes(3);
    expect(mockApi.addCharacterImageFromBytes).toHaveBeenLastCalledWith(
      expect.objectContaining({
        characterId: 'char-new-1',
        bookId: 'book-1',
        bytes: [4, 5, 6],
        extHint: 'jpg',
        isPrimary: false,
      }),
    );
  });
});
