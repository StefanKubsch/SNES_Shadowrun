//! Raw cartridge saves, their slot details with preview images, and the display
//! thread's native file dialogs.

use std::ffi::{CStr, c_char, c_int, c_void};
use std::fs::File;
use std::io::{self, Read};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use sdl3_sys::everything::*;

use crate::{display, js, webgl};

// The original SRAM and the optional extension in src/storage/srm.mjs.
const TWO_SLOTS: usize = 0x2000;
const FOUR_SLOTS: usize = 0x4000;
const FILTER: &SDL_DialogFileFilter = &SDL_DialogFileFilter {
    name: c"Shadowrun SRAM (*.srm)".as_ptr(),
    pattern: c"srm".as_ptr(),
};

// The page's save details (src/browser/save-details.mjs): previews are PNG data URLs.
const DATA_URL: &str = "data:image/png;base64,";
const BASE64: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

static FILE_WRITE: Mutex<()> = Mutex::new(());
/// A file dialog's outcome: a path, none when cancelled, or an error.
pub type Choice = Result<Option<PathBuf>, ()>;

static CHOICE: Mutex<Option<Choice>> = Mutex::new(None);

fn save_path() -> PathBuf {
    js::data_dir().join("shadowrun.srm")
}

fn valid_size(len: usize) -> bool {
    matches!(len, TWO_SLOTS | FOUR_SLOTS)
}

fn read(path: &Path) -> io::Result<Vec<u8>> {
    let mut bytes = Vec::new();
    File::open(path)?
        .take((FOUR_SLOTS + 1) as u64)
        .read_to_end(&mut bytes)?;
    if valid_size(bytes.len()) {
        Ok(bytes)
    } else {
        Err(io::Error::new(
            io::ErrorKind::InvalidData,
            "expected 8 or 16 KiB",
        ))
    }
}

fn report_read_error(path: &Path, error: &io::Error) -> &'static str {
    eprintln!("Could not read {}: {error}", path.display());
    if error.kind() == io::ErrorKind::InvalidData {
        "invalid"
    } else {
        "error"
    }
}

fn read_save(scope: &mut v8::PinScope, _: v8::FunctionCallbackArguments, mut rv: v8::ReturnValue) {
    let path = save_path();
    match read(&path) {
        Ok(bytes) => rv.set(js::array_buffer(scope, bytes).into()),
        Err(error) if error.kind() == io::ErrorKind::NotFound => rv.set_null(),
        Err(error) => rv.set(js::string(scope, report_read_error(&path, &error))),
    }
}

fn write_save(_: &mut v8::PinScope, args: v8::FunctionCallbackArguments, mut rv: v8::ReturnValue) {
    let Some(bytes) = js::bytes_of(args.get(0)).filter(|bytes| valid_size(bytes.len())) else {
        rv.set_bool(false);
        return;
    };
    let path = save_path();
    let _guard = FILE_WRITE.lock().unwrap();
    match js::write_file(&path, &bytes) {
        Ok(()) => {
            println!("Saved {} bytes to {}", bytes.len(), path.display());
            rv.set_bool(true);
        }
        Err(error) => {
            eprintln!("Could not save to {}: {error}", path.display());
            rv.set_bool(false);
        }
    }
}

fn details_path() -> PathBuf {
    js::data_dir().join("save-details.json")
}

fn read_details(
    scope: &mut v8::PinScope,
    _: v8::FunctionCallbackArguments,
    mut rv: v8::ReturnValue,
) {
    match std::fs::read_to_string(details_path()) {
        Ok(text) => rv.set(js::string(scope, &text)),
        Err(error) if error.kind() == io::ErrorKind::NotFound => rv.set_undefined(),
        Err(error) => {
            eprintln!("Could not read the save details: {error}");
            rv.set_undefined();
        }
    }
}

fn write_details(
    scope: &mut v8::PinScope,
    args: v8::FunctionCallbackArguments,
    mut rv: v8::ReturnValue,
) {
    let text = js::string_arg(scope, &args, 0);
    let _guard = FILE_WRITE.lock().unwrap();
    match js::write_file(&details_path(), text.as_bytes()) {
        Ok(()) => rv.set_bool(true),
        Err(error) => {
            eprintln!("Could not save the save details: {error}");
            rv.set_bool(false);
        }
    }
}

fn base64_encode(bytes: &[u8]) -> String {
    let mut text = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let word = chunk.iter().enumerate().fold(0u32, |word, (i, &byte)| {
            word | (byte as u32) << (16 - 8 * i)
        });
        for i in 0..4 {
            text.push(if i <= chunk.len() {
                BASE64[(word >> (18 - 6 * i) & 63) as usize] as char
            } else {
                '='
            });
        }
    }
    text
}

fn base64_decode(text: &str) -> Option<Vec<u8>> {
    let text = text.trim_end_matches('=');
    let mut bytes = Vec::with_capacity(text.len() * 3 / 4);
    let (mut word, mut bits) = (0u32, 0);
    for symbol in text.bytes() {
        word = word << 6 | BASE64.iter().position(|&c| c == symbol)? as u32;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            bytes.push((word >> bits) as u8);
        }
    }
    Some(bytes)
}

// encodePreview(width, height, rgba): a PNG data URL, or null.
fn encode_preview(
    scope: &mut v8::PinScope,
    args: v8::FunctionCallbackArguments,
    mut rv: v8::ReturnValue,
) {
    let width = args.get(0).uint32_value(scope).unwrap_or(0);
    let height = args.get(1).uint32_value(scope).unwrap_or(0);
    let Some(pixels) = js::bytes_of(args.get(2))
        .filter(|pixels| width > 0 && pixels.len() == (width * height * 4) as usize)
    else {
        rv.set_null();
        return;
    };
    let mut png = Vec::new();
    let mut encoder = png::Encoder::new(&mut png, width, height);
    encoder.set_color(png::ColorType::Rgba);
    encoder.set_depth(png::BitDepth::Eight);
    let written = encoder
        .write_header()
        .and_then(|mut writer| writer.write_image_data(&pixels));
    match written {
        Ok(()) => rv.set(js::string(
            scope,
            &format!("{DATA_URL}{}", base64_encode(&png)),
        )),
        Err(error) => {
            eprintln!("Could not encode a save preview: {error}");
            rv.set_null();
        }
    }
}

// decodePreview(dataUrl): [width, height, rgba], or null.
fn decode_preview(
    scope: &mut v8::PinScope,
    args: v8::FunctionCallbackArguments,
    mut rv: v8::ReturnValue,
) {
    let url = js::string_arg(scope, &args, 0);
    let decoded = url
        .strip_prefix(DATA_URL)
        .and_then(base64_decode)
        .and_then(|png| webgl::decode_png(&png).ok());
    match decoded {
        Some((width, height, pixels)) => {
            let values = [
                v8::Integer::new(scope, width).into(),
                v8::Integer::new(scope, height).into(),
                js::uint8_array(scope, &pixels),
            ];
            rv.set(v8::Array::new_with_elements(scope, &values).into());
        }
        None => rv.set_null(),
    }
}

pub fn install(scope: &mut v8::PinScope, host: v8::Local<v8::Object>) {
    js::set_function(scope, host, "readSave", read_save);
    js::set_function(scope, host, "writeSave", write_save);
    js::set_function(scope, host, "readSaveDetails", read_details);
    js::set_function(scope, host, "writeSaveDetails", write_details);
    js::set_function(scope, host, "encodePreview", encode_preview);
    js::set_function(scope, host, "decodePreview", decode_preview);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn base64_round_trip() {
        for bytes in [&b""[..], b"f", b"fo", b"foo", b"foob", b"fooba", b"foobar"] {
            let text = base64_encode(bytes);
            assert_eq!(text.len() % 4, 0);
            assert_eq!(base64_decode(&text).as_deref(), Some(bytes));
        }
        assert_eq!(base64_encode(b"foobar"), "Zm9vYmFy");
        assert_eq!(base64_encode(b"fo"), "Zm8=");
        assert_eq!(base64_decode("not base64!"), None);
    }
}

/// The file dialogs' callback; the user data is the `Mutex<Option<Choice>>` that
/// receives the outcome. SDL owns the path strings and may call back from another
/// thread.
pub unsafe extern "C" fn selected(target: *mut c_void, files: *const *const c_char, _: c_int) {
    let choice = unsafe {
        if files.is_null() {
            eprintln!(
                "File dialog: {}",
                CStr::from_ptr(SDL_GetError()).to_string_lossy()
            );
            Err(())
        } else if (*files).is_null() {
            Ok(None)
        } else {
            Ok(Some(PathBuf::from(
                CStr::from_ptr(*files).to_string_lossy().as_ref(),
            )))
        }
    };
    // SAFETY: every dialog passes a static Mutex<Option<Choice>> as its user data.
    let target = unsafe { &*(target as *const Mutex<Option<Choice>>) };
    *target.lock().unwrap() = Some(choice);
    display::wake();
}

pub fn open_dialog(window: *mut SDL_Window, export: bool) {
    unsafe {
        if export {
            SDL_ShowSaveFileDialog(
                Some(selected),
                &CHOICE as *const _ as *mut _,
                window,
                FILTER,
                1,
                c"Shadowrun.srm".as_ptr(),
            );
        } else {
            SDL_ShowOpenFileDialog(
                Some(selected),
                &CHOICE as *const _ as *mut _,
                window,
                FILTER,
                1,
                std::ptr::null(),
                false,
            );
        }
    }
}

// pollSaveDialog(export): undefined while pending, a status string on completion,
// or the validated raw bytes for the import confirmation.
pub fn poll_dialog(
    scope: &mut v8::PinScope,
    args: v8::FunctionCallbackArguments,
    mut rv: v8::ReturnValue,
) {
    let Some(choice) = CHOICE.lock().unwrap().take() else {
        return;
    };
    let status = match choice {
        Err(()) => "error",
        Ok(None) => "cancelled",
        Ok(Some(path)) if args.get(0).is_true() => {
            let _guard = FILE_WRITE.lock().unwrap();
            match read(&save_path()).and_then(|bytes| js::write_file(&path, &bytes)) {
                Ok(()) => "exported",
                Err(error) => {
                    eprintln!("Could not export SRM to {}: {error}", path.display());
                    "error"
                }
            }
        }
        Ok(Some(path)) => match read(&path) {
            Ok(bytes) => {
                rv.set(js::array_buffer(scope, bytes).into());
                return;
            }
            Err(error) => report_read_error(&path, &error),
        },
    };
    rv.set(js::string(scope, status));
}
