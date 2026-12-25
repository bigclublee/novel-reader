use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Book {
    pub id: String,
    pub title: String,
    pub author: String,
    pub format: String,
    pub file_path: String,
    pub folder_group: String,
    pub cover_path: Option<String>,
    pub encoding: String,
    pub total_chapters: i64,
    pub current_chapter: i64,
    pub progress_ratio: f64,
    pub file_missing: bool,
    pub added_at: i64,
    pub last_read_at: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewBook {
    pub title: String,
    pub author: String,
    pub format: String,
    pub file_path: String,
    pub folder_group: String,
    pub cover_path: Option<String>,
    pub encoding: String,
    pub total_chapters: i64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BookMetadataUpdate {
    pub title: Option<String>,
    pub author: Option<String>,
    pub folder_group: Option<String>,
    pub cover_path: Option<Option<String>>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Bookmark {
    pub id: String,
    pub book_id: String,
    pub chapter_index: i64,
    pub chapter_title: String,
    pub progress_ratio: f64,
    pub note: String,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Character {
    pub id: String,
    pub book_id: String,
    pub name: String,
    pub alias: String,
    pub group_name: String,
    pub notes: String,
    pub sort_order: i64,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CharacterImage {
    pub id: String,
    pub character_id: String,
    pub image_path: String,
    pub label: String,
    pub is_primary: bool,
    pub sort_order: i64,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CharacterWithImages {
    #[serde(flatten)]
    pub character: Character,
    pub images: Vec<CharacterImage>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct WindowBounds {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct AppSettings {
    pub theme: String,
    pub reading_mode: String,
    pub font_family: String,
    pub font_size: u32,
    pub line_height: f64,
    pub paragraph_spacing: u32,
    pub page_padding: u32,
    pub max_width: u32,
    pub mini_opacity: f64,
    pub mini_always_on_top: bool,
    pub mini_font_size: u32,
    pub mini_bounds: Option<WindowBounds>,
    pub char_float_opacity: f64,
    pub char_float_always_on_top: bool,
    pub char_float_bounds: Option<WindowBounds>,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            theme: "cream".to_string(),
            reading_mode: "scroll".to_string(),
            font_family: "Microsoft JhengHei, PingFang TC, Noto Sans TC, sans-serif".to_string(),
            font_size: 18,
            line_height: 1.8,
            paragraph_spacing: 14,
            page_padding: 48,
            max_width: 860,
            mini_opacity: 0.92,
            mini_always_on_top: true,
            mini_font_size: 15,
            mini_bounds: None,
            char_float_opacity: 0.95,
            char_float_always_on_top: true,
            char_float_bounds: None,
        }
    }
}
