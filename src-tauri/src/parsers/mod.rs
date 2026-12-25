pub mod epub;
pub mod txt;

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ChapterSummary {
    pub index: usize,
    pub title: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ChapterContent {
    pub index: usize,
    pub title: String,
    pub format: String,
    pub content: String,
    pub total_chapters: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ParsedBookMeta {
    pub title: String,
    pub author: String,
    pub encoding: String,
    pub total_chapters: usize,
    pub cover_path: Option<String>,
}
