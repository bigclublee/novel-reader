# Novel Reader 設計規格書

- **日期**：2026-12-25
- **目標平台**：Windows 桌面原生應用（Tauri v2 架構，具跨平台擴充性）
- **技術棧**：Tauri v2（Rust）+ React 19 + TypeScript + Vite + Tailwind CSS + SQLite（`rusqlite`）
- **參考專案**：
  - `hadc188/reader`（Tauri v2 單機本地優先架構、閱讀排版自由度）
  - `mikufoxxx/Wenku8_Flutter`（精裝書架質感、雙頁對開、插圖閱讀體驗）
  - `Anxcye/anx-reader`（主題配色、書架管理與閱讀進度）
  - `codedogQBY/ReadAny`（本地知識／角色資料管理概念）

---

## 1. 產品定位與核心目標

打造一款**本地優先、輕量原生、內文純淨**的橫排桌面小說閱讀器，核心聚焦於：
1. **尊重使用者本機書庫結構**：手動選取本地 TXT／EPUB 檔案或整個資料夾原地關聯，不強制重複複製整本小說。
2. **精裝質感橫排閱讀體驗**：支援單頁／雙頁對開、上下滾動／左右翻頁、精緻護眼主題、系統字體、目錄與書籤。
3. **純手動人物對照（自訂置入圖片）**：不更動小說內文文字，透過閱讀器側欄或獨立懸浮窗管理每本書的角色、分組、筆記與多張自訂立繪／圖片（選檔、拖曳、`Ctrl+V` 貼上）。
4. **雙重系統級懸浮視窗**：支援可置頂、無邊框、半透明的「迷你懸浮閱讀窗」與「人物對照懸浮窗」，並與主視窗即時同步狀態。

### 明確排除範圍（v1 YAGNI）
- 不含直排（縱書）排版模式（使用者書庫皆為橫排）。
- 不含內文人名自動標記／高亮（保持內文純淨）。
- 不含線上書源爬蟲、雲端帳號同步、AI 對話／向量檢索與語音聽書（TTS）。

---

## 2. 系統架構與三視窗模型

應用程式由單一 Rust 核心與單一 React 前端建置包構成，透過 Tauri v2 `WebviewWindow` 依路由掛載三個視窗：

| 視窗 Label | 前端路由 | 視窗特性 | 職責 |
|---|---|---|---|
| `main` | `/#/` 與 `/#/reader/:bookId` | 標準視窗、最小寬高限制 | 精裝書架、資料夾管理、完整橫排閱讀器、可收合人物對照側欄 |
| `mini-reader` | `/#/mini-reader` | `decorations: false`、`transparent: true`、可切換 `alwaysOnTop`、記憶位置與大小 | 桌面迷你懸浮閱讀窗，支援透明度滑桿、精簡翻頁／滾動與一鍵返回主視窗 |
| `character-float` | `/#/character-float` | `decorations: false`、`transparent: true`、可切換 `alwaysOnTop`、可自由縮放、記憶位置與大小 | 獨立人物對照懸浮窗，自動跟隨目前閱讀書籍，支援瀏覽多圖、筆記與直接新增／貼圖 |

### 跨視窗同步機制（Single Source of Truth）
- **Rust 後端為唯一資料權威**：所有狀態變更（進度、切書、書籤、角色與圖片、主題設定）一律經由 Tauri `invoke` 指令寫入 SQLite。
- **事件廣播**：寫入完成後，Rust 呼叫 `app.emit(...)` 廣播以下事件給所有活躍視窗：
  - `book:active-changed`：`{ bookId }`（主視窗或迷你窗切書時，人物懸浮窗自動切換角色清單）
  - `reader:progress-updated`：`{ bookId, chapterIndex, scrollRatio, pageIndex }`（主視窗與迷你閱讀窗雙向即時同步進度）
  - `characters:updated`：`{ bookId }`（側欄與人物懸浮窗即時同步新增／編輯／刪圖）
  - `settings:updated`：`AppSettings`（主題、字體、透明度等設定全域即時生效）

---

## 3. 資料儲存與資料庫設計

所有應用資料集中儲存於本機應用資料目錄（Windows：`%APPDATA%/com.novelreader.app/`）：
- `library.db`：SQLite 資料庫（開啟 WAL 模式與外鍵約束）。
- `covers/`：擷取自 EPUB 或使用者自訂的書籍封面快取圖。
- `characters/`：使用者置入的人物圖片（複製並以 UUID 命名儲存，防止原檔移動或刪除導致破圖）。
- `epub-cache/<book_id>/`：EPUB 內嵌插圖解壓快取（僅快取圖片資源，不重複複製原檔）。

### 原地關聯策略（不複製原書）
- 使用者透過檔案對話框手動選取單本／多本檔案，或選取本機資料夾（可選擇包含子資料夾）。
- 資料庫僅記錄 `file_path`（原檔絕對路徑）與 `folder_group`（所屬資料夾名稱／路徑分類）。
- 支援單筆或整批重新掃描資料夾以匯入新書，不重複匯入相同 `file_path`。

### SQLite 資料表 Schema

```sql
CREATE TABLE books (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  author TEXT NOT NULL DEFAULT '',
  format TEXT NOT NULL CHECK(format IN ('txt', 'epub')),
  file_path TEXT NOT NULL UNIQUE,
  folder_group TEXT NOT NULL DEFAULT '未分類',
  cover_path TEXT,
  encoding TEXT NOT NULL DEFAULT 'utf-8',
  total_chapters INTEGER NOT NULL DEFAULT 0,
  current_chapter INTEGER NOT NULL DEFAULT 0,
  progress_ratio REAL NOT NULL DEFAULT 0.0,
  file_missing INTEGER NOT NULL DEFAULT 0,
  added_at INTEGER NOT NULL,
  last_read_at INTEGER
);

CREATE TABLE bookmarks (
  id TEXT PRIMARY KEY,
  book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  chapter_index INTEGER NOT NULL,
  chapter_title TEXT NOT NULL,
  progress_ratio REAL NOT NULL DEFAULT 0.0,
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);

CREATE TABLE characters (
  id TEXT PRIMARY KEY,
  book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  alias TEXT NOT NULL DEFAULT '',
  group_name TEXT NOT NULL DEFAULT '主要角色',
  notes TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE character_images (
  id TEXT PRIMARY KEY,
  character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  image_path TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  is_primary INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
```

---

## 4. 核心功能模組設計

### 4.1 精裝書架與資料夾管理
- **左側導覽**：
  - 內建視圖：「全部書籍」「最近閱讀」。
  - 資料夾分組：自動依匯入時的 `folder_group` 呈現，支援手動新增／重新命名自訂分組與篩選。
- **匯入操作**：
  - 「選取書籍檔案」（多選 `.txt` / `.epub`）。
  - 「選取書籍資料夾」（選取本機目錄，遞迴掃描 `.txt` / `.epub`，依所屬目錄建立分組）。
  - 視窗拖曳檔案／資料夾直接匯入。
- **書封卡片**：精裝立體質感書封（EPUB 自動提取封面；TXT 依書名產生雅致書封並支援手動換圖）、顯示閱讀進度條、缺失檔案狀態標籤與右鍵選單（重定位檔案、編輯書訊、移除書架）。

### 4.2 TXT 與 EPUB 解析模組（Rust 後端）
- **TXT 解析引擎**：
  - 使用 `chardetng` + `encoding_rs` 自動偵測編碼（支援 UTF-8、UTF-16、Big5、GBK、GB18030），並允許使用者在閱讀介面手動切換編碼重新解析。
  - 內建中文章節標題 Regex（涵蓋 `第[零一二三四五六七八九十百千萬0-9]+[章回節卷集部篇]`、`序章`、`楔子`、`尾聲`、`番外`、`Chapter \d+` 等）；若全書無匹配章節，自動依每 8,000 字切分虛擬章節。
  - 採按需讀取（回傳章節目錄與指定章節內容），避免一次將數十 MB 的 TXT 全數送往前端造成卡頓。
- **EPUB 解析引擎**：
  - 使用 `zip` + XML/HTML 解析讀取 `META-INF/container.xml`、OPF（書訊、封面、spine）、NCX／EPUB3 NAV 目錄。
  - 提取章節 HTML，經白名單淨化（移除 `<script>`、`<iframe>`、inline event handlers）並將圖片路徑改寫為 Tauri `asset://` 協議指向 `epub-cache/<book_id>/`。
  - 圖片點擊可開啟燈箱放大檢視。

### 4.3 橫排閱讀器與排版引擎
- **排版模式**：
  - **上下滾動模式**：平滑捲動，章節底端可點選或自動載入下一章。
  - **左右翻頁模式（單頁／雙頁對開）**：使用 CSS Multi-column Layout（`column-width` / `column-count`）精確計算總頁數與目前頁碼；寬視窗自動或手動啟用左右雙頁對開（仿實體書中縫陰影質感）。
  - 操作方式：支援鍵盤（`←`/`→`、`Space`、`PageUp`/`PageDown`）、滑鼠滾輪翻頁與點擊畫面左右兩側翻頁。
- **主題與排版設定**：
  - 內建 6 款質感主題：純白日間、紙間奶白（`#F8F5F0`）、米黃護眼（`#F4ECD8`）、羊皮紙（`#EDE0C8`）、深灰護眼（`#2B2D30`）、純黑夜間（`#121212`）。
  - 自訂項目：系統字體（透過 Rust 列舉 Windows 已安裝字體或手動指定常用中文字體）、字號（12–36px）、行距（1.4–2.4）、段距、左右邊距與最大內文寬度。
- **目錄與書籤**：左側滑出抽屜切換「目錄」與「書籤」，可為目前位置新增含備註的書籤並一鍵跳轉。

### 4.4 人物對照系統（純手動、不更動內文）
- **雙入口**：主閱讀器右側可收合抽屜（快捷鍵 `C`），以及一鍵彈出為獨立 `character-float` 懸浮視窗。
- **角色卡片管理**：
  - 欄位：姓名、別稱／頭銜、分組（如「主要角色」「配角」「敵對陣營」等自由輸入）、人物簡介與閱讀筆記。
  - 檢索：關鍵字即時搜尋（姓名／別稱／筆記）＋分組頁籤篩選。
- **三種置入圖片方式**：
  1. 系統檔案選擇器（支援 `.png` / `.jpg` / `.jpeg` / `.webp` / `.gif`）。
  2. 直接拖曳本機圖片檔至角色編輯區或卡片。
  3. 於角色編輯區按 `Ctrl+V` 直接貼上系統剪貼簿中的圖片（由前端讀取 Clipboard Blob 並經由 Tauri 指令存檔至 `characters/`）。
- **一角多圖瀏覽**：每位角色可擁有任意數量圖片並加上標籤（如「常服」「戰鬥」「原畫」），可設定主頭像、左右切換大圖預覽與點擊燈箱放大。

### 4.5 雙重懸浮視窗互動規格
- **迷你懸浮閱讀窗（`mini-reader`）**：
  - **無邊框與透明背景**：預設半透明圓角卡片（可透過滑桿調整背景不透明度 30%～100%），文字保持清晰可讀。
  - **置頂切換**：一鍵切換 Always-on-Top（預設開啟）。
  - **沉浸式隱藏控制列**：滑鼠未移入時僅顯示乾淨正文；滑鼠懸停於視窗頂／底部時淡入精簡工具列（拖曳握把、章節進度、字號微調、透明度滑桿、置頂開關、開啟人物懸浮窗、返回主視窗、關閉）。
  - **快捷操作**：支援滑鼠滾輪捲動／翻頁、方向鍵翻頁；關閉迷你視窗時自動儲存最後視窗位置、大小與閱讀進度。
- **人物對照懸浮窗（`character-float`）**：
  - **無邊框、置頂與透明度**：同樣支援 Always-on-Top 開關、透明度調整與自由縮放。
  - **自動跟隨書籍**：監聽 `book:active-changed`，主視窗或迷你窗換書時立即切換顯示對應書籍的角色。
  - **雙版面自適應**：視窗較窄時呈現「角色列表 → 點選展開大圖與筆記」；視窗拉寬時自動切換為「左側角色清單＋右側大圖立繪與筆記對照」。
  - **即時編輯**：支援直接在懸浮窗內新增角色、拖曳圖片或 `Ctrl+V` 貼圖。

---

## 5. 錯誤處理與邊界情況

1. **原書檔案遺失或被移動**：
   - 開啟書籍或啟動掃描時檢查 `Path::exists()`；若遺失，將 `file_missing` 標記為 `1`，書架顯示「檔案遺失」徽章並提供「重新定位檔案」對話框，更新 `file_path` 後完整保留原閱讀進度、書籤與人物對照。
2. **編碼亂碼與損毀檔案**：
   - TXT 偵測編碼有誤時，閱讀器工具列提供手動編碼切換（UTF-8 / Big5 / GBK / UTF-16）並寫回 `books.encoding`。
   - EPUB 若有部分章節或圖片損毀，記錄警告並以佔位區塊取代損毀元素，不中斷整本書的閱讀。
3. **超大圖片與無效格式**：
   - 僅接受 PNG / JPG / WebP / GIF；超過 15 MB 的圖片在存入前提示使用者或自動壓縮／縮放至合理尺寸（最大邊 2400px），確保多圖切換流暢。
4. **視窗邊界保護**：
   - 還原記憶的懸浮視窗座標前，檢查該座標是否仍在目前連接的螢幕範圍內，避免外接螢幕拔除後視窗跑出畫面外。

---

## 6. 模組切分與目錄結構

```text
Novel Reader/
├── src/                          # React + TypeScript 前端
│   ├── windows/
│   │   ├── MainWindow.tsx        # 主視窗（書架 + 閱讀器）
│   │   ├── MiniReaderWindow.tsx  # 迷你懸浮閱讀窗
│   │   └── CharacterFloatWindow.tsx # 人物對照懸浮窗
│   ├── features/
│   │   ├── bookshelf/            # 書架、資料夾分組、匯入與重定位
│   │   ├── reader/               # 橫排渲染（滾動/單雙頁）、主題、目錄、書籤
│   │   ├── characters/           # 人物清單、大圖預覽、拖曳/貼上圖片編輯器
│   │   └── settings/             # 排版與懸浮視窗設定狀態
│   ├── lib/
│   │   ├── tauri.ts              # 強型別 invoke 與 event 封裝
│   │   └── themes.ts             # 6 套內建質感主題定義
│   └── types/                    # 前後端共用 TypeScript 介面
├── src-tauri/                    # Rust + Tauri v2 後端
│   ├── src/
│   │   ├── db/                   # SQLite 初始化、遷移與 Repository（books/bookmarks/characters/settings）
│   │   ├── parsers/              # txt.rs（編碼與章節切分）、epub.rs（解壓、目錄與安全淨化）
│   │   ├── services/             # image_store.rs（角色圖片存取與清理）、scanner.rs（資料夾掃描）
│   │   ├── commands/             # Tauri command 介面層
│   │   └── windows.rs            # 多視窗建立、置頂、透明度與位置記憶管理
│   └── tauri.conf.json
└── docs/superpowers/specs/       # 設計規格書
```

---

## 7. 測試與驗證策略

- **Rust 後端單元測試（`cargo test`）**：
  - `parsers::txt`：UTF-8 / Big5 / GBK 編碼偵測、標準中文章節切分、無章節自動分段。
  - `parsers::epub`：測試最小合法 EPUB 的目錄、章節、封面、插圖抽取與 `<script>` 淨化。
  - `db::*`：書架匯入去重、缺失檔案重定位保留進度與人物、人物多圖與主圖切換、串聯刪除清理。
- **前端單元測試（`vitest`）**：
  - 排版分頁計算與主題套用邏輯。
  - 人物搜尋、分組篩選與多圖切換狀態。
  - 資料夾分組書架過濾與排序邏輯。
- **端對端實機驗收**：
  - 實際載入本地 TXT（Big5/UTF-8）與含插圖 EPUB 驗證單頁／雙頁與滾動／翻頁切換。
  - 驗證人物選檔／拖曳／`Ctrl+V` 貼圖與多圖切換。
  - 驗證三視窗同時開啟時的進度同步、切書同步、置頂開關、透明度調整與位置記憶。
