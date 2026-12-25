use std::io::Cursor;
use std::path::Path;

use image::codecs::gif::GifDecoder;
use image::imageops::FilterType;
use image::{AnimationDecoder, ImageFormat, ImageReader};
use uuid::Uuid;

use crate::error::AppError;

const MAX_IMAGE_BYTES: usize = 15 * 1024 * 1024;
const MAX_IMAGE_DIMENSION: u32 = 2400;

fn normalize_allowed_ext(ext_hint: &str) -> Result<&'static str, AppError> {
    let cleaned = ext_hint.trim().trim_start_matches('.').to_ascii_lowercase();
    match cleaned.as_str() {
        "png" => Ok("png"),
        "jpg" => Ok("jpg"),
        "jpeg" => Ok("jpeg"),
        "webp" => Ok("webp"),
        "gif" => Ok("gif"),
        other => Err(AppError::InvalidInput(format!(
            "Unsupported image extension '{}'; allowed: png, jpg, jpeg, webp, gif",
            other
        ))),
    }
}

fn validate_image_format(bytes: &[u8]) -> Result<ImageFormat, AppError> {
    let fmt = image::guess_format(bytes)
        .map_err(|e| AppError::InvalidInput(format!("Invalid image data: {}", e)))?;
    match fmt {
        ImageFormat::Png | ImageFormat::Jpeg | ImageFormat::WebP | ImageFormat::Gif => Ok(fmt),
        other => Err(AppError::InvalidInput(format!(
            "Unsupported image format: {:?}",
            other
        ))),
    }
}

fn is_animated_gif(bytes: &[u8]) -> bool {
    let Ok(decoder) = GifDecoder::new(Cursor::new(bytes)) else {
        return false;
    };
    decoder.into_frames().take(2).count() > 1
}

fn normalize_display_path(path: &Path) -> String {
    let resolved = std::fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
    let s = resolved.to_string_lossy().into_owned();
    s.strip_prefix(r"\\?\").unwrap_or(&s).to_string()
}

pub fn save_image_from_path(source: &Path, characters_dir: &Path) -> Result<String, AppError> {
    let ext = source
        .extension()
        .and_then(|e| e.to_str())
        .ok_or_else(|| AppError::InvalidInput("Source image has no file extension".to_string()))?;
    let bytes = std::fs::read(source)?;
    save_image_from_bytes(&bytes, ext, characters_dir)
}

pub fn save_image_from_bytes(
    bytes: &[u8],
    ext_hint: &str,
    characters_dir: &Path,
) -> Result<String, AppError> {
    let ext = normalize_allowed_ext(ext_hint)?;
    let detected_format = validate_image_format(bytes)?;

    let (width, height) = ImageReader::with_format(Cursor::new(bytes), detected_format)
        .into_dimensions()
        .map_err(|e| AppError::InvalidInput(format!("Failed to read image dimensions: {}", e)))?;

    let exceeds_size = bytes.len() > MAX_IMAGE_BYTES;
    let exceeds_dims = width > MAX_IMAGE_DIMENSION || height > MAX_IMAGE_DIMENSION;
    let preserve_animated_gif =
        detected_format == ImageFormat::Gif && !exceeds_size && is_animated_gif(bytes);

    std::fs::create_dir_all(characters_dir)?;
    let dest = characters_dir.join(format!("{}.{}", Uuid::new_v4(), ext));

    if (exceeds_size || exceeds_dims) && !preserve_animated_gif {
        let img = image::load_from_memory_with_format(bytes, detected_format)
            .map_err(|e| AppError::InvalidInput(format!("Failed to decode image: {}", e)))?;
        let resized = img.resize(MAX_IMAGE_DIMENSION, MAX_IMAGE_DIMENSION, FilterType::Lanczos3);
        let save_fmt = match ext {
            "png" => ImageFormat::Png,
            "jpg" | "jpeg" => ImageFormat::Jpeg,
            "webp" => ImageFormat::WebP,
            "gif" => ImageFormat::Gif,
            _ => detected_format,
        };
        if save_fmt == ImageFormat::Jpeg {
            resized
                .to_rgb8()
                .save_with_format(&dest, ImageFormat::Jpeg)
                .map_err(|e| AppError::Other(format!("Failed to save resized JPEG: {}", e)))?;
        } else {
            resized
                .save_with_format(&dest, save_fmt)
                .map_err(|e| AppError::Other(format!("Failed to save resized image: {}", e)))?;
        }
    } else {
        std::fs::write(&dest, bytes)?;
    }

    Ok(normalize_display_path(&dest))
}

pub fn remove_image_file(path: &str) {
    if !path.trim().is_empty() {
        let _ = std::fs::remove_file(path);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    struct TempDir(PathBuf);

    impl TempDir {
        fn new() -> Self {
            let dir =
                std::env::temp_dir().join(format!("novel-reader-img-{}", uuid::Uuid::new_v4()));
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

    fn make_png(w: u32, h: u32) -> Vec<u8> {
        let img = image::RgbaImage::from_pixel(w, h, image::Rgba([0, 128, 255, 255]));
        let mut buf = std::io::Cursor::new(Vec::new());
        img.write_to(&mut buf, image::ImageFormat::Png).unwrap();
        buf.into_inner()
    }

    #[test]
    fn test_save_valid_png_reject_invalid_and_remove() {
        let tmp = TempDir::new();
        let chars_dir = tmp.path().join("characters");

        let png_bytes = make_png(16, 16);
        let saved_path = save_image_from_bytes(&png_bytes, "png", &chars_dir).unwrap();
        let p = Path::new(&saved_path);
        assert!(p.exists());
        assert_eq!(p.extension().and_then(|e| e.to_str()), Some("png"));
        let stem = p.file_stem().and_then(|s| s.to_str()).unwrap();
        assert!(uuid::Uuid::parse_str(stem).is_ok());

        // Reject unsupported extension
        assert!(save_image_from_bytes(&png_bytes, "exe", &chars_dir).is_err());

        // Reject invalid bytes even with .png extension
        assert!(save_image_from_bytes(b"not an image", "png", &chars_dir).is_err());

        // Remove file succeeds (and removing again does not panic)
        remove_image_file(&saved_path);
        assert!(!p.exists());
        remove_image_file(&saved_path);
    }

    #[test]
    fn test_oversized_image_is_resized_to_max_2400() {
        let tmp = TempDir::new();
        let chars_dir = tmp.path().join("characters");

        // 2600 x 1300 -> should resize proportionally to 2400 x 1200
        let big_png = make_png(2600, 1300);
        let saved_path = save_image_from_bytes(&big_png, "png", &chars_dir).unwrap();
        let dims = image::image_dimensions(&saved_path).unwrap();
        assert_eq!(dims, (2400, 1200));
    }

    #[test]
    fn test_save_image_from_path_copies_into_characters_dir() {
        let tmp = TempDir::new();
        let src = tmp.path().join("avatar.png");
        let chars_dir = tmp.path().join("characters");
        std::fs::write(&src, make_png(32, 32)).unwrap();

        let saved_path = save_image_from_path(&src, &chars_dir).unwrap();
        assert!(Path::new(&saved_path).exists());
        assert_ne!(Path::new(&saved_path), src.as_path());
    }
}
