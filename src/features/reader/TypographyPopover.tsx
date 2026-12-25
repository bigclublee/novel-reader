import { X } from 'lucide-react';
import { THEME_LIST, type ThemeDefinition } from '../../lib/themes';
import type { AppSettings, BookFormat, ReadingMode } from '../../types/models';

export interface TypographyPopoverProps {
  open: boolean;
  settings: AppSettings;
  bookFormat: BookFormat;
  encoding: string;
  theme: ThemeDefinition;
  onUpdateSettings: (next: AppSettings) => void;
  onChangeEncoding: (encoding: string) => void;
  onClose: () => void;
}

const READING_MODES: Array<{ value: ReadingMode; label: string }> = [
  { value: 'scroll', label: '上下滾動' },
  { value: 'single', label: '單頁翻頁' },
  { value: 'dual', label: '雙頁對開' },
];

const FONT_OPTIONS: Array<{ label: string; value: string }> = [
  {
    label: '微軟正黑體',
    value: 'Microsoft JhengHei, PingFang TC, Noto Sans TC, sans-serif',
  },
  {
    label: '標楷體',
    value: 'DFKai-SB, BiauKai, Kaiti TC, serif',
  },
  {
    label: '新細明體',
    value: 'PMingLiU, MingLiU, Noto Serif TC, serif',
  },
  {
    label: '思源黑體 / Noto Sans TC',
    value: '"Noto Sans TC", "Microsoft JhengHei", sans-serif',
  },
  {
    label: '思源宋體 / Noto Serif TC',
    value: '"Noto Serif TC", PMingLiU, serif',
  },
  {
    label: '系統預設',
    value: 'system-ui, -apple-system, "Segoe UI", sans-serif',
  },
];

const ENCODING_OPTIONS = [
  { value: 'utf-8', label: 'UTF-8' },
  { value: 'big5', label: 'Big5（繁體）' },
  { value: 'gbk', label: 'GBK（簡體）' },
  { value: 'gb18030', label: 'GB18030' },
  { value: 'utf-16le', label: 'UTF-16 LE' },
];

export function TypographyPopover({
  open,
  settings,
  bookFormat,
  encoding,
  theme,
  onUpdateSettings,
  onChangeEncoding,
  onClose,
}: TypographyPopoverProps) {
  if (!open) {
    return null;
  }

  const update = (patch: Partial<AppSettings>) => {
    onUpdateSettings({ ...settings, ...patch });
  };

  const hasCurrentFont = FONT_OPTIONS.some((opt) => opt.value === settings.fontFamily);

  return (
    <div
      role="dialog"
      aria-label="排版與主題設定"
      style={{
        backgroundColor: theme.surface,
        color: theme.text,
        borderColor: theme.border,
      }}
      className="fixed top-14 right-4 z-40 w-80 max-h-[calc(100vh-5rem)] overflow-y-auto rounded-xl border p-4 shadow-xl"
    >
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold">排版與主題</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="關閉排版設定"
          style={{ color: theme.mutedText }}
          className="rounded p-1 transition hover:opacity-80"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Theme swatches */}
      <section className="mb-4">
        <div style={{ color: theme.mutedText }} className="mb-2 text-xs font-medium">
          閱讀主題
        </div>
        <div className="grid grid-cols-3 gap-2">
          {THEME_LIST.map((t) => {
            const active = settings.theme === t.id;
            return (
              <button
                key={t.id}
                type="button"
                aria-pressed={active}
                onClick={() => update({ theme: t.id })}
                style={{
                  backgroundColor: t.bg,
                  color: t.text,
                  borderColor: active ? theme.accent : t.border,
                  boxShadow: active ? `0 0 0 1px ${theme.accent}` : undefined,
                }}
                className="flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-xs font-medium transition"
              >
                <span
                  style={{ backgroundColor: t.accent }}
                  className="h-2 w-2 shrink-0 rounded-full"
                />
                <span className="truncate">{t.name}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Reading mode */}
      <section className="mb-4">
        <div style={{ color: theme.mutedText }} className="mb-2 text-xs font-medium">
          閱讀模式
        </div>
        <div
          style={{ borderColor: theme.border, backgroundColor: theme.bg }}
          className="grid grid-cols-3 rounded-lg border p-0.5"
        >
          {READING_MODES.map((mode) => {
            const active = settings.readingMode === mode.value;
            return (
              <button
                key={mode.value}
                type="button"
                aria-pressed={active}
                onClick={() => update({ readingMode: mode.value })}
                style={
                  active
                    ? { backgroundColor: theme.accent, color: '#FFFFFF' }
                    : { color: theme.text }
                }
                className="rounded-md px-2 py-1.5 text-xs font-medium transition"
              >
                {mode.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Font family */}
      <section className="mb-4">
        <label
          htmlFor="reader-font-family"
          style={{ color: theme.mutedText }}
          className="mb-1.5 block text-xs font-medium"
        >
          字型
        </label>
        <select
          id="reader-font-family"
          value={settings.fontFamily}
          onChange={(e) => update({ fontFamily: e.target.value })}
          style={{
            backgroundColor: theme.bg,
            color: theme.text,
            borderColor: theme.border,
          }}
          className="w-full rounded-lg border px-2.5 py-1.5 text-xs"
        >
          {!hasCurrentFont && (
            <option value={settings.fontFamily}>{settings.fontFamily}</option>
          )}
          {FONT_OPTIONS.map((font) => (
            <option key={font.value} value={font.value}>
              {font.label}
            </option>
          ))}
        </select>
      </section>

      {/* Sliders */}
      <section className="space-y-3">
        <div>
          <div className="mb-1 flex items-center justify-between text-xs">
            <label htmlFor="reader-font-size" style={{ color: theme.mutedText }}>
              字體大小
            </label>
            <span>{settings.fontSize}px</span>
          </div>
          <input
            id="reader-font-size"
            type="range"
            min={12}
            max={36}
            step={1}
            value={settings.fontSize}
            onChange={(e) => update({ fontSize: Number(e.target.value) })}
            className="w-full accent-current"
          />
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between text-xs">
            <label htmlFor="reader-line-height" style={{ color: theme.mutedText }}>
              行距
            </label>
            <span>{settings.lineHeight.toFixed(1)}</span>
          </div>
          <input
            id="reader-line-height"
            type="range"
            min={1.4}
            max={2.4}
            step={0.1}
            value={settings.lineHeight}
            onChange={(e) => update({ lineHeight: Number(e.target.value) })}
            className="w-full accent-current"
          />
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between text-xs">
            <label htmlFor="reader-paragraph-spacing" style={{ color: theme.mutedText }}>
              段落間距
            </label>
            <span>{settings.paragraphSpacing}px</span>
          </div>
          <input
            id="reader-paragraph-spacing"
            type="range"
            min={6}
            max={32}
            step={1}
            value={settings.paragraphSpacing}
            onChange={(e) => update({ paragraphSpacing: Number(e.target.value) })}
            className="w-full accent-current"
          />
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between text-xs">
            <label htmlFor="reader-page-padding" style={{ color: theme.mutedText }}>
              頁邊留白
            </label>
            <span>{settings.pagePadding}px</span>
          </div>
          <input
            id="reader-page-padding"
            type="range"
            min={16}
            max={96}
            step={4}
            value={settings.pagePadding}
            onChange={(e) => update({ pagePadding: Number(e.target.value) })}
            className="w-full accent-current"
          />
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between text-xs">
            <label htmlFor="reader-max-width" style={{ color: theme.mutedText }}>
              內文寬度
            </label>
            <span>{settings.maxWidth}px</span>
          </div>
          <input
            id="reader-max-width"
            type="range"
            min={560}
            max={1200}
            step={20}
            value={settings.maxWidth}
            onChange={(e) => update({ maxWidth: Number(e.target.value) })}
            className="w-full accent-current"
          />
        </div>
      </section>

      {/* TXT Encoding Switcher */}
      {bookFormat === 'txt' && (
        <section
          style={{ borderColor: theme.border }}
          className="mt-4 border-t pt-3"
        >
          <label
            htmlFor="reader-txt-encoding"
            style={{ color: theme.mutedText }}
            className="mb-1.5 block text-xs font-medium"
          >
            TXT 編碼切換（亂碼修復）
          </label>
          <select
            id="reader-txt-encoding"
            value={encoding.toLowerCase()}
            onChange={(e) => onChangeEncoding(e.target.value)}
            style={{
              backgroundColor: theme.bg,
              color: theme.text,
              borderColor: theme.border,
            }}
            className="w-full rounded-lg border px-2.5 py-1.5 text-xs"
          >
            {ENCODING_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </section>
      )}
    </div>
  );
}
