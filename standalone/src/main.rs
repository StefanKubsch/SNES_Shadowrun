//! Standalone host for the Shadowrun port, without a browser engine.
//!
//! The game thread (game.rs) runs the unchanged game worker in V8. This display thread
//! plays the page's part (src/browser/start.mjs) with SDL3 and OpenGL: a third isolate
//! runs the unchanged CRT filter (js/display.mjs, webgl.rs), which shows each picture
//! when its sound starts to be heard (audio.rs); keyboard, mouse and gamepad input
//! (input.rs) and the pictures shown go into the shared input words (shared.rs).

mod audio;
mod display;
mod game;
mod input;
mod js;
mod shared;
mod webgl;

use std::collections::VecDeque;
use std::ffi::CStr;
use std::path::PathBuf;
use std::sync::atomic::Ordering;
use std::sync::mpsc;

use sdl3_sys::everything::*;

// The first window size in window points.
const WINDOW_WIDTH: i32 = 960;
const WINDOW_HEIGHT: i32 = 720;
// The menu's base size in menu pixels: the window holds it at the largest whole scale.
const MENU_BASE: [i32; 2] = [320, 240];
// The source pixel packing of js/display.mjs toSource.
const PIXEL_ROW: f64 = 65536.0;
const SAMPLE_RATE: i32 = 32000;
// Sound in flight (taken from the game, not yet heard): the device stream, the worklet
// queue's prebuffer (sample-queue.mjs) and one picture period at 50 Hz.
const PICTURE_PAIRS: i64 = 640;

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

/// Calls a method of globalThis.__display; a failure ends the program.
fn display_call(
    scope: &mut v8::PinScope,
    display: &v8::Global<v8::Object>,
    name: &str,
    args: &dyn for<'s, 'i> Fn(&mut v8::PinScope<'s, 'i>) -> Vec<v8::Local<'s, v8::Value>>,
) -> f64 {
    js::call_method(scope, display, name, args)
        .unwrap_or_else(|error| fail(&format!("Display error: {error}")))
}

fn no_args<'s>(_: &mut v8::PinScope<'s, '_>) -> Vec<v8::Local<'s, v8::Value>> {
    Vec::new()
}

/// The canvas box (left, top, width, height) in window pixels: the output's aspect,
/// as large as fits, centred.
fn canvas_box(window_width: i32, window_height: i32, aspect: f64) -> (i32, i32, i32, i32) {
    let aspect = if aspect.is_finite() && aspect > 0.0 {
        aspect
    } else {
        4.0 / 3.0
    };
    let mut width = window_width;
    let mut height = (width as f64 / aspect).round() as i32;
    if height > window_height {
        height = window_height;
        width = (height as f64 * aspect).round() as i32;
    }
    (
        (window_width - width) / 2,
        (window_height - height) / 2,
        width.max(1),
        height.max(1),
    )
}

/// The mouse position of an event in window points, for mouse events.
unsafe fn mouse_position(event: &SDL_Event) -> Option<(f32, f32)> {
    unsafe {
        match SDL_EventType(event.r#type) {
            SDL_EVENT_MOUSE_MOTION => Some((event.motion.x, event.motion.y)),
            SDL_EVENT_MOUSE_BUTTON_DOWN | SDL_EVENT_MOUSE_BUTTON_UP => {
                Some((event.button.x, event.button.y))
            }
            SDL_EVENT_MOUSE_WHEEL => Some((event.wheel.mouse_x, event.wheel.mouse_y)),
            _ => None,
        }
    }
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

    // Under WSL, Mesa falls back to software rendering (llvmpipe), too slow for the CRT
    // filter; its d3d12 driver reaches the Windows GPU. Set before any thread starts.
    if cfg!(target_os = "linux")
        && std::env::var_os("WSL_DISTRO_NAME").is_some()
        && std::env::var_os("GALLIUM_DRIVER").is_none()
        && std::path::Path::new("/usr/lib/wsl/lib/libd3d12.so").exists()
    {
        // SAFETY: no other thread exists yet.
        unsafe { std::env::set_var("GALLIUM_DRIVER", "d3d12") };
    }

    let platform = v8::new_default_platform(0, false).make_shared();
    v8::V8::initialize_platform(platform);
    v8::V8::initialize();

    let (events_in, events) = mpsc::channel();
    let (game_commands_in, game_commands) = mpsc::channel();
    let game_root = root.clone();
    std::thread::Builder::new()
        .name("game".into())
        // The game's script interpreter recurses deeply; give V8 room.
        .stack_size(64 << 20)
        .spawn(move || game::run(game_root, events_in, game_commands))
        .expect("game thread");

    unsafe {
        if !SDL_Init(SDL_INIT_VIDEO | SDL_INIT_AUDIO | SDL_INIT_GAMEPAD) {
            fail(&format!("SDL_Init failed: {}", sdl_error()));
        }
        // Desktop OpenGL 4.3 core compiles the CRT filter's GLSL ES 3.00 (webgl.rs).
        SDL_GL_SetAttribute(SDL_GL_CONTEXT_MAJOR_VERSION, 4);
        SDL_GL_SetAttribute(SDL_GL_CONTEXT_MINOR_VERSION, 3);
        SDL_GL_SetAttribute(SDL_GL_CONTEXT_PROFILE_MASK, SDL_GL_CONTEXT_PROFILE_CORE.0);
        SDL_GL_SetAttribute(SDL_GL_DOUBLEBUFFER, 1);
        let window = SDL_CreateWindow(
            c"Shadowrun".as_ptr(),
            WINDOW_WIDTH,
            WINDOW_HEIGHT,
            SDL_WINDOW_OPENGL | SDL_WINDOW_RESIZABLE | SDL_WINDOW_HIGH_PIXEL_DENSITY,
        );
        if window.is_null() {
            fail(&format!("Cannot open a window: {}", sdl_error()));
        }
        let context = SDL_GL_CreateContext(window);
        if context.is_null() {
            fail(&format!("OpenGL 4.3 is not available: {}", sdl_error()));
        }
        SDL_GL_MakeCurrent(window, context);
        SDL_GL_SetSwapInterval(1);
        gl::load_with(|name| {
            let name = std::ffi::CString::new(name).unwrap();
            SDL_GL_GetProcAddress(name.as_ptr()).map_or(std::ptr::null(), |function| {
                function as *const std::ffi::c_void
            })
        });
        webgl::prepare();
        if std::env::var_os("SHADOWRUN_DISPLAY_LOG").is_some() {
            let text = |name| {
                let value = gl::GetString(name);
                if value.is_null() {
                    String::new()
                } else {
                    CStr::from_ptr(value.cast()).to_string_lossy().into_owned()
                }
            };
            println!("OpenGL {} on {}", text(gl::VERSION), text(gl::RENDERER));
        }

        // The worklet's output: Float32 stereo at the DSP rate (audio.rs).
        let spec = SDL_AudioSpec {
            format: SDL_AUDIO_F32,
            channels: 2,
            freq: SAMPLE_RATE,
        };
        let stream = SDL_OpenAudioDeviceStream(
            SDL_AUDIO_DEVICE_DEFAULT_PLAYBACK,
            &spec,
            None,
            std::ptr::null_mut(),
        );
        // Without a sound device the pictures follow the clock at the DSP rate.
        let (commands_in, commands) = mpsc::channel();
        let silent_clock = std::time::Instant::now();
        if stream.is_null() {
            eprintln!("No sound: {}", sdl_error());
        } else {
            SDL_ResumeAudioStreamDevice(stream);
            let audio_root = root.clone();
            let audio_stream = audio::Stream(stream);
            std::thread::Builder::new()
                .name("audio".into())
                .spawn(move || audio::run(audio_root, commands, audio_stream))
                .expect("audio thread");
        }

        display::connect(window, commands_in.clone(), game_commands_in);

        // The display isolate: the CRT filter and the menu on this thread's OpenGL
        // context; at its start it applies the stored settings (display.mjs).
        let isolate = &mut js::new_isolate();
        v8::scope!(let scope, isolate);
        let v8_context = v8::Context::new(scope, Default::default());
        let scope = &mut v8::ContextScope::new(scope, v8_context);
        display::install(scope);
        webgl::install(scope);
        let scripts = root.join("standalone").join("js");
        let started = js::run_script(scope, &scripts.join("prelude.js"))
            .and_then(|_| js::run_main(scope, &scripts.join("display.mjs")))
            .and_then(|_| js::global_object(scope, "__display"));
        let display = started.unwrap_or_else(|error| fail(&format!("CRT start failed: {error}")));
        let mut canvas = (0, 0, 0, 0);
        // SHADOWRUN_SNAPSHOT=<file.bmp>: the canvas once, SHADOWRUN_SNAPSHOT_AT seconds
        // (default 20) after the start; for checks without a screen capture.
        let mut snapshot = std::env::var_os("SHADOWRUN_SNAPSHOT").map(PathBuf::from);
        let snapshot_at = std::env::var("SHADOWRUN_SNAPSHOT_AT")
            .ok()
            .and_then(|text| text.parse::<f64>().ok())
            .unwrap_or(20.0);
        let started_at = std::time::Instant::now();

        let mut incoming: VecDeque<game::Event> = VecDeque::new();
        let mut pending: VecDeque<Pending> = VecDeque::new();
        let mut pushed: i64 = 0;
        let mut shown: i32 = 0;
        let mut input = input::Input::default();
        let mut paused = false;
        let mut glove = false;
        // The menu (display.mjs): open state as last seen, the left stick's direction for
        // menu steps, and whether the device is paused (menu or P).
        let mut menu_open = false;
        let mut stick = (0i32, 0i32);
        let mut device_paused = false;

        'running: loop {
            if display::QUIT.load(Ordering::SeqCst) {
                break 'running;
            }
            // The canvas follows the window and the output's aspect (CRT on or off).
            let (mut window_width, mut window_height) = (0, 0);
            SDL_GetWindowSizeInPixels(window, &mut window_width, &mut window_height);
            let aspect = display_call(scope, &display, "aspect", &no_args);
            let wanted_box = canvas_box(window_width, window_height, aspect);
            if wanted_box != canvas {
                canvas = wanted_box;
                let (left, top, width, height) = canvas;
                if std::env::var_os("SHADOWRUN_DISPLAY_LOG").is_some() {
                    println!(
                        "window {window_width}x{window_height}, aspect {aspect:.4}, canvas {width}x{height} at {left},{top}"
                    );
                }
                display_call(scope, &display, "resize", &|s| {
                    [left, top, width, height]
                        .map(|v| js::number(s, v as f64))
                        .to_vec()
                });
            }
            let density = SDL_GetWindowPixelDensity(window);
            let menu_scale = (window_width / MENU_BASE[0])
                .min(window_height / MENU_BASE[1])
                .max(1);
            let menu_call = |scope: &mut v8::PinScope, action: &str| {
                display_call(scope, &display, "menuAction", &|s| {
                    vec![js::string(s, action)]
                });
            };
            let mut event: SDL_Event = std::mem::zeroed();
            while SDL_PollEvent(&mut event) {
                let kind = SDL_EventType(event.r#type);
                if kind == SDL_EVENT_QUIT {
                    break 'running;
                }
                menu_open = display_call(scope, &display, "menuOpen", &no_args) == 1.0;
                if kind == SDL_EVENT_KEY_DOWN {
                    let key = event.key;
                    if !key.repeat && key.scancode == SDL_SCANCODE_F9 {
                        display_call(scope, &display, "toggleCrt", &no_args);
                        continue;
                    }
                    if !key.repeat && key.scancode == SDL_SCANCODE_F11 {
                        display_call(scope, &display, "toggleFullscreen", &no_args);
                        continue;
                    }
                    if menu_open {
                        if let Some(action) = display::key_action(key.scancode) {
                            menu_call(scope, action);
                        }
                        continue;
                    }
                    if !key.repeat && key.scancode == SDL_SCANCODE_ESCAPE {
                        display_call(scope, &display, "openMenu", &no_args);
                        continue;
                    }
                    if !key.repeat && key.scancode == SDL_SCANCODE_P {
                        paused = !paused;
                        continue;
                    }
                }
                if kind == SDL_EVENT_GAMEPAD_BUTTON_DOWN {
                    let button = SDL_GamepadButton(event.gbutton.button as i32);
                    let pad = SDL_GetGamepadFromID(event.gbutton.which);
                    let held = |b| !pad.is_null() && SDL_GetGamepadButton(pad, b);
                    if menu_open {
                        if let Some(action) = display::button_action(button) {
                            menu_call(scope, action);
                        }
                        continue;
                    }
                    // Home, or Select and Start together, open the menu.
                    if button == SDL_GAMEPAD_BUTTON_GUIDE
                        || (button == SDL_GAMEPAD_BUTTON_START && held(SDL_GAMEPAD_BUTTON_BACK))
                        || (button == SDL_GAMEPAD_BUTTON_BACK && held(SDL_GAMEPAD_BUTTON_START))
                    {
                        display_call(scope, &display, "openMenu", &no_args);
                        continue;
                    }
                }
                // The left stick steps through the menu once per push beyond half way.
                if menu_open && kind == SDL_EVENT_GAMEPAD_AXIS_MOTION {
                    let value = event.gaxis.value as f32 / 32767.0;
                    let direction = if value <= -0.5 {
                        -1
                    } else if value >= 0.5 {
                        1
                    } else {
                        0
                    };
                    let axis = SDL_GamepadAxis(event.gaxis.axis as i32);
                    let (slot, actions) = if axis == SDL_GAMEPAD_AXIS_LEFTX {
                        (&mut stick.0, ["left", "right"])
                    } else if axis == SDL_GAMEPAD_AXIS_LEFTY {
                        (&mut stick.1, ["up", "down"])
                    } else {
                        continue;
                    };
                    if direction != *slot {
                        *slot = direction;
                        if direction != 0 {
                            menu_call(scope, actions[usize::from(direction > 0)]);
                        }
                    }
                    continue;
                }
                // The mouse in the menu: hover chooses, left click accepts, right goes back.
                if menu_open && let Some((x, y)) = mouse_position(&event) {
                    let (x, y) = (
                        (x * density) as i32 / menu_scale,
                        (y * density) as i32 / menu_scale,
                    );
                    if kind == SDL_EVENT_MOUSE_BUTTON_DOWN && event.button.button == 3 {
                        menu_call(scope, "back");
                    } else if kind == SDL_EVENT_MOUSE_MOTION
                        || (kind == SDL_EVENT_MOUSE_BUTTON_DOWN && event.button.button == 1)
                    {
                        let click = f64::from(kind == SDL_EVENT_MOUSE_BUTTON_DOWN);
                        display_call(scope, &display, "menuPointer", &|s| {
                            vec![
                                js::number(s, x as f64),
                                js::number(s, y as f64),
                                js::number(s, click),
                            ]
                        });
                    }
                    continue;
                }
                // The source pixel under the mouse, through the tube's geometry.
                let pointer = mouse_position(&event).and_then(|(x, y)| {
                    let (x, y) = ((x * density) as f64, (y * density) as f64);
                    let packed = display_call(scope, &display, "toSource", &|s| {
                        vec![js::number(s, x), js::number(s, y)]
                    });
                    (packed >= 0.0).then(|| {
                        (
                            (packed % PIXEL_ROW) as i32,
                            (packed / PIXEL_ROW).floor() as i32,
                        )
                    })
                });
                input.handle(&event, pointer);
            }
            // The menu takes the input and pauses the game and the sound.
            let now_open = display_call(scope, &display, "menuOpen", &no_args) == 1.0;
            if now_open != menu_open || now_open {
                input.release_all();
            }
            menu_open = now_open;
            input.poll_gamepads();
            if menu_open {
                input.publish_idle();
            } else {
                input.publish();
            }
            let pause_device = (paused || menu_open) && !stream.is_null();
            if pause_device != device_paused {
                device_paused = pause_device;
                if pause_device {
                    SDL_PauseAudioStreamDevice(stream);
                } else {
                    SDL_ResumeAudioStreamDevice(stream);
                }
            }

            while let Ok(event) = events.try_recv() {
                match event {
                    game::Event::Fatal(message) => fail(&message),
                    frame => incoming.push_back(frame),
                }
            }

            // Sound heard so far, in DSP pairs.
            let heard = if stream.is_null() {
                (silent_clock.elapsed().as_secs_f64() * SAMPLE_RATE as f64) as i64
            } else {
                audio::HEARD.load(Ordering::SeqCst)
            };
            // Take pictures while little sound is in flight; each counts as shown, which
            // lets the worker compute the next ones (LEAD in game-worker.mjs).
            let wanted =
                audio::STREAM_FRAMES + audio::NEEDED.load(Ordering::SeqCst) + PICTURE_PAIRS;
            while !paused && !menu_open && pushed - heard < wanted {
                let Some(game::Event::Frame {
                    pixels,
                    audio,
                    effects,
                    glove,
                    music,
                }) = incoming.pop_front()
                else {
                    break;
                };
                pending.push_back(Pending {
                    at: pushed,
                    pixels,
                    glove,
                });
                pushed += (audio.len() / 2) as i64;
                let _ = commands_in.send(audio::Command::Frame {
                    original: audio,
                    effects,
                    music,
                });
                shown += 1;
                if shared::is_bound() {
                    shared::store(shared::SHOWN, shown);
                }
            }

            // Show the newest picture whose sound has started.
            let mut newest = None;
            let mut glove_now = glove;
            while pending.front().is_some_and(|p| p.at <= heard) {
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
                display_call(scope, &display, "draw", &|s| {
                    vec![js::uint8_array(s, &pixels)]
                });
            }

            // The menu image in menu pixels, renewed when it changed (display.mjs).
            let (menu_width, menu_height) = (
                (window_width + menu_scale - 1) / menu_scale,
                (window_height + menu_scale - 1) / menu_scale,
            );
            let renewed = display_call(scope, &display, "renderMenu", &|s| {
                vec![
                    js::number(s, menu_width as f64),
                    js::number(s, menu_height as f64),
                ]
            });
            if renewed == 1.0 {
                if std::env::var_os("SHADOWRUN_DISPLAY_LOG").is_some() {
                    println!("menu image {menu_width}x{menu_height}, open {menu_open}");
                }
                if menu_open {
                    let pixels =
                        js::property_bytes(scope, &display, "menuPixels").unwrap_or_default();
                    webgl::set_menu(Some((menu_width, menu_height, &pixels)));
                } else {
                    webgl::set_menu(None);
                }
            }

            let (left, top, _, height) = canvas;
            webgl::present(
                window_width,
                window_height,
                left,
                window_height - top - height,
            );
            webgl::draw_menu(window_height, menu_scale);
            if started_at.elapsed().as_secs_f64() >= snapshot_at
                && let Some(path) = snapshot.take()
            {
                match webgl::save_window(&path, window_width, window_height) {
                    Ok(()) => println!("Snapshot saved to {}", path.display()),
                    Err(error) => eprintln!("Snapshot failed: {error}"),
                }
            }
            SDL_GL_SwapWindow(window);
        }

        // The audio thread still uses the stream; silence the device and leave the rest
        // to the end of the process.
        if !stream.is_null() {
            SDL_PauseAudioStreamDevice(stream);
        }
    }
    // The game thread may be waiting in V8; end the process without unwinding it.
    std::process::exit(0);
}
