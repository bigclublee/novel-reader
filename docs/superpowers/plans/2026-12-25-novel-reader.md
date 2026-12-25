# Novel Reader Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 建置一款以 Tauri v2 + React + TypeScript + SQLite 打造的 Windows 原生本地橫排小說閱讀器，支援手動選取本機 TXT／EPUB 檔案與資料夾原地關聯、精裝質感書架、單／雙頁與滾動／翻頁排版、純手動人物對照（自訂多圖／拖曳／`Ctrl+V` 貼圖），以及可置頂半透明的「迷你懸浮閱讀窗」與「獨立人物對照懸浮窗」。

**Architecture:** 單一 Rust 後端（Tauri v2）負責 SQLite 持久化、TXT 編碼偵測與章節切分、EPUB 解析與 HTML 淨化、資料夾掃描、人物圖片資產存儲與三視窗生命週期管理；單一 React + TypeScript 前端以 Hash 路由掛載於三個原生視窗（`main`、`mini-reader`、`character-float`），透過 Tauri `invoke` 寫入後端並由後端廣播事件實現跨視窗即時同步。

**Tech Stack:** Tauri v2, Rust (`rusqlite` bundled, `zip`, `quick-xml`, `chardetng`, `encoding_rs`, `regex`, `ammonia`, `uuid`, `image`, `walkdir`, `serde`), React 19, TypeScript, Vite, Tailwind CSS v4, Lucide React, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-25-novel-reader-design.md`

## Global Constraints

- **目標平台**：Windows 桌面原生應用（Tauri v2 架構，具跨平台擴充性），PowerShell 5.1 終端環境（命令分隔請使用 `;`，勿用 `&&`）。
- **原地關聯策略**：絕不重複複製使用者原始 `.txt` / `.epub` 檔案；僅將 `file_path` 存入 SQLite，原檔遺失時保留進度／書籤／人物並提供重定位。
- **純淨橫排閱讀**：僅支援橫式排版（不含直排），絕不在內文自動標記或高亮人名。
- **三視窗 Label 固定**：`main`、`mini-reader`、`character-float`。
- **四大同步事件名稱固定**：`book:active-changed`、`reader:progress-updated`、`characters:updated`、`settings:updated`。
- **人物圖片格式與上限**：接受 `.png` / `.jpg` / `.jpeg` / `.webp` / `.gif`；複製存於 AppData `characters/<uuid>.<ext>`，超過 15 MB 或寬高超過 2400px 時自動縮放儲存。
- **排除項目（v1 YAGNI）**：不含直排、內文人名高亮、線上書源、雲端同步、AI 對話、TTS。

---

## File Structure

```text
Novel Reader/
├── package.json
├── vite.config.ts
├── tsconfig.json
├── index.html
├── src/
│   ├── main.tsx
│   ├── App.tsx
│   ├── index.css
│   ├── types/
│   │   └── models.ts                       # 前後端共用 DTO 與設定型別
│   ├── lib/
│   │   ├── tauri.ts                        # invoke / listen / convertFileSrc 型別安全封裝
│   │   ├── themes.ts                       # 6 款內建質感主題
│   │   ├── pagination.ts                   # 單雙頁計算、進度比例轉換、書架與人物純函式篩選
│   │   └── __tests__/
│   │       └── pagination.test.ts
│   ├── features/
│   │   ├── bookshelf/
│   │   │   ├── BookshelfView.tsx           # 書架主畫面（資料夾側欄 + 精裝卡片網格 + 匯入）
│   │   │   ├── BookCard.tsx                # 精裝書封卡片與右鍵/更多操作
│   │   │   ├── FolderSidebar.tsx           # 全部書籍/最近閱讀/資料夾分組導覽
│   │   │   ├── EditBookModal.tsx           # 編輯書名/作者/分組/封面
│   │   │   └── __tests__/
│   │   │       └── BookshelfView.test.tsx
│   │   ├── reader/
│   │   │   ├── ReaderView.tsx              # 主閱讀器容器（整合正文、工具列、目錄、人物側欄）
│   │   │   ├── ReaderContent.tsx           # 滾動 / 單頁 / 雙頁對開渲染核心
│   │   │   ├── ReaderToolbar.tsx           # 頂部/底部控制列、編碼切換、彈出懸浮窗按鈕
│   │   │   ├── TocBookmarkDrawer.tsx       # 目錄與書籤側邊抽屜
│   │   │   ├── TypographyPopover.tsx       # 主題、字體、字號、行距、邊距、模式設定
│   │   │   └── ImageLightbox.tsx           # EPUB 插圖與人物大圖燈箱
│   │   └── characters/
│   │       ├── CharacterPanel.tsx          # 閱讀器右側收合人物對照面板
│   │       ├── CharacterCard.tsx           # 角色卡片（主圖、姓名、別稱、分組）
│   │       ├── CharacterGallery.tsx        # 角色多圖預覽、切換與筆記檢視
│   │       ├── CharacterEditorModal.tsx    # 新增/編輯角色 + 選檔/拖曳/Ctrl+V 貼圖
│   │       └── __tests__/
│   │           └── CharacterPanel.test.tsx
│   └── windows/
│       ├── MainWindow.tsx                  # 書架 <-> 主閱讀器切換
│       ├── MiniReaderWindow.tsx            # 迷你懸浮閱讀窗
│       └── CharacterFloatWindow.tsx        # 獨立人物對照懸浮窗
└── src-tauri/
    ├── Cargo.toml
    ├── build.rs
    ├── tauri.conf.json
    ├── capabilities/
    │   └── default.json
    └── src/
        ├── main.rs
        ├── lib.rs                          # AppState 初始化與 Tauri Builder 組裝
        ├── error.rs                        # 統一錯誤型別（Serialize）
        ├── db/
        │   ├── mod.rs                      # SQLite 連線管理與 Migration
        │   ├── models.rs                   # Book, Bookmark, Character, CharacterImage, AppSettings
        │   ├── books.rs                    # 書籍 CRUD、重定位、進度更新
        │   ├── bookmarks.rs                # 書籤 CRUD
        │   ├── characters.rs               # 角色與多圖 CRUD、主圖切換
        │   └── settings.rs                 # 設定鍵值讀寫
        ├── parsers/
        │   ├── mod.rs                      # ChapterSummary, ChapterContent 共用介面
        │   ├── txt.rs                      # 編碼偵測與中文章節切分
        │   └── epub.rs                     # EPUB 解析、封面/插圖快取與 HTML 淨化
        ├── services/
        │   ├── mod.rs
        │   ├── scanner.rs                  # 手動檔案/資料夾掃描匯入
        │   └── image_store.rs              # 人物圖片儲存、縮放與清理
        ├── windows.rs                      # 雙懸浮視窗建立、置頂、邊界夾緊與位置記憶
        └── commands/
            ├── mod.rs
            ├── books.rs                    # 書籍/資料夾/章節/編碼/書籤 Tauri commands
            ├── characters.rs               # 人物與圖片 Tauri commands
            └── app.rs                      # 設定、系統字體、視窗控制 Tauri commands
```

---

### Task 1: 環境準備與 Tauri v2 + React + Tailwind + Vitest 專案鷹架

**Files:**
- Create: `package.json`
- Create: `vite.config.ts`
- Create: `tsconfig.json`
- Create: `index.html`
- Create: `src/main.tsx`
- Create: `src/App.tsx`
- Create: `src/index.css`
- Create: `src-tauri/Cargo.toml`
- Create: `src-tauri/build.rs`
- Create: `src-tauri/tauri.conf.json`
- Create: `src-tauri/capabilities/default.json`
- Create: `src-tauri/src/main.rs`
- Create: `src-tauri/src/lib.rs`
- Create: `.gitignore`

**Interfaces:**
- Produces: 可正常執行 `npm test`、`npm run build` 與 `cargo check` 的 Tauri v2 + React 19 + Tailwind CSS v4 專案骨架；`assetProtocol` 已啟用供前端讀取本地快取圖片。

- [ ] **Step 1: 確認並安裝 Rust 工具鏈（若 `cargo` 不存在）**

Run:
```powershell
if (-not (Get-Command cargo -ErrorAction SilentlyContinue)) { winget install -e --id Rustlang.Rustup --accept-package-agreements --accept-source-agreements }; $env:Path = "$env:USERPROFILE\.cargo\bin;$env:Path"; rustc --version; cargo --version
```
Expected: 輸出 `rustc 1.xx.x` 與 `cargo 1.xx.x`。

- [ ] **Step 2: 建立前端設定檔與套件定義**

建立 `package.json`：
```json
{
  "name": "novel-reader",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc && vite build",
    "test": "vitest run",
    "test:watch": "vitest",
    "tauri": "tauri"
  },
  "dependencies": {
    "@tauri-apps/api": "^2.5.0",
    "@tauri-apps/plugin-dialog": "^2.2.1",
    "lucide-react": "^0.511.0",
    "react": "^19.1.0",
    "react-dom": "^19.1.0"
  },
  "devDependencies": {
    "@tailwindcss/vite": "^4.1.7",
    "@tauri-apps/cli": "^2.5.0",
    "@testing-library/jest-dom": "^6.6.3",
    "@testing-library/react": "^16.3.0",
    "@types/react": "^19.1.5",
    "@types/react-dom": "^19.1.5",
    "jsdom": "^26.1.0",
    "tailwindcss": "^4.1.7",
    "typescript": "^5.8.3",
    "vite": "^6.3.5",
    "vitest": "^3.1.4"
  }
}
```

建立 `vite.config.ts`：
```ts
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    watch: {
      ignored: ['**/src-tauri/**'],
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test-setup.ts'],
  },
});
```

建立 `tsconfig.json`、`index.html`、`src/index.css`、`src/test-setup.ts`、`src/main.tsx`、`src/App.tsx`、`.gitignore`（補齊 `@vitejs/plugin-react` 至 `devDependencies`）。

- [ ] **Step 3: 建立 `src-tauri/` 基礎配置與相依套件**

建立 `src-tauri/Cargo.toml`：
```toml
[package]
name = "novel-reader"
version = "0.1.0"
edition = "2021"

[lib]
name = "novel_reader_lib"
crate-type = ["staticlib", "cdylib", "rlib"]

[build-dependencies]
tauri-build = { version = "2", features = [] }

[dependencies]
tauri = { version = "2", features = ["protocol-asset"] }
tauri-plugin-dialog = "2"
serde = { version = "1", features = ["derive"] }
serde_json = "1"
rusqlite = { version = "0.35", features = ["bundled"] }
zip = "2"
quick-xml = "0.37"
chardetng = "0.1"
encoding_rs = "0.8"
regex = "1"
ammonia = "4"
uuid = { version = "1", features = ["v4"] }
image = { version = "0.25", default-features = false, features = ["png", "jpeg", "webp", "gif"] }
walkdir = "2"
thiserror = "2"
chrono = "0.4"

[dev-dependencies]
tempfile = "3"
```

建立 `src-tauri/tauri.conf.json`（啟用 `assetProtocol` 且 `scope: ["**"]` 以支援本機圖片與快取，`main` 視窗預設 `1280x840`、`minWidth: 960`、`minHeight: 640`）與 `src-tauri/capabilities/default.json`（開放 `core:default`、`core:window:allow-start-dragging`、`core:window:allow-set-always-on-top`、`core:window:allow-close`、`core:window:allow-minimize`、`core:window:allow-unminimize`、`core:window:allow-set-focus`、`dialog:default`）。

- [ ] **Step 4: 安裝 npm 套件並驗證建置與 Cargo 編譯**

Run:
```powershell
npm install; npm run build; $env:Path = "$env:USERPROFILE\.cargo\bin;$env:Path"; cargo check --manifest-path src-tauri/Cargo.toml
```
Expected: `npm run build` 成功產出 `dist/`，`cargo check` 無錯誤完成。

- [ ] **Step 5: Commit**

```powershell
git add -A; git commit -m "chore: scaffold Tauri v2 + React + Tailwind + Vitest project"
```

---

### Task 2: SQLite 資料庫層與核心模型（Books / Bookmarks / Characters / Images / Settings）

**Files:**
- Create: `src-tauri/src/error.rs`
- Create: `src-tauri/src/db/mod.rs`
- Create: `src-tauri/src/db/models.rs`
- Create: `src-tauri/src/db/books.rs`
- Create: `src-tauri/src/db/bookmarks.rs`
- Create: `src-tauri/src/db/characters.rs`
- Create: `src-tauri/src/db/settings.rs`

**Interfaces:**
- Produces:
  - `AppError` (implements `Serialize` for Tauri commands)
  - `Database::open(path: &Path) -> Result<Self, AppError>` and `Database::open_in_memory() -> Result<Self, AppError>`
  - Structs: `Book`, `NewBook`, `BookMetadataUpdate`, `Bookmark`, `Character`, `CharacterWithImages`, `CharacterImage`, `AppSettings`
  - Methods: `upsert_book`, `list_books`, `get_book`, `update_book_progress`, `update_book_metadata`, `update_book_encoding`, `relocate_book`, `mark_book_missing`, `delete_book`, `list_bookmarks`, `add_bookmark`, `delete_bookmark`, `list_characters_with_images`, `create_character`, `update_character`, `delete_character`, `add_character_image`, `set_primary_character_image`, `delete_character_image`, `get_settings`, `save_settings`

- [ ] **Step 1: 撰寫資料層單元測試（TDD 先寫失敗測試）**

在 `src-tauri/src/db/mod.rs` 的 `#[cfg(test)] mod tests` 撰寫：
```rust
#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::models::*;

    #[test]
    fn test_book_import_dedup_and_relocate_preserves_progress_and_characters() {
        let db = Database::open_in_memory().unwrap();
        let book = db.upsert_book(&NewBook {
            title: "範例小說".into(),
            author: "作者A".into(),
            format: "txt".into(),
            file_path: "D:/Books/Fantasy/sample.txt".into(),
            folder_group: "Fantasy".into(),
            cover_path: None,
            encoding: "utf-8".into(),
            total_chapters: 12,
        }).unwrap();

        // 重複匯入相同 file_path 不會建立第二筆
        let dup = db.upsert_book(&NewBook {
            title: "範例小說".into(),
            author: "作者A".into(),
            format: "txt".into(),
            file_path: "D:/Books/Fantasy/sample.txt".into(),
            folder_group: "Fantasy".into(),
            cover_path: None,
            encoding: "utf-8".into(),
            total_chapters: 12,
        }).unwrap();
        assert_eq!(book.id, dup.id);
        assert_eq!(db.list_books().unwrap().len(), 1);

        // 更新閱讀進度與新增人物
        db.update_book_progress(&book.id, 5, 0.42).unwrap();
        let ch = db.create_character(&book.id, "主角", "阿明", "主要角色", "劍士").unwrap();
        let img1 = db.add_character_image(&ch.id, "img1.png", "常服", true).unwrap();
        let img2 = db.add_character_image(&ch.id, "img2.png", "戰鬥", false).unwrap();

        // 切換主圖
        db.set_primary_character_image(&ch.id, &img2.id).unwrap();
        let chars = db.list_characters_with_images(&book.id).unwrap();
        assert_eq!(chars[0].images.len(), 2);
        assert!(chars[0].images.iter().find(|i| i.id == img2.id).unwrap().is_primary);
        assert!(!chars[0].images.iter().find(|i| i.id == img1.id).unwrap().is_primary);

        // 標記遺失後重定位，進度與人物必須完整保留
        db.mark_book_missing(&book.id, true).unwrap();
        let relocated = db.relocate_book(&book.id, "E:/NewPath/sample.txt").unwrap();
        assert_eq!(relocated.file_path, "E:/NewPath/sample.txt");
        assert!(!relocated.file_missing);
        assert_eq!(relocated.current_chapter, 5);
        assert_eq!(db.list_characters_with_images(&book.id).unwrap().len(), 1);
    }

    #[test]
    fn test_settings_roundtrip() {
        let db = Database::open_in_memory().unwrap();
        let mut s = db.get_settings().unwrap();
        s.theme = "sepia".into();
        s.font_size = 22;
        s.mini_opacity = 0.85;
        db.save_settings(&s).unwrap();
        let loaded = db.get_settings().unwrap();
        assert_eq!(loaded.theme, "sepia");
        assert_eq!(loaded.font_size, 22);
        assert!((loaded.mini_opacity - 0.85).abs() < 1e-6);
    }
}
```

- [ ] **Step 2: 執行測試確認失敗**

Run:
```powershell
$env:Path = "$env:USERPROFILE\.cargo\bin;$env:Path"; cargo test --manifest-path src-tauri/Cargo.toml db::tests
```
Expected: 編譯失敗（尚未實作 `Database` 與模組）。

- [ ] **Step 3: 實作 `error.rs` 與 `db/` 所有模組**

實作 `src-tauri/src/error.rs`（`AppError` 實作 `thiserror::Error` 與自訂 `Serialize`），以及 `db/mod.rs`（啟用 `PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;` 與 5 張 Schema 資料表）、`db/models.rs`、`db/books.rs`、`db/bookmarks.rs`、`db/characters.rs`、`db/settings.rs`。

- [ ] **Step 4: 執行測試驗證全部通過**

Run:
```powershell
$env:Path = "$env:USERPROFILE\.cargo\bin;$env:Path"; cargo test --manifest-path src-tauri/Cargo.toml db::tests
```
Expected: `test result: ok. 2 passed; 0 failed`.

- [ ] **Step 5: Commit**

```powershell
git add src-tauri/src/error.rs src-tauri/src/db src-tauri/src/lib.rs; git commit -m "feat(db): implement SQLite schema and repositories for books, bookmarks, characters, settings"
```

---

### Task 3: TXT 與 EPUB 解析引擎 + 資料夾掃描與圖片存儲服務

**Files:**
- Create: `src-tauri/src/parsers/mod.rs`
- Create: `src-tauri/src/parsers/txt.rs`
- Create: `src-tauri/src/parsers/epub.rs`
- Create: `src-tauri/src/services/mod.rs`
- Create: `src-tauri/src/services/scanner.rs`
- Create: `src-tauri/src/services/image_store.rs`

**Interfaces:**
- Produces:
  - `ChapterSummary { index: usize, title: String }`
  - `ChapterContent { index: usize, title: String, format: String, content: String, total_chapters: usize }`
  - `ParsedBookMeta { title: String, author: String, encoding: String, total_chapters: usize, cover_path: Option<String> }`
  - `parsers::txt::{detect_encoding, parse_txt_meta, list_txt_chapters, read_txt_chapter}`
  - `parsers::epub::{parse_epub_meta, list_epub_chapters, read_epub_chapter}`
  - `services::scanner::scan_paths(paths: &[PathBuf], recursive: bool) -> Vec<ScannedFile>`
  - `services::image_store::{save_image_from_path, save_image_from_bytes, remove_image_file}`

- [ ] **Step 1: 撰寫解析器與服務層單元測試（TDD）**

1. `parsers/txt.rs` 測試：
   - UTF-8 含中文章節標題（`序章`、`第1章 初遇`、`第二章 歸途`）正確切分出 3 章並讀取第 1 章正文。
   - Big5 編碼位元組陣列正確偵測為 `big5` 並無亂碼解碼。
   - 無章節標題的長純文字（> 10,000 字）自動切分為多段虛擬章節（`第 1 節`、`第 2 節`）。
2. `parsers/epub.rs` 測試：
   - 用 `zip::ZipWriter` 在 `tempfile::tempdir()` 動態組裝最小合法 EPUB（含 `META-INF/container.xml`、`OEBPS/content.opf`、`OEBPS/toc.ncx`、`OEBPS/ch1.xhtml` 內含 `<script>alert(1)</script>` 與 `<img src="images/pic.png"/>`、1x1 PNG 圖片）。
   - 驗證書名／作者解析正確、圖片被解壓到 `epub-cache/<book_id>/`、HTML 輸出中不含 `<script>` 且圖片路徑正確改寫。
3. `services/scanner.rs` 與 `services/image_store.rs` 測試：
   - 遞迴掃描資料夾時僅收集 `.txt`/`.epub` 並取父目錄名稱作為 `folder_group`。
   - 存入 1x1 PNG bytes 後建立 UUID 檔案於目標資料夾並可成功刪除。

- [ ] **Step 2: 執行測試確認失敗**

Run:
```powershell
$env:Path = "$env:USERPROFILE\.cargo\bin;$env:Path"; cargo test --manifest-path src-tauri/Cargo.toml parsers
```
Expected: 編譯失敗（模組尚未實作）。

- [ ] **Step 3: 實作 `parsers/` 與 `services/`**

- `txt.rs`：使用 `chardetng::EncodingDetector` 偵測編碼（支援強制指定 `encoding` 覆寫），以 `Regex` 匹配中文章節標題並切分，提供按索引讀取章節正文（自動轉為段落化文字）。
- `epub.rs`：解析 `container.xml` → `opf`（metadata、manifest、spine、cover）→ `ncx`/`nav` 目錄；僅解壓圖片資源至 `epub-cache/<book_id>/`；使用 `ammonia::Builder` 白名單淨化章節 HTML 並將相對圖片路徑改寫為自訂標記或絕對路徑供前端 `convertFileSrc` 載入。
- `scanner.rs`：使用 `walkdir::WalkDir` 掃描檔案與目錄（支援 `recursive: bool`）。
- `image_store.rs`：驗證副檔名／格式，若檔案 > 15MB 或寬高 > 2400px 則用 `image` crate 等比縮放並輸出 PNG/JPEG，儲存於 `characters/<uuid>.<ext>`。

- [ ] **Step 4: 執行全部 Rust 單元測試驗證通過**

Run:
```powershell
$env:Path = "$env:USERPROFILE\.cargo\bin;$env:Path"; cargo test --manifest-path src-tauri/Cargo.toml
```
Expected: `db`、`parsers`、`services` 所有測試全數通過。

- [ ] **Step 5: Commit**

```powershell
git add src-tauri/src/parsers src-tauri/src/services src-tauri/src/lib.rs; git commit -m "feat(core): implement TXT/EPUB parsers, folder scanner, and character image store"
```

---

### Task 4: Tauri Commands、三視窗管理與跨視窗事件同步

**Files:**
- Create: `src-tauri/src/windows.rs`
- Create: `src-tauri/src/commands/mod.rs`
- Create: `src-tauri/src/commands/books.rs`
- Create: `src-tauri/src/commands/characters.rs`
- Create: `src-tauri/src/commands/app.rs`
- Modify: `src-tauri/src/lib.rs`

**Interfaces:**
- Consumes: `db::Database`, `parsers::{txt, epub}`, `services::{scanner, image_store}`
- Produces: Tauri commands 完整清單：
  - 書籍：`import_files`, `import_folder`, `list_books`, `get_book`, `open_book`, `get_chapters`, `get_chapter_content`, `update_progress`, `update_book_encoding`, `update_book_metadata`, `relocate_book`, `delete_book`
  - 書籤：`list_bookmarks`, `add_bookmark`, `delete_bookmark`
  - 人物：`list_characters`, `create_character`, `update_character`, `delete_character`, `add_character_image_from_path`, `add_character_image_from_bytes`, `set_primary_character_image`, `delete_character_image`
  - 應用與視窗：`get_settings`, `save_settings`, `get_active_book_id`, `open_mini_reader`, `open_character_float`, `close_window`, `focus_main_window`, `set_window_always_on_top`, `save_window_bounds`
  - 廣播事件：`book:active-changed`, `reader:progress-updated`, `characters:updated`, `settings:updated`

- [ ] **Step 1: 撰寫視窗邊界夾緊邏輯的單元測試**

在 `src-tauri/src/windows.rs` 測試 `clamp_bounds_to_monitor(bounds, monitor_rect)`：確保當儲存的座標超出目前螢幕（例如拔除第二螢幕後）時自動拉回主螢幕安全範圍內。

- [ ] **Step 2: 實作 `windows.rs`、`commands/` 與 `lib.rs` 註冊**

- `AppState` 內含 `db: Mutex<Database>`、`app_data_dir: PathBuf`、`active_book_id: Mutex<Option<String>>`。
- `open_mini_reader`：若 `mini-reader` 視窗已存在則 `show()` + `set_focus()`；否則以 `WebviewWindowBuilder` 建立 `decorations(false)`、`transparent(true)`、`always_on_top(settings.mini_always_on_top)`、`WebviewUrl::App("index.html#/mini-reader".into())`，並套用記憶位置與大小。
- `open_character_float`：同上，URL 為 `index.html#/character-float`。
- 所有會影響跨視窗狀態的指令在寫入 SQLite 後立即呼叫 `app.emit(...)`。

- [ ] **Step 3: 執行 `cargo test` 與 `cargo check`**

Run:
```powershell
$env:Path = "$env:USERPROFILE\.cargo\bin;$env:Path"; cargo test --manifest-path src-tauri/Cargo.toml
```
Expected: 全部測試通過且無編譯警告／錯誤。

- [ ] **Step 4: Commit**

```powershell
git add src-tauri/src/windows.rs src-tauri/src/commands src-tauri/src/lib.rs; git commit -m "feat(tauri): add commands, multi-window manager, and cross-window event sync"
```

---

### Task 5: 前端共用型別、Tauri Bridge、6 套質感主題與純函式邏輯

**Files:**
- Create: `src/types/models.ts`
- Create: `src/lib/tauri.ts`
- Create: `src/lib/themes.ts`
- Create: `src/lib/pagination.ts`
- Create: `src/lib/__tests__/pagination.test.ts`

**Interfaces:**
- Produces:
  - TypeScript interfaces 完全對齊 Rust `serde` JSON 輸出（`Book`, `Bookmark`, `CharacterWithImages`, `CharacterImage`, `ChapterSummary`, `ChapterContent`, `AppSettings`）
  - `api.*` 強型別 Tauri command 呼叫函式與 `onAppEvent` 事件訂閱封裝
  - `THEMES`（6 款質感主題：純白日間 `light`、紙間奶白 `cream`、米黃護眼 `warm`、羊皮紙 `parchment`、深灰護眼 `slate`、純黑夜間 `dark`）
  - `filterBooks`, `sortBooks`, `filterCharacters`, `computePageMetrics`, `toAssetUrl`

- [ ] **Step 1: 撰寫 `src/lib/__tests__/pagination.test.ts`（TDD）**

測試：
1. `filterBooks` 依資料夾分組、最近閱讀與搜尋關鍵字（書名／作者）篩選正確。
2. `filterCharacters` 依分組與關鍵字（姓名／別稱／筆記）篩選正確。
3. `computePageMetrics` 在單頁與雙頁對開模式下正確計算 `totalPages`、`currentPage` 與 `progressRatio`（邊界值 0 與 1 不會 NaN）。

- [ ] **Step 2: 執行 Vitest 確認失敗**

Run:
```powershell
npm test
```
Expected: FAIL（模組尚未建立）。

- [ ] **Step 3: 實作 `models.ts`、`themes.ts`、`pagination.ts`、`tauri.ts`**

實作完整型別定義、6 款護眼主題色票、純函式分頁與篩選邏輯，以及 Tauri `invoke` / `listen` / `convertFileSrc` 封裝。

- [ ] **Step 4: 執行 Vitest 確認通過**

Run:
```powershell
npm test
```
Expected: PASS。

- [ ] **Step 5: Commit**

```powershell
git add src/types src/lib; git commit -m "feat(web): add shared types, Tauri API bridge, 6 reading themes, and pure helpers"
```

---

### Task 6: 精裝質感書架與手動檔案／資料夾匯入

**Files:**
- Create: `src/features/bookshelf/BookshelfView.tsx`
- Create: `src/features/bookshelf/FolderSidebar.tsx`
- Create: `src/features/bookshelf/BookCard.tsx`
- Create: `src/features/bookshelf/EditBookModal.tsx`
- Create: `src/features/bookshelf/__tests__/BookshelfView.test.tsx`

**Interfaces:**
- Consumes: `api.{listBooks, importFiles, importFolder, relocateBook, updateBookMetadata, deleteBook}`, `filterBooks`, `sortBooks`, `toAssetUrl`
- Produces: `<BookshelfView onOpenBook={(bookId: string) => void} />`

- [ ] **Step 1: 撰寫 `BookshelfView.test.tsx`（TDD）**

測試書架能正確渲染資料夾分組清單、依關鍵字篩選書籍、對 `fileMissing: true` 的書籍顯示「檔案遺失」狀態與「重新定位」按鈕，以及點擊正常書籍時觸發 `onOpenBook(book.id)`。

- [ ] **Step 2: 執行測試確認失敗**

Run:
```powershell
npm test
```
Expected: FAIL。

- [ ] **Step 3: 實作精裝質感書架 UI**

- 參考紙間文庫（奶白溫潤質感、立體精裝書脊陰影）與 Anx Reader（清晰進度條與排序搜尋）。
- 頂部提供「選取書籍檔案」「選取書籍資料夾（可選子目錄）」「搜尋框」「排序切換（最近閱讀／書名／加入時間）」。
- 支援視窗拖曳檔案／資料夾匯入（監聽 Tauri `tauri://drag-drop` 事件）。
- 支援編輯書名／作者／分組／自訂封面與移除書籍。

- [ ] **Step 4: 執行測試與型別檢查**

Run:
```powershell
npm test; npm run build
```
Expected: 測試通過、TypeScript 編譯零錯誤。

- [ ] **Step 5: Commit**

```powershell
git add src/features/bookshelf; git commit -m "feat(bookshelf): build hardcover bookshelf UI with manual file/folder linking"
```

---

### Task 7: 橫排閱讀器核心（單頁／雙頁對開、滾動／翻頁、目錄、書籤、主題與插圖燈箱）

**Files:**
- Create: `src/features/reader/ReaderView.tsx`
- Create: `src/features/reader/ReaderContent.tsx`
- Create: `src/features/reader/ReaderToolbar.tsx`
- Create: `src/features/reader/TocBookmarkDrawer.tsx`
- Create: `src/features/reader/TypographyPopover.tsx`
- Create: `src/features/reader/ImageLightbox.tsx`

**Interfaces:**
- Consumes: `api.{openBook, getChapters, getChapterContent, updateProgress, updateBookEncoding, listBookmarks, addBookmark, deleteBookmark, openMiniReader, openCharacterFloat}`, `THEMES`, `CharacterPanel`（由 Task 8 整合或先以 prop slot 注入）
- Produces: `<ReaderView bookId={string} settings={AppSettings} onUpdateSettings={(s) => void} onBackToShelf={() => void} />`

- [ ] **Step 1: 實作 `ImageLightbox.tsx`、`TypographyPopover.tsx`、`TocBookmarkDrawer.tsx`**

- `ImageLightbox`：支援點擊放大 EPUB 插圖與人物立繪，支援 `Esc` 關閉與縮放。
- `TypographyPopover`：6 套主題色塊切換、閱讀模式切換（上下滾動／單頁翻頁／雙頁對開）、字體選擇（預設系統繁中字體清單 + 自訂輸入）、字號（12–36px）、行距（1.4–2.4）、段距、頁邊距、TXT 編碼手動切換（UTF-8 / Big5 / GBK / UTF-16）。
- `TocBookmarkDrawer`：雙分頁（章節目錄／書籤列表），目前章節自動捲動定位與高亮，支援新增帶備註書籤與刪除書籤。

- [ ] **Step 2: 實作 `ReaderContent.tsx` 與 `ReaderToolbar.tsx`、`ReaderView.tsx`**

- **上下滾動模式**：平滑滾動容器，捲動防抖自動回報 `progress_ratio`，章節底部提供「上一章／下一章」按鈕。
- **單頁／雙頁對開翻頁模式**：CSS Multi-column（`column-count: 1 | 2` + `column-gap` + 雙頁中央微陰影書脊），依 `scrollWidth / clientWidth` 計算精準頁數；支援左右區域點擊翻頁、滑鼠滾輪翻頁、鍵盤 `←`/`→`/`Space`/`PageUp`/`PageDown` 翻頁；翻至章尾自動進入下一章第 1 頁、翻至章首返回上一章最後 1 頁。
- **工具列與快捷鍵**：頂部顯示返回書架、書名／章節、書籤鈕、排版設定鈕、**人物對照側欄開關（`C`）**、**開啟迷你懸浮閱讀窗**、**開啟獨立人物懸浮窗**。
- **跨視窗同步**：監聽 `reader:progress-updated`（若由 `mini-reader` 更新則自動同步本視窗章節與位置）。

- [ ] **Step 3: 驗證編譯與測試**

Run:
```powershell
npm test; npm run build
```
Expected: 全部通過無錯誤。

- [ ] **Step 4: Commit**

```powershell
git add src/features/reader; git commit -m "feat(reader): implement horizontal reader with scroll/single/dual-page modes, themes, TOC, and bookmarks"
```

---

### Task 8: 人物對照系統（側欄抽屜 + 一角多圖 + 選檔／拖曳／Ctrl+V 貼圖）

**Files:**
- Create: `src/features/characters/CharacterPanel.tsx`
- Create: `src/features/characters/CharacterCard.tsx`
- Create: `src/features/characters/CharacterGallery.tsx`
- Create: `src/features/characters/CharacterEditorModal.tsx`
- Create: `src/features/characters/__tests__/CharacterPanel.test.tsx`
- Modify: `src/features/reader/ReaderView.tsx`

**Interfaces:**
- Consumes: `api.{listCharacters, createCharacter, updateCharacter, deleteCharacter, addCharacterImageFromPath, addCharacterImageFromBytes, setPrimaryCharacterImage, deleteCharacterImage, openCharacterFloat}`, `ImageLightbox`
- Produces: `<CharacterPanel bookId={string} layout="sidebar" | "float" onPopOut={() => void} />`（同時供主閱讀器側欄與獨立懸浮視窗共用！）

- [ ] **Step 1: 撰寫 `CharacterPanel.test.tsx`（TDD）**

測試：
1. 顯示書籍人物清單與分組篩選頁籤，輸入搜尋字詞可即時過濾。
2. 點擊角色卡片後展開 `CharacterGallery`，可於多張立繪間切換並顯示對應圖片標籤與角色筆記。
3. 在編輯器觸發 `paste` 事件含圖片檔時，呼叫 `addCharacterImageFromBytes` 儲存剪貼簿圖片。

- [ ] **Step 2: 執行測試確認失敗**

Run:
```powershell
npm test
```
Expected: FAIL。

- [ ] **Step 3: 實作人物對照元件並接入 `ReaderView.tsx`**

- `CharacterEditorModal`：支援建立／編輯姓名、別稱、分組、筆記，以及三種置入圖片入口：
  1. 「選擇圖片」按鈕（系統檔案對話框，可多選）
  2. 虛線拖放區（接收瀏覽器 `onDrop` 圖片檔或 Tauri 檔案路徑）
  3. 全域／對話框內 `Ctrl+V` 剪貼簿圖片監聽（讀取 `ClipboardEvent.clipboardData.items`，轉 `Uint8Array` 呼叫 `addCharacterImageFromBytes`）
- `CharacterGallery`：大圖展示區（點擊開燈箱放大）、縮圖列快速切換、設定主圖星號、刪除圖片、角色筆記展示。
- `CharacterPanel`：監聽 `characters:updated` 事件即時刷新，提供「彈出獨立懸浮窗」按鈕；在 `layout="float"` 寬螢幕時自動呈現左右分欄（清單＋大圖對照），窄螢幕時呈現卡片切換。

- [ ] **Step 4: 執行測試與編譯驗證**

Run:
```powershell
npm test; npm run build
```
Expected: 全部測試通過且編譯成功。

- [ ] **Step 5: Commit**

```powershell
git add src/features/characters src/features/reader/ReaderView.tsx; git commit -m "feat(characters): implement manual character reference panel with multi-image upload, drag-drop, and Ctrl+V paste"
```

---

### Task 9: 雙重懸浮視窗（迷你懸浮閱讀窗 + 獨立人物對照懸浮窗）與端對端驗收

**Files:**
- Create: `src/windows/MainWindow.tsx`
- Create: `src/windows/MiniReaderWindow.tsx`
- Create: `src/windows/CharacterFloatWindow.tsx`
- Modify: `src/App.tsx`

**Interfaces:**
- Consumes: `BookshelfView`, `ReaderView`, `CharacterPanel`, `api.*`, `THEMES`
- Produces: 依 `window.location.hash` 分發三個完整獨立視窗（`#/`、`#/mini-reader`、`#/character-float`）

- [ ] **Step 1: 實作 `MainWindow.tsx`、`MiniReaderWindow.tsx`、`CharacterFloatWindow.tsx` 與 `App.tsx`**

- `MiniReaderWindow`：
  - 無邊框圓角容器，背景套用目前主題色搭配 `rgba` 透明度（由 `settings.miniOpacity` 30%～100% 控制，文字維持清晰）。
  - 滑鼠移入視窗才淡入頂部拖曳列（`data-tauri-drag-region`、書名／章節、置頂開關、透明度滑桿、字號 `A-`/`A+`、開啟人物懸浮窗、返回主視窗、關閉）與底部翻頁進度條。
  - 支援滑鼠滾輪／鍵盤方向鍵翻頁，並即時同步進度到主視窗（`reader:progress-updated`），監聽 `book:active-changed` 與 `settings:updated`。
  - 移動或縮放視窗後（防抖 400ms）呼叫 `save_window_bounds('mini-reader', ...)`。
- `CharacterFloatWindow`：
  - 無邊框圓角透明容器，頂部懸停／常駐精簡拖曳列（目前跟隨書名、置頂開關、透明度滑桿、關閉）。
  - 自動監聽 `book:active-changed`，主視窗或迷你窗換書時立即切換為該書人物清單。
  - 內嵌 `<CharacterPanel bookId={activeBookId} layout="float" />`，同樣支援拖曳／`Ctrl+V` 貼圖與多圖大圖對照。
  - 移動或縮放視窗後自動記憶位置與大小。

- [ ] **Step 2: 執行全套自動化測試與正式建置**

Run:
```powershell
npm test; npm run build; $env:Path = "$env:USERPROFILE\.cargo\bin;$env:Path"; cargo test --manifest-path src-tauri/Cargo.toml
```
Expected: 前端 Vitest、前端 Vite/TS 建置、Rust `cargo test` 全部 PASS。

- [ ] **Step 3: 啟動 Tauri 桌面應用實機煙霧驗證**

Run:
```powershell
$env:Path = "$env:USERPROFILE\.cargo\bin;$env:Path"; npx tauri dev
```
驗證清單：
1. 主視窗開啟精裝書架，手動選取測試 TXT 與 EPUB 檔案／資料夾可正常匯入且原檔未被重複複製。
2. 進入橫排閱讀器：切換滾動／單頁／雙頁對開、6 套主題與字號、新增書籤與跳轉目錄。
3. 開啟人物對照側欄：新增角色並透過選檔／拖曳／`Ctrl+V` 置入多張圖片、切換主圖與放大檢視。
4. 點擊開啟「迷你懸浮閱讀窗」與「人物對照懸浮窗」：確認無邊框、置頂、透明度滑桿生效，且跨視窗翻頁與切書即時同步。

- [ ] **Step 4: Commit**

```powershell
git add src/windows src/App.tsx; git commit -m "feat(windows): implement mini floating reader and character reference floating window"
```

---

## Self-Review Checklist (Passed)

1. **Spec Coverage**：
   - 原地關聯手動選取檔案／資料夾 + 遺失重定位 → Task 2, 3, 4, 6
   - TXT 自動編碼偵測／手動切換／章節切分 + EPUB 插圖／封面／HTML 淨化 → Task 3, 7
   - 精裝書架 + 橫排滾動／單頁／雙頁對開 + 6 主題 + 目錄與書籤 → Task 5, 6, 7
   - 純手動人物對照（不更動內文）+ 一角多圖 + 選檔／拖曳／`Ctrl+V` 貼圖 → Task 2, 3, 8
   - 雙重懸浮視窗（迷你懸浮閱讀窗 + 獨立人物對照懸浮窗）+ 三視窗事件同步 + 邊界保護 → Task 4, 9
2. **Placeholder Scan**：無任何 TBD / TODO / 模糊佔位字眼。
3. **Type Consistency**：三個視窗 Label（`main`、`mini-reader`、`character-float`）與四個同步事件名稱（`book:active-changed`、`reader:progress-updated`、`characters:updated`、`settings:updated`）於所有 Task 完全一致。
