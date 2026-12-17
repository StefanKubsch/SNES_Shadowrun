//! Raw cartridge saves and the display thread's native file dialogs.

use std::ffi::{CStr, c_char, c_int, c_void};
use std::fs::File;
use std::io::{self, Read};
use std::path::{Path, PathBuf};
use std::ptr::null_mut;
use std::sync::Mutex;

use sdl3_sys::everything::*;

use crate::{display, js};

// The original SRAM and the optional extension in src/storage/srm.mjs.
const TWO_SLOTS: usize = 0x2000;
const FOUR_SLOTS: usize = 0x4000;
const FILTER: &SDL_DialogFileFilter = &SDL_DialogFileFilter {
    name: c"Shadowrun SRAM (*.srm)".as_ptr(),
    pattern: c"srm".as_ptr(),
};

static FILE_WRITE: Mutex<()> = Mutex::new(());
static CHOICE: Mutex<Option<Result<Option<PathBuf>, ()>>> = Mutex::new(None);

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

pub fn install(scope: &mut v8::PinScope, host: v8::Local<v8::Object>) {
    js::set_function(scope, host, "readSave", read_save);
    js::set_function(scope, host, "writeSave", write_save);
}

// SDL owns the path strings and may call back from another thread.
unsafe extern "C" fn selected(_: *mut c_void, files: *const *const c_char, _: c_int) {
    let choice = unsafe {
        if files.is_null() {
            eprintln!(
                "SRM file dialog: {}",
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
    *CHOICE.lock().unwrap() = Some(choice);
    display::wake();
}

pub fn open_dialog(window: *mut SDL_Window, export: bool) {
    unsafe {
        if export {
            SDL_ShowSaveFileDialog(
                Some(selected),
                null_mut(),
                window,
                FILTER,
                1,
                c"Shadowrun.srm".as_ptr(),
            );
        } else {
            SDL_ShowOpenFileDialog(
                Some(selected),
                null_mut(),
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
