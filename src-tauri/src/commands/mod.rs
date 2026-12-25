pub mod app;
pub mod books;
pub mod characters;

use serde::Serialize;

pub const EVENT_ACTIVE_BOOK_CHANGED: &str = "book:active-changed";
pub const EVENT_PROGRESS_UPDATED: &str = "reader:progress-updated";
pub const EVENT_CHARACTERS_UPDATED: &str = "characters:updated";
pub const EVENT_SETTINGS_UPDATED: &str = "settings:updated";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ActiveBookPayload {
    pub book_id: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProgressUpdatedPayload {
    pub book_id: String,
    pub chapter_index: i64,
    pub progress_ratio: f64,
    pub source_window: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CharactersUpdatedPayload {
    pub book_id: String,
}
