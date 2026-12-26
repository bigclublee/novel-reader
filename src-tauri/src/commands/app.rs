use tauri::{AppHandle, Emitter, Manager, State};

use crate::commands::EVENT_SETTINGS_UPDATED;
use crate::db::models::{AppSettings, WindowBounds};
use crate::error::AppError;
use crate::windows::{
    open_or_focus_character_float, open_or_focus_mini_reader, CHARACTER_FLOAT_LABEL,
    MAIN_WINDOW_LABEL, MINI_READER_LABEL,
};
use crate::AppState;

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> Result<AppSettings, AppError> {
    let db = state.lock_db()?;
    db.get_settings()
}

#[tauri::command]
pub fn save_settings(
    app: AppHandle,
    state: State<'_, AppState>,
    settings: AppSettings,
) -> Result<AppSettings, AppError> {
    {
        let db = state.lock_db()?;
        db.save_settings(&settings)?;
    }
    let _ = app.emit(EVENT_SETTINGS_UPDATED, &settings);
    Ok(settings)
}

#[tauri::command]
pub fn get_active_book_id(state: State<'_, AppState>) -> Result<Option<String>, AppError> {
    let active = state.lock_active_book()?;
    Ok(active.clone())
}

#[tauri::command]
pub async fn open_mini_reader(
    app: AppHandle,
    state: State<'_, AppState>,
    minimize_main: Option<bool>,
) -> Result<(), AppError> {
    let settings = {
        let db = state.lock_db()?;
        db.get_settings()?
    };

    open_or_focus_mini_reader(&app, &settings)?;

    if minimize_main.unwrap_or(false) {
        if let Some(main_win) = app.get_webview_window(MAIN_WINDOW_LABEL) {
            let _ = main_win.minimize();
        }
    }

    Ok(())
}

#[tauri::command]
pub async fn open_character_float(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<(), AppError> {
    let settings = {
        let db = state.lock_db()?;
        db.get_settings()?
    };

    open_or_focus_character_float(&app, &settings)
}

#[tauri::command]
pub async fn close_window(app: AppHandle, label: String) -> Result<(), AppError> {
    if let Some(win) = app.get_webview_window(&label) {
        if win.close().is_err() {
            win.destroy().map_err(|e| AppError::Other(e.to_string()))?;
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn focus_main_window(app: AppHandle) -> Result<(), AppError> {
    if let Some(win) = app.get_webview_window(MAIN_WINDOW_LABEL) {
        let _ = win.unminimize();
        win.show().map_err(|e| AppError::Other(e.to_string()))?;
        win.set_focus()
            .map_err(|e| AppError::Other(e.to_string()))?;
    }
    Ok(())
}

#[tauri::command]
pub async fn set_window_always_on_top(
    app: AppHandle,
    state: State<'_, AppState>,
    label: String,
    always_on_top: bool,
) -> Result<(), AppError> {
    if let Some(win) = app.get_webview_window(&label) {
        win.set_always_on_top(always_on_top)
            .map_err(|e| AppError::Other(e.to_string()))?;
    }

    let settings = {
        let db = state.lock_db()?;
        let mut settings = db.get_settings()?;
        match label.as_str() {
            MINI_READER_LABEL => settings.mini_always_on_top = always_on_top,
            CHARACTER_FLOAT_LABEL => settings.char_float_always_on_top = always_on_top,
            _ => {}
        }
        db.save_settings(&settings)?;
        settings
    };

    let _ = app.emit(EVENT_SETTINGS_UPDATED, &settings);
    Ok(())
}

#[tauri::command]
pub fn save_window_bounds(
    state: State<'_, AppState>,
    label: String,
    bounds: WindowBounds,
) -> Result<(), AppError> {
    let db = state.lock_db()?;
    let mut settings = db.get_settings()?;
    match label.as_str() {
        MINI_READER_LABEL => settings.mini_bounds = Some(bounds),
        CHARACTER_FLOAT_LABEL => settings.char_float_bounds = Some(bounds),
        other => {
            return Err(AppError::InvalidInput(format!(
                "Unsupported window label for bounds: {}",
                other
            )));
        }
    }
    db.save_settings(&settings)
}
