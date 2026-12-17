//! Standalone host for the Shadowrun port, without a browser engine.
//!
//! The game thread (game.rs) runs the unchanged game worker in V8. This display thread
//! plays the page's part (src/browser/start.mjs) with SDL3: it shows each picture when
//! its sound starts playing, feeds the sound to the audio device, and writes keyboard,
//! mouse and gamepad input (input.rs) and the pictures shown into the shared input
//! words (shared.rs).

mod game;
mod input;
mod shared;

use std::collections::VecDeque;
use std::ffi::CStr;
use std::path::PathBuf;
use std::sync::mpsc;

use sdl3_sys::everything::*;

const WIDTH: i32 = 256;
// The picture height before the first picture arrives (src/constants/ppu.mjs).
const DEFAULT_HEIGHT: i32 = 224;
// The SNES picture on a 4:3 screen (shown letterboxed in any window shape).
const LOGICAL_WIDTH: i32 = 1024;
const LOGICAL_HEIGHT: i32 = 768;
const WINDOW_SCALE: i32 = 3;
const SAMPLE_RATE: i32 = 32000;
const PAIR_BYTES: i32 = 4;
// Sound kept queued at the device: three picture periods at 50 Hz (60 ms).
const QUEUE_PAIRS: i64 = 3 * 640;

/// The repository: SHADOWRUN_ROOT, else the first folder above the program or the
/// working directory that holds the game worker.
fn find_root() -> Option<PathBuf> {
    if let Some(root) = std::env::var_os("SHADOWRUN_ROOT") {
        return Some(PathBuf::from(root));
    }
    let starts = [
        std::env::current_exe()
            .ok()
            .and_then(|exe| exe.parent().map(PathBuf::from)),
        std::env::current_dir().ok(),
    ];
    for start in starts.into_iter().flatten() {
        for dir in start.ancestors() {
            if dir.join("src/browser/game-worker.mjs").is_file()
                && dir.join("standalone/js/main.mjs").is_file()
            {
                return Some(dir.to_path_buf());
            }
        }
    }
    None
}

fn sdl_error() -> String {
    unsafe {
        CStr::from_ptr(SDL_GetError())
            .to_string_lossy()
            .into_owned()
    }
}

fn fail(message: &str) -> ! {
    eprintln!("{message}");
    let text = std::ffi::CString::new(message.replace('\0', " ")).unwrap();
    unsafe {
        SDL_ShowSimpleMessageBox(
            SDL_MESSAGEBOX_ERROR,
            c"Shadowrun".as_ptr(),
            text.as_ptr(),
            std::ptr::null_mut(),
        );
    }
    std::process::exit(1);
}

/// A picture waiting for its sound to start playing.
struct Pending {
    // Sound pairs queued before this picture's sound.
    at: i64,
    pixels: Option<Vec<u8>>,
    // The open glove is the pointer; the mouse cursor hides over it (start.mjs).
    glove: bool,
}

fn main() {
    let Some(root) = find_root() else {
        fail(
            "Cannot find the game files (src/ and assets/). Set SHADOWRUN_ROOT to the repository.",
        );
    };

    let platform = v8::new_default_platform(0, false).make_shared();
    v8::V8::initialize_platform(platform);
    v8::V8::initialize();

    let (events_in, events) = mpsc::channel();
    let game_root = root.clone();
    std::thread::Builder::new()
        .name("game".into())
        // The game's script interpreter recurses deeply; give V8 room.
        .stack_size(64 << 20)
        .spawn(move || game::run(game_root, events_in))
        .expect("game thread");

    unsafe {
        if !SDL_Init(SDL_INIT_VIDEO | SDL_INIT_AUDIO | SDL_INIT_GAMEPAD) {
            fail(&format!("SDL_Init failed: {}", sdl_error()));
        }
        let window = SDL_CreateWindow(
            c"Shadowrun".as_ptr(),
            LOGICAL_WIDTH * WINDOW_SCALE / 4,
            LOGICAL_HEIGHT * WINDOW_SCALE / 4,
            SDL_WINDOW_RESIZABLE | SDL_WINDOW_HIGH_PIXEL_DENSITY,
        );
        if window.is_null() {
            fail(&format!("Cannot open a window: {}", sdl_error()));
        }
        let renderer = SDL_CreateRenderer(window, std::ptr::null());
        if renderer.is_null() {
            fail(&format!("Cannot create a renderer: {}", sdl_error()));
        }
        SDL_SetRenderVSync(renderer, 1);
        SDL_SetRenderLogicalPresentation(
            renderer,
            LOGICAL_WIDTH,
            LOGICAL_HEIGHT,
            SDL_LOGICAL_PRESENTATION_LETTERBOX,
        );

        let spec = SDL_AudioSpec {
            format: SDL_AUDIO_S16,
            channels: 2,
            freq: SAMPLE_RATE,
        };
        let stream = SDL_OpenAudioDeviceStream(
            SDL_AUDIO_DEVICE_DEFAULT_PLAYBACK,
            &spec,
            None,
            std::ptr::null_mut(),
        );
        if stream.is_null() {
            eprintln!("No sound: {}", sdl_error());
        } else {
            SDL_ResumeAudioStreamDevice(stream);
        }

        let mut texture: *mut SDL_Texture = std::ptr::null_mut();
        let mut texture_height = DEFAULT_HEIGHT;
        let mut incoming: VecDeque<(Option<Vec<u8>>, Vec<i16>, bool)> = VecDeque::new();
        let mut pending: VecDeque<Pending> = VecDeque::new();
        let mut pushed: i64 = 0;
        let mut shown: i32 = 0;
        let mut input = input::Input::default();
        let mut paused = false;
        let mut glove = false;

        'running: loop {
            let picture = input::Picture {
                width: LOGICAL_WIDTH as f32,
                height: LOGICAL_HEIGHT as f32,
                pixels_wide: WIDTH,
                pixels_high: texture_height,
            };
            let mut event: SDL_Event = std::mem::zeroed();
            while SDL_PollEvent(&mut event) {
                let kind = SDL_EventType(event.r#type);
                if kind == SDL_EVENT_QUIT {
                    break 'running;
                }
                SDL_ConvertEventToRenderCoordinates(renderer, &mut event);
                if kind == SDL_EVENT_KEY_DOWN && !event.key.repeat {
                    if event.key.scancode == SDL_SCANCODE_P {
                        paused = !paused;
                        continue;
                    }
                    if event.key.scancode == SDL_SCANCODE_F11 {
                        let full = SDL_GetWindowFlags(window) & SDL_WINDOW_FULLSCREEN != 0;
                        SDL_SetWindowFullscreen(window, !full);
                        continue;
                    }
                }
                input.handle(&event, picture);
            }
            input.poll_gamepads();
            input.publish();

            while let Ok(event) = events.try_recv() {
                match event {
                    game::Event::Frame {
                        pixels,
                        audio,
                        glove,
                    } => incoming.push_back((pixels, audio, glove)),
                    game::Event::Fatal(message) => fail(&message),
                }
            }

            // Take pictures while the device's queue is short; each counts as shown,
            // which lets the worker compute the next ones (LEAD in game-worker.mjs).
            let mut queued = if stream.is_null() {
                0
            } else {
                (SDL_GetAudioStreamQueued(stream).max(0) / PAIR_BYTES) as i64
            };
            while !paused && queued < QUEUE_PAIRS {
                let Some((pixels, audio, glove)) = incoming.pop_front() else {
                    break;
                };
                pending.push_back(Pending {
                    at: pushed,
                    pixels,
                    glove,
                });
                if !stream.is_null() && !audio.is_empty() {
                    SDL_PutAudioStreamData(stream, audio.as_ptr().cast(), (audio.len() * 2) as i32);
                }
                pushed += (audio.len() / 2) as i64;
                queued += (audio.len() / 2) as i64;
                shown += 1;
                if shared::is_bound() {
                    shared::store(shared::SHOWN, shown);
                }
            }

            // Show the newest picture whose sound has started.
            let queued = if stream.is_null() {
                0
            } else {
                (SDL_GetAudioStreamQueued(stream).max(0) / PAIR_BYTES) as i64
            };
            let played = pushed - queued;
            let mut newest = None;
            let mut glove_now = glove;
            while pending.front().is_some_and(|p| p.at <= played) {
                let Some(entry) = pending.pop_front() else {
                    break;
                };
                glove_now = entry.glove;
                if let Some(pixels) = entry.pixels {
                    newest = Some(pixels);
                }
            }
            if glove_now != glove {
                glove = glove_now;
                if glove {
                    SDL_HideCursor();
                } else {
                    SDL_ShowCursor();
                }
            }
            if let Some(pixels) = newest {
                let height = (pixels.len() / (WIDTH as usize * 4)) as i32;
                if texture.is_null() || height != texture_height {
                    if !texture.is_null() {
                        SDL_DestroyTexture(texture);
                    }
                    texture = SDL_CreateTexture(
                        renderer,
                        SDL_PIXELFORMAT_RGBA32,
                        SDL_TEXTUREACCESS_STREAMING,
                        WIDTH,
                        height,
                    );
                    SDL_SetTextureScaleMode(texture, SDL_SCALEMODE_PIXELART);
                    texture_height = height;
                }
                SDL_UpdateTexture(texture, std::ptr::null(), pixels.as_ptr().cast(), WIDTH * 4);
            }

            SDL_SetRenderDrawColor(renderer, 0, 0, 0, 255);
            SDL_RenderClear(renderer);
            if !texture.is_null() {
                SDL_RenderTexture(renderer, texture, std::ptr::null(), std::ptr::null());
            }
            SDL_RenderPresent(renderer);
        }

        if !stream.is_null() {
            SDL_DestroyAudioStream(stream);
        }
        SDL_Quit();
    }
    // The game thread may be waiting in V8; end the process without unwinding it.
    std::process::exit(0);
}
