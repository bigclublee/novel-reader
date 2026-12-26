use std::path::Path;
use std::sync::OnceLock;

use chardetng::EncodingDetector;
use encoding_rs::Encoding;
use regex::{Regex, RegexBuilder};

use crate::error::AppError;
use crate::parsers::{ChapterContent, ChapterSummary, ParsedBookMeta};

const VIRTUAL_CHAPTER_CHARS: usize = 8_000;
const MAX_HEADING_CHARS: usize = 80;

fn chapter_heading_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        RegexBuilder::new(
            r"^\s*(第[零〇○一二三四五六七八九十百千萬万兩两0-9０-９]+[章回節节卷集部篇話话幕折].*|序章.*|楔子.*|尾聲.*|尾声.*|番外.*|後記.*|后记.*|前言.*|Chapter\s+\d+.*)$",
        )
        .case_insensitive(true)
        .build()
        .expect("valid chapter heading regex")
    })
}

pub fn detect_encoding(bytes: &[u8]) -> String {
    if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) {
        return "utf-8".to_string();
    }
    if bytes.starts_with(&[0xFF, 0xFE]) {
        return "utf-16le".to_string();
    }
    if bytes.starts_with(&[0xFE, 0xFF]) {
        return "utf-16be".to_string();
    }
    if std::str::from_utf8(bytes).is_ok() {
        return "utf-8".to_string();
    }

    let sample_len = bytes.len().min(256 * 1024);
    let mut detector = EncodingDetector::new();
    detector.feed(&bytes[..sample_len], sample_len == bytes.len());
    let enc = detector.guess(None, true);
    normalize_encoding_name(enc.name())
}

fn normalize_encoding_name(name: &str) -> String {
    match name.to_ascii_lowercase().as_str() {
        "utf-8" | "utf8" => "utf-8".to_string(),
        "big5" => "big5".to_string(),
        "gbk" => "gbk".to_string(),
        "gb18030" => "gb18030".to_string(),
        "utf-16le" => "utf-16le".to_string(),
        "utf-16be" => "utf-16be".to_string(),
        other => other.to_string(),
    }
}

pub fn decode_bytes(bytes: &[u8], encoding_label: &str) -> String {
    let enc = Encoding::for_label(encoding_label.trim().as_bytes()).unwrap_or(encoding_rs::UTF_8);
    let (decoded, _) = enc.decode_with_bom_removal(bytes);
    decoded.trim_start_matches('\u{FEFF}').to_string()
}

struct SplitChapter {
    title: String,
    content: String,
}

fn split_txt_chapters(text: &str) -> Vec<SplitChapter> {
    let normalized = text.replace("\r\n", "\n").replace('\r', "\n");
    let re = chapter_heading_regex();

    let mut chapters: Vec<SplitChapter> = Vec::new();
    let mut current_title: Option<String> = None;
    let mut current_lines: Vec<&str> = Vec::new();

    for line in normalized.lines() {
        let trimmed = line.trim();
        let is_heading =
            !trimmed.is_empty() && trimmed.chars().count() <= MAX_HEADING_CHARS && re.is_match(line);

        if is_heading {
            if let Some(title) = current_title.take() {
                chapters.push(SplitChapter {
                    title,
                    content: current_lines.join("\n").trim().to_string(),
                });
            } else {
                let preface = current_lines.join("\n");
                if !preface.trim().is_empty() {
                    chapters.push(SplitChapter {
                        title: "前言".to_string(),
                        content: preface.trim().to_string(),
                    });
                }
            }
            current_lines.clear();
            current_title = Some(trimmed.to_string());
        } else {
            current_lines.push(line);
        }
    }

    if let Some(title) = current_title {
        chapters.push(SplitChapter {
            title,
            content: current_lines.join("\n").trim().to_string(),
        });
        return chapters;
    }

    // No chapter headings matched -> virtual chapters of ~8,000 Unicode chars
    split_virtual_chapters(&normalized)
}

fn split_virtual_chapters(text: &str) -> Vec<SplitChapter> {
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return vec![SplitChapter {
            title: "第 1 節".to_string(),
            content: String::new(),
        }];
    }

    let mut chunks: Vec<String> = Vec::new();
    let mut buf = String::new();
    let mut buf_chars: usize = 0;

    for line in trimmed.split('\n') {
        let line_chars = line.chars().count();
        let extra = if buf.is_empty() { line_chars } else { line_chars + 1 };

        if buf_chars > 0 && buf_chars + extra > VIRTUAL_CHAPTER_CHARS {
            chunks.push(std::mem::take(&mut buf));
            buf_chars = 0;
        }

        if line_chars > VIRTUAL_CHAPTER_CHARS {
            // Single very long line without newlines: split on char boundaries
            let mut chars = line.chars();
            loop {
                let piece: String = chars.by_ref().take(VIRTUAL_CHAPTER_CHARS).collect();
                if piece.is_empty() {
                    break;
                }
                if piece.chars().count() == VIRTUAL_CHAPTER_CHARS {
                    chunks.push(piece);
                } else {
                    buf = piece;
                    buf_chars = buf.chars().count();
                }
            }
        } else {
            if !buf.is_empty() {
                buf.push('\n');
                buf_chars += 1;
            }
            buf.push_str(line);
            buf_chars += line_chars;
        }
    }

    if !buf.trim().is_empty() {
        chunks.push(buf);
    }

    if chunks.is_empty() {
        return vec![SplitChapter {
            title: "第 1 節".to_string(),
            content: String::new(),
        }];
    }

    chunks
        .into_iter()
        .enumerate()
        .map(|(idx, content)| SplitChapter {
            title: format!("第 {} 節", idx + 1),
            content: content.trim().to_string(),
        })
        .collect()
}

pub fn parse_txt_meta(
    file_path: &Path,
    encoding_override: Option<&str>,
) -> Result<ParsedBookMeta, AppError> {
    let bytes = std::fs::read(file_path)?;
    let encoding = match encoding_override {
        Some(label) if !label.trim().is_empty() => normalize_encoding_name(label.trim()),
        _ => detect_encoding(&bytes),
    };
    let text = decode_bytes(&bytes, &encoding);
    let chapters = split_txt_chapters(&text);

    let title = file_path
        .file_stem()
        .and_then(|s| s.to_str())
        .filter(|s| !s.trim().is_empty())
        .unwrap_or("未命名")
        .to_string();

    Ok(ParsedBookMeta {
        title,
        author: String::new(),
        encoding,
        total_chapters: chapters.len(),
        cover_path: None,
    })
}

pub fn list_txt_chapters(
    file_path: &Path,
    encoding: &str,
) -> Result<Vec<ChapterSummary>, AppError> {
    let bytes = std::fs::read(file_path)?;
    let text = decode_bytes(&bytes, encoding);
    let chapters = split_txt_chapters(&text);
    Ok(chapters
        .into_iter()
        .enumerate()
        .map(|(index, ch)| ChapterSummary {
            index,
            title: ch.title,
        })
        .collect())
}

pub fn read_txt_chapter(
    file_path: &Path,
    encoding: &str,
    chapter_index: usize,
) -> Result<ChapterContent, AppError> {
    let bytes = std::fs::read(file_path)?;
    let text = decode_bytes(&bytes, encoding);
    let mut chapters = split_txt_chapters(&text);
    let total_chapters = chapters.len();
    if chapter_index >= total_chapters {
        return Err(AppError::NotFound(format!(
            "Chapter index {} out of range (total {})",
            chapter_index, total_chapters
        )));
    }
    let ch = chapters.swap_remove(chapter_index);
    Ok(ChapterContent {
        index: chapter_index,
        title: ch.title,
        format: "txt".to_string(),
        content: ch.content,
        total_chapters,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    struct TempDir(PathBuf);

    impl TempDir {
        fn new() -> Self {
            let dir = std::env::temp_dir().join(format!("novel-reader-txt-{}", uuid::Uuid::new_v4()));
            std::fs::create_dir_all(&dir).unwrap();
            Self(dir)
        }
        fn path(&self) -> &Path {
            &self.0
        }
    }

    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn test_utf8_chinese_chapter_splitting_and_reading() {
        let tmp = TempDir::new();
        let file = tmp.path().join("劍來.txt");
        let text = "\
這是一段開頭簡介文字。

第一章 驚蟄
春雷響動，小鎮甦醒。

第二章 開門
陳平安推開了泥瓶巷的木門。

第3章 遠行
少年背起竹箱踏上旅途。
";
        std::fs::write(&file, text.as_bytes()).unwrap();

        let meta = parse_txt_meta(&file, None).unwrap();
        assert_eq!(meta.title, "劍來");
        assert_eq!(meta.encoding, "utf-8");
        assert_eq!(meta.total_chapters, 4); // 前言 + 3 chapters

        let chapters = list_txt_chapters(&file, &meta.encoding).unwrap();
        assert_eq!(chapters.len(), 4);
        assert_eq!(chapters[0].title, "前言");
        assert_eq!(chapters[1].title, "第一章 驚蟄");
        assert_eq!(chapters[2].title, "第二章 開門");
        assert_eq!(chapters[3].title, "第3章 遠行");

        let ch1 = read_txt_chapter(&file, &meta.encoding, 1).unwrap();
        assert_eq!(ch1.index, 1);
        assert_eq!(ch1.title, "第一章 驚蟄");
        assert_eq!(ch1.format, "txt");
        assert_eq!(ch1.total_chapters, 4);
        assert!(ch1.content.contains("春雷響動，小鎮甦醒。"));
        assert!(!ch1.content.contains("陳平安"));
    }

    #[test]
    fn test_big5_encoding_detection_and_decoding_without_mojibake() {
        let tmp = TempDir::new();
        let file = tmp.path().join("big5_novel.txt");
        let original = "第一章 繁體中文測試\r\n這是一段繁體中文小說內容，測試編碼偵測是否正確無亂碼。微風吹過山谷，江湖風雲再起。\r\n第二章 劍氣長城\r\n城頭之上，劍修並肩而立，守護人間煙火。\r\n";
        let (encoded, _, had_errors) = encoding_rs::BIG5.encode(original);
        assert!(!had_errors);
        std::fs::write(&file, &encoded).unwrap();

        let detected = detect_encoding(&encoded);
        assert_eq!(detected, "big5");

        let decoded = decode_bytes(&encoded, &detected);
        assert!(decoded.contains("繁體中文小說內容"));
        assert!(decoded.contains("劍氣長城"));

        let meta = parse_txt_meta(&file, None).unwrap();
        assert_eq!(meta.encoding, "big5");
        assert_eq!(meta.total_chapters, 2);

        let ch0 = read_txt_chapter(&file, &meta.encoding, 0).unwrap();
        assert_eq!(ch0.title, "第一章 繁體中文測試");
        assert!(ch0.content.contains("測試編碼偵測是否正確無亂碼"));
    }

    #[test]
    fn test_no_heading_long_text_splits_into_virtual_chapters() {
        let tmp = TempDir::new();
        let file = tmp.path().join("no_headings.txt");
        let line = "這是一段沒有章節標題的長篇正文內容，用來測試自動虛擬分章功能是否正常運作。\n";
        // ~38 chars per line * 270 lines ~= 10,260 chars -> should split into 2 virtual chapters (~8000 chars each)
        let text: String = std::iter::repeat(line).take(270).collect();
        std::fs::write(&file, text.as_bytes()).unwrap();

        let meta = parse_txt_meta(&file, None).unwrap();
        assert_eq!(meta.total_chapters, 2);

        let chapters = list_txt_chapters(&file, &meta.encoding).unwrap();
        assert_eq!(chapters.len(), 2);
        assert_eq!(chapters[0].title, "第 1 節");
        assert_eq!(chapters[1].title, "第 2 節");

        let ch0 = read_txt_chapter(&file, &meta.encoding, 0).unwrap();
        let ch1 = read_txt_chapter(&file, &meta.encoding, 1).unwrap();
        assert!(!ch0.content.is_empty());
        assert!(!ch1.content.is_empty());
        assert!(ch0.content.chars().count() <= 8500);
    }
}
