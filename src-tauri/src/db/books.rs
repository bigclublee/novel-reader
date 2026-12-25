use rusqlite::{params, OptionalExtension, Row};
use uuid::Uuid;

use crate::db::models::{Book, BookMetadataUpdate, NewBook};
use crate::db::Database;
use crate::error::AppError;

const BOOK_SELECT_COLS: &str =
    "id, title, author, format, file_path, folder_group, cover_path, encoding, \
     total_chapters, current_chapter, progress_ratio, file_missing, added_at, last_read_at";

fn map_book_row(row: &Row<'_>) -> rusqlite::Result<Book> {
    Ok(Book {
        id: row.get(0)?,
        title: row.get(1)?,
        author: row.get(2)?,
        format: row.get(3)?,
        file_path: row.get(4)?,
        folder_group: row.get(5)?,
        cover_path: row.get(6)?,
        encoding: row.get(7)?,
        total_chapters: row.get(8)?,
        current_chapter: row.get(9)?,
        progress_ratio: row.get(10)?,
        file_missing: row.get::<_, i64>(11)? != 0,
        added_at: row.get(12)?,
        last_read_at: row.get(13)?,
    })
}

fn get_book_by_id(conn: &rusqlite::Connection, id: &str) -> Result<Book, AppError> {
    let sql = format!("SELECT {BOOK_SELECT_COLS} FROM books WHERE id = ?1");
    conn.query_row(&sql, params![id], map_book_row)
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("Book {id}")))
}

impl Database {
    pub fn upsert_book(&self, new_book: &NewBook) -> Result<Book, AppError> {
        let conn = self.conn()?;
        let existing_id: Option<String> = conn
            .query_row(
                "SELECT id FROM books WHERE file_path = ?1",
                params![new_book.file_path],
                |row| row.get(0),
            )
            .optional()?;

        if let Some(id) = existing_id {
            conn.execute("UPDATE books SET file_missing = 0 WHERE id = ?1", params![id])?;
            return get_book_by_id(&conn, &id);
        }

        let id = Uuid::new_v4().to_string();
        let added_at = Self::now_millis();
        let folder_group = if new_book.folder_group.trim().is_empty() {
            "未分類"
        } else {
            new_book.folder_group.as_str()
        };
        let encoding = if new_book.encoding.trim().is_empty() {
            "utf-8"
        } else {
            new_book.encoding.as_str()
        };

        conn.execute(
            "INSERT INTO books (
                id, title, author, format, file_path, folder_group, cover_path,
                encoding, total_chapters, current_chapter, progress_ratio,
                file_missing, added_at, last_read_at
            ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 0, 0.0, 0, ?10, NULL)",
            params![
                id,
                new_book.title,
                new_book.author,
                new_book.format,
                new_book.file_path,
                folder_group,
                new_book.cover_path,
                encoding,
                new_book.total_chapters,
                added_at,
            ],
        )?;

        get_book_by_id(&conn, &id)
    }

    pub fn list_books(&self) -> Result<Vec<Book>, AppError> {
        let conn = self.conn()?;
        let sql = format!(
            "SELECT {BOOK_SELECT_COLS} FROM books \
             ORDER BY COALESCE(last_read_at, added_at) DESC, added_at DESC"
        );
        let mut stmt = conn.prepare(&sql)?;
        let rows = stmt.query_map([], map_book_row)?;
        let mut books = Vec::new();
        for row in rows {
            books.push(row?);
        }
        Ok(books)
    }

    pub fn get_book(&self, id: &str) -> Result<Book, AppError> {
        let conn = self.conn()?;
        get_book_by_id(&conn, id)
    }

    pub fn update_book_progress(
        &self,
        id: &str,
        current_chapter: i64,
        progress_ratio: f64,
    ) -> Result<Book, AppError> {
        let conn = self.conn()?;
        let now = Self::now_millis();
        let ratio = progress_ratio.clamp(0.0, 1.0);
        let changed = conn.execute(
            "UPDATE books SET current_chapter = ?1, progress_ratio = ?2, last_read_at = ?3 WHERE id = ?4",
            params![current_chapter, ratio, now, id],
        )?;
        if changed == 0 {
            return Err(AppError::NotFound(format!("Book {id}")));
        }
        get_book_by_id(&conn, id)
    }

    pub fn update_book_total_chapters(
        &self,
        id: &str,
        total_chapters: i64,
    ) -> Result<(), AppError> {
        let conn = self.conn()?;
        let changed = conn.execute(
            "UPDATE books SET total_chapters = ?1 WHERE id = ?2",
            params![total_chapters, id],
        )?;
        if changed == 0 {
            return Err(AppError::NotFound(format!("Book {id}")));
        }
        Ok(())
    }

    pub fn update_book_metadata(
        &self,
        id: &str,
        update: &BookMetadataUpdate,
    ) -> Result<Book, AppError> {
        let conn = self.conn()?;
        let existing = get_book_by_id(&conn, id)?;

        let title = update.title.as_deref().unwrap_or(&existing.title);
        let author = update.author.as_deref().unwrap_or(&existing.author);
        let folder_group = update
            .folder_group
            .as_deref()
            .unwrap_or(&existing.folder_group);
        let cover_path: Option<&str> = match &update.cover_path {
            Some(Some(path)) => Some(path.as_str()),
            Some(None) => None,
            None => existing.cover_path.as_deref(),
        };

        conn.execute(
            "UPDATE books SET title = ?1, author = ?2, folder_group = ?3, cover_path = ?4 WHERE id = ?5",
            params![title, author, folder_group, cover_path, id],
        )?;

        get_book_by_id(&conn, id)
    }

    pub fn update_book_encoding(
        &self,
        id: &str,
        encoding: &str,
        total_chapters: i64,
    ) -> Result<Book, AppError> {
        let conn = self.conn()?;
        let changed = conn.execute(
            "UPDATE books SET encoding = ?1, total_chapters = ?2 WHERE id = ?3",
            params![encoding, total_chapters, id],
        )?;
        if changed == 0 {
            return Err(AppError::NotFound(format!("Book {id}")));
        }
        get_book_by_id(&conn, id)
    }

    pub fn relocate_book(&self, id: &str, new_file_path: &str) -> Result<Book, AppError> {
        let conn = self.conn()?;
        let changed = conn.execute(
            "UPDATE books SET file_path = ?1, file_missing = 0 WHERE id = ?2",
            params![new_file_path, id],
        )?;
        if changed == 0 {
            return Err(AppError::NotFound(format!("Book {id}")));
        }
        get_book_by_id(&conn, id)
    }

    pub fn mark_book_missing(&self, id: &str, missing: bool) -> Result<(), AppError> {
        let conn = self.conn()?;
        let flag = if missing { 1i64 } else { 0i64 };
        let changed = conn.execute(
            "UPDATE books SET file_missing = ?1 WHERE id = ?2",
            params![flag, id],
        )?;
        if changed == 0 {
            return Err(AppError::NotFound(format!("Book {id}")));
        }
        Ok(())
    }

    pub fn delete_book(&self, id: &str) -> Result<Vec<String>, AppError> {
        let mut conn = self.conn()?;
        let tx = conn.transaction()?;

        let image_paths = {
            let mut stmt = tx.prepare(
                "SELECT ci.image_path \
                 FROM character_images ci \
                 INNER JOIN characters c ON c.id = ci.character_id \
                 WHERE c.book_id = ?1",
            )?;
            let rows = stmt.query_map(params![id], |row| row.get::<_, String>(0))?;
            let mut paths = Vec::new();
            for row in rows {
                paths.push(row?);
            }
            paths
        };

        let changed = tx.execute("DELETE FROM books WHERE id = ?1", params![id])?;
        if changed == 0 {
            return Err(AppError::NotFound(format!("Book {id}")));
        }

        tx.commit()?;
        Ok(image_paths)
    }
}
