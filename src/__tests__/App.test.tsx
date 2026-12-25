import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../types/models';
import App from '../App';

const mockApi = vi.hoisted(() => ({
  getSettings: vi.fn(),
  saveSettings: vi.fn(),
  listBooks: vi.fn(),
}));

const mockOnAppEvent = vi.hoisted(() => ({
  settingsUpdated: vi.fn(async () => () => {}),
}));

vi.mock('../lib/tauri', () => ({
  api: mockApi,
  onAppEvent: mockOnAppEvent,
  toAssetUrl: vi.fn(() => null),
  pickBookFiles: vi.fn(async () => []),
  pickBookFolder: vi.fn(async () => null),
  pickSingleBookFile: vi.fn(async () => null),
}));

beforeEach(() => {
  vi.clearAllMocks();
  window.location.hash = '';
  mockApi.getSettings.mockResolvedValue({ ...DEFAULT_SETTINGS });
  mockApi.saveSettings.mockImplementation(async (next) => next);
  mockApi.listBooks.mockResolvedValue([]);
});

describe('App', () => {
  it('renders the main bookshelf window by default', async () => {
    render(<App />);
    expect(await screen.findByTestId('main-window')).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { name: '全部書籍' }),
    ).toBeInTheDocument();
  });
});
