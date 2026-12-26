pub mod commands;
pub mod db;
pub mod error;
pub mod parsers;
pub mod services;
pub mod windows;

use std::path::PathBuf;
use std::sync::{Mutex, MutexGuard};

use tauri::Manager;

use crate::db::Database;
use crate::error::AppError;

pub struct AppState {
    pub db: Mutex<Database>,
    pub app_data_dir: PathBuf,
    pub active_book_id: Mutex<Option<String>>,
}

impl AppState {
    pub fn covers_dir(&self) -> PathBuf {
        self.app_data_dir.join("covers")
    }

    pub fn characters_dir(&self) -> PathBuf {
        self.app_data_dir.join("characters")
    }

    pub fn epub_cache_dir(&self) -> PathBuf {
        self.app_data_dir.join("epub-cache")
    }

    pub fn lock_db(&self) -> Result<MutexGuard<'_, Database>, AppError> {
        self.db.lock().map_err(|e| AppError::Lock(e.to_string()))
    }

    pub fn lock_active_book(&self) -> Result<MutexGuard<'_, Option<String>>, AppError> {
        self.active_book_id
            .lock()
            .map_err(|e| AppError::Lock(e.to_string()))
    }
}

fn resolve_data_dir(exe_path: Option<&std::path::Path>, fallback: PathBuf) -> PathBuf {
    if let Some(exe_dir) = exe_path.and_then(|p| p.parent()) {
        let portable_dir = exe_dir.join("data");
        if portable_dir.is_dir() {
            return portable_dir;
        }
    }
    fallback
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let fallback_dir = app.path().app_data_dir()?;
            let current_exe = std::env::current_exe().ok();
            let app_data_dir = resolve_data_dir(current_exe.as_deref(), fallback_dir);
            std::fs::create_dir_all(&app_data_dir)?;
            let state = AppState {
                db: Mutex::new(Database::open(&app_data_dir.join("reader.db"))?),
                app_data_dir,
                active_book_id: Mutex::new(None),
            };
            std::fs::create_dir_all(state.covers_dir())?;
            std::fs::create_dir_all(state.characters_dir())?;
            std::fs::create_dir_all(state.epub_cache_dir())?;
            app.manage(state);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            // books & bookmarks
            commands::books::import_files,
            commands::books::import_folder,
            commands::books::list_books,
            commands::books::get_book,
            commands::books::open_book,
            commands::books::get_chapters,
            commands::books::get_chapter_content,
            commands::books::update_progress,
            commands::books::update_book_encoding,
            commands::books::update_book_metadata,
            commands::books::relocate_book,
            commands::books::delete_book,
            commands::books::list_bookmarks,
            commands::books::add_bookmark,
            commands::books::delete_bookmark,
            // characters
            commands::characters::list_characters,
            commands::characters::create_character,
            commands::characters::update_character,
            commands::characters::delete_character,
            commands::characters::add_character_image_from_path,
            commands::characters::add_character_image_from_bytes,
            commands::characters::set_primary_character_image,
            commands::characters::delete_character_image,
            // app & windows
            commands::app::get_settings,
            commands::app::save_settings,
            commands::app::get_active_book_id,
            commands::app::open_mini_reader,
            commands::app::open_character_float,
            commands::app::close_window,
            commands::app::focus_main_window,
            commands::app::set_window_always_on_top,
            commands::app::save_window_bounds,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolve_data_dir_uses_adjacent_portable_data_folder_when_present() {
        let base = std::env::temp_dir().join(format!("novel-reader-portable-{}", uuid::Uuid::new_v4()));
        let portable = base.join("data");
        std::fs::create_dir_all(&portable).unwrap();
        let fake_exe = base.join("NovelReader.exe");
        let fallback = base.join("appdata");

        assert_eq!(resolve_data_dir(Some(&fake_exe), fallback.clone()), portable);

        std::fs::remove_dir_all(&portable).unwrap();
        assert_eq!(resolve_data_dir(Some(&fake_exe), fallback.clone()), fallback);

        let _ = std::fs::remove_dir_all(&base);
    }
}
