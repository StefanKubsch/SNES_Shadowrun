//! Session recording export (docs/RECORDING.md): the game worker's recording as a
//! .json file, through a native save dialog or, after a game fault, into the data
//! folder.
//!
//! Options > Recording opens the dialog and asks the worker for the recording at the
//! same time (js/display.mjs). The game isolate hands the text over with
//! recordingReady; the file is written once both the path and the text are there.

use std::path::PathBuf;
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};

use sdl3_sys::everything::*;

use crate::saves::{self, Choice};
use crate::{display, js};

const FILTER: &SDL_DialogFileFilter = &SDL_DialogFileFilter {
    name: c"Shadowrun recording (*.json)".as_ptr(),
    pattern: c"json".as_ptr(),
};

static CHOICE: Mutex<Option<Choice>> = Mutex::new(None);
static TEXT: Mutex<Option<String>> = Mutex::new(None);
// Set by the menu, taken by the game isolate (js/main.mjs serveRecordingRequest).
static REQUESTED: AtomicBool = AtomicBool::new(false);
// The chosen path while the recording text is still on its way.
static PENDING: Mutex<Option<PathBuf>> = Mutex::new(None);

// recordingReady(text), game isolate: the worker's answer to the recording command.
fn ready(scope: &mut v8::PinScope, args: v8::FunctionCallbackArguments, _: v8::ReturnValue) {
    *TEXT.lock().unwrap() = Some(js::string_arg(scope, &args, 0));
    display::wake();
}

// keepRecording(name, text), game isolate: writes the recording into the data folder
// after a game fault and returns its path, or null.
fn keep(scope: &mut v8::PinScope, args: v8::FunctionCallbackArguments, mut rv: v8::ReturnValue) {
    let name = js::string_arg(scope, &args, 0);
    let text = js::string_arg(scope, &args, 1);
    let path = js::data_dir().join("recordings").join(name);
    match js::write_file(&path, text.as_bytes()) {
        Ok(()) => rv.set(js::string(scope, &path.display().to_string())),
        Err(error) => {
            eprintln!(
                "Could not keep the recording at {}: {error}",
                path.display()
            );
            rv.set_null();
        }
    }
}

// takeRecordingRequest(), game isolate: whether the menu asked for the recording.
fn take_request(_: &mut v8::PinScope, _: v8::FunctionCallbackArguments, mut rv: v8::ReturnValue) {
    rv.set_bool(REQUESTED.swap(false, Ordering::SeqCst));
}

// requestRecording(), display isolate.
fn request(_: &mut v8::PinScope, _: v8::FunctionCallbackArguments, _: v8::ReturnValue) {
    REQUESTED.store(true, Ordering::SeqCst);
}

pub fn install_game(scope: &mut v8::PinScope, host: v8::Local<v8::Object>) {
    js::set_function(scope, host, "takeRecordingRequest", take_request);
    js::set_function(scope, host, "recordingReady", ready);
    js::set_function(scope, host, "keepRecording", keep);
}

// recordingDialog(name), display isolate: a save dialog proposing that file name.
fn open_dialog(scope: &mut v8::PinScope, args: v8::FunctionCallbackArguments, _: v8::ReturnValue) {
    let name = js::string_arg(scope, &args, 0);
    *TEXT.lock().unwrap() = None;
    *PENDING.lock().unwrap() = None;
    let name = std::ffi::CString::new(name.replace('\0', "")).unwrap_or_default();
    // SAFETY: SDL copies the name before the call returns; CHOICE lives for the program.
    unsafe {
        SDL_ShowSaveFileDialog(
            Some(saves::selected),
            &CHOICE as *const _ as *mut _,
            display::window(),
            FILTER,
            1,
            name.as_ptr(),
        );
    }
}

// pollRecordingDialog(), display isolate: undefined while the path or the text is
// pending, then "cancelled", "exported" or "error".
fn poll_dialog(
    scope: &mut v8::PinScope,
    _: v8::FunctionCallbackArguments,
    mut rv: v8::ReturnValue,
) {
    let mut pending = PENDING.lock().unwrap();
    if pending.is_none() {
        let status = match CHOICE.lock().unwrap().take() {
            None => return,
            Some(Err(())) => "error",
            Some(Ok(None)) => "cancelled",
            Some(Ok(Some(path))) => {
                *pending = Some(path);
                ""
            }
        };
        if !status.is_empty() {
            rv.set(js::string(scope, status));
            return;
        }
    }
    let Some(text) = TEXT.lock().unwrap().take() else {
        return;
    };
    let path = pending.take().unwrap();
    let status = match js::write_file(&path, text.as_bytes()) {
        Ok(()) => {
            println!("Exported the recording to {}", path.display());
            "exported"
        }
        Err(error) => {
            eprintln!(
                "Could not export the recording to {}: {error}",
                path.display()
            );
            "error"
        }
    };
    rv.set(js::string(scope, status));
}

pub fn install_display(scope: &mut v8::PinScope, host: v8::Local<v8::Object>) {
    js::set_function(scope, host, "recordingDialog", open_dialog);
    js::set_function(scope, host, "requestRecording", request);
    js::set_function(scope, host, "pollRecordingDialog", poll_dialog);
}
