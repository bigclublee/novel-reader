use std::path::Path;

use tauri::{AppHandle, Emitter, State};

use crate::commands::{CharactersUpdatedPayload, EVENT_CHARACTERS_UPDATED};
use crate::db::models::{Character, CharacterImage, CharacterWithImages};
use crate::error::AppError;
use crate::services::image_store;
use crate::AppState;

fn emit_characters_updated(app: &AppHandle, book_id: String) {
    let _ = app.emit(
        EVENT_CHARACTERS_UPDATED,
        CharactersUpdatedPayload { book_id },
    );
}

#[tauri::command]
pub fn list_characters(
    state: State<'_, AppState>,
    book_id: String,
) -> Result<Vec<CharacterWithImages>, AppError> {
    let db = state.lock_db()?;
    db.list_characters_with_images(&book_id)
}

#[tauri::command]
pub fn create_character(
    app: AppHandle,
    state: State<'_, AppState>,
    book_id: String,
    name: String,
    alias: String,
    group_name: String,
    notes: String,
) -> Result<Character, AppError> {
    let character = {
        let db = state.lock_db()?;
        db.create_character(&book_id, &name, &alias, &group_name, &notes)?
    };
    emit_characters_updated(&app, book_id);
    Ok(character)
}

#[tauri::command]
pub fn update_character(
    app: AppHandle,
    state: State<'_, AppState>,
    character_id: String,
    book_id: String,
    name: String,
    alias: String,
    group_name: String,
    notes: String,
) -> Result<Character, AppError> {
    let character = {
        let db = state.lock_db()?;
        db.update_character(&character_id, &name, &alias, &group_name, &notes)?
    };
    emit_characters_updated(&app, book_id);
    Ok(character)
}

#[tauri::command]
pub fn delete_character(
    app: AppHandle,
    state: State<'_, AppState>,
    character_id: String,
    book_id: String,
) -> Result<(), AppError> {
    let image_paths = {
        let db = state.lock_db()?;
        db.delete_character(&character_id)?
    };
    for path in image_paths {
        image_store::remove_image_file(&path);
    }
    emit_characters_updated(&app, book_id);
    Ok(())
}

#[tauri::command]
pub fn add_character_image_from_path(
    app: AppHandle,
    state: State<'_, AppState>,
    character_id: String,
    book_id: String,
    source_path: String,
    label: String,
    is_primary: bool,
) -> Result<CharacterImage, AppError> {
    let saved_path =
        image_store::save_image_from_path(Path::new(&source_path), &state.characters_dir())?;

    let image = {
        let db = state.lock_db()?;
        match db.add_character_image(&character_id, &saved_path, &label, is_primary) {
            Ok(img) => img,
            Err(err) => {
                image_store::remove_image_file(&saved_path);
                return Err(err);
            }
        }
    };

    emit_characters_updated(&app, book_id);
    Ok(image)
}

#[tauri::command]
pub fn add_character_image_from_bytes(
    app: AppHandle,
    state: State<'_, AppState>,
    character_id: String,
    book_id: String,
    bytes: Vec<u8>,
    ext_hint: String,
    label: String,
    is_primary: bool,
) -> Result<CharacterImage, AppError> {
    let saved_path =
        image_store::save_image_from_bytes(&bytes, &ext_hint, &state.characters_dir())?;

    let image = {
        let db = state.lock_db()?;
        match db.add_character_image(&character_id, &saved_path, &label, is_primary) {
            Ok(img) => img,
            Err(err) => {
                image_store::remove_image_file(&saved_path);
                return Err(err);
            }
        }
    };

    emit_characters_updated(&app, book_id);
    Ok(image)
}

#[tauri::command]
pub fn set_primary_character_image(
    app: AppHandle,
    state: State<'_, AppState>,
    character_id: String,
    book_id: String,
    image_id: String,
) -> Result<(), AppError> {
    {
        let db = state.lock_db()?;
        db.set_primary_character_image(&character_id, &image_id)?;
    }
    emit_characters_updated(&app, book_id);
    Ok(())
}

#[tauri::command]
pub fn delete_character_image(
    app: AppHandle,
    state: State<'_, AppState>,
    image_id: String,
    book_id: String,
) -> Result<(), AppError> {
    let removed_path = {
        let db = state.lock_db()?;
        db.delete_character_image(&image_id)?
    };
    if let Some(path) = removed_path {
        image_store::remove_image_file(&path);
    }
    emit_characters_updated(&app, book_id);
    Ok(())
}
