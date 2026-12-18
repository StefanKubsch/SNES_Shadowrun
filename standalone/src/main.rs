//! Standalone host for the Shadowrun port, without a browser engine.
//!
//! The game thread (game.rs) runs the unchanged game worker in V8. This display thread
//! plays the page's part (src/browser/start.mjs) with SDL3 and OpenGL: a third isolate
//! runs the unchanged CRT filter (js/display.mjs, webgl.rs), which shows each picture
//! as soon as it is due by the page's picture pacing (display.mjs pace); keyboard, mouse
//! and gamepad input (input.rs) and the pictures shown go into the shared input words (shared.rs).

#![cfg_attr(windows, windows_subsystem = "windows")]

mod audio;
mod display;
mod display_profile;
mod game;
mod game_clock;
mod input;
mod js;
mod pack;
mod recording;
mod saves;
mod shared;
#[cfg(windows)]
mod updates;
mod vblank;
mod vsync;
mod webgl;

use std::collections::VecDeque;
use std::ffi::CStr;
use std::path::PathBuf;
use std::sync::atomic::Ordering;
use std::sync::mpsc;

use sdl3_sys::everything::*;

// The product name (user decision 2026-12-18): window title, message boxes and data folder.
pub const PRODUCT_NAME: &CStr =
    match CStr::from_bytes_with_nul(concat!(env!("SHADOWRUN_PRODUCT_NAME"), "\0").as_bytes()) {
        Ok(name) => name,
        Err(_) => panic!("Invalid product name"),
    };
pub const PRODUCT_VERSION: &str = env!("CARGO_PKG_VERSION");

// The first window size in window points.
const WINDOW_WIDTH: i32 = 960;
const WINDOW_HEIGHT: i32 = 720;
// The menu's base size in menu pixels: the window holds it at the largest whole scale.
// The largest menu page needs about 420 x 260 and the handbook adapts to its space, so
// 480 x 360 keeps the text at about a 45th of the window height (user request
// 2026-12-18: at 720 x 540 a 1080-line display showed the menu at scale 1).
const MENU_BASE: [i32; 2] = [480, 360];
// The source pixel packing of js/display.mjs toSource.
const PIXEL_ROW: f64 = 65536.0;
const SAMPLE_RATE: i32 = 32000;
// POSIX signal handlers can set QUIT, but cannot push an SDL event.
const IDLE_TIMEOUT_MS: i32 = if cfg!(unix) { 250 } else { i32::MAX };

/// The game files: SHADOWRUN_ROOT, else the first folder above the program or the
/// working directory that holds the game worker (the repository while developing),
/// else the pack the release build embedded (pack.rs).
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
    if pack::embedded() {
        match pack::use_pack() {
            Ok(root) => return Some(root),
            Err(error) => fail(&error),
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
            PRODUCT_NAME.as_ptr(),
            text.as_ptr(),
            std::ptr::null_mut(),
        );
    }
    std::process::exit(1);
}

/// SIGINT and SIGTERM end the program as Quit in the menu does (display::QUIT), so
/// it closes its window and sound device; a second signal ends it at once. SDL's own
/// handlers did not end it (2026-12-17 under WSL: timeout's SIGTERM was ignored, and
/// the SIGKILL needed afterwards left WSLg's window transport in its copy mode).
#[cfg(unix)]
mod signals {
    use std::sync::atomic::Ordering;

    const SIGINT: i32 = 2;
    const SIGTERM: i32 = 15;

    unsafe extern "C" {
        fn signal(signum: i32, handler: extern "C" fn(i32)) -> usize;
        fn _exit(status: i32) -> !;
    }

    // Only async-signal-safe work: an atomic store, or _exit.
    extern "C" fn on_signal(_: i32) {
        if crate::display::QUIT.swap(true, Ordering::SeqCst) {
            // SAFETY: _exit is async-signal-safe.
            unsafe { _exit(1) }
        }
    }

    /// Installs the handlers; call after SDL_Init, which installs its own.
    pub fn install() {
        // SAFETY: on_signal only stores an atomic or calls _exit.
        unsafe {
            signal(SIGINT, on_signal);
            signal(SIGTERM, on_signal);
        }
    }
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

fn main() {
    if std::env::args_os()
        .nth(1)
        .is_some_and(|arg| arg == "--version")
    {
        println!("{} {PRODUCT_VERSION}", PRODUCT_NAME.to_string_lossy());
        return;
    }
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

    // SHADOWRUN_V8_FLAGS: V8 options for diagnosis, such as --trace-gc.
    if let Ok(flags) = std::env::var("SHADOWRUN_V8_FLAGS") {
        v8::V8::set_flags_from_string(&flags);
    }
    let platform = v8::new_default_platform(0, false).make_shared();
    v8::V8::initialize_platform(platform);
    v8::V8::initialize();

    // Closing the window must not quit by itself: the close request asks first.
    unsafe { SDL_SetHint(SDL_HINT_QUIT_ON_LAST_WINDOW_CLOSE, c"0".as_ptr()) };
    if !unsafe { SDL_Init(SDL_INIT_VIDEO | SDL_INIT_AUDIO | SDL_INIT_GAMEPAD) }
        || !display::register_wake_event()
    {
        fail(&format!("SDL initialization failed: {}", sdl_error()));
    }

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
        #[cfg(unix)]
        signals::install();
        // Desktop OpenGL 4.3 core compiles the CRT filter's GLSL ES 3.00 (webgl.rs).
        SDL_GL_SetAttribute(SDL_GL_CONTEXT_MAJOR_VERSION, 4);
        SDL_GL_SetAttribute(SDL_GL_CONTEXT_MINOR_VERSION, 3);
        SDL_GL_SetAttribute(SDL_GL_CONTEXT_PROFILE_MASK, SDL_GL_CONTEXT_PROFILE_CORE.0);
        SDL_GL_SetAttribute(SDL_GL_DOUBLEBUFFER, 1);
        let window = SDL_CreateWindow(
            PRODUCT_NAME.as_ptr(),
            WINDOW_WIDTH,
            WINDOW_HEIGHT,
            SDL_WINDOW_OPENGL
                | SDL_WINDOW_RESIZABLE
                | SDL_WINDOW_HIGH_PIXEL_DENSITY
                | SDL_WINDOW_HIDDEN,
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
        // The monitor bezel of the page (src/browser/bezel.mjs); without it the tube
        // shows the largest picture.
        let bezel = root.join("src").join("browser").join("pvm-20m2e-bezel.png");
        if let Err(error) = webgl::load_bezel(&bezel) {
            eprintln!("No monitor bezel: {error}");
        }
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
        if stream.is_null() {
            eprintln!("No sound: {}", sdl_error());
        } else {
            SDL_ResumeAudioStreamDevice(stream);
            audio::connect(commands_in.clone());
            let audio_root = root.clone();
            let audio_stream = audio::Stream(stream);
            std::thread::Builder::new()
                .name("audio".into())
                .spawn(move || audio::run(audio_root, commands, audio_stream))
                .expect("audio thread");
        }

        game_clock::start();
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
        if !SDL_ShowWindow(window) {
            fail(&format!("Cannot show the window: {}", sdl_error()));
        }
        // SHADOWRUN_SNAPSHOT=<file.bmp>: the canvas once, SHADOWRUN_SNAPSHOT_AT seconds
        // (default 20) after the start; for checks without a screen capture.
        let mut snapshot = std::env::var_os("SHADOWRUN_SNAPSHOT").map(PathBuf::from);
        let snapshot_at = std::env::var("SHADOWRUN_SNAPSHOT_AT")
            .ok()
            .and_then(|text| text.parse::<f64>().ok())
            .unwrap_or(20.0);
        let started_at = std::time::Instant::now();

        let mut incoming: VecDeque<game::Event> = VecDeque::new();
        // Pictures taken from the worker so far (game_clock::presentable).
        let mut taken: i32 = 0;
        let mut input = input::Input::default();
        let mut paused = false;
        let mut glove = false;
        let mut debug_room_available = false;
        let mut cursor_hidden = false;
        // The menu (display.mjs): open state as last seen, the left stick's direction for
        // menu steps, and whether the device is paused (menu or P).
        let mut menu_open = false;
        // SDL's text input, on while the open menu page takes typed text (the handbook
        // search, display.mjs menuTyping).
        let mut text_input = false;
        let mut stick = (0i32, 0i32);
        let mut device_paused = false;

        // The time of the refresh showing the last picture, in ms (vsync.rs), as
        // requestAnimationFrame gives the page (frame-pacing.mjs).
        let mut clock = vsync::Clock::new(SDL_GetPointerProperty(
            SDL_GetWindowProperties(window),
            SDL_PROP_WINDOW_WIN32_HWND_POINTER,
            std::ptr::null_mut(),
        ));
        // The GPU time of the CRT filter's last picture, for the dynamic tube resolution
        // (display.mjs gpuTime): a timer query read once the swap has executed, when the
        // result is ready and the driver idle (a query in the middle of a picture made
        // NVIDIA's driver busy-wait).
        let mut timer = 0;
        gl::GenQueries(1, &mut timer);
        let mut profile = display_profile::Profile::from_env();
        let mut swapped_at = 0.0;
        let mut refresh_cycles = display_profile::thread_cycles();
        let mut idle = false;
        let mut repaint = true;
        let mut event = SDL_Event::default();
        let mut pending_event = false;
        'running: loop {
            if display::QUIT.load(Ordering::SeqCst) {
                break 'running;
            }
            // The layout follows the window, the output's aspect and the bezel (display.mjs).
            let (mut window_width, mut window_height) = (0, 0);
            SDL_GetWindowSizeInPixels(window, &mut window_width, &mut window_height);
            let drawable = window_width > 0 && window_height > 0;
            let layout_changed = drawable
                && display_call(scope, &display, "layout", &|s| {
                    vec![
                        js::number(s, window_width as f64),
                        js::number(s, window_height as f64),
                    ]
                }) == 1.0;
            if layout_changed && std::env::var_os("SHADOWRUN_DISPLAY_LOG").is_some() {
                let frame = webgl::frame();
                println!(
                    "window {window_width}x{window_height}, canvas {:?}, opening {:?}, artwork {:?}",
                    frame.canvas, frame.opening, frame.artwork
                );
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
            let typing = display_call(scope, &display, "menuTyping", &no_args) == 1.0;
            if typing != text_input {
                text_input = typing;
                if typing {
                    SDL_StartTextInput(window);
                } else {
                    SDL_StopTextInput(window);
                }
            }
            let mut size_event = false;
            while std::mem::take(&mut pending_event) || SDL_PollEvent(&mut event) {
                let kind = SDL_EventType(event.r#type);
                // The close button and Alt+F4 ask first (display.mjs requestQuit); a
                // quit from the system (logoff, a console's Ctrl+C) ends at once.
                if kind == SDL_EVENT_WINDOW_CLOSE_REQUESTED {
                    display_call(scope, &display, "requestQuit", &no_args);
                    continue;
                }
                if kind == SDL_EVENT_QUIT {
                    break 'running;
                }
                if matches!(
                    kind,
                    SDL_EVENT_WINDOW_EXPOSED
                        | SDL_EVENT_WINDOW_SHOWN
                        | SDL_EVENT_WINDOW_RESTORED
                        | SDL_EVENT_WINDOW_PIXEL_SIZE_CHANGED
                ) {
                    repaint = true;
                }
                size_event |= kind == SDL_EVENT_WINDOW_PIXEL_SIZE_CHANGED;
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
                    if menu_open && display_call(scope, &display, "menuTyping", &no_args) == 1.0 {
                        if let Some(action) = display::typing_key_action(key.scancode) {
                            menu_call(scope, action);
                        }
                        continue;
                    }
                    if menu_open {
                        // A binding being changed takes the key first (display.mjs).
                        let inputs = input::key_inputs(key.scancode, key.key).join("\n");
                        if !key.repeat
                            && display_call(scope, &display, "menuKey", &|s| {
                                vec![js::string(s, &inputs)]
                            }) == 1.0
                        {
                            continue;
                        }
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
                if kind == SDL_EVENT_TEXT_INPUT && menu_open && !event.text.text.is_null() {
                    let text = std::ffi::CStr::from_ptr(event.text.text).to_string_lossy();
                    display_call(scope, &display, "menuText", &|s| vec![js::string(s, &text)]);
                    continue;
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
                // The mouse in the menu or on the start screen: hover chooses, left click
                // accepts, right goes back in the menu.
                if menu_open && let Some((x, y)) = mouse_position(&event) {
                    let (window_x, window_y) = ((x * density) as f64, (y * density) as f64);
                    let (x, y) = (window_x as i32 / menu_scale, window_y as i32 / menu_scale);
                    // A binding being changed takes the mouse button first (display.mjs).
                    if kind == SDL_EVENT_MOUSE_BUTTON_DOWN
                        && display_call(scope, &display, "menuButton", &|s| {
                            vec![js::number(s, f64::from(event.button.button) - 1.0)]
                        }) == 1.0
                    {
                        continue;
                    }
                    // The wheel moves the selection or scrolls a text page.
                    if kind == SDL_EVENT_MOUSE_WHEEL && event.wheel.y != 0.0 {
                        let flipped = event.wheel.direction == SDL_MOUSEWHEEL_FLIPPED;
                        let up = (event.wheel.y > 0.0) != flipped;
                        menu_call(scope, if up { "wheel-up" } else { "wheel-down" });
                        continue;
                    }
                    if kind == SDL_EVENT_MOUSE_BUTTON_DOWN && event.button.button == 3 {
                        menu_call(scope, "pointer-back");
                    } else if kind == SDL_EVENT_MOUSE_MOTION
                        || (kind == SDL_EVENT_MOUSE_BUTTON_DOWN && event.button.button == 1)
                    {
                        let click = f64::from(kind == SDL_EVENT_MOUSE_BUTTON_DOWN);
                        display_call(scope, &display, "menuPointer", &|s| {
                            vec![
                                js::number(s, x as f64),
                                js::number(s, y as f64),
                                js::number(s, click),
                                js::number(s, window_x),
                                js::number(s, window_y),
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
            if display::QUIT.load(Ordering::SeqCst) {
                break 'running;
            }
            if size_event {
                let (mut width, mut height) = (0, 0);
                SDL_GetWindowSizeInPixels(window, &mut width, &mut height);
                if (width, height) != (window_width, window_height) {
                    // Event pumping changed the size after layout. Recompute it
                    // before swapping or waiting for the next event.
                    continue;
                }
            }
            // The menu (or the start screen) takes the input and pauses the game and the sound.
            let now_open = display_call(scope, &display, "menuOpen", &no_args) == 1.0;
            if menu_open
                && !now_open
                && display_call(scope, &display, "takeResumeRequest", &no_args) == 1.0
            {
                paused = false;
            }
            if now_open != menu_open || now_open {
                input.release_all();
            }
            menu_open = now_open;
            let hidden = !drawable
                || (SDL_GetWindowFlags(window) & (SDL_WINDOW_MINIMIZED | SDL_WINDOW_HIDDEN)).0 != 0;
            let was_idle = idle;
            idle = paused || menu_open || hidden;
            // In full screen the start screen, menus and pause keep presenting at every
            // refresh: a full screen window that stopped presenting was handed back to
            // the compositor, and its next picture switched the output again, which
            // blanked the user's monitor for 1-2 s (2026-12-18). The refresh wait in
            // the kernel (vblank.rs) keeps this cheap.
            let keep_presenting =
                idle && !hidden && (SDL_GetWindowFlags(window) & SDL_WINDOW_FULLSCREEN).0 != 0;
            game_clock::hold(idle);
            if was_idle && !idle {
                swapped_at = clock.resume_ms();
            }
            input.poll_gamepads();
            if menu_open {
                input.publish_idle();
            } else {
                input.publish();
            }
            let pause_device = idle && !stream.is_null();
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
                    game::Event::SaveResult(result) => {
                        display_call(scope, &display, "saveResult", &|s| {
                            vec![js::number(s, f64::from(result))]
                        });
                    }
                    game::Event::DebugRoomResult(entered) => {
                        display_call(scope, &display, "debugRoomResult", &|s| {
                            vec![js::number(s, f64::from(entered))]
                        });
                    }
                    frame => incoming.push_back(frame),
                }
            }

            // The game runs on its own clock (game_clock.rs) and the sound goes to the
            // audio thread as the worker produces it (audio.rs). Each refresh takes the
            // pictures the clock has reached (presentable) and shows the newest, so a
            // display slower than the game drops a picture now and then and a faster
            // one repeats one. (Pacing the game by the display made a late refresh
            // delay the sound, and taking pictures by the sound heard stuttered.)
            // The open glove is the pointer; the mouse cursor hides over it.
            let mut newest = None;
            let mut glove_now = glove;
            let mut debug_room_now = debug_room_available;
            let due = if idle {
                0.0
            } else {
                display_call(scope, &display, "pace", &|s| {
                    vec![
                        js::number(s, swapped_at),
                        js::number(
                            s,
                            (incoming.len() as i32)
                                .min(game_clock::presentable() - taken)
                                .max(0) as f64,
                        ),
                    ]
                })
            };
            for _ in 0..due.max(0.0) as usize {
                let Some(game::Event::Frame {
                    pixels,
                    glove,
                    debug_room_available,
                }) = incoming.pop_front()
                else {
                    break;
                };
                taken += 1;
                glove_now = glove;
                debug_room_now = debug_room_available;
                if pixels.is_some() {
                    newest = pixels;
                }
            }

            glove = glove_now;
            if debug_room_now != debug_room_available {
                debug_room_available = debug_room_now;
                display_call(scope, &display, "setDebugRoomAvailable", &|s| {
                    vec![js::number(s, f64::from(debug_room_available))]
                });
            }
            // The cursor hides over the open glove, but never over the menu or the
            // start screen, which the mouse operates.
            let hide = glove && !menu_open;
            if hide != cursor_hidden {
                cursor_hidden = hide;
                if hide {
                    SDL_HideCursor();
                } else {
                    SDL_ShowCursor();
                }
            }
            let mut sample = profile.as_ref().map(|_| display_profile::Sample::default());
            let mut timed = false;
            if let Some(pixels) = newest {
                let draw_started = sample.as_ref().map(|_| std::time::Instant::now());
                // Layout and UI redraws are separate from the incoming game picture.
                repaint |= webgl::take_canvas_dirty();
                if timer != 0 {
                    gl::BeginQuery(gl::TIME_ELAPSED, timer);
                }
                display_call(scope, &display, "draw", &|s| {
                    vec![js::uint8_array(s, &pixels)]
                });
                if timer != 0 {
                    gl::EndQuery(gl::TIME_ELAPSED);
                }
                let drawn = webgl::take_canvas_dirty();
                repaint |= drawn;
                // Identical pixels can skip all GPU work. An empty query would give
                // the resolution controller a misleading sample of zero GPU time.
                timed = timer != 0 && drawn;
                if let Some(sample) = &mut sample {
                    sample.draw = draw_started.map(|started| started.elapsed());
                }
            }

            // The menu image in menu pixels, renewed when it changed (display.mjs).
            let (menu_width, menu_height) = (
                (window_width + menu_scale - 1) / menu_scale,
                (window_height + menu_scale - 1) / menu_scale,
            );
            let menu_changed = drawable
                && display_call(scope, &display, "renderMenu", &|s| {
                    vec![
                        js::number(s, menu_width as f64),
                        js::number(s, menu_height as f64),
                    ]
                }) == 1.0;
            if menu_changed {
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

            let snapshot_due =
                snapshot.is_some() && started_at.elapsed().as_secs_f64() >= snapshot_at;
            repaint |= webgl::take_canvas_dirty() || layout_changed || menu_changed;
            if !hidden && (!idle || repaint || snapshot_due || keep_presenting) {
                let compose_started = sample.as_ref().map(|_| std::time::Instant::now());
                webgl::present(window_width, window_height);
                webgl::draw_menu(window_height, menu_scale);
                if let Some(sample) = &mut sample {
                    sample.compose = compose_started.unwrap().elapsed();
                }
                if snapshot_due && let Some(path) = snapshot.take() {
                    match webgl::save_window(&path, window_width, window_height) {
                        Ok(()) => println!("Snapshot saved to {}", path.display()),
                        Err(error) => eprintln!("Snapshot failed: {error}"),
                    }
                }
                let swap_started = sample
                    .as_ref()
                    .map(|_| (std::time::Instant::now(), display_profile::thread_cycles()));
                SDL_GL_SwapWindow(window);
                if let (Some(sample), Some((at, cycles))) = (&mut sample, swap_started) {
                    sample.swap = at.elapsed();
                    sample.swap_kcycles = (display_profile::thread_cycles() - cycles) / 1000;
                }
                repaint = false;
            }
            if idle && !keep_presenting {
                let mut timeout = if !hidden && snapshot.is_some() {
                    let remaining = snapshot_at - started_at.elapsed().as_secs_f64();
                    ((remaining * 1000.0).ceil() as i32).clamp(0, IDLE_TIMEOUT_MS)
                } else {
                    IDLE_TIMEOUT_MS
                };
                // A blinking text cursor (the handbook search) wakes the display.
                let wake = display_call(scope, &display, "menuWakeIn", &no_args);
                if !hidden && wake >= 0.0 {
                    timeout = timeout.min(wake.ceil() as i32);
                }
                pending_event = SDL_WaitEventTimeout(&mut event, timeout);
                continue;
            }
            // The display mode's rate sets the substitute refresh without vsync (vsync.rs)
            // and the game clock's lock (game_clock.rs), exactly where SDL knows it.
            let display_id = SDL_GetDisplayForWindow(window);
            let mode = SDL_GetCurrentDisplayMode(display_id);
            let display_hz = if mode.is_null() {
                0.0
            } else if (*mode).refresh_rate_denominator > 0 {
                f64::from((*mode).refresh_rate_numerator)
                    / f64::from((*mode).refresh_rate_denominator)
            } else {
                (*mode).refresh_rate as f64
            };
            let refresh = clock.refresh(display_hz, display_id.0, sample.is_some());
            let interval_ms = refresh.at_ms - swapped_at;
            swapped_at = refresh.at_ms;
            game_clock::refreshed(refresh.at, display_hz);
            if timed {
                let query_started = sample.as_ref().map(|_| std::time::Instant::now());
                let mut nanoseconds = 0u64;
                gl::GetQueryObjectui64v(timer, gl::QUERY_RESULT, &mut nanoseconds);
                if let Some(sample) = &mut sample {
                    sample.query = query_started.map(|started| started.elapsed());
                    sample.gpu = Some(std::time::Duration::from_nanos(nanoseconds));
                }
                display_call(scope, &display, "gpuTime", &|s| {
                    vec![js::number(s, nanoseconds as f64 / 1e6)]
                });
            }
            if let (Some(profile), Some(mut sample)) = (&mut profile, sample) {
                sample.fence = refresh.fence;
                sample.fallback = refresh.fallback;
                sample.interval = std::time::Duration::from_secs_f64(interval_ms.max(0.0) / 1000.0);
                let cycles = display_profile::thread_cycles();
                sample.fence_kcycles = refresh.fence_cycles / 1000;
                sample.flush_kcycles = refresh.flush_cycles / 1000;
                sample.query_kcycles = refresh.query_cycles / 1000;
                sample.refresh_kcycles = (cycles - refresh_cycles) / 1000;
                refresh_cycles = cycles;
                profile.record(sample);
            }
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
