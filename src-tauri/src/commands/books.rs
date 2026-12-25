use std::path::{Path, PathBuf};

use tauri::{AppHandle, Emitter, State};
use uuid::Uuid;

use crate::commands::{
    ActiveBookPayload, ProgressUpdatedPayload, EVENT_ACTIVE_BOOK_CHANGED, EVENT_PROGRESS_UPDATED,
};
use crate::db::models::{Book, BookMetadataUpdate, Bookmark, NewBook};
use crate::error::AppError;
use crate::parsers::{self, ChapterContent, ChapterSummary};
use crate::services::image_store;
use crate::services::scanner::{scan_paths, ScannedFile};
use crate::AppState;

fn normalize_display_path(path: &Path) -> String {
    let resolved = std::fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
    let s = resolved.to_string_lossy().into_owned();
    s.strip_prefix(r"\\?\").unwrap_or(&s).to_string()
}

fn is_path_inside_dir(file_path: &str, dir: &Path) -> bool {
    let file_norm = normalize_display_path(Path::new(file_path));
    let dir_norm = normalize_display_path(dir);
    if cfg!(windows) {
        Path::new(&file_norm.to_ascii_lowercase())
            .starts_with(Path::new(&dir_norm.to_ascii_lowercase()))
    } else {
        Path::new(&file_norm).starts_with(Path::new(&dir_norm))
    }
}

fn rename_or_move_file(from: &Path, to: &Path) -> Result<(), AppError> {
    if from == to {
        return Ok(());
    }
    if std::fs::rename(from, to).is_err() {
        std::fs::copy(from, to)?;
        let _ = std::fs::remove_file(from);
    }
    Ok(())
}

fn import_scanned_files(
    state: &AppState,
    scanned: Vec<ScannedFile>,
) -> Result<Vec<Book>, AppError> {
    let covers_dir = state.covers_dir();
    let mut imported = Vec::with_capacity(scanned.len());

    for file in scanned {
        let path = Path::new(&file.file_path);
        match file.format.as_str() {
            "txt" => {
                let meta = parsers::txt::parse_txt_meta(path, None)?;
                let new_book = NewBook {
                    title: meta.title,
                    author: meta.author,
                    format: "txt".to_string(),
                    file_path: file.file_path,
                    folder_group: file.folder_group,
                    cover_path: None,
                    encoding: meta.encoding,
                    total_chapters: meta.total_chapters as i64,
                };
                let db = state.lock_db()?;
                let book = db.upsert_book(&new_book)?;
                imported.push(book);
            }
            "epub" => {
                let temp_id = Uuid::new_v4().to_string();
                let meta = parsers::epub::parse_epub_meta(path, &temp_id, &covers_dir)?;
                let new_book = NewBook {
                    title: meta.title,
                    author: meta.author,
                    format: "epub".to_string(),
                    file_path: file.file_path,
                    folder_group: file.folder_group,
                    cover_path: None,
                    encoding: meta.encoding,
                    total_chapters: meta.total_chapters as i64,
                };
                let db = state.lock_db()?;
                let mut book = db.upsert_book(&new_book)?;

                if let Some(temp_cover) = meta.cover_path {
                    if book.cover_path.is_none() {
                        let temp_path = Path::new(&temp_cover);
                        let ext = temp_path
                            .extension()
                            .and_then(|e| e.to_str())
                            .unwrap_or("jpg");
                        let final_path = covers_dir.join(format!("{}.{}", book.id, ext));
                        rename_or_move_file(temp_path, &final_path)?;
                        let final_str = normalize_display_path(&final_path);
                        book = db.update_book_metadata(
                            &book.id,
                            &BookMetadataUpdate {
                                cover_path: Some(Some(final_str)),
                                ..Default::default()
                            },
                        )?;
                    } else {
                        image_store::remove_image_file(&temp_cover);
                    }
                }
                imported.push(book);
            }
            _ => {}
        }
    }

    Ok(imported)
}

#[tauri::command]
pub fn import_files(
    state: State<'_, AppState>,
    paths: Vec<String>,
) -> Result<Vec<Book>, AppError> {
    let path_bufs: Vec<PathBuf> = paths.into_iter().map(PathBuf::from).collect();
    let scanned = scan_paths(&path_bufs, false);
    import_scanned_files(&state, scanned)
}

#[tauri::command]
pub fn import_folder(
    state: State<'_, AppState>,
    folder_path: String,
    recursive: bool,
) -> Result<Vec<Book>, AppError> {
    let scanned = scan_paths(&[PathBuf::from(folder_path)], recursive);
    import_scanned_files(&state, scanned)
}

#[tauri::command]
pub fn list_books(state: State<'_, AppState>) -> Result<Vec<Book>, AppError> {
    let db = state.lock_db()?;
    let mut books = db.list_books()?;
    for book in &mut books {
        let missing = !Path::new(&book.file_path).exists();
        if book.file_missing != missing {
            db.mark_book_missing(&book.id, missing)?;
            book.file_missing = missing;
        }
    }
    Ok(books)
}

#[tauri::command]
pub fn get_book(state: State<'_, AppState>, book_id: String) -> Result<Book, AppError> {
    let db = state.lock_db()?;
    let mut book = db.get_book(&book_id)?;
    let missing = !Path::new(&book.file_path).exists();
    if book.file_missing != missing {
        db.mark_book_missing(&book.id, missing)?;
        book.file_missing = missing;
    }
    Ok(book)
}

#[tauri::command]
pub fn open_book(
    app: AppHandle,
    state: State<'_, AppState>,
    book_id: String,
) -> Result<Book, AppError> {
    let mut book = {
        let db = state.lock_db()?;
        let book = db.get_book(&book_id)?;
        if !Path::new(&book.file_path).exists() {
            db.mark_book_missing(&book.id, true)?;
            return Err(AppError::NotFound(format!(
                "Book file missing: {}",
                book.file_path
            )));
        }
        if book.file_missing {
            db.mark_book_missing(&book.id, false)?;
        }
        book
    };
    book.file_missing = false;

    {
        let mut active = state.lock_active_book()?;
        *active = Some(book.id.clone());
    }

    let _ = app.emit(
        EVENT_ACTIVE_BOOK_CHANGED,
        ActiveBookPayload {
            book_id: Some(book.id.clone()),
        },
    );

    Ok(book)
}

#[tauri::command]
pub fn get_chapters(
    state: State<'_, AppState>,
    book_id: String,
) -> Result<Vec<ChapterSummary>, AppError> {
    let book = {
        let db = state.lock_db()?;
        db.get_book(&book_id)?
    };

    let path = Path::new(&book.file_path);
    if !path.exists() {
        let db = state.lock_db()?;
        let _ = db.mark_book_missing(&book.id, true);
        return Err(AppError::NotFound(format!(
            "Book file missing: {}",
            book.file_path
        )));
    }

    let chapters = match book.format.as_str() {
        "txt" => parsers::txt::list_txt_chapters(path, &book.encoding)?,
        "epub" => parsers::epub::list_epub_chapters(path)?,
        other => {
            return Err(AppError::InvalidInput(format!(
                "Unsupported book format: {}",
                other
            )));
        }
    };

    if chapters.len() as i64 != book.total_chapters {
        let db = state.lock_db()?;
        let _ = db.update_book_total_chapters(&book.id, chapters.len() as i64);
    }

    Ok(chapters)
}

#[tauri::command]
pub fn get_chapter_content(
    state: State<'_, AppState>,
    book_id: String,
    chapter_index: usize,
) -> Result<ChapterContent, AppError> {
    let book = {
        let db = state.lock_db()?;
        db.get_book(&book_id)?
    };

    let path = Path::new(&book.file_path);
    if !path.exists() {
        let db = state.lock_db()?;
        let _ = db.mark_book_missing(&book.id, true);
        return Err(AppError::NotFound(format!(
            "Book file missing: {}",
            book.file_path
        )));
    }

    match book.format.as_str() {
        "txt" => parsers::txt::read_txt_chapter(path, &book.encoding, chapter_index),
        "epub" => {
            parsers::epub::read_epub_chapter(path, &book.id, &state.epub_cache_dir(), chapter_index)
        }
        other => Err(AppError::InvalidInput(format!(
            "Unsupported book format: {}",
            other
        ))),
    }
}

#[tauri::command]
pub fn update_progress(
    app: AppHandle,
    state: State<'_, AppState>,
    book_id: String,
    chapter_index: i64,
    progress_ratio: f64,
    source_window: String,
) -> Result<Book, AppError> {
    let book = {
        let db = state.lock_db()?;
        db.update_book_progress(&book_id, chapter_index, progress_ratio)?
    };

    let _ = app.emit(
        EVENT_PROGRESS_UPDATED,
        ProgressUpdatedPayload {
            book_id: book.id.clone(),
            chapter_index: book.current_chapter,
            progress_ratio: book.progress_ratio,
            source_window,
        },
    );

    Ok(book)
}

#[tauri::command]
pub fn update_book_encoding(
    state: State<'_, AppState>,
    book_id: String,
    encoding: String,
) -> Result<Book, AppError> {
    let book = {
        let db = state.lock_db()?;
        db.get_book(&book_id)?
    };

    if book.format != "txt" {
        return Err(AppError::InvalidInput(
            "Encoding can only be updated for TXT books".to_string(),
        ));
    }

    let path = Path::new(&book.file_path);
    if !path.exists() {
        let db = state.lock_db()?;
        let _ = db.mark_book_missing(&book.id, true);
        return Err(AppError::NotFound(format!(
            "Book file missing: {}",
            book.file_path
        )));
    }

    let meta = parsers::txt::parse_txt_meta(path, Some(&encoding))?;
    let db = state.lock_db()?;
    db.update_book_encoding(&book_id, &meta.encoding, meta.total_chapters as i64)
}

#[tauri::command]
pub fn update_book_metadata(
    state: State<'_, AppState>,
    book_id: String,
    title: Option<String>,
    author: Option<String>,
    folder_group: Option<String>,
    cover_image_path: Option<String>,
) -> Result<Book, AppError> {
    let existing = {
        let db = state.lock_db()?;
        db.get_book(&book_id)?
    };

    let covers_dir = state.covers_dir();
    let cover_update: Option<Option<String>> = match cover_image_path {
        Some(path_str) if !path_str.trim().is_empty() => {
            let saved = image_store::save_image_from_path(Path::new(&path_str), &covers_dir)?;
            Some(Some(saved))
        }
        Some(_) => Some(None),
        None => None,
    };

    let updated = {
        let db = state.lock_db()?;
        db.update_book_metadata(
            &book_id,
            &BookMetadataUpdate {
                title,
                author,
                folder_group,
                cover_path: cover_update.clone(),
            },
        )?
    };

    if cover_update.is_some() {
        if let Some(old_cover) = existing.cover_path {
            if updated.cover_path.as_deref() != Some(old_cover.as_str())
                && is_path_inside_dir(&old_cover, &covers_dir)
            {
                image_store::remove_image_file(&old_cover);
            }
        }
    }

    Ok(updated)
}

#[tauri::command]
pub fn relocate_book(
    state: State<'_, AppState>,
    book_id: String,
    new_file_path: String,
) -> Result<Book, AppError> {
    let new_path = Path::new(&new_file_path);
    if !new_path.is_file() {
        return Err(AppError::NotFound(format!(
            "Relocated book file not found: {}",
            new_file_path
        )));
    }
    let normalized = normalize_display_path(new_path);

    let mut book = {
        let db = state.lock_db()?;
        db.relocate_book(&book_id, &normalized)?
    };

    let total_chapters = match book.format.as_str() {
        "txt" => parsers::txt::list_txt_chapters(Path::new(&book.file_path), &book.encoding)
            .ok()
            .map(|c| c.len() as i64),
        "epub" => parsers::epub::list_epub_chapters(Path::new(&book.file_path))
            .ok()
            .map(|c| c.len() as i64),
        _ => None,
    };

    if let Some(count) = total_chapters {
        if count != book.total_chapters {
            let db = state.lock_db()?;
            db.update_book_total_chapters(&book.id, count)?;
            book.total_chapters = count;
        }
    }

    Ok(book)
}

#[tauri::command]
pub fn delete_book(
    app: AppHandle,
    state: State<'_, AppState>,
    book_id: String,
) -> Result<(), AppError> {
    let (cover_path, char_image_paths) = {
        let db = state.lock_db()?;
        let book = db.get_book(&book_id)?;
        let images = db.delete_book(&book_id)?;
        (book.cover_path, images)
    };

    for img_path in char_image_paths {
        image_store::remove_image_file(&img_path);
    }

    let epub_cache = state.epub_cache_dir().join(&book_id);
    if epub_cache.exists() {
        let _ = std::fs::remove_dir_all(&epub_cache);
    }

    if let Some(cover) = cover_path {
        if is_path_inside_dir(&cover, &state.covers_dir()) {
            image_store::remove_image_file(&cover);
        }
    }

    let cleared_active = {
        let mut active = state.lock_active_book()?;
        if active.as_deref() == Some(book_id.as_str()) {
            *active = None;
            true
        } else {
            false
        }
    };

    if cleared_active {
        let _ = app.emit(
            EVENT_ACTIVE_BOOK_CHANGED,
            ActiveBookPayload { book_id: None },
        );
    }

    Ok(())
}

#[tauri::command]
pub fn list_bookmarks(
    state: State<'_, AppState>,
    book_id: String,
) -> Result<Vec<Bookmark>, AppError> {
    let db = state.lock_db()?;
    db.list_bookmarks(&book_id)
}

#[tauri::command]
pub fn add_bookmark(
    state: State<'_, AppState>,
    book_id: String,
    chapter_index: i64,
    chapter_title: String,
    progress_ratio: f64,
    note: String,
) -> Result<Bookmark, AppError> {
    let db = state.lock_db()?;
    db.add_bookmark(&book_id, chapter_index, &chapter_title, progress_ratio, &note)
}

#[tauri::command]
pub fn delete_bookmark(state: State<'_, AppState>, bookmark_id: String) -> Result<(), AppError> {
    let db = state.lock_db()?;
    db.delete_bookmark(&bookmark_id)
}
