use std::collections::HashMap;

use rusqlite::{params, OptionalExtension, Row};
use uuid::Uuid;

use crate::db::models::{Character, CharacterImage, CharacterWithImages};
use crate::db::Database;
use crate::error::AppError;

fn map_character_row(row: &Row<'_>) -> rusqlite::Result<Character> {
    Ok(Character {
        id: row.get(0)?,
        book_id: row.get(1)?,
        name: row.get(2)?,
        alias: row.get(3)?,
        group_name: row.get(4)?,
        notes: row.get(5)?,
        sort_order: row.get(6)?,
        created_at: row.get(7)?,
        updated_at: row.get(8)?,
    })
}

fn map_character_image_row(row: &Row<'_>) -> rusqlite::Result<CharacterImage> {
    Ok(CharacterImage {
        id: row.get(0)?,
        character_id: row.get(1)?,
        image_path: row.get(2)?,
        label: row.get(3)?,
        is_primary: row.get::<_, i64>(4)? != 0,
        sort_order: row.get(5)?,
        created_at: row.get(6)?,
    })
}

impl Database {
    pub fn list_characters_with_images(
        &self,
        book_id: &str,
    ) -> Result<Vec<CharacterWithImages>, AppError> {
        let conn = self.conn()?;

        let mut char_stmt = conn.prepare(
            "SELECT id, book_id, name, alias, group_name, notes, sort_order, created_at, updated_at \
             FROM characters WHERE book_id = ?1 ORDER BY sort_order ASC, created_at ASC",
        )?;
        let characters: Vec<Character> = char_stmt
            .query_map(params![book_id], map_character_row)?
            .collect::<Result<Vec<_>, _>>()?;

        if characters.is_empty() {
            return Ok(Vec::new());
        }

        let mut img_stmt = conn.prepare(
            "SELECT ci.id, ci.character_id, ci.image_path, ci.label, ci.is_primary, ci.sort_order, ci.created_at \
             FROM character_images ci \
             INNER JOIN characters c ON c.id = ci.character_id \
             WHERE c.book_id = ?1 \
             ORDER BY ci.is_primary DESC, ci.sort_order ASC, ci.created_at ASC",
        )?;
        let mut images_by_char: HashMap<String, Vec<CharacterImage>> = HashMap::new();
        for img in img_stmt.query_map(params![book_id], map_character_image_row)? {
            let img = img?;
            images_by_char
                .entry(img.character_id.clone())
                .or_default()
                .push(img);
        }

        Ok(characters
            .into_iter()
            .map(|character| {
                let images = images_by_char.remove(&character.id).unwrap_or_default();
                CharacterWithImages { character, images }
            })
            .collect())
    }

    pub fn create_character(
        &self,
        book_id: &str,
        name: &str,
        alias: &str,
        group_name: &str,
        notes: &str,
    ) -> Result<Character, AppError> {
        let conn = self.conn()?;
        let id = Uuid::new_v4().to_string();
        let now = Self::now_millis();
        let group = if group_name.trim().is_empty() {
            "主要角色"
        } else {
            group_name
        };

        let sort_order: i64 = conn.query_row(
            "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM characters WHERE book_id = ?1",
            params![book_id],
            |row| row.get(0),
        )?;

        conn.execute(
            "INSERT INTO characters (id, book_id, name, alias, group_name, notes, sort_order, created_at, updated_at) \
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![id, book_id, name, alias, group, notes, sort_order, now, now],
        )?;

        Ok(Character {
            id,
            book_id: book_id.to_string(),
            name: name.to_string(),
            alias: alias.to_string(),
            group_name: group.to_string(),
            notes: notes.to_string(),
            sort_order,
            created_at: now,
            updated_at: now,
        })
    }

    pub fn update_character(
        &self,
        id: &str,
        name: &str,
        alias: &str,
        group_name: &str,
        notes: &str,
    ) -> Result<Character, AppError> {
        let conn = self.conn()?;
        let now = Self::now_millis();
        let group = if group_name.trim().is_empty() {
            "主要角色"
        } else {
            group_name
        };

        let changed = conn.execute(
            "UPDATE characters SET name = ?1, alias = ?2, group_name = ?3, notes = ?4, updated_at = ?5 WHERE id = ?6",
            params![name, alias, group, notes, now, id],
        )?;
        if changed == 0 {
            return Err(AppError::NotFound(format!("Character {id}")));
        }

        conn.query_row(
            "SELECT id, book_id, name, alias, group_name, notes, sort_order, created_at, updated_at \
             FROM characters WHERE id = ?1",
            params![id],
            map_character_row,
        )
        .map_err(AppError::from)
    }

    pub fn delete_character(&self, id: &str) -> Result<Vec<String>, AppError> {
        let mut conn = self.conn()?;
        let tx = conn.transaction()?;

        let image_paths = {
            let mut stmt =
                tx.prepare("SELECT image_path FROM character_images WHERE character_id = ?1")?;
            let rows = stmt.query_map(params![id], |row| row.get::<_, String>(0))?;
            let mut paths = Vec::new();
            for row in rows {
                paths.push(row?);
            }
            paths
        };

        let changed = tx.execute("DELETE FROM characters WHERE id = ?1", params![id])?;
        if changed == 0 {
            return Err(AppError::NotFound(format!("Character {id}")));
        }

        tx.commit()?;
        Ok(image_paths)
    }

    pub fn add_character_image(
        &self,
        character_id: &str,
        image_path: &str,
        label: &str,
        is_primary: bool,
    ) -> Result<CharacterImage, AppError> {
        let mut conn = self.conn()?;
        let tx = conn.transaction()?;

        let (existing_count, next_sort): (i64, i64) = tx.query_row(
            "SELECT COUNT(*), COALESCE(MAX(sort_order), -1) + 1 FROM character_images WHERE character_id = ?1",
            params![character_id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )?;

        let make_primary = is_primary || existing_count == 0;
        if make_primary {
            tx.execute(
                "UPDATE character_images SET is_primary = 0 WHERE character_id = ?1",
                params![character_id],
            )?;
        }

        let id = Uuid::new_v4().to_string();
        let created_at = Self::now_millis();
        let primary_flag = if make_primary { 1i64 } else { 0i64 };

        tx.execute(
            "INSERT INTO character_images (id, character_id, image_path, label, is_primary, sort_order, created_at) \
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                id,
                character_id,
                image_path,
                label,
                primary_flag,
                next_sort,
                created_at
            ],
        )?;

        tx.commit()?;

        Ok(CharacterImage {
            id,
            character_id: character_id.to_string(),
            image_path: image_path.to_string(),
            label: label.to_string(),
            is_primary: make_primary,
            sort_order: next_sort,
            created_at,
        })
    }

    pub fn set_primary_character_image(
        &self,
        character_id: &str,
        image_id: &str,
    ) -> Result<(), AppError> {
        let mut conn = self.conn()?;
        let tx = conn.transaction()?;

        let exists: Option<i64> = tx
            .query_row(
                "SELECT 1 FROM character_images WHERE id = ?1 AND character_id = ?2",
                params![image_id, character_id],
                |row| row.get(0),
            )
            .optional()?;
        if exists.is_none() {
            return Err(AppError::NotFound(format!("CharacterImage {image_id}")));
        }

        tx.execute(
            "UPDATE character_images SET is_primary = 0 WHERE character_id = ?1",
            params![character_id],
        )?;
        tx.execute(
            "UPDATE character_images SET is_primary = 1 WHERE id = ?1 AND character_id = ?2",
            params![image_id, character_id],
        )?;

        tx.commit()?;
        Ok(())
    }

    pub fn delete_character_image(&self, id: &str) -> Result<Option<String>, AppError> {
        let mut conn = self.conn()?;
        let tx = conn.transaction()?;

        let existing: Option<(String, String, i64)> = tx
            .query_row(
                "SELECT character_id, image_path, is_primary FROM character_images WHERE id = ?1",
                params![id],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .optional()?;

        let Some((character_id, image_path, is_primary)) = existing else {
            return Ok(None);
        };

        tx.execute("DELETE FROM character_images WHERE id = ?1", params![id])?;

        if is_primary != 0 {
            let next_primary_id: Option<String> = tx
                .query_row(
                    "SELECT id FROM character_images WHERE character_id = ?1 \
                     ORDER BY sort_order ASC, created_at ASC LIMIT 1",
                    params![character_id],
                    |row| row.get(0),
                )
                .optional()?;

            if let Some(next_id) = next_primary_id {
                tx.execute(
                    "UPDATE character_images SET is_primary = 1 WHERE id = ?1",
                    params![next_id],
                )?;
            }
        }

        tx.commit()?;
        Ok(Some(image_path))
    }
}
