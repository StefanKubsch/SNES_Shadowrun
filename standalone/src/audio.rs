//! The audio thread: its own V8 isolate runs js/audio.mjs, which holds the unchanged
//! audio worklet (src/browser/audio-worklet.mjs). The thread keeps the SDL output
//! stream filled with rendered quanta (Float32 stereo at the DSP rate; SDL converts to
//! the device rate) and publishes how many DSP pairs have been heard, which paces the
//! pictures (main.rs).

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicI64, Ordering};
use std::sync::mpsc::Receiver;
use std::time::Duration;

use sdl3_sys::everything::*;

use crate::game;
use crate::js;

/// What the display thread sends to the audio thread.
pub enum Command {
    /// One picture's sound: the full original mix, its effects bus (32 kHz Int16 pairs)
    /// and the worker's music state as JSON.
    Frame {
        original: Vec<i16>,
        effects: Vec<i16>,
        music: Option<String>,
    },
    /// A page command for the worklet, as JSON ('volume', 'audio-profile', ...).
    #[allow(dead_code)]
    Page(String),
}

/// DSP pairs heard so far (taken from the worklet's queue minus those still waiting in
/// the device stream).
pub static HEARD: AtomicI64 = AtomicI64::new(0);
/// The worklet queue's prebuffer in DSP pairs, the level it is kept at.
pub static NEEDED: AtomicI64 = AtomicI64::new(0);

/// Rendered output kept in the device stream: 768 frames (24 ms at 32 kHz).
pub const STREAM_FRAMES: i64 = 768;
const FLOAT_STEREO_BYTES: i32 = 8;

/// The device stream's pointer, handed from the display thread.
pub struct Stream(pub *mut SDL_AudioStream);
// SAFETY: SDL audio streams lock internally and may be used from any thread.
unsafe impl Send for Stream {}

fn int16_array<'s>(scope: &mut v8::PinScope<'s, '_>, samples: &[i16]) -> v8::Local<'s, v8::Value> {
    let bytes = samples.iter().flat_map(|s| s.to_le_bytes()).collect();
    let buffer = js::array_buffer(scope, bytes);
    v8::Int16Array::new(scope, buffer, 0, samples.len())
        .unwrap()
        .into()
}

fn string<'s>(scope: &mut v8::PinScope<'s, '_>, text: &str) -> v8::Local<'s, v8::Value> {
    v8::String::new(scope, text).unwrap().into()
}

/// Calls __audio[name](...args) and returns its number result (NaN if none).
fn call(
    scope: &mut v8::PinScope,
    audio: &v8::Global<v8::Object>,
    name: &str,
    args: &dyn for<'s, 'i> Fn(&mut v8::PinScope<'s, 'i>) -> Vec<v8::Local<'s, v8::Value>>,
) -> Result<f64, String> {
    v8::scope!(let scope, scope);
    v8::tc_scope!(let tc, scope);
    let object = v8::Local::new(tc, audio);
    let key = v8::String::new(tc, name).unwrap();
    let function = object
        .get(tc, key.into())
        .and_then(|value| v8::Local::<v8::Function>::try_from(value).ok())
        .ok_or_else(|| format!("__audio.{name} is missing"))?;
    let values = args(tc);
    match function.call(tc, object.into(), &values) {
        Some(value) => Ok(value.number_value(tc).unwrap_or(f64::NAN)),
        None => Err(js::exception_text(tc)),
    }
}

fn setup(
    scope: &mut v8::PinScope,
    root: &Path,
) -> Result<(v8::Global<v8::Object>, *const f32, usize), String> {
    js::install_host(scope);
    let scripts = root.join("standalone").join("js");
    js::run_script(scope, &scripts.join("prelude.js"))?;
    js::run_main(scope, &scripts.join("audio.mjs"))?;
    v8::scope!(let scope, scope);
    let global = scope.get_current_context().global(scope);
    let key = v8::String::new(scope, "__audio").unwrap();
    let audio = global
        .get(scope, key.into())
        .and_then(|value| v8::Local::<v8::Object>::try_from(value).ok())
        .ok_or("__audio is missing")?;
    // The interleaved output of one quantum, read in place after each render.
    let key = v8::String::new(scope, "output").unwrap();
    let output = audio
        .get(scope, key.into())
        .and_then(|value| v8::Local::<v8::Float32Array>::try_from(value).ok())
        .ok_or("__audio.output is missing")?;
    let store = output
        .buffer(scope)
        .ok_or("no output buffer")?
        .get_backing_store();
    let data = store.data().ok_or("empty output buffer")?.as_ptr() as *const u8;
    let pointer = unsafe { data.add(output.byte_offset()) } as *const f32;
    let length = output.length();
    // The buffer stays valid for the whole program.
    std::mem::forget(store);
    Ok((v8::Global::new(scope, audio), pointer, length))
}

/// Runs the audio output until the program ends.
pub fn run(root: PathBuf, commands: Receiver<Command>, stream: Stream) {
    let stream = stream.0;
    let isolate = &mut js::new_isolate();
    v8::scope!(let scope, isolate);
    let context = v8::Context::new(scope, Default::default());
    let scope = &mut v8::ContextScope::new(scope, context);
    let (audio, output, length) = match setup(scope, &root) {
        Ok(setup) => setup,
        Err(error) => return game::fatal(format!("Audio start failed: {error}")),
    };
    fn none<'s>(_: &mut v8::PinScope<'s, '_>) -> Vec<v8::Local<'s, v8::Value>> {
        Vec::new()
    }
    // SHADOWRUN_AUDIO_LOG: the worklet's report every five seconds.
    let log = std::env::var_os("SHADOWRUN_AUDIO_LOG").is_some();
    let mut last_log = std::time::Instant::now();
    loop {
        if log && last_log.elapsed() >= Duration::from_secs(5) {
            last_log = std::time::Instant::now();
            let _ = call(scope, &audio, "logReport", &none);
        }
        for command in commands.try_iter() {
            let result = match command {
                Command::Frame {
                    original,
                    effects,
                    music,
                } => {
                    let pushed = call(scope, &audio, "push", &|s| {
                        vec![int16_array(s, &original), int16_array(s, &effects)]
                    });
                    match music {
                        Some(music) if pushed.is_ok() => {
                            call(scope, &audio, "music", &|s| vec![string(s, &music)])
                        }
                        _ => pushed,
                    }
                }
                Command::Page(json) => call(scope, &audio, "command", &|s| vec![string(s, &json)]),
            };
            if let Err(error) = result {
                return game::fatal(format!("Audio error: {error}"));
            }
        }

        let queued = |stream| unsafe {
            (SDL_GetAudioStreamQueued(stream).max(0) / FLOAT_STEREO_BYTES) as i64
        };
        while queued(stream) < STREAM_FRAMES {
            if let Err(error) = call(scope, &audio, "render", &none) {
                return game::fatal(format!("Audio error: {error}"));
            }
            unsafe {
                SDL_PutAudioStreamData(stream, output.cast(), (length * 4) as i32);
            }
        }
        match (
            call(scope, &audio, "played", &none),
            call(scope, &audio, "needed", &none),
        ) {
            (Ok(played), Ok(needed)) => {
                HEARD.store(played as i64 - queued(stream), Ordering::SeqCst);
                NEEDED.store(needed as i64, Ordering::SeqCst);
            }
            (Err(error), _) | (_, Err(error)) => {
                return game::fatal(format!("Audio error: {error}"));
            }
        }
        std::thread::sleep(Duration::from_millis(2));
    }
}
