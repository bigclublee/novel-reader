use std::collections::HashSet;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use walkdir::WalkDir;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ScannedFile {
    pub file_path: String,
    pub format: String,
    pub folder_group: String,
}

fn supported_format(path: &Path) -> Option<&'static str> {
    let ext = path.extension()?.to_str()?.to_ascii_lowercase();
    match ext.as_str() {
        "txt" => Some("txt"),
        "epub" => Some("epub"),
        _ => None,
    }
}

fn normalize_display_path(path: &Path) -> String {
    let resolved = std::fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
    let s = resolved.to_string_lossy().into_owned();
    s.strip_prefix(r"\\?\").unwrap_or(&s).to_string()
}

fn dedup_key(display_path: &str) -> String {
    if cfg!(windows) {
        display_path.to_ascii_lowercase()
    } else {
        display_path.to_string()
    }
}

fn folder_group_for(path: &Path) -> String {
    path.parent()
        .and_then(|p| p.file_name())
        .and_then(|n| n.to_str())
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .unwrap_or("未分類")
        .to_string()
}

fn try_collect_file(path: &Path, seen: &mut HashSet<String>, out: &mut Vec<ScannedFile>) {
    if !path.is_file() {
        return;
    }
    let Some(format) = supported_format(path) else {
        return;
    };
    let display_path = normalize_display_path(path);
    let key = dedup_key(&display_path);
    if !seen.insert(key) {
        return;
    }
    let folder_group = folder_group_for(Path::new(&display_path));
    out.push(ScannedFile {
        file_path: display_path,
        format: format.to_string(),
        folder_group,
    });
}

pub fn scan_paths(paths: &[PathBuf], recursive: bool) -> Vec<ScannedFile> {
    let mut seen = HashSet::new();
    let mut results = Vec::new();

    for path in paths {
        if path.is_file() {
            try_collect_file(path, &mut seen, &mut results);
        } else if path.is_dir() {
            let walker = if recursive {
                WalkDir::new(path)
            } else {
                WalkDir::new(path).max_depth(1)
            };
            for entry in walker.into_iter().filter_map(Result::ok) {
                if entry.file_type().is_file() {
                    try_collect_file(entry.path(), &mut seen, &mut results);
                }
            }
        }
    }

    results
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;

    struct TempDir(PathBuf);

    impl TempDir {
        fn new() -> Self {
            let dir =
                std::env::temp_dir().join(format!("novel-reader-scan-{}", uuid::Uuid::new_v4()));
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
    fn test_scan_paths_recursive_vs_non_recursive_and_filtering() {
        let tmp = TempDir::new();
        let root = tmp.path().join("小說庫");
        let sub = root.join("玄幻");
        std::fs::create_dir_all(&sub).unwrap();

        std::fs::write(root.join("book1.txt"), b"hello").unwrap();
        std::fs::write(root.join("notes.md"), b"# ignore").unwrap();
        std::fs::write(root.join("manual.pdf"), b"%PDF").unwrap();
        std::fs::write(sub.join("book2.EPUB"), b"zip").unwrap();
        std::fs::write(sub.join("book3.txt"), b"hello2").unwrap();

        let non_rec = scan_paths(&[root.clone()], false);
        assert_eq!(non_rec.len(), 1);
        assert_eq!(non_rec[0].format, "txt");
        assert_eq!(non_rec[0].folder_group, "小說庫");

        let rec = scan_paths(&[root.clone(), root.join("book1.txt")], true);
        assert_eq!(rec.len(), 3); // deduplicated book1.txt + book2.EPUB + book3.txt
        assert!(rec.iter().any(|f| f.format == "epub" && f.folder_group == "玄幻"));
        assert!(rec.iter().any(|f| f.format == "txt" && f.folder_group == "玄幻"));
        assert!(rec.iter().any(|f| f.format == "txt" && f.folder_group == "小說庫"));
    }
}
