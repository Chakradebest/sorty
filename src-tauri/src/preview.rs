//! Previews. The interface asks for `sorty-preview://localhost/<file id>`, never
//! for a path, and gets only indexed files of the types listed here.

use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;
use std::sync::PoisonError;

use sorty_core::Error;
use sorty_platform::shell::{Picture, picture};
use tauri::http::{Method, Request, Response, StatusCode, header};
use tauri::{AppHandle, Manager, UriSchemeContext, UriSchemeResponder, Wry};

use crate::contract::{PreviewKind, TextPreview};
use crate::state::AppState;

pub const SCHEME: &str = "sorty-preview";

/// The page that may read previews from scripts, which the PDF view does.
const INTERFACE: &str = if tauri::is_dev() {
    "http://localhost:1420"
} else if cfg!(windows) {
    "http://tauri.localhost"
} else {
    "tauri://localhost"
};

/// Larger images are shown as Windows' thumbnail instead: decoded, they could
/// take gigabytes.
const LARGEST_IMAGE: u64 = 100 * 1024 * 1024;
/// Media players ask for "the rest of the file". They get it in pieces.
const LARGEST_PIECE: u64 = 2 * 1024 * 1024;
const TEXT_LIMIT: u64 = 256 * 1024;
const THUMBNAIL_SIZE: i32 = 1024;
const ICON_SIZE: i32 = 128;

/// How to show a file, and its media type. Decided by extension, never by
/// sniffing: contents that lie about their type just fail to display.
pub fn kind_of(extension: &str) -> (PreviewKind, &'static str) {
    use PreviewKind::{Audio, Image, Other, Pdf, Text, Video};
    match extension {
        "png" => (Image, "image/png"),
        "jpg" | "jpeg" | "jpe" | "jfif" => (Image, "image/jpeg"),
        "gif" => (Image, "image/gif"),
        "webp" => (Image, "image/webp"),
        "avif" => (Image, "image/avif"),
        "bmp" => (Image, "image/bmp"),
        "ico" => (Image, "image/x-icon"),
        "svg" => (Image, "image/svg+xml"),
        "pdf" => (Pdf, "application/pdf"),
        "mp4" | "m4v" => (Video, "video/mp4"),
        "webm" => (Video, "video/webm"),
        "mov" => (Video, "video/quicktime"),
        "mkv" => (Video, "video/x-matroska"),
        "mp3" => (Audio, "audio/mpeg"),
        "m4a" => (Audio, "audio/mp4"),
        "aac" => (Audio, "audio/aac"),
        "wav" => (Audio, "audio/wav"),
        "flac" => (Audio, "audio/flac"),
        "ogg" | "oga" | "opus" => (Audio, "audio/ogg"),
        "" | "txt" | "md" | "markdown" | "csv" | "tsv" | "log" | "json" | "jsonc" | "jsonl"
        | "xml" | "yaml" | "yml" | "toml" | "ini" | "cfg" | "conf" | "html" | "htm" | "css"
        | "scss" | "js" | "mjs" | "cjs" | "jsx" | "ts" | "tsx" | "py" | "rs" | "go" | "java"
        | "kt" | "c" | "h" | "cpp" | "hpp" | "cs" | "php" | "rb" | "sh" | "ps1" | "bat" | "cmd"
        | "sql" | "lua" | "swift" | "r" | "tex" | "srt" | "vtt" | "reg" | "gitignore" => {
            (Text, "text/plain")
        }
        _ => (Other, ""),
    }
}

pub fn serve(
    context: UriSchemeContext<'_, Wry>,
    request: Request<Vec<u8>>,
    responder: UriSchemeResponder,
) {
    let app = context.app_handle().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let response = respond(&app, &request).unwrap_or_else(|status| {
            let mut response = Response::new(Vec::new());
            *response.status_mut() = status;
            // Without it, the interface sees a blocked request instead of the status.
            let origin = header::HeaderValue::from_static(INTERFACE);
            let headers = response.headers_mut();
            headers.insert(header::ACCESS_CONTROL_ALLOW_ORIGIN, origin);
            response
        });
        responder.respond(response);
    });
}

fn respond(app: &AppHandle, request: &Request<Vec<u8>>) -> Result<Response<Vec<u8>>, StatusCode> {
    // Safari's engine asks first whether it may request a part of a file.
    if request.method() == Method::OPTIONS {
        return Response::builder()
            .status(StatusCode::NO_CONTENT)
            .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, INTERFACE)
            .header(header::ACCESS_CONTROL_ALLOW_HEADERS, "range")
            .body(Vec::new())
            .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR);
    }
    if request.uri().path().trim_start_matches('/') == "wallpaper" {
        return wallpaper(app);
    }
    let download = request.uri().query() == Some("download");
    let mut parts = request.uri().path().trim_start_matches('/').split('/');
    let id = parts
        .next()
        .and_then(|id| id.parse().ok())
        .ok_or(StatusCode::NOT_FOUND)?;
    let engine = &app.state::<AppState>().engine;
    match (parts.next(), parts.next()) {
        (None, _) => {}
        (Some("picture"), None) => {
            let file = engine.file(id).map_err(|_| StatusCode::NOT_FOUND)?;
            let thumbnail = if file.cloud_only {
                Picture::CachedThumbnail
            } else {
                Picture::Thumbnail
            };
            let bmp = picture(&file.path, THUMBNAIL_SIZE, thumbnail)
                .or_else(|| picture(&file.path, ICON_SIZE, Picture::Icon))
                .ok_or(StatusCode::NOT_FOUND)?;
            return build(StatusCode::OK, "image/bmp", bmp, None);
        }
        _ => return Err(StatusCode::NOT_FOUND),
    }

    let (indexed, mut file) =
        engine
            .open_for_preview(id, download)
            .map_err(|error| match error {
                Error::Online => StatusCode::CONFLICT,
                Error::AccessDenied | Error::InUse => StatusCode::FORBIDDEN,
                _ => StatusCode::NOT_FOUND,
            })?;
    let (kind, media_type) = kind_of(&extension(&indexed.path));
    if matches!(kind, PreviewKind::Text | PreviewKind::Other) {
        return Err(StatusCode::UNSUPPORTED_MEDIA_TYPE);
    }
    let length = file.metadata().map_err(|_| StatusCode::NOT_FOUND)?.len();
    let range = request
        .headers()
        .get(header::RANGE)
        .and_then(|value| value.to_str().ok());
    match range {
        Some(range) => {
            let (start, end) =
                parse_range(range, length).ok_or(StatusCode::RANGE_NOT_SATISFIABLE)?;
            let bytes = read(&mut file, start, end - start + 1)?;
            // The file may have become shorter since.
            let end = start + bytes.len() as u64;
            if end == start {
                return Err(StatusCode::RANGE_NOT_SATISFIABLE);
            }
            let range = format!("bytes {start}-{}/{length}", end - 1);
            build(StatusCode::PARTIAL_CONTENT, media_type, bytes, Some(range))
        }
        None if length > LARGEST_IMAGE => Err(StatusCode::PAYLOAD_TOO_LARGE),
        None => build(
            StatusCode::OK,
            media_type,
            read(&mut file, 0, length)?,
            None,
        ),
    }
}

/// The desktop's picture. Its file often has no ending, so the contents decide what
/// it is, and anything that isn't a picture is refused.
fn wallpaper(app: &AppHandle) -> Result<Response<Vec<u8>>, StatusCode> {
    const LARGEST: u64 = 80 * 1024 * 1024;
    let state = app.state::<AppState>();
    let path = state.wallpaper.lock();
    let path = path.unwrap_or_else(PoisonError::into_inner).clone();
    let file = path.and_then(|path| File::open(path).ok());
    let mut file = file.ok_or(StatusCode::NOT_FOUND)?.take(LARGEST);
    let mut picture = Vec::new();
    file.read_to_end(&mut picture)
        .map_err(|_| StatusCode::NOT_FOUND)?;
    let kind = picture_type(&picture).ok_or(StatusCode::UNSUPPORTED_MEDIA_TYPE)?;
    build(StatusCode::OK, kind, picture, None)
}

fn picture_type(start: &[u8]) -> Option<&'static str> {
    match start {
        [0xFF, 0xD8, 0xFF, ..] => Some("image/jpeg"),
        [0x89, b'P', b'N', b'G', ..] => Some("image/png"),
        [b'B', b'M', ..] => Some("image/bmp"),
        [b'G', b'I', b'F', b'8', ..] => Some("image/gif"),
        [
            b'R',
            b'I',
            b'F',
            b'F',
            _,
            _,
            _,
            _,
            b'W',
            b'E',
            b'B',
            b'P',
            ..,
        ] => Some("image/webp"),
        _ => None,
    }
}

fn build(
    status: StatusCode,
    media_type: &str,
    body: Vec<u8>,
    range: Option<String>,
) -> Result<Response<Vec<u8>>, StatusCode> {
    let mut response = Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, media_type)
        .header(header::CONTENT_LENGTH, body.len())
        .header(header::ACCEPT_RANGES, "bytes")
        .header(header::CACHE_CONTROL, "no-store")
        .header(header::X_CONTENT_TYPE_OPTIONS, "nosniff")
        // Should an SVG or PDF ever be opened as a page, it can't run anything.
        .header(
            header::CONTENT_SECURITY_POLICY,
            "default-src 'none'; style-src 'unsafe-inline'; sandbox",
        )
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, INTERFACE);
    if let Some(range) = range {
        response = response.header(header::CONTENT_RANGE, range);
    }
    response
        .body(body)
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)
}

/// First and last byte of `bytes=a-b`, `bytes=a-` or `bytes=-n`, limited in size.
fn parse_range(range: &str, length: u64) -> Option<(u64, u64)> {
    let (start, end) = range.strip_prefix("bytes=")?.split_once('-')?;
    let last = length.checked_sub(1)?;
    let (start, end) = match (start, end) {
        ("", count) => (length.saturating_sub(count.parse().ok()?), last),
        (start, "") => (start.parse().ok()?, last),
        (start, end) => (start.parse().ok()?, end.parse::<u64>().ok()?.min(last)),
    };
    (start <= end).then(|| (start, end.min(start.saturating_add(LARGEST_PIECE - 1))))
}

fn read(file: &mut File, start: u64, count: u64) -> Result<Vec<u8>, StatusCode> {
    let mut bytes = Vec::new();
    file.seek(SeekFrom::Start(start))
        .and_then(|_| file.take(count).read_to_end(&mut bytes))
        .map_err(|_| StatusCode::FORBIDDEN)?;
    Ok(bytes)
}

pub fn extension(path: &Path) -> String {
    path.extension()
        .map(|extension| extension.to_string_lossy().to_lowercase())
        .unwrap_or_default()
}

/// The beginning of a text file, or `None` if it isn't text after all.
pub fn read_text(file: File) -> std::io::Result<Option<TextPreview>> {
    let mut bytes = Vec::new();
    file.take(TEXT_LIMIT + 1).read_to_end(&mut bytes)?;
    let truncated = bytes.len() as u64 > TEXT_LIMIT;
    bytes.truncate(TEXT_LIMIT as usize);
    Ok(decode(&bytes).map(|text| TextPreview { text, truncated }))
}

fn decode(bytes: &[u8]) -> Option<String> {
    let utf16 = |bytes: &[u8], unit: fn([u8; 2]) -> u16| {
        let units: Vec<u16> = bytes
            .as_chunks::<2>()
            .0
            .iter()
            .map(|pair| unit(*pair))
            .collect();
        String::from_utf16_lossy(&units)
    };
    match bytes {
        [0xFF, 0xFE, rest @ ..] => return Some(utf16(rest, u16::from_le_bytes)),
        [0xFE, 0xFF, rest @ ..] => return Some(utf16(rest, u16::from_be_bytes)),
        _ => {}
    }
    if bytes.contains(&0) {
        return None;
    }
    let bytes = bytes.strip_prefix(&[0xEF, 0xBB, 0xBF]).unwrap_or(bytes);
    Some(match std::str::from_utf8(bytes) {
        Ok(text) => text.to_owned(),
        // Cut in the middle of a character at the limit.
        Err(error) if error.error_len().is_none() => {
            String::from_utf8_lossy(&bytes[..error.valid_up_to()]).into_owned()
        }
        // An old Western encoding: each byte is the character with that number.
        Err(_) => bytes.iter().map(|byte| char::from(*byte)).collect(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ranges() {
        assert_eq!(parse_range("bytes=0-99", 1000), Some((0, 99)));
        assert_eq!(parse_range("bytes=990-2000", 1000), Some((990, 999)));
        assert_eq!(parse_range("bytes=-10", 1000), Some((990, 999)));
        assert_eq!(
            parse_range("bytes=0-", LARGEST_PIECE * 3),
            Some((0, LARGEST_PIECE - 1))
        );
        for bad in [
            "bytes=1000-",
            "bytes=5-2",
            "bytes=a-b",
            "items=0-1",
            "bytes=0-1,5-6",
        ] {
            assert_eq!(parse_range(bad, 1000), None, "{bad}");
        }
        assert_eq!(parse_range("bytes=0-", 0), None);
    }

    #[test]
    fn decodes_common_text() {
        assert_eq!(decode("héllo".as_bytes()).as_deref(), Some("héllo"));
        assert_eq!(decode(b"\xEF\xBB\xBFa").as_deref(), Some("a"));
        assert_eq!(decode(b"\xFF\xFEa\0b\0").as_deref(), Some("ab"));
        assert_eq!(decode(b"caf\xE9 au lait").as_deref(), Some("café au lait"));
        assert_eq!(decode(b"cut \xE2\x82").as_deref(), Some("cut "));
        assert_eq!(decode(b"MZ\0\0"), None);
    }

    #[test]
    fn web_pages_and_scripts_are_only_ever_text() {
        for extension in ["html", "htm", "js", "xml"] {
            assert_eq!(kind_of(extension).0, PreviewKind::Text);
        }
        assert_eq!(kind_of("exe").0, PreviewKind::Other);
    }
}
