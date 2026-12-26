<div align="center">
  <img src="public/icon.png" alt="Novel Reader Icon" width="112" height="112" />
  <h1>Novel Reader</h1>
  <p><strong>輕量級 Windows 本地橫排小說閱讀器 — 原地書架、純手動人物對照、半透明迷你懸浮閱讀窗</strong></p>

  <p>
    <img src="https://img.shields.io/badge/Tauri-v2-24C8DB?logo=tauri&logoColor=white" alt="Tauri v2" />
    <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black" alt="React 19" />
    <img src="https://img.shields.io/badge/Rust-SQLite-DEA584?logo=rust&logoColor=black" alt="Rust + SQLite" />
    <img src="https://img.shields.io/badge/Platform-Windows%2010%2F11-0078D6?logo=windows&logoColor=white" alt="Windows" />
    <img src="https://img.shields.io/badge/License-MIT-green" alt="MIT License" />
  </p>

  <p>
    <a href="https://github.com/bigclublee/novel-reader/releases">📥 下載免安裝可攜版</a> •
    <a href="#-核心特色">✨ 核心特色</a> •
    <a href="#-介面預覽">📸 介面預覽</a> •
    <a href="#-快速開始">🚀 快速開始</a> •
    <a href="#-從原始碼建置">🛠️ 從原始碼建置</a>
  </p>
</div>

---

## ✨ 核心特色

- **📚 原地關聯精裝書架（不重複複製原書）**
  - 手動選取本地 `.txt` / `.epub` 檔案、整個書庫資料夾（支援遞迴掃描子資料夾）或直接拖曳匯入，自動依原資料夾結構分組。
  - 資料庫僅記錄原檔路徑，不佔用雙倍硬碟空間；若日後移動檔案，一鍵「重新定位」即可無縫保留閱讀進度、書籤與人物資料。

- **📖 三欄質感橫排閱讀介面**
  - 預設 **左「作品章節」／中「置中紙張閱讀頁」／右「人物對照」**，左右分隔線皆可自由拖曳調寬（180–440px，自動記憶）與一鍵收合。
  - 支援 **上下滾動／單頁翻頁／雙頁對開**、6 套護眼質感主題（純白、紙間奶白、米黃護眼、羊皮紙、深灰、純黑夜間）、字體／字號／行距／段距／邊距自訂。
  - **TXT** 自動偵測 UTF-8／Big5／GBK／GB18030（支援手動切換編碼）與繁簡中文章節自動切分；**EPUB** 支援封面與目錄解析、內嵌插圖燈箱放大與嚴格 HTML 淨化／CSP 安全防護。

- **🖼️ 純手動人物對照（自訂置入多張立繪）**
  - 絕不更動內文文字，保持純淨無干擾的閱讀畫面；按快捷鍵 `C` 即可快速收合／展開右側人物面板。
  - 依每本書獨立管理角色、別稱、分組與筆記，支援 **一角多圖** 與主圖切換。
  - 三種超順手置入圖片方式：**系統檔案選擇（多選）**、**直接拖曳圖片**、或截圖／複製後直接按 **`Ctrl+V` 貼上剪貼簿圖片**。

- **🪟 迷你懸浮閱讀窗**
  - 一鍵開啟無邊框、可置頂（Always-on-Top）、背景透明度 30%–100% 可調的迷你閱讀窗，滑鼠移入才顯示精簡控制列。
  - 單頁左右翻頁、與主視窗即時雙向同步閱讀進度，按 `Esc` 即可快速關閉。

- **🎒 輕量免安裝可攜模式**
  - Tauri v2 + Rust 編譯，免安裝壓縮檔僅約 **7 MB**，無外部 DLL 依賴。
  - 只要 `NovelReader.exe` 同層存在 `data/` 資料夾，所有資料庫（`reader.db`）、進度、書籤與人物圖片皆自動儲存在 `data/` 內，整個資料夾複製到其他硬碟或電腦即可無痛續用。

---

## 📸 介面預覽

| 精裝書架與資料夾分組 | 三欄閱讀與右側人物對照（TXT） |
| :---: | :---: |
| ![精裝書架與資料夾分組](docs/screenshots/Test%2002.png) | ![三欄閱讀與右側人物對照](docs/screenshots/Test%2005.png) |

| 置中紙張橫排閱讀介面 | EPUB 彩圖插畫顯示 |
| :---: | :---: |
| ![置中紙張橫排閱讀介面](docs/screenshots/Test%2003.png) | ![EPUB 彩圖插畫顯示](docs/screenshots/Test%2001.png) |

| EPUB 內文插圖閱讀 |
| :---: |
| ![EPUB 內文插圖閱讀](docs/screenshots/Test%2004.png) |

---

## 🚀 快速開始（Windows 免安裝版）

1. 前往 [Releases 頁面](https://github.com/bigclublee/novel-reader/releases) 下載最新版的 `NovelReader-v0.1.0-win-x64-portable.zip`。
2. 解壓縮至任意硬碟或資料夾。
3. 雙擊 **`NovelReader.exe`** 即可啟動使用（需 Windows 10 / 11 64-bit，系統內建 Microsoft Edge WebView2）。

### 常用快捷鍵

| 快捷鍵 | 功能 |
| :--- | :--- |
| `C` | 展開／收合右側「人物對照」欄 |
| `←` / `→` / `Space` | 翻頁模式下切換上一頁／下一頁 |
| `Ctrl+V` | 於人物編輯區或角色詳情頁直接貼上剪貼簿圖片 |
| `Esc` | 關閉圖片燈箱或迷你懸浮閱讀窗 |

---

## 🛠️ 從原始碼建置

### 環境需求
- [Node.js](https://nodejs.org/) 20+
- [Rust](https://www.rust-lang.org/)（MSVC 工具鏈）與 Visual Studio C++ Build Tools

### 開發與測試指令

```powershell
# 安裝前端相依套件
npm install

# 執行前端單元與整合測試（Vitest）
npm test

# 執行 Rust 後端單元測試
cargo test --manifest-path src-tauri/Cargo.toml

# 啟動桌面開發模式
npx tauri dev

# 建置獨立 Windows 執行檔（產出位於 src-tauri/target/release/novel-reader.exe）
npx tauri build --no-bundle
```

---

## 🙏 靈感與參考致謝

本專案在架構、書架質感與排版互動上參考了以下優秀的開源閱讀器專案：
- [hadc188/reader](https://github.com/hadc188/reader) — Tauri v2 單機本地優先桌面閱讀架構
- [mikufoxxx/Wenku8_Flutter](https://github.com/mikufoxxx/Wenku8_Flutter) — 精裝書架質感、雙頁對開與插圖閱讀體驗
- [Anxcye/anx-reader](https://github.com/Anxcye/anx-reader) — 護眼主題配色與書架進度管理
- [codedogQBY/ReadAny](https://github.com/codedogQBY/ReadAny) — 本地化角色與閱讀資料管理思維

---

## 📄 授權條款

本專案採用 [MIT License](LICENSE) 授權開源。
