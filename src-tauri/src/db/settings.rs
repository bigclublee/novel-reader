use rusqlite::{params, OptionalExtension};

use crate::db::models::AppSettings;
use crate::db::Database;
use crate::error::AppError;

const APP_SETTINGS_KEY: &str = "app_settings";

impl Database {
    pub fn get_settings(&self) -> Result<AppSettings, AppError> {
        let conn = self.conn()?;
        let raw: Option<String> = conn
            .query_row(
                "SELECT value FROM settings WHERE key = ?1",
                params![APP_SETTINGS_KEY],
                |row| row.get(0),
            )
            .optional()?;

        match raw {
            Some(json) => Ok(serde_json::from_str(&json)?),
            None => Ok(AppSettings::default()),
        }
    }

    pub fn save_settings(&self, settings: &AppSettings) -> Result<(), AppError> {
        let conn = self.conn()?;
        let json = serde_json::to_string(settings)?;
        conn.execute(
            "INSERT INTO settings (key, value) VALUES (?1, ?2) \
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![APP_SETTINGS_KEY, json],
        )?;
        Ok(())
    }
}
