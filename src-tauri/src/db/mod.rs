pub mod bookmarks;
pub mod books;
pub mod characters;
pub mod models;
pub mod settings;

use std::path::Path;
use std::sync::{Mutex, MutexGuard};

use rusqlite::Connection;

use crate::error::AppError;

const SCHEMA_SQL: &str = r#"
CREATE TABLE IF NOT EXISTS books (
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

CREATE TABLE IF NOT EXISTS bookmarks (
    id TEXT PRIMARY KEY,
    book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    chapter_index INTEGER NOT NULL,
    chapter_title TEXT NOT NULL,
    progress_ratio REAL NOT NULL DEFAULT 0.0,
    note TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS characters (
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

CREATE TABLE IF NOT EXISTS character_images (
    id TEXT PRIMARY KEY,
    character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    image_path TEXT NOT NULL,
    label TEXT NOT NULL DEFAULT '',
    is_primary INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_bookmarks_book_id ON bookmarks(book_id);
CREATE INDEX IF NOT EXISTS idx_characters_book_id ON characters(book_id);
CREATE INDEX IF NOT EXISTS idx_character_images_character_id ON character_images(character_id);
"#;

pub struct Database {
    conn: Mutex<Connection>,
}

impl Database {
    pub fn open(path: &Path) -> Result<Self, AppError> {
        if let Some(parent) = path.parent() {
            if !parent.as_os_str().is_empty() {
                std::fs::create_dir_all(parent)?;
            }
        }
        let conn = Connection::open(path)?;
        conn.pragma_update(None, "journal_mode", "WAL")?;
        Self::init_connection(conn)
    }

    pub fn open_in_memory() -> Result<Self, AppError> {
        let conn = Connection::open_in_memory()?;
        Self::init_connection(conn)
    }

    fn init_connection(conn: Connection) -> Result<Self, AppError> {
        conn.pragma_update(None, "foreign_keys", "ON")?;
        conn.execute_batch(SCHEMA_SQL)?;
        Ok(Self {
            conn: Mutex::new(conn),
        })
    }

    pub(crate) fn conn(&self) -> Result<MutexGuard<'_, Connection>, AppError> {
        self.conn
            .lock()
            .map_err(|e| AppError::Lock(e.to_string()))
    }

    pub(crate) fn now_millis() -> i64 {
        chrono::Utc::now().timestamp_millis()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::models::{AppSettings, BookMetadataUpdate, NewBook, WindowBounds};

    struct TestTempDir(std::path::PathBuf);

    impl TestTempDir {
        fn new() -> Self {
            let dir = std::env::temp_dir()
                .join(format!("novel-reader-db-test-{}", uuid::Uuid::new_v4()));
            std::fs::create_dir_all(&dir).expect("create temp test dir");
            Self(dir)
        }

        fn path(&self) -> &Path {
            &self.0
        }
    }

    impl Drop for TestTempDir {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    fn sample_new_book(path: &str) -> NewBook {
        NewBook {
            title: "凡人修仙傳".to_string(),
            author: "忘語".to_string(),
            format: "txt".to_string(),
            file_path: path.to_string(),
            folder_group: "仙俠".to_string(),
            cover_path: None,
            encoding: "utf-8".to_string(),
            total_chapters: 120,
        }
    }

    #[test]
    fn book_upsert_dedup_progress_and_relocate_preserve_data() {
        let db = Database::open_in_memory().expect("open in-memory db");

        let created = db
            .upsert_book(&sample_new_book("C:/novels/fanren.txt"))
            .expect("insert book");
        assert_eq!(created.title, "凡人修仙傳");
        assert_eq!(created.current_chapter, 0);
        assert!(!created.file_missing);
        assert!(created.last_read_at.is_none());

        // Update progress, metadata, encoding, total_chapters
        let progressed = db
            .update_book_progress(&created.id, 12, 0.42)
            .expect("update progress");
        assert_eq!(progressed.current_chapter, 12);
        assert!((progressed.progress_ratio - 0.42).abs() < 1e-9);
        assert!(progressed.last_read_at.is_some());

        db.update_book_total_chapters(&created.id, 150)
            .expect("update total chapters");
        let enc_updated = db
            .update_book_encoding(&created.id, "gb18030", 155)
            .expect("update encoding");
        assert_eq!(enc_updated.encoding, "gb18030");
        assert_eq!(enc_updated.total_chapters, 155);

        let meta_updated = db
            .update_book_metadata(
                &created.id,
                &BookMetadataUpdate {
                    title: Some("凡人修仙傳（修訂版）".to_string()),
                    author: None,
                    folder_group: Some("經典".to_string()),
                    cover_path: Some(Some("covers/fanren.jpg".to_string())),
                },
            )
            .expect("update metadata");
        assert_eq!(meta_updated.title, "凡人修仙傳（修訂版）");
        assert_eq!(meta_updated.author, "忘語");
        assert_eq!(meta_updated.folder_group, "經典");
        assert_eq!(meta_updated.cover_path.as_deref(), Some("covers/fanren.jpg"));

        // Clear cover_path via Some(None)
        let cover_cleared = db
            .update_book_metadata(
                &created.id,
                &BookMetadataUpdate {
                    cover_path: Some(None),
                    ..Default::default()
                },
            )
            .expect("clear cover");
        assert!(cover_cleared.cover_path.is_none());

        // Add character to verify preservation across dedup & relocate
        let ch = db
            .create_character(&created.id, "韓立", "韓老魔", "主要角色", "謹慎修仙")
            .expect("create character");

        // Mark missing, then upsert same file_path -> dedup clears file_missing and preserves progress
        db.mark_book_missing(&created.id, true)
            .expect("mark missing");
        assert!(db.get_book(&created.id).expect("get book").file_missing);

        let deduped = db
            .upsert_book(&sample_new_book("C:/novels/fanren.txt"))
            .expect("dedup upsert");
        assert_eq!(deduped.id, created.id);
        assert!(!deduped.file_missing);
        assert_eq!(deduped.current_chapter, 12);
        assert!((deduped.progress_ratio - 0.42).abs() < 1e-9);
        assert_eq!(deduped.title, "凡人修仙傳（修訂版）");

        // Mark missing again and relocate to a new path -> preserves progress & characters
        db.mark_book_missing(&created.id, true)
            .expect("mark missing again");
        let relocated = db
            .relocate_book(&created.id, "D:/archive/fanren.txt")
            .expect("relocate book");
        assert_eq!(relocated.id, created.id);
        assert_eq!(relocated.file_path, "D:/archive/fanren.txt");
        assert!(!relocated.file_missing);
        assert_eq!(relocated.current_chapter, 12);
        assert!((relocated.progress_ratio - 0.42).abs() < 1e-9);

        let chars = db
            .list_characters_with_images(&created.id)
            .expect("list chars");
        assert_eq!(chars.len(), 1);
        assert_eq!(chars[0].character.id, ch.id);

        let books = db.list_books().expect("list books");
        assert_eq!(books.len(), 1);
    }

    #[test]
    fn bookmarks_crud_and_cascade_delete_on_book() {
        let db = Database::open_in_memory().expect("open in-memory db");
        let book = db
            .upsert_book(&sample_new_book("C:/novels/b1.txt"))
            .expect("insert book");

        let bm1 = db
            .add_bookmark(&book.id, 3, "第三章 離家", 0.25, "伏筆")
            .expect("add bm1");
        let bm2 = db
            .add_bookmark(&book.id, 10, "第十章 築基", 0.8, "突破成功")
            .expect("add bm2");

        let list = db.list_bookmarks(&book.id).expect("list bookmarks");
        assert_eq!(list.len(), 2);

        db.delete_bookmark(&bm1.id).expect("delete bm1");
        let list_after = db.list_bookmarks(&book.id).expect("list after delete");
        assert_eq!(list_after.len(), 1);
        assert_eq!(list_after[0].id, bm2.id);

        // Delete book -> cascades bookmarks
        let deleted_imgs = db.delete_book(&book.id).expect("delete book");
        assert!(deleted_imgs.is_empty());
        assert!(db.list_bookmarks(&book.id).expect("empty bookmarks").is_empty());
        assert!(db.get_book(&book.id).is_err());
    }

    #[test]
    fn characters_multi_image_primary_rules_and_cascade_cleanup() {
        let db = Database::open_in_memory().expect("open in-memory db");
        let book = db
            .upsert_book(&sample_new_book("C:/novels/c1.epub"))
            .expect("insert book");

        let c1 = db
            .create_character(&book.id, "南宮婉", "婉兒", "主要角色", "掩月宗長老")
            .expect("create c1");
        let c1_updated = db
            .update_character(&c1.id, "南宮婉", "南宮仙子", "主要角色", "掩月宗長老、道侶")
            .expect("update c1");
        assert_eq!(c1_updated.alias, "南宮仙子");

        // First image auto-becomes primary even if is_primary == false
        let img1 = db
            .add_character_image(&c1.id, "chars/img1.png", "初見", false)
            .expect("add img1");
        assert!(img1.is_primary);

        // Second image with is_primary == false stays non-primary
        let img2 = db
            .add_character_image(&c1.id, "chars/img2.png", "結丹", false)
            .expect("add img2");
        assert!(!img2.is_primary);

        // Third image with is_primary == true takes over primary
        let img3 = db
            .add_character_image(&c1.id, "chars/img3.png", "元嬰", true)
            .expect("add img3");
        assert!(img3.is_primary);

        let list = db
            .list_characters_with_images(&book.id)
            .expect("list chars");
        assert_eq!(list.len(), 1);
        let primaries: Vec<&str> = list[0]
            .images
            .iter()
            .filter(|i| i.is_primary)
            .map(|i| i.id.as_str())
            .collect();
        assert_eq!(primaries, vec![img3.id.as_str()]);

        // Explicitly toggle primary to img2
        db.set_primary_character_image(&c1.id, &img2.id)
            .expect("set primary img2");
        let list = db.list_characters_with_images(&book.id).expect("list");
        let primaries: Vec<&str> = list[0]
            .images
            .iter()
            .filter(|i| i.is_primary)
            .map(|i| i.id.as_str())
            .collect();
        assert_eq!(primaries, vec![img2.id.as_str()]);

        // Delete primary image (img2) -> promotes another image to primary & returns path
        let removed_path = db
            .delete_character_image(&img2.id)
            .expect("delete primary img");
        assert_eq!(removed_path.as_deref(), Some("chars/img2.png"));

        let list = db.list_characters_with_images(&book.id).expect("list");
        assert_eq!(list[0].images.len(), 2);
        let primary_count = list[0].images.iter().filter(|i| i.is_primary).count();
        assert_eq!(primary_count, 1);

        // Add second character with an image, then delete character directly
        let c2 = db
            .create_character(&book.id, "曲魂", "", "配角", "傀儡")
            .expect("create c2");
        db.add_character_image(&c2.id, "chars/quhun.png", "外觀", true)
            .expect("add quhun img");
        let c2_paths = db.delete_character(&c2.id).expect("delete c2");
        assert_eq!(c2_paths, vec!["chars/quhun.png".to_string()]);

        // Delete book -> returns remaining character image paths and cascades
        let mut book_deleted_paths = db.delete_book(&book.id).expect("delete book");
        book_deleted_paths.sort();
        assert_eq!(
            book_deleted_paths,
            vec!["chars/img1.png".to_string(), "chars/img3.png".to_string()]
        );
        assert!(db
            .list_characters_with_images(&book.id)
            .expect("empty chars")
            .is_empty());
    }

    #[test]
    fn settings_defaults_and_roundtrip_persistence() {
        let dir = TestTempDir::new();
        let db_path = dir.path().join("nested").join("reader.db");

        {
            let db = Database::open(&db_path).expect("open file db");
            let defaults = db.get_settings().expect("get default settings");
            assert_eq!(defaults, AppSettings::default());
            assert_eq!(defaults.theme, "cream");
            assert_eq!(defaults.reading_mode, "scroll");
            assert_eq!(defaults.font_size, 18);
            assert!((defaults.line_height - 1.8).abs() < 1e-9);
            assert_eq!(defaults.paragraph_spacing, 14);
            assert_eq!(defaults.page_padding, 48);
            assert_eq!(defaults.max_width, 860);
            assert!((defaults.mini_opacity - 0.92).abs() < 1e-9);
            assert!(defaults.mini_always_on_top);
            assert_eq!(defaults.mini_font_size, 15);
            assert!(defaults.mini_bounds.is_none());
            assert!((defaults.char_float_opacity - 0.95).abs() < 1e-9);
            assert!(defaults.char_float_always_on_top);
            assert!(defaults.char_float_bounds.is_none());

            let mut custom = defaults;
            custom.theme = "dark".to_string();
            custom.reading_mode = "dual".to_string();
            custom.font_size = 22;
            custom.mini_bounds = Some(WindowBounds {
                x: 100,
                y: 200,
                width: 420,
                height: 180,
            });
            custom.char_float_bounds = Some(WindowBounds {
                x: 800,
                y: 120,
                width: 360,
                height: 520,
            });

            db.save_settings(&custom).expect("save settings");
            let loaded = db.get_settings().expect("load settings");
            assert_eq!(loaded, custom);
        }

        // Reopen file DB to verify persistence across sessions
        let db2 = Database::open(&db_path).expect("reopen file db");
        let persisted = db2.get_settings().expect("load persisted settings");
        assert_eq!(persisted.theme, "dark");
        assert_eq!(persisted.reading_mode, "dual");
        assert_eq!(persisted.font_size, 22);
        assert_eq!(
            persisted.mini_bounds,
            Some(WindowBounds {
                x: 100,
                y: 200,
                width: 420,
                height: 180,
            })
        );
    }

    #[test]
    fn json_serialization_uses_camel_case() {
        let settings = AppSettings::default();
        let val = serde_json::to_value(&settings).expect("serialize settings");
        assert!(val.get("readingMode").is_some());
        assert!(val.get("fontFamily").is_some());
        assert!(val.get("miniAlwaysOnTop").is_some());
        assert!(val.get("charFloatOpacity").is_some());

        let err = AppError::NotFound("book-1".to_string());
        let err_json = serde_json::to_value(&err).expect("serialize AppError");
        assert_eq!(err_json, serde_json::json!("Not found: book-1"));
    }
}
