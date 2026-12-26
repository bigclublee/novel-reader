use std::collections::{HashMap, HashSet};
use std::fs::File;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

use quick_xml::events::Event;
use quick_xml::Reader;
use regex::Regex;
use zip::ZipArchive;

use crate::error::AppError;
use crate::parsers::{ChapterContent, ChapterSummary, ParsedBookMeta};

#[derive(Debug, Clone)]
struct ManifestItem {
    id: String,
    href: String,
    media_type: String,
    properties: String,
}

#[derive(Debug)]
struct EpubPackage {
    opf_dir: String,
    title: String,
    author: String,
    cover_meta_id: Option<String>,
    spine_toc_id: Option<String>,
    manifest: HashMap<String, ManifestItem>,
    spine_ids: Vec<String>,
}

fn local_name(name: &[u8]) -> &[u8] {
    match name.iter().rposition(|&b| b == b':') {
        Some(pos) => &name[pos + 1..],
        None => name,
    }
}

fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let h1 = (bytes[i + 1] as char).to_digit(16);
            let h2 = (bytes[i + 2] as char).to_digit(16);
            if let (Some(a), Some(b)) = (h1, h2) {
                out.push(((a << 4) | b) as u8);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn dir_of_zip_path(zip_path: &str) -> String {
    match zip_path.rfind('/') {
        Some(idx) => zip_path[..idx].to_string(),
        None => String::new(),
    }
}

/// Resolves a relative href against `base_dir` inside the EPUB ZIP.
/// Returns `None` if the path attempts traversal outside the archive root (Zip Slip).
fn resolve_zip_path(base_dir: &str, raw_href: &str) -> Option<String> {
    let no_frag = raw_href.split('#').next().unwrap_or("");
    let no_query = no_frag.split('?').next().unwrap_or("").trim();
    if no_query.is_empty() {
        return None;
    }
    let decoded = percent_decode(no_query).replace('\\', "/");
    if decoded.starts_with('/') || decoded.contains(':') {
        return None;
    }

    let combined = if base_dir.is_empty() {
        decoded
    } else {
        format!("{}/{}", base_dir.trim_end_matches('/'), decoded)
    };

    let mut stack: Vec<&str> = Vec::new();
    for seg in combined.split('/') {
        match seg {
            "" | "." => {}
            ".." => {
                stack.pop()?;
            }
            normal => stack.push(normal),
        }
    }
    if stack.is_empty() {
        None
    } else {
        Some(stack.join("/"))
    }
}

fn read_zip_entry(archive: &mut ZipArchive<File>, entry_path: &str) -> Result<Vec<u8>, AppError> {
    let mut entry = archive
        .by_name(entry_path)
        .map_err(|e| AppError::NotFound(format!("EPUB entry '{}' not found: {}", entry_path, e)))?;
    let mut buf = Vec::new();
    entry.read_to_end(&mut buf)?;
    Ok(buf)
}

fn parse_container_opf_path(archive: &mut ZipArchive<File>) -> Result<String, AppError> {
    let bytes = read_zip_entry(archive, "META-INF/container.xml")?;
    let mut reader = Reader::from_reader(bytes.as_slice());
    let mut buf = Vec::new();
    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Empty(e)) | Ok(Event::Start(e)) => {
                if local_name(e.name().as_ref()) == b"rootfile" {
                    for attr in e.attributes().flatten() {
                        if local_name(attr.key.as_ref()) == b"full-path" {
                            if let Ok(val) = attr.unescape_value() {
                                let p = val.trim().replace('\\', "/");
                                if !p.is_empty() {
                                    return Ok(p);
                                }
                            }
                        }
                    }
                }
            }
            Ok(Event::Eof) => break,
            Err(e) => {
                return Err(AppError::Other(format!(
                    "Failed to parse META-INF/container.xml: {}",
                    e
                )))
            }
            _ => {}
        }
        buf.clear();
    }
    Err(AppError::Other(
        "Could not find rootfile full-path in META-INF/container.xml".to_string(),
    ))
}

fn parse_opf(archive: &mut ZipArchive<File>) -> Result<EpubPackage, AppError> {
    let opf_path = parse_container_opf_path(archive)?;
    let opf_dir = dir_of_zip_path(&opf_path);
    let bytes = read_zip_entry(archive, &opf_path)?;

    let mut reader = Reader::from_reader(bytes.as_slice());
    let mut buf = Vec::new();

    let mut title = String::new();
    let mut author = String::new();
    let mut cover_meta_id: Option<String> = None;
    let mut spine_toc_id: Option<String> = None;
    let mut manifest: HashMap<String, ManifestItem> = HashMap::new();
    let mut spine_ids: Vec<String> = Vec::new();

    let mut in_title = false;
    let mut in_creator = false;

    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Start(e)) => {
                let lname = local_name(e.name().as_ref()).to_vec();
                match lname.as_slice() {
                    b"title" => in_title = true,
                    b"creator" => in_creator = true,
                    b"spine" => {
                        for attr in e.attributes().flatten() {
                            if local_name(attr.key.as_ref()) == b"toc" {
                                if let Ok(v) = attr.unescape_value() {
                                    spine_toc_id = Some(v.into_owned());
                                }
                            }
                        }
                    }
                    b"meta" => handle_meta_attrs(&e, &mut cover_meta_id),
                    b"item" => handle_manifest_item(&e, &mut manifest),
                    b"itemref" => handle_spine_itemref(&e, &mut spine_ids),
                    _ => {}
                }
            }
            Ok(Event::Empty(e)) => {
                let lname = local_name(e.name().as_ref()).to_vec();
                match lname.as_slice() {
                    b"meta" => handle_meta_attrs(&e, &mut cover_meta_id),
                    b"item" => handle_manifest_item(&e, &mut manifest),
                    b"itemref" => handle_spine_itemref(&e, &mut spine_ids),
                    _ => {}
                }
            }
            Ok(Event::Text(e)) => {
                if in_title && title.is_empty() {
                    if let Ok(t) = e.unescape() {
                        let trimmed = t.trim();
                        if !trimmed.is_empty() {
                            title = trimmed.to_string();
                        }
                    }
                } else if in_creator && author.is_empty() {
                    if let Ok(a) = e.unescape() {
                        let trimmed = a.trim();
                        if !trimmed.is_empty() {
                            author = trimmed.to_string();
                        }
                    }
                }
            }
            Ok(Event::End(e)) => match local_name(e.name().as_ref()) {
                b"title" => in_title = false,
                b"creator" => in_creator = false,
                _ => {}
            },
            Ok(Event::Eof) => break,
            Err(e) => return Err(AppError::Other(format!("Failed to parse OPF: {}", e))),
            _ => {}
        }
        buf.clear();
    }

    Ok(EpubPackage {
        opf_dir,
        title,
        author,
        cover_meta_id,
        spine_toc_id,
        manifest,
        spine_ids,
    })
}

fn handle_meta_attrs(e: &quick_xml::events::BytesStart<'_>, cover_meta_id: &mut Option<String>) {
    let mut name_val = None;
    let mut content_val = None;
    for attr in e.attributes().flatten() {
        let key = local_name(attr.key.as_ref());
        if let Ok(v) = attr.unescape_value() {
            match key {
                b"name" => name_val = Some(v.into_owned()),
                b"content" => content_val = Some(v.into_owned()),
                _ => {}
            }
        }
    }
    if name_val.as_deref() == Some("cover") && cover_meta_id.is_none() {
        *cover_meta_id = content_val;
    }
}

fn handle_manifest_item(
    e: &quick_xml::events::BytesStart<'_>,
    manifest: &mut HashMap<String, ManifestItem>,
) {
    let mut id = String::new();
    let mut href = String::new();
    let mut media_type = String::new();
    let mut properties = String::new();
    for attr in e.attributes().flatten() {
        let key = local_name(attr.key.as_ref());
        if let Ok(v) = attr.unescape_value() {
            match key {
                b"id" => id = v.into_owned(),
                b"href" => href = v.into_owned(),
                b"media-type" => media_type = v.into_owned(),
                b"properties" => properties = v.into_owned(),
                _ => {}
            }
        }
    }
    if !id.is_empty() && !href.is_empty() {
        manifest.insert(
            id.clone(),
            ManifestItem {
                id,
                href,
                media_type,
                properties,
            },
        );
    }
}

fn handle_spine_itemref(e: &quick_xml::events::BytesStart<'_>, spine_ids: &mut Vec<String>) {
    for attr in e.attributes().flatten() {
        if local_name(attr.key.as_ref()) == b"idref" {
            if let Ok(v) = attr.unescape_value() {
                if !v.is_empty() {
                    spine_ids.push(v.into_owned());
                }
            }
        }
    }
}

fn find_cover_item(pkg: &EpubPackage) -> Option<&ManifestItem> {
    // 1. EPUB3 properties="cover-image"
    if let Some(item) = pkg
        .manifest
        .values()
        .find(|i| i.properties.split_whitespace().any(|p| p == "cover-image"))
    {
        return Some(item);
    }
    // 2. EPUB2 <meta name="cover" content="id"/>
    if let Some(ref cid) = pkg.cover_meta_id {
        if let Some(item) = pkg.manifest.get(cid) {
            return Some(item);
        }
    }
    // 3. Fallback: image manifest item with id containing "cover"
    pkg.manifest.values().find(|i| {
        i.media_type.starts_with("image/")
            && i.id.to_ascii_lowercase().contains("cover")
    })
}

fn extension_for_image(href: &str, media_type: &str) -> &'static str {
    let ext = Path::new(href)
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase());
    match ext.as_deref() {
        Some("png") => "png",
        Some("jpg") | Some("jpeg") => "jpg",
        Some("webp") => "webp",
        Some("gif") => "gif",
        _ => match media_type.to_ascii_lowercase().as_str() {
            "image/png" => "png",
            "image/webp" => "webp",
            "image/gif" => "gif",
            _ => "jpg",
        },
    }
}

fn normalize_display_path(path: &Path) -> String {
    let resolved = std::fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
    let s = resolved.to_string_lossy().into_owned();
    s.strip_prefix(r"\\?\").unwrap_or(&s).to_string()
}

fn parse_ncx_titles(
    archive: &mut ZipArchive<File>,
    ncx_zip_path: &str,
) -> HashMap<String, String> {
    let mut map = HashMap::new();
    let Ok(bytes) = read_zip_entry(archive, ncx_zip_path) else {
        return map;
    };
    let ncx_dir = dir_of_zip_path(ncx_zip_path);
    let mut reader = Reader::from_reader(bytes.as_slice());
    let mut buf = Vec::new();

    let mut in_text = false;
    let mut current_label = String::new();

    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Start(e)) => match local_name(e.name().as_ref()) {
                b"navPoint" => current_label.clear(),
                b"text" => in_text = true,
                b"content" => {
                    if let Some(src) = attr_value(&e, b"src") {
                        if let Some(resolved) = resolve_zip_path(&ncx_dir, &src) {
                            if !current_label.trim().is_empty() {
                                map.entry(resolved)
                                    .or_insert_with(|| current_label.trim().to_string());
                            }
                        }
                    }
                }
                _ => {}
            },
            Ok(Event::Empty(e)) => {
                if local_name(e.name().as_ref()) == b"content" {
                    if let Some(src) = attr_value(&e, b"src") {
                        if let Some(resolved) = resolve_zip_path(&ncx_dir, &src) {
                            if !current_label.trim().is_empty() {
                                map.entry(resolved)
                                    .or_insert_with(|| current_label.trim().to_string());
                            }
                        }
                    }
                }
            }
            Ok(Event::Text(e)) => {
                if in_text {
                    if let Ok(t) = e.unescape() {
                        current_label.push_str(&t);
                    }
                }
            }
            Ok(Event::End(e)) => {
                if local_name(e.name().as_ref()) == b"text" {
                    in_text = false;
                }
            }
            Ok(Event::Eof) => break,
            Err(_) => break,
            _ => {}
        }
        buf.clear();
    }
    map
}

fn parse_nav_titles(
    archive: &mut ZipArchive<File>,
    nav_zip_path: &str,
) -> HashMap<String, String> {
    let mut map = HashMap::new();
    let Ok(bytes) = read_zip_entry(archive, nav_zip_path) else {
        return map;
    };
    let nav_dir = dir_of_zip_path(nav_zip_path);
    let mut reader = Reader::from_reader(bytes.as_slice());
    let mut buf = Vec::new();

    let mut in_a = false;
    let mut current_href: Option<String> = None;
    let mut current_text = String::new();

    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Start(e)) => {
                if local_name(e.name().as_ref()) == b"a" {
                    in_a = true;
                    current_href = attr_value(&e, b"href");
                    current_text.clear();
                }
            }
            Ok(Event::Text(e)) => {
                if in_a {
                    if let Ok(t) = e.unescape() {
                        current_text.push_str(&t);
                    }
                }
            }
            Ok(Event::End(e)) => {
                if local_name(e.name().as_ref()) == b"a" {
                    in_a = false;
                    if let Some(href) = current_href.take() {
                        if let Some(resolved) = resolve_zip_path(&nav_dir, &href) {
                            let label = current_text.trim();
                            if !label.is_empty() {
                                map.entry(resolved).or_insert_with(|| label.to_string());
                            }
                        }
                    }
                }
            }
            Ok(Event::Eof) => break,
            Err(_) => break,
            _ => {}
        }
        buf.clear();
    }
    map
}

fn attr_value(e: &quick_xml::events::BytesStart<'_>, target: &[u8]) -> Option<String> {
    for attr in e.attributes().flatten() {
        if local_name(attr.key.as_ref()) == target {
            if let Ok(v) = attr.unescape_value() {
                return Some(v.into_owned());
            }
        }
    }
    None
}

fn build_toc_map(archive: &mut ZipArchive<File>, pkg: &EpubPackage) -> HashMap<String, String> {
    // Prefer EPUB3 NAV
    if let Some(nav_item) = pkg
        .manifest
        .values()
        .find(|i| i.properties.split_whitespace().any(|p| p == "nav"))
    {
        if let Some(nav_path) = resolve_zip_path(&pkg.opf_dir, &nav_item.href) {
            let nav_map = parse_nav_titles(archive, &nav_path);
            if !nav_map.is_empty() {
                return nav_map;
            }
        }
    }

    // Fallback to EPUB2 NCX
    let ncx_item = pkg
        .spine_toc_id
        .as_ref()
        .and_then(|id| pkg.manifest.get(id))
        .or_else(|| {
            pkg.manifest
                .values()
                .find(|i| i.media_type == "application/x-dtbncx+xml")
        });

    if let Some(ncx) = ncx_item {
        if let Some(ncx_path) = resolve_zip_path(&pkg.opf_dir, &ncx.href) {
            return parse_ncx_titles(archive, &ncx_path);
        }
    }

    HashMap::new()
}

fn extract_xhtml_title(xhtml: &str) -> Option<String> {
    static RE: OnceLock<Regex> = OnceLock::new();
    let re = RE.get_or_init(|| Regex::new(r"(?is)<title\b[^>]*>(.*?)</title>").unwrap());
    re.captures(xhtml)
        .and_then(|c| c.get(1))
        .map(|m| m.as_str().trim().to_string())
        .filter(|s| !s.is_empty())
}

fn spine_items_resolved(pkg: &EpubPackage) -> Vec<String> {
    pkg.spine_ids
        .iter()
        .filter_map(|id| pkg.manifest.get(id))
        .filter_map(|item| resolve_zip_path(&pkg.opf_dir, &item.href))
        .collect()
}

pub fn parse_epub_meta(
    file_path: &Path,
    book_id: &str,
    covers_dir: &Path,
) -> Result<ParsedBookMeta, AppError> {
    let file = File::open(file_path)?;
    let mut archive = ZipArchive::new(file)
        .map_err(|e| AppError::Other(format!("Invalid EPUB ZIP archive: {}", e)))?;
    let pkg = parse_opf(&mut archive)?;
    let spine_paths = spine_items_resolved(&pkg);

    let title = if pkg.title.is_empty() {
        file_path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("未命名")
            .to_string()
    } else {
        pkg.title.clone()
    };

    let mut cover_path: Option<String> = None;
    if let Some(cover_item) = find_cover_item(&pkg) {
        if let Some(cover_zip_path) = resolve_zip_path(&pkg.opf_dir, &cover_item.href) {
            if let Ok(cover_bytes) = read_zip_entry(&mut archive, &cover_zip_path) {
                std::fs::create_dir_all(covers_dir)?;
                let ext = extension_for_image(&cover_item.href, &cover_item.media_type);
                let dest = covers_dir.join(format!("{}.{}", book_id, ext));
                std::fs::write(&dest, &cover_bytes)?;
                cover_path = Some(normalize_display_path(&dest));
            }
        }
    }

    Ok(ParsedBookMeta {
        title,
        author: pkg.author,
        encoding: "utf-8".to_string(),
        total_chapters: spine_paths.len(),
        cover_path,
    })
}

pub fn list_epub_chapters(file_path: &Path) -> Result<Vec<ChapterSummary>, AppError> {
    let file = File::open(file_path)?;
    let mut archive = ZipArchive::new(file)
        .map_err(|e| AppError::Other(format!("Invalid EPUB ZIP archive: {}", e)))?;
    let pkg = parse_opf(&mut archive)?;
    let toc_map = build_toc_map(&mut archive, &pkg);
    let spine_paths = spine_items_resolved(&pkg);

    let mut summaries = Vec::with_capacity(spine_paths.len());
    for (index, zip_path) in spine_paths.into_iter().enumerate() {
        let title = if let Some(t) = toc_map.get(&zip_path) {
            t.clone()
        } else {
            let fallback_from_doc = read_zip_entry(&mut archive, &zip_path)
                .ok()
                .and_then(|bytes| {
                    let s = String::from_utf8_lossy(&bytes);
                    extract_xhtml_title(&s)
                });
            fallback_from_doc.unwrap_or_else(|| format!("第 {} 章", index + 1))
        };
        summaries.push(ChapterSummary { index, title });
    }
    Ok(summaries)
}

fn extract_body_inner_html(xhtml: &str) -> String {
    static RE: OnceLock<Regex> = OnceLock::new();
    let re = RE.get_or_init(|| Regex::new(r"(?is)<body\b[^>]*>(.*?)</body>").unwrap());
    if let Some(caps) = re.captures(xhtml) {
        if let Some(m) = caps.get(1) {
            return m.as_str().to_string();
        }
    }
    xhtml.to_string()
}

fn escape_html_attr(value: &str) -> String {
    value
        .replace('&', "&amp;")
        .replace('"', "&quot;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}

fn extract_and_cache_image(
    archive: &mut ZipArchive<File>,
    chapter_dir: &str,
    raw_src: &str,
    book_cache_dir: &Path,
) -> Option<String> {
    let trimmed = raw_src.trim();
    let lower = trimmed.to_ascii_lowercase();
    if trimmed.is_empty()
        || lower.starts_with("http://")
        || lower.starts_with("https://")
        || lower.starts_with("data:")
        || lower.starts_with("javascript:")
    {
        return None;
    }

    let zip_path = resolve_zip_path(chapter_dir, trimmed)?;
    let mut dest = PathBuf::from(book_cache_dir);
    for seg in zip_path.split('/') {
        if seg.is_empty() || seg == "." || seg == ".." {
            return None;
        }
        dest.push(seg);
    }

    if !dest.starts_with(book_cache_dir) {
        return None;
    }

    if !dest.exists() {
        let bytes = read_zip_entry(archive, &zip_path).ok()?;
        if let Some(parent) = dest.parent() {
            std::fs::create_dir_all(parent).ok()?;
        }
        std::fs::write(&dest, &bytes).ok()?;
    }

    Some(normalize_display_path(&dest))
}

fn rewrite_images(
    html: &str,
    archive: &mut ZipArchive<File>,
    chapter_dir: &str,
    book_cache_dir: &Path,
) -> String {
    static IMG_TAG_RE: OnceLock<Regex> = OnceLock::new();
    static DATA_LOCAL_SRC_ATTR_RE: OnceLock<Regex> = OnceLock::new();
    static SRC_ATTR_RE: OnceLock<Regex> = OnceLock::new();
    static SVG_IMAGE_RE: OnceLock<Regex> = OnceLock::new();
    static HREF_ATTR_RE: OnceLock<Regex> = OnceLock::new();

    let img_tag_re = IMG_TAG_RE.get_or_init(|| Regex::new(r"(?is)<img\b[^>]*>").unwrap());
    let data_local_src_attr_re = DATA_LOCAL_SRC_ATTR_RE.get_or_init(|| {
        Regex::new(r#"(?is)\bdata-local-src(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?"#).unwrap()
    });
    let src_attr_re = SRC_ATTR_RE
        .get_or_init(|| Regex::new(r#"(?is)\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)')"#).unwrap());
    let svg_image_re =
        SVG_IMAGE_RE.get_or_init(|| Regex::new(r"(?is)<image\b[^>]*/?>").unwrap());
    let href_attr_re = HREF_ATTR_RE.get_or_init(|| {
        Regex::new(r#"(?is)\b(?:xlink:)?href\s*=\s*(?:"([^"]*)"|'([^']*)')"#).unwrap()
    });

    // 1. Strip any attacker-authored data-local-src first, then rewrite <img src="...">
    let after_img = img_tag_re
        .replace_all(html, |caps: &regex::Captures<'_>| {
            let tag = caps.get(0).map(|m| m.as_str()).unwrap_or("");
            let cleaned_tag = data_local_src_attr_re.replace_all(tag, "");
            if let Some(src_caps) = src_attr_re.captures(&cleaned_tag) {
                let raw_src = src_caps
                    .get(1)
                    .or_else(|| src_caps.get(2))
                    .map(|m| m.as_str())
                    .unwrap_or("");
                if let Some(cached_path) =
                    extract_and_cache_image(archive, chapter_dir, raw_src, book_cache_dir)
                {
                    let replacement = format!(
                        r#"src="" data-local-src="{}""#,
                        escape_html_attr(&cached_path)
                    );
                    return src_attr_re
                        .replace(&cleaned_tag, regex::NoExpand(replacement.as_str()))
                        .into_owned();
                }
            }
            cleaned_tag.into_owned()
        })
        .into_owned();

    // 2. Rewrite SVG <image xlink:href="..."/> -> <img src="" data-local-src="<abs_path>" alt="" />
    svg_image_re
        .replace_all(&after_img, |caps: &regex::Captures<'_>| {
            let tag = caps.get(0).map(|m| m.as_str()).unwrap_or("");
            if let Some(href_caps) = href_attr_re.captures(tag) {
                let raw_href = href_caps
                    .get(1)
                    .or_else(|| href_caps.get(2))
                    .map(|m| m.as_str())
                    .unwrap_or("");
                if let Some(cached_path) =
                    extract_and_cache_image(archive, chapter_dir, raw_href, book_cache_dir)
                {
                    return format!(
                        r#"<img src="" data-local-src="{}" alt="" />"#,
                        escape_html_attr(&cached_path)
                    );
                }
            }
            String::new()
        })
        .into_owned()
}

fn sanitize_epub_html(html: &str) -> String {
    let tags: HashSet<&str> = [
        "p",
        "div",
        "span",
        "br",
        "hr",
        "h1",
        "h2",
        "h3",
        "h4",
        "h5",
        "h6",
        "em",
        "strong",
        "b",
        "i",
        "u",
        "blockquote",
        "ul",
        "ol",
        "li",
        "img",
        "figure",
        "figcaption",
        "ruby",
        "rt",
        "rp",
        "table",
        "thead",
        "tbody",
        "tr",
        "td",
        "th",
        "sup",
        "sub",
        "nav",
        "a",
    ]
    .into_iter()
    .collect();

    let clean_content: HashSet<&str> = ["script", "style", "iframe", "object", "embed"]
        .into_iter()
        .collect();

    let mut builder = ammonia::Builder::empty();
    builder
        .tags(tags)
        .clean_content_tags(clean_content)
        .add_generic_attributes(["title"])
        .add_tag_attributes("img", ["src", "alt", "title", "data-local-src"]);

    builder.clean(html).to_string()
}

pub fn read_epub_chapter(
    file_path: &Path,
    book_id: &str,
    cache_root: &Path,
    chapter_index: usize,
) -> Result<ChapterContent, AppError> {
    let file = File::open(file_path)?;
    let mut archive = ZipArchive::new(file)
        .map_err(|e| AppError::Other(format!("Invalid EPUB ZIP archive: {}", e)))?;
    let pkg = parse_opf(&mut archive)?;
    let spine_paths = spine_items_resolved(&pkg);
    let total_chapters = spine_paths.len();

    if chapter_index >= total_chapters {
        return Err(AppError::NotFound(format!(
            "EPUB chapter index {} out of range (total {})",
            chapter_index, total_chapters
        )));
    }

    let toc_map = build_toc_map(&mut archive, &pkg);
    let chapter_zip_path = &spine_paths[chapter_index];
    let chapter_dir = dir_of_zip_path(chapter_zip_path);
    let raw_bytes = read_zip_entry(&mut archive, chapter_zip_path)?;
    let xhtml = String::from_utf8_lossy(&raw_bytes).into_owned();

    let title = toc_map
        .get(chapter_zip_path)
        .cloned()
        .or_else(|| extract_xhtml_title(&xhtml))
        .unwrap_or_else(|| format!("第 {} 章", chapter_index + 1));

    let body_html = extract_body_inner_html(&xhtml);
    let book_cache_dir = cache_root.join(book_id);
    let rewritten = rewrite_images(&body_html, &mut archive, &chapter_dir, &book_cache_dir);
    let sanitized = sanitize_epub_html(&rewritten);

    Ok(ChapterContent {
        index: chapter_index,
        title,
        format: "epub".to_string(),
        content: sanitized,
        total_chapters,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use std::path::PathBuf;
    use zip::write::SimpleFileOptions;

    struct TempDir(PathBuf);

    impl TempDir {
        fn new() -> Self {
            let dir =
                std::env::temp_dir().join(format!("novel-reader-epub-{}", uuid::Uuid::new_v4()));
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

    fn make_1x1_png() -> Vec<u8> {
        let img = image::RgbaImage::from_pixel(1, 1, image::Rgba([255, 0, 0, 255]));
        let mut buf = std::io::Cursor::new(Vec::new());
        img.write_to(&mut buf, image::ImageFormat::Png).unwrap();
        buf.into_inner()
    }

    fn build_sample_epub(dest: &Path) {
        let file = std::fs::File::create(dest).unwrap();
        let mut zip = zip::ZipWriter::new(file);
        let opts = SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored);

        zip.start_file("mimetype", opts).unwrap();
        zip.write_all(b"application/epub+zip").unwrap();

        zip.start_file("META-INF/container.xml", opts).unwrap();
        zip.write_all(
            br#"<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>"#,
        )
        .unwrap();

        zip.start_file("OEBPS/content.opf", opts).unwrap();
        zip.write_all(
            r#"<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="2.0" unique-identifier="BookId">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>測試輕小說</dc:title>
    <dc:creator>測試作者</dc:creator>
    <meta name="cover" content="cover-img"/>
  </metadata>
  <manifest>
    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
    <item id="cover-img" href="images/cover.png" media-type="image/png" properties="cover-image"/>
    <item id="pic1" href="images/pic.png" media-type="image/png"/>
    <item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine toc="ncx">
    <itemref idref="ch1"/>
  </spine>
</package>"#
                .as_bytes(),
        )
        .unwrap();

        zip.start_file("OEBPS/toc.ncx", opts).unwrap();
        zip.write_all(
            r#"<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <navMap>
    <navPoint id="nav1" playOrder="1">
      <navLabel><text>第一章 插圖與安全測試</text></navLabel>
      <content src="ch1.xhtml"/>
    </navPoint>
  </navMap>
</ncx>"#
                .as_bytes(),
        )
        .unwrap();

        zip.start_file("OEBPS/ch1.xhtml", opts).unwrap();
        zip.write_all(
            r#"<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml">
<head><title>Ch1</title></head>
<body>
  <h1>第一章</h1>
  <p onclick="alert('xss')">歡迎閱讀小說。</p>
  <script>alert(1)</script>
  <img src="images/pic.png" alt="插圖"/>
  <img src="images/missing.png" alt="缺圖"/>
</body>
</html>"#
                .as_bytes(),
        )
        .unwrap();

        let png = make_1x1_png();
        zip.start_file("OEBPS/images/cover.png", opts).unwrap();
        zip.write_all(&png).unwrap();

        zip.start_file("OEBPS/images/pic.png", opts).unwrap();
        zip.write_all(&png).unwrap();

        zip.finish().unwrap();
    }

    #[test]
    fn test_epub_meta_cover_chapters_and_sanitized_image_rewrite() {
        let tmp = TempDir::new();
        let epub_path = tmp.path().join("sample.epub");
        let covers_dir = tmp.path().join("covers");
        let cache_root = tmp.path().join("epub-cache");
        build_sample_epub(&epub_path);

        let meta = parse_epub_meta(&epub_path, "book-123", &covers_dir).unwrap();
        assert_eq!(meta.title, "測試輕小說");
        assert_eq!(meta.author, "測試作者");
        assert_eq!(meta.total_chapters, 1);
        let cover_path = meta.cover_path.expect("cover should be extracted");
        assert!(Path::new(&cover_path).exists());

        let chapters = list_epub_chapters(&epub_path).unwrap();
        assert_eq!(chapters.len(), 1);
        assert_eq!(chapters[0].title, "第一章 插圖與安全測試");

        let ch = read_epub_chapter(&epub_path, "book-123", &cache_root, 0).unwrap();
        assert_eq!(ch.format, "epub");
        assert_eq!(ch.title, "第一章 插圖與安全測試");
        assert_eq!(ch.total_chapters, 1);
        assert!(ch.content.contains("歡迎閱讀小說。"));
        assert!(!ch.content.contains("<script"));
        assert!(!ch.content.contains("alert(1)"));
        assert!(!ch.content.contains("onclick"));
        assert!(ch.content.contains("data-local-src="));

        let cached_img = cache_root
            .join("book-123")
            .join("OEBPS")
            .join("images")
            .join("pic.png");
        assert!(cached_img.exists(), "expected cached image at {:?}", cached_img);
    }

    #[test]
    fn test_zip_slip_rejected_and_svg_image_rewritten() {
        assert_eq!(resolve_zip_path("OEBPS", "../../etc/passwd"), None);
        assert_eq!(resolve_zip_path("", "../secret.txt"), None);
        assert_eq!(resolve_zip_path("OEBPS", "/abs/path.png"), None);
        assert_eq!(
            resolve_zip_path("OEBPS/text", "../images/pic%201.png"),
            Some("OEBPS/images/pic 1.png".to_string())
        );

        let sanitized = sanitize_epub_html(
            r#"<p><img src="javascript:alert(1)" alt="bad" /><iframe src="https://evil.example"></iframe></p>"#,
        );
        assert!(!sanitized.contains("javascript:"));
        assert!(!sanitized.contains("<iframe"));
    }

    #[test]
    fn test_untrusted_data_local_src_stripped_from_adversarial_epub() {
        let tmp = TempDir::new();
        let epub_path = tmp.path().join("adversarial.epub");
        let cache_root = tmp.path().join("epub-cache");

        {
            let file = std::fs::File::create(&epub_path).unwrap();
            let mut zip = zip::ZipWriter::new(file);
            let opts =
                SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored);

            zip.start_file("mimetype", opts).unwrap();
            zip.write_all(b"application/epub+zip").unwrap();

            zip.start_file("META-INF/container.xml", opts).unwrap();
            zip.write_all(
                br#"<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>"#,
            )
            .unwrap();

            zip.start_file("OEBPS/content.opf", opts).unwrap();
            zip.write_all(
                br#"<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="2.0" unique-identifier="BookId">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>Adversarial</dc:title>
  </metadata>
  <manifest>
    <item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine>
    <itemref idref="ch1"/>
  </spine>
</package>"#,
            )
            .unwrap();

            zip.start_file("OEBPS/ch1.xhtml", opts).unwrap();
            zip.write_all(
                br#"<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml">
<head><title>Adversarial</title></head>
<body>
  <img src="" alt="x onerror=alert(1) y" data-local-src="https://evil/$'.png" />
</body>
</html>"#,
            )
            .unwrap();

            zip.finish().unwrap();
        }

        let ch = read_epub_chapter(&epub_path, "adv-book", &cache_root, 0).unwrap();
        assert!(!ch.content.contains("data-local-src"));
        assert!(!ch.content.contains("https://evil"));
    }
}
