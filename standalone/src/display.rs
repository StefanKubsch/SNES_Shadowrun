//! Host functions of the display isolate (js/display.mjs): the window, the system
//! language, the window layout and the bezel artwork, the way to the audio and game
//! threads, and quitting. They run on the
//! display thread, which owns the SDL window.

use std::ffi::CStr;
use std::sync::OnceLock;
use std::sync::atomic::{AtomicBool, AtomicPtr, AtomicU32, Ordering};
use std::sync::mpsc::Sender;

use sdl3_sys::everything::*;

use crate::audio;
use crate::js::{self, set_function, string_arg};
use crate::recording;
use crate::{saves, webgl};

static WINDOW: AtomicPtr<SDL_Window> = AtomicPtr::new(std::ptr::null_mut());
static AUDIO: OnceLock<Sender<audio::Command>> = OnceLock::new();
static GAME: OnceLock<Sender<String>> = OnceLock::new();
static WAKE_EVENT: AtomicU32 = AtomicU32::new(0);
/// Set by the menu's quit entry; the display loop ends.
pub static QUIT: AtomicBool = AtomicBool::new(false);

pub fn register_wake_event() -> bool {
    let event = unsafe { SDL_RegisterEvents(1) };
    WAKE_EVENT.store(event, Ordering::Relaxed);
    event != 0
}

/// Wake the display after publishing a result from another thread.
pub fn wake() {
    let mut event = SDL_Event::default();
    event.r#type = WAKE_EVENT.load(Ordering::Relaxed);
    // The result itself lives outside the SDL queue. If the queue is full,
    // the display is already due to wake and will pick up the result there.
    unsafe { SDL_PushEvent(&mut event) };
}

pub fn connect(window: *mut SDL_Window, audio: Sender<audio::Command>, game: Sender<String>) {
    WINDOW.store(window, Ordering::SeqCst);
    let _ = AUDIO.set(audio);
    let _ = GAME.set(game);
}

// "de" or "en" from the system's preferred languages.
fn locale(scope: &mut v8::PinScope, _: v8::FunctionCallbackArguments, mut rv: v8::ReturnValue) {
    let mut language = "en";
    unsafe {
        let mut count = 0;
        let locales = SDL_GetPreferredLocales(&mut count);
        if !locales.is_null() {
            for i in 0..count.max(0) as usize {
                let entry = *locales.add(i);
                if entry.is_null() || (*entry).language.is_null() {
                    continue;
                }
                let name = CStr::from_ptr((*entry).language).to_string_lossy();
                if name == "de" {
                    language = "de";
                    break;
                }
                if name == "en" {
                    break;
                }
            }
            SDL_free(locales.cast());
        }
    }
    let value = v8::String::new(scope, language).unwrap();
    rv.set(value.into());
}

// [refresh rate in Hz, usable width, usable height, width, height] of the window's
// display, in window points.
fn window_info(
    scope: &mut v8::PinScope,
    _: v8::FunctionCallbackArguments,
    mut rv: v8::ReturnValue,
) {
    let (mut refresh, mut width, mut height) = (0.0, 1280, 960);
    let (mut full_width, mut full_height) = (width, height);
    unsafe {
        let window = WINDOW.load(Ordering::SeqCst);
        let display = SDL_GetDisplayForWindow(window);
        let mode = SDL_GetCurrentDisplayMode(display);
        if !mode.is_null() {
            refresh = (*mode).refresh_rate as f64;
        }
        let mut bounds: SDL_Rect = std::mem::zeroed();
        if SDL_GetDisplayUsableBounds(display, &mut bounds) {
            width = bounds.w;
            height = bounds.h;
        }
        if SDL_GetDisplayBounds(display, &mut bounds) {
            full_width = bounds.w;
            full_height = bounds.h;
        }
    }
    let values = [
        v8::Number::new(scope, refresh).into(),
        v8::Integer::new(scope, width).into(),
        v8::Integer::new(scope, height).into(),
        v8::Integer::new(scope, full_width).into(),
        v8::Integer::new(scope, full_height).into(),
    ];
    let array = v8::Array::new_with_elements(scope, &values);
    rv.set(array.into());
}

// setWindow(fullscreen, width, height): full screen at the desktop resolution, or a
// window of the given size in window points, centred.
fn set_window(scope: &mut v8::PinScope, args: v8::FunctionCallbackArguments, _: v8::ReturnValue) {
    let fullscreen = args.get(0).is_true();
    let width = args.get(1).int32_value(scope).unwrap_or(960);
    let height = args.get(2).int32_value(scope).unwrap_or(720);
    unsafe {
        let window = WINDOW.load(Ordering::SeqCst);
        if window.is_null() {
            return;
        }
        SDL_SetWindowFullscreen(window, fullscreen);
        if !fullscreen {
            SDL_SetWindowSize(window, width, height);
            SDL_SetWindowPosition(window, SDL_WINDOWPOS_CENTERED, SDL_WINDOWPOS_CENTERED);
        }
    }
}

fn audio_command(
    scope: &mut v8::PinScope,
    args: v8::FunctionCallbackArguments,
    _: v8::ReturnValue,
) {
    if let Some(audio) = AUDIO.get() {
        let _ = audio.send(audio::Command::Page(string_arg(scope, &args, 0)));
    }
}

fn game_command(scope: &mut v8::PinScope, args: v8::FunctionCallbackArguments, _: v8::ReturnValue) {
    if let Some(game) = GAME.get() {
        let _ = game.send(string_arg(scope, &args, 0));
    }
}

// setGameClock(ms): the game's picture period (game_clock.rs).
fn set_game_clock(
    scope: &mut v8::PinScope,
    args: v8::FunctionCallbackArguments,
    _: v8::ReturnValue,
) {
    if let Some(ms) = args.get(0).number_value(scope) {
        crate::game_clock::set_period_ms(ms);
    }
}

// [width, height] of the bezel artwork, or null when it did not load.
fn bezel_size(scope: &mut v8::PinScope, _: v8::FunctionCallbackArguments, mut rv: v8::ReturnValue) {
    match webgl::bezel_size() {
        Some((width, height)) => {
            let values = [
                v8::Integer::new(scope, width).into(),
                v8::Integer::new(scope, height).into(),
            ];
            rv.set(v8::Array::new_with_elements(scope, &values).into());
        }
        None => rv.set_null(),
    }
}

// decodePng(bytes): [width, height, RGBA pixels] of a PNG, or null if it is not one.
fn decode_png(
    scope: &mut v8::PinScope,
    args: v8::FunctionCallbackArguments,
    mut rv: v8::ReturnValue,
) {
    let decoded = js::bytes_of(args.get(0)).map(|bytes| webgl::decode_png(&bytes));
    match decoded {
        Some(Ok((width, height, pixels))) => {
            let values = [
                v8::Integer::new(scope, width).into(),
                v8::Integer::new(scope, height).into(),
                js::uint8_array(scope, &pixels),
            ];
            rv.set(v8::Array::new_with_elements(scope, &values).into());
        }
        _ => rv.set_null(),
    }
}

// setFrame(canvas, opening, front, artwork): the window layout as four boxes of left,
// top, width and height in window pixels, sixteen numbers in all (webgl::Frame).
fn set_frame(scope: &mut v8::PinScope, args: v8::FunctionCallbackArguments, _: v8::ReturnValue) {
    let mut values = [0i32; 16];
    for (index, value) in values.iter_mut().enumerate() {
        *value = args.get(index as i32).int32_value(scope).unwrap_or(0);
    }
    let part = |at: usize| [values[at], values[at + 1], values[at + 2], values[at + 3]];
    webgl::set_frame(webgl::Frame {
        canvas: part(0),
        opening: part(4),
        front: part(8),
        artwork: part(12),
    });
}

// Whether SHADOWRUN_DISPLAY_LOG asks for display diagnostics.
fn display_log(_: &mut v8::PinScope, _: v8::FunctionCallbackArguments, mut rv: v8::ReturnValue) {
    rv.set_bool(std::env::var_os("SHADOWRUN_DISPLAY_LOG").is_some());
}

// setBindings(text): the keyboard and mouse bindings for input.rs ("input=bits" lines).
fn set_bindings(scope: &mut v8::PinScope, args: v8::FunctionCallbackArguments, _: v8::ReturnValue) {
    crate::input::set_bindings(&string_arg(scope, &args, 0));
}

fn quit(_: &mut v8::PinScope, _: v8::FunctionCallbackArguments, _: v8::ReturnValue) {
    QUIT.store(true, Ordering::SeqCst);
}

// openUrl(url): opens a web address in the system's browser (the About page's link).
fn open_url(scope: &mut v8::PinScope, args: v8::FunctionCallbackArguments, _: v8::ReturnValue) {
    let Ok(url) = std::ffi::CString::new(string_arg(scope, &args, 0)) else {
        return;
    };
    if !unsafe { SDL_OpenURL(url.as_ptr()) } {
        eprintln!(
            "Cannot open {}: {}",
            url.to_string_lossy(),
            crate::sdl_error()
        );
    }
}

/// The program window, for native dialogs.
pub fn window() -> *mut SDL_Window {
    WINDOW.load(Ordering::SeqCst)
}

fn save_dialog(_: &mut v8::PinScope, args: v8::FunctionCallbackArguments, _: v8::ReturnValue) {
    saves::open_dialog(WINDOW.load(Ordering::SeqCst), args.get(0).is_true());
}

pub fn install(scope: &mut v8::PinScope) {
    let host = js::install_host(scope);
    let version = js::string(scope, crate::PRODUCT_VERSION);
    let version_key = js::string(scope, "version");
    host.set(scope, version_key, version);
    set_function(scope, host, "locale", locale);
    set_function(scope, host, "windowInfo", window_info);
    set_function(scope, host, "setWindow", set_window);
    set_function(scope, host, "audioCommand", audio_command);
    set_function(scope, host, "gameCommand", game_command);
    set_function(scope, host, "setGameClock", set_game_clock);
    set_function(scope, host, "quit", quit);
    set_function(scope, host, "openUrl", open_url);
    set_function(scope, host, "setBindings", set_bindings);
    set_function(scope, host, "displayLog", display_log);
    set_function(scope, host, "bezelSize", bezel_size);
    set_function(scope, host, "setFrame", set_frame);
    set_function(scope, host, "decodePng", decode_png);
    set_function(scope, host, "saveDialog", save_dialog);
    set_function(scope, host, "pollSaveDialog", saves::poll_dialog);
    saves::install(scope, host);
    recording::install_display(scope, host);
    #[cfg(windows)]
    crate::updates::install(scope, host);
}

/// A menu action for a key, if the key has one (js/menu.mjs).
pub fn key_action(scancode: SDL_Scancode) -> Option<&'static str> {
    Some(match scancode {
        SDL_SCANCODE_UP | SDL_SCANCODE_W | SDL_SCANCODE_KP_8 => "up",
        SDL_SCANCODE_DOWN | SDL_SCANCODE_S | SDL_SCANCODE_KP_2 => "down",
        SDL_SCANCODE_LEFT | SDL_SCANCODE_A | SDL_SCANCODE_KP_4 => "left",
        SDL_SCANCODE_RIGHT | SDL_SCANCODE_D | SDL_SCANCODE_KP_6 => "right",
        SDL_SCANCODE_PAGEUP => "page-up",
        SDL_SCANCODE_PAGEDOWN => "page-down",
        SDL_SCANCODE_RETURN | SDL_SCANCODE_KP_ENTER | SDL_SCANCODE_SPACE => "accept",
        SDL_SCANCODE_ESCAPE | SDL_SCANCODE_BACKSPACE => "back",
        _ => return None,
    })
}

/// A menu action for a key while the open page takes typed text (the handbook search):
/// letters, digits and Space type instead of acting, Backspace erases.
pub fn typing_key_action(scancode: SDL_Scancode) -> Option<&'static str> {
    Some(match scancode {
        SDL_SCANCODE_UP => "up",
        SDL_SCANCODE_DOWN => "down",
        SDL_SCANCODE_LEFT => "left",
        SDL_SCANCODE_RIGHT => "right",
        SDL_SCANCODE_PAGEUP => "page-up",
        SDL_SCANCODE_PAGEDOWN => "page-down",
        SDL_SCANCODE_ESCAPE => "back",
        SDL_SCANCODE_BACKSPACE => "erase",
        _ => return None,
    })
}

/// A menu action for a gamepad button: the D-pad moves, south (Xbox A, the SNES pad's
/// B, which confirms in the game) and Start accept, east goes back.
pub fn button_action(button: SDL_GamepadButton) -> Option<&'static str> {
    Some(match button {
        SDL_GAMEPAD_BUTTON_DPAD_UP => "up",
        SDL_GAMEPAD_BUTTON_DPAD_DOWN => "down",
        SDL_GAMEPAD_BUTTON_DPAD_LEFT => "left",
        SDL_GAMEPAD_BUTTON_DPAD_RIGHT => "right",
        SDL_GAMEPAD_BUTTON_SOUTH | SDL_GAMEPAD_BUTTON_START => "accept",
        SDL_GAMEPAD_BUTTON_EAST | SDL_GAMEPAD_BUTTON_GUIDE | SDL_GAMEPAD_BUTTON_BACK => "back",
        _ => return None,
    })
}
