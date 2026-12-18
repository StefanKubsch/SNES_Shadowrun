//! The game thread: one V8 isolate runs js/prelude.js, then js/main.mjs, which loads the
//! unchanged game worker (src/browser/game-worker.mjs) from the repository's src/ and
//! assets/. The host functions on globalThis.__host give it files, time, the shared
//! input words and the way out for pictures, sound and saves.

use std::path::PathBuf;
use std::sync::OnceLock;
use std::sync::atomic::AtomicI32;
use std::sync::mpsc::{Receiver, Sender};

use crate::js::{self, bytes_of, string_arg};
use crate::{display, saves, shared};

/// What the game thread hands to the display thread.
pub enum Event {
    /// One picture period: RGBA pixels (None: unchanged), its 32 kHz stereo pairs (the
    /// full original mix and its effects bus) and the worker's music state as JSON.
    Frame {
        pixels: Option<Vec<u8>>,
        // The glove is open (the pointer control's hand, src/game/pointer.mjs).
        glove: bool,
        debug_room_available: bool,
    },
    SaveResult(i32),
    DebugRoomResult(bool),
    Fatal(String),
}

static EVENTS: OnceLock<Sender<Event>> = OnceLock::new();

fn send(event: Event) {
    if let Some(events) = EVENTS.get() {
        let wake = !matches!(&event, Event::Frame { .. });
        if events.send(event).is_ok() && wake {
            display::wake();
        }
    }
}

pub fn fatal(message: String) {
    eprintln!("{message}");
    send(Event::Fatal(message));
}

// Host functions ----------------------------------------------------------------------

fn host_fatal(scope: &mut v8::PinScope, args: v8::FunctionCallbackArguments, _: v8::ReturnValue) {
    fatal(format!("Game error: {}", string_arg(scope, &args, 0)));
}

fn host_bind_shared(_: &mut v8::PinScope, args: v8::FunctionCallbackArguments, _: v8::ReturnValue) {
    let Ok(buffer) = v8::Local::<v8::SharedArrayBuffer>::try_from(args.get(0)) else {
        return;
    };
    let store = buffer.get_backing_store();
    if let Some(data) = store.data() {
        shared::bind(data.as_ptr() as *mut AtomicI32, store.byte_length() / 4);
    }
    // The words stay valid for the whole program.
    std::mem::forget(store);
}

fn host_wait_shared(
    scope: &mut v8::PinScope,
    args: v8::FunctionCallbackArguments,
    mut rv: v8::ReturnValue,
) {
    let index = args.get(0).int32_value(scope).unwrap_or(-1);
    let value = args.get(1).int32_value(scope).unwrap_or(0);
    let timeout = args.get(2).number_value(scope).unwrap_or(f64::INFINITY);
    let result = if index < 0 {
        "not-equal"
    } else {
        shared::wait(index as usize, value, timeout)
    };
    let text = v8::String::new(scope, result).unwrap();
    rv.set(text.into());
}

fn int16s(value: v8::Local<v8::Value>) -> Vec<i16> {
    bytes_of(value)
        .unwrap_or_default()
        .as_chunks::<2>()
        .0
        .iter()
        .map(|pair| i16::from_le_bytes(*pair))
        .collect()
}

// SHADOWRUN_GAME_LOG: reports each gap of more than GAP_MS between two of the worker's
// pictures, with the picture number and the time since the program started.
const GAP_MS: f64 = 20.0;
fn log_gap() {
    use std::cell::Cell;
    use std::time::Instant;
    static ENABLED: OnceLock<bool> = OnceLock::new();
    thread_local! {
        static LAST: Cell<Option<Instant>> = const { Cell::new(None) };
        static PICTURES: Cell<u64> = const { Cell::new(0) };
    }
    if !*ENABLED.get_or_init(|| std::env::var_os("SHADOWRUN_GAME_LOG").is_some()) {
        return;
    }
    let now = Instant::now();
    let picture = PICTURES.get() + 1;
    PICTURES.set(picture);
    if let Some(last) = LAST.replace(Some(now)) {
        let gap = (now - last).as_secs_f64() * 1000.0;
        if gap > GAP_MS {
            println!(
                "game gap {gap:.1} ms before picture {picture} at {:.3} s",
                js::elapsed_ms() / 1000.0
            );
        }
    }
}

// frame(pixels or null, audio, effects, glove, music state JSON, debug room available)
fn host_frame(scope: &mut v8::PinScope, args: v8::FunctionCallbackArguments, _: v8::ReturnValue) {
    let music = args.get(4);
    log_gap();
    // The clock counts the picture (game_clock.rs); the sound goes to the audio thread
    // at once (audio.rs), the picture to the display.
    crate::game_clock::produced();
    crate::audio::send_frame(
        int16s(args.get(1)),
        int16s(args.get(2)),
        music.is_string().then(|| music.to_rust_string_lossy(scope)),
    );
    send(Event::Frame {
        pixels: bytes_of(args.get(0)),
        glove: args.get(3).is_true(),
        debug_room_available: args.get(5).is_true(),
    });
}

fn host_debug_room_result(
    _: &mut v8::PinScope,
    args: v8::FunctionCallbackArguments,
    _: v8::ReturnValue,
) {
    send(Event::DebugRoomResult(args.get(0).is_true()));
}

fn host_save_result(
    scope: &mut v8::PinScope,
    args: v8::FunctionCallbackArguments,
    _: v8::ReturnValue,
) {
    if let Some(result) = args.get(0).int32_value(scope) {
        send(Event::SaveResult(result));
    }
}

fn install_host(scope: &mut v8::PinScope) {
    let host = js::install_host(scope);
    js::set_function(scope, host, "fatal", host_fatal);
    js::set_function(scope, host, "bindShared", host_bind_shared);
    js::set_function(scope, host, "waitShared", host_wait_shared);
    js::set_function(scope, host, "frame", host_frame);
    js::set_function(scope, host, "saveResult", host_save_result);
    js::set_function(scope, host, "debugRoomResult", host_debug_room_result);
    saves::install(scope, host);
    crate::recording::install_game(scope, host);
}

/// Runs the game until it fails; `root` is the repository (src/, assets/, standalone/js/).
pub fn run(root: PathBuf, events: Sender<Event>, commands: Receiver<String>) {
    let _ = EVENTS.set(events);
    let isolate = &mut js::new_isolate();
    v8::scope!(let scope, isolate);
    let context = v8::Context::new(scope, Default::default());
    let scope = &mut v8::ContextScope::new(scope, context);
    install_host(scope);

    let scripts = root.join("standalone").join("js");
    if let Err(error) = js::run_script(scope, &scripts.join("prelude.js")) {
        return fatal(format!("Prelude failed: {error}"));
    }
    if let Err(error) = js::run_main(scope, &scripts.join("main.mjs")) {
        return fatal(format!("Start failed: {error}"));
    }
    let game = match js::global_object(scope, "__game") {
        Ok(game) => game,
        Err(error) => return fatal(format!("Start failed: {error}")),
    };
    // The event loop: page commands, due timers, then their promise jobs; wait for the
    // next timer.
    loop {
        for json in commands.try_iter() {
            if let Err(error) =
                js::call_method(scope, &game, "command", &|s| vec![js::string(s, &json)])
            {
                return fatal(format!("Game error: {error}"));
            }
        }
        if let Err(error) = js::call_global(scope, "__runTimers") {
            return fatal(format!("Game error: {error}"));
        }
        scope.perform_microtask_checkpoint();
        match js::call_global(scope, "__nextTimer") {
            Ok(next) if next < 0.0 => std::thread::sleep(std::time::Duration::from_millis(5)),
            Ok(next) if next >= 1.0 => {
                std::thread::sleep(std::time::Duration::from_secs_f64(next / 1000.0))
            }
            Ok(_) => {}
            Err(error) => return fatal(format!("Game error: {error}")),
        }
    }
}
