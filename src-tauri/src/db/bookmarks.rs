use rusqlite::{params, Row};
use uuid::Uuid;

use crate::db::models::Bookmark;
use crate::db::Database;
use crate::error::AppError;

fn map_bookmark_row(row: &Row<'_>) -> rusqlite::Result<Bookmark> {
    Ok(Bookmark {
        id: row.get(0)?,
        book_id: row.get(1)?,
        chapter_index: row.get(2)?,
        chapter_title: row.get(3)?,
        progress_ratio: row.get(4)?,
        note: row.get(5)?,
        created_at: row.get(6)?,
    })
}

impl Database {
    pub fn list_bookmarks(&self, book_id: &str) -> Result<Vec<Bookmark>, AppError> {
        let conn = self.conn()?;
        let mut stmt = conn.prepare(
            "SELECT id, book_id, chapter_index, chapter_title, progress_ratio, note, created_at \
             FROM bookmarks WHERE book_id = ?1 ORDER BY created_at DESC",
        )?;
        let rows = stmt.query_map(params![book_id], map_bookmark_row)?;
        let mut bookmarks = Vec::new();
        for row in rows {
            bookmarks.push(row?);
        }
        Ok(bookmarks)
    }

    pub fn add_bookmark(
        &self,
        book_id: &str,
        chapter_index: i64,
        chapter_title: &str,
        progress_ratio: f64,
        note: &str,
    ) -> Result<Bookmark, AppError> {
        let conn = self.conn()?;
        let id = Uuid::new_v4().to_string();
        let created_at = Self::now_millis();
        let ratio = progress_ratio.clamp(0.0, 1.0);

        conn.execute(
            "INSERT INTO bookmarks (id, book_id, chapter_index, chapter_title, progress_ratio, note, created_at) \
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![id, book_id, chapter_index, chapter_title, ratio, note, created_at],
        )?;

        Ok(Bookmark {
            id,
            book_id: book_id.to_string(),
            chapter_index,
            chapter_title: chapter_title.to_string(),
            progress_ratio: ratio,
            note: note.to_string(),
            created_at,
        })
    }

    pub fn delete_bookmark(&self, id: &str) -> Result<(), AppError> {
        let conn = self.conn()?;
        let changed = conn.execute("DELETE FROM bookmarks WHERE id = ?1", params![id])?;
        if changed == 0 {
            return Err(AppError::NotFound(format!("Bookmark {id}")));
        }
        Ok(())
    }
}
