//! The game thread: one V8 isolate runs js/prelude.js, then js/main.mjs, which loads the
//! unchanged game worker (src/browser/game-worker.mjs) from the repository's src/ and
//! assets/. The host functions on globalThis.__host give it files, time, the shared
//! input words and the way out for pictures, sound and saves.

use std::cell::RefCell;
use std::collections::HashMap;
use std::path::{Component, Path, PathBuf};
use std::sync::OnceLock;
use std::sync::atomic::{AtomicI32, AtomicU64, Ordering};
use std::sync::mpsc::Sender;
use std::time::Instant;

use crate::shared;

/// What the game thread hands to the display thread.
pub enum Event {
    /// One picture period: RGBA pixels (None: unchanged) and its 32 kHz stereo pairs.
    Frame {
        pixels: Option<Vec<u8>>,
        audio: Vec<i16>,
        // The glove is open (the pointer control's hand, src/game/pointer.mjs).
        glove: bool,
    },
    Fatal(String),
}

static EVENTS: OnceLock<Sender<Event>> = OnceLock::new();
static START: OnceLock<Instant> = OnceLock::new();
static RANDOM: AtomicU64 = AtomicU64::new(0);

thread_local! {
    // Compiled modules by path, and each module's path by its identity hash.
    static MODULES: RefCell<HashMap<PathBuf, v8::Global<v8::Module>>> = RefCell::new(HashMap::new());
    static PATHS: RefCell<HashMap<i32, PathBuf>> = RefCell::new(HashMap::new());
}

fn send(event: Event) {
    if let Some(events) = EVENTS.get() {
        let _ = events.send(event);
    }
}

fn fatal(message: String) {
    eprintln!("{message}");
    send(Event::Fatal(message));
}

/// Where the saved game (the cartridge SRAM) lives.
pub fn save_path() -> PathBuf {
    let base = if cfg!(windows) {
        std::env::var_os("APPDATA").map(PathBuf::from)
    } else {
        std::env::var_os("XDG_DATA_HOME")
            .map(PathBuf::from)
            .or_else(|| {
                std::env::var_os("HOME").map(|home| PathBuf::from(home).join(".local/share"))
            })
    };
    base.unwrap_or_else(|| PathBuf::from("."))
        .join("Shadowrun")
        .join("shadowrun.srm")
}

// Paths and file URLs ---------------------------------------------------------------

/// Joins and removes "." and ".." without touching the file system.
fn normalize(path: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for component in path.components() {
        match component {
            Component::CurDir => {}
            Component::ParentDir => {
                out.pop();
            }
            other => out.push(other.as_os_str()),
        }
    }
    out
}

fn file_url(path: &Path) -> String {
    let text = path.to_string_lossy().replace('\\', "/");
    if text.starts_with('/') {
        format!("file://{text}")
    } else {
        format!("file:///{text}")
    }
}

fn url_path(url: &str) -> PathBuf {
    let rest = url.strip_prefix("file://").unwrap_or(url);
    // file:///C:/... on Windows: drop the slash before the drive letter.
    let rest = if rest.len() > 2 && rest.as_bytes()[0] == b'/' && rest.as_bytes()[2] == b':' {
        &rest[1..]
    } else {
        rest
    };
    PathBuf::from(rest)
}

// Host functions ----------------------------------------------------------------------

fn string_arg(
    scope: &mut v8::PinScope,
    args: &v8::FunctionCallbackArguments,
    index: i32,
) -> String {
    args.get(index).to_rust_string_lossy(scope)
}

fn bytes_of(value: v8::Local<v8::Value>) -> Option<Vec<u8>> {
    let view = v8::Local::<v8::ArrayBufferView>::try_from(value).ok()?;
    let mut bytes = vec![0; view.byte_length()];
    view.copy_contents(&mut bytes);
    Some(bytes)
}

fn array_buffer<'s>(
    scope: &mut v8::PinScope<'s, '_>,
    bytes: Vec<u8>,
) -> v8::Local<'s, v8::ArrayBuffer> {
    let store = v8::ArrayBuffer::new_backing_store_from_vec(bytes).make_shared();
    v8::ArrayBuffer::with_backing_store(scope, &store)
}

fn host_log(scope: &mut v8::PinScope, args: v8::FunctionCallbackArguments, _: v8::ReturnValue) {
    println!("{}", string_arg(scope, &args, 0));
}

fn host_fatal(scope: &mut v8::PinScope, args: v8::FunctionCallbackArguments, _: v8::ReturnValue) {
    fatal(format!("Game error: {}", string_arg(scope, &args, 0)));
}

fn host_now(_: &mut v8::PinScope, _: v8::FunctionCallbackArguments, mut rv: v8::ReturnValue) {
    rv.set_double(START.get_or_init(Instant::now).elapsed().as_secs_f64() * 1000.0);
}

// xorshift64* seeded from the clock; only the session's counter seed uses it.
fn host_random_byte(
    _: &mut v8::PinScope,
    _: v8::FunctionCallbackArguments,
    mut rv: v8::ReturnValue,
) {
    let mut x = RANDOM.load(Ordering::Relaxed);
    if x == 0 {
        x = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos() as u64)
            .unwrap_or(1)
            | 1;
    }
    x ^= x >> 12;
    x ^= x << 25;
    x ^= x >> 27;
    RANDOM.store(x, Ordering::Relaxed);
    rv.set_uint32((x.wrapping_mul(0x2545F4914F6CDD1D) >> 56) as u32);
}

fn host_read_file(
    scope: &mut v8::PinScope,
    args: v8::FunctionCallbackArguments,
    mut rv: v8::ReturnValue,
) {
    let path = url_path(&string_arg(scope, &args, 0));
    match std::fs::read(&path) {
        Ok(bytes) => {
            let buffer = array_buffer(scope, bytes);
            rv.set(buffer.into());
        }
        Err(_) => rv.set_undefined(),
    }
}

fn host_utf8(
    scope: &mut v8::PinScope,
    args: v8::FunctionCallbackArguments,
    mut rv: v8::ReturnValue,
) {
    let bytes = bytes_of(args.get(0)).unwrap_or_default();
    let text = String::from_utf8_lossy(&bytes);
    match v8::String::new(scope, &text) {
        Some(string) => rv.set(string.into()),
        None => rv.set_undefined(),
    }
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

fn host_frame(_: &mut v8::PinScope, args: v8::FunctionCallbackArguments, _: v8::ReturnValue) {
    let glove = args.get(3).is_true();
    let pixels = bytes_of(args.get(0));
    let audio = bytes_of(args.get(1))
        .unwrap_or_default()
        .as_chunks::<2>()
        .0
        .iter()
        .map(|pair| i16::from_le_bytes([pair[0], pair[1]]))
        .collect();
    send(Event::Frame {
        pixels,
        audio,
        glove,
    });
}

fn host_read_save(
    scope: &mut v8::PinScope,
    _: v8::FunctionCallbackArguments,
    mut rv: v8::ReturnValue,
) {
    match std::fs::read(save_path()) {
        Ok(bytes) => {
            let buffer = array_buffer(scope, bytes);
            rv.set(buffer.into());
        }
        Err(_) => rv.set_undefined(),
    }
}

fn host_write_save(_: &mut v8::PinScope, args: v8::FunctionCallbackArguments, _: v8::ReturnValue) {
    let Some(bytes) = bytes_of(args.get(0)) else {
        return;
    };
    let path = save_path();
    if let Some(dir) = path.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    // Write beside, then replace, so a crash never leaves half a save.
    let temporary = path.with_extension("srm.new");
    match std::fs::write(&temporary, &bytes).and_then(|_| std::fs::rename(&temporary, &path)) {
        Ok(()) => println!("Saved {} bytes to {}", bytes.len(), path.display()),
        Err(error) => eprintln!("Could not save to {}: {error}", path.display()),
    }
}

fn install_host(scope: &mut v8::PinScope) {
    let host = v8::Object::new(scope);
    let functions: [(&str, v8::Local<v8::Function>); 11] = [
        ("log", v8::Function::new(scope, host_log).unwrap()),
        ("fatal", v8::Function::new(scope, host_fatal).unwrap()),
        ("now", v8::Function::new(scope, host_now).unwrap()),
        (
            "randomByte",
            v8::Function::new(scope, host_random_byte).unwrap(),
        ),
        (
            "readFile",
            v8::Function::new(scope, host_read_file).unwrap(),
        ),
        ("utf8", v8::Function::new(scope, host_utf8).unwrap()),
        (
            "bindShared",
            v8::Function::new(scope, host_bind_shared).unwrap(),
        ),
        (
            "waitShared",
            v8::Function::new(scope, host_wait_shared).unwrap(),
        ),
        ("frame", v8::Function::new(scope, host_frame).unwrap()),
        (
            "readSave",
            v8::Function::new(scope, host_read_save).unwrap(),
        ),
        (
            "writeSave",
            v8::Function::new(scope, host_write_save).unwrap(),
        ),
    ];
    for (name, function) in functions {
        let key = v8::String::new(scope, name).unwrap();
        host.set(scope, key.into(), function.into());
    }
    let global = scope.get_current_context().global(scope);
    let key = v8::String::new(scope, "__host").unwrap();
    global.set(scope, key.into(), host.into());
}

// Modules ---------------------------------------------------------------------------

fn compile_module<'s>(
    scope: &mut v8::PinScope<'s, '_>,
    path: &Path,
) -> Result<v8::Local<'s, v8::Module>, String> {
    if let Some(module) = MODULES.with(|m| m.borrow().get(path).cloned()) {
        return Ok(v8::Local::new(scope, &module));
    }
    let code = std::fs::read_to_string(path).map_err(|e| format!("{}: {e}", path.display()))?;
    let name = v8::String::new(scope, &file_url(path)).unwrap();
    let origin = v8::ScriptOrigin::new(
        scope,
        name.into(),
        0,
        0,
        false,
        0,
        None,
        false,
        false,
        true,
        None,
    );
    let text = v8::String::new(scope, &code).ok_or("source too long")?;
    let mut source = v8::script_compiler::Source::new(text, Some(&origin));
    let module = v8::script_compiler::compile_module(scope, &mut source)
        .ok_or_else(|| format!("Cannot compile {}", path.display()))?;
    PATHS.with(|p| {
        p.borrow_mut()
            .insert(module.get_identity_hash().get(), path.to_path_buf())
    });
    let global = v8::Global::new(scope, module);
    MODULES.with(|m| m.borrow_mut().insert(path.to_path_buf(), global));
    let requests = module.get_module_requests();
    let dir = path.parent().unwrap_or(Path::new("."));
    for index in 0..requests.length() {
        let data = requests.get(scope, index).unwrap();
        let request = v8::Local::<v8::ModuleRequest>::try_from(data).map_err(|e| e.to_string())?;
        let specifier = request.get_specifier().to_rust_string_lossy(scope);
        compile_module(scope, &normalize(&dir.join(&specifier)))?;
    }
    Ok(module)
}

fn resolve_module<'s>(
    context: v8::Local<'s, v8::Context>,
    specifier: v8::Local<'s, v8::String>,
    _attributes: v8::Local<'s, v8::FixedArray>,
    referrer: v8::Local<'s, v8::Module>,
) -> Option<v8::Local<'s, v8::Module>> {
    v8::callback_scope!(unsafe scope, context);
    let specifier = specifier.to_rust_string_lossy(scope);
    let referrer = PATHS.with(|p| p.borrow().get(&referrer.get_identity_hash().get()).cloned())?;
    let path = normalize(&referrer.parent()?.join(specifier));
    let module = MODULES.with(|m| m.borrow().get(&path).cloned())?;
    Some(v8::Local::new(scope, &module))
}

extern "C" fn import_meta(
    context: v8::Local<v8::Context>,
    module: v8::Local<v8::Module>,
    meta: v8::Local<v8::Object>,
) {
    v8::callback_scope!(unsafe scope, context);
    if let Some(path) = PATHS.with(|p| p.borrow().get(&module.get_identity_hash().get()).cloned()) {
        let key = v8::String::new(scope, "url").unwrap();
        let value = v8::String::new(scope, &file_url(&path)).unwrap();
        meta.create_data_property(scope, key.into(), value.into());
    }
}

// Running -------------------------------------------------------------------------------

fn exception_text(tc: &mut v8::PinnedRef<'_, v8::TryCatch<v8::HandleScope>>) -> String {
    let stack = tc
        .stack_trace()
        .or_else(|| tc.exception())
        .map(|value| value.to_rust_string_lossy(tc))
        .unwrap_or_else(|| "unknown error".into());
    let location = tc
        .message()
        .map(|message| {
            let name = message
                .get_script_resource_name(tc)
                .map(|name| name.to_rust_string_lossy(tc))
                .unwrap_or_default();
            format!("{name}:{}", message.get_line_number(tc).unwrap_or(0))
        })
        .unwrap_or_default();
    format!("{stack}\n  at {location}")
}

fn call_global(scope: &mut v8::PinScope, name: &str) -> Result<f64, String> {
    v8::tc_scope!(let tc, scope);
    let global = tc.get_current_context().global(tc);
    let key = v8::String::new(tc, name).unwrap();
    let function = global
        .get(tc, key.into())
        .and_then(|value| v8::Local::<v8::Function>::try_from(value).ok())
        .ok_or_else(|| format!("{name} is missing"))?;
    let receiver = v8::undefined(tc).into();
    match function.call(tc, receiver, &[]) {
        Some(value) => Ok(value.number_value(tc).unwrap_or(-1.0)),
        None => Err(exception_text(tc)),
    }
}

fn run_script(scope: &mut v8::PinScope, path: &Path) -> Result<(), String> {
    v8::tc_scope!(let tc, scope);
    let code = std::fs::read_to_string(path).map_err(|e| format!("{}: {e}", path.display()))?;
    let name = v8::String::new(tc, &file_url(path)).unwrap();
    let origin = v8::ScriptOrigin::new(
        tc,
        name.into(),
        0,
        0,
        false,
        0,
        None,
        false,
        false,
        false,
        None,
    );
    let text = v8::String::new(tc, &code).unwrap();
    let script = v8::Script::compile(tc, text, Some(&origin)).ok_or_else(|| exception_text(tc))?;
    script.run(tc).ok_or_else(|| exception_text(tc))?;
    Ok(())
}

fn run_main(scope: &mut v8::PinScope, path: &Path) -> Result<(), String> {
    v8::tc_scope!(let tc, scope);
    let module = match compile_module(tc, path) {
        Ok(module) => module,
        Err(error) if tc.has_caught() => return Err(format!("{error}\n{}", exception_text(tc))),
        Err(error) => return Err(error),
    };
    if module.instantiate_module(tc, resolve_module).is_none() {
        return Err(exception_text(tc));
    }
    let result = module.evaluate(tc).ok_or_else(|| exception_text(tc))?;
    tc.perform_microtask_checkpoint();
    if let Ok(promise) = v8::Local::<v8::Promise>::try_from(result)
        && promise.state() == v8::PromiseState::Rejected
    {
        let reason = promise.result(tc).to_rust_string_lossy(tc);
        return Err(format!("Module evaluation failed: {reason}"));
    }
    Ok(())
}

/// Runs the game until it fails; `root` is the repository (src/, assets/, standalone/js/).
pub fn run(root: PathBuf, events: Sender<Event>) {
    let _ = EVENTS.set(events);
    START.get_or_init(Instant::now);
    let isolate = &mut v8::Isolate::new(v8::CreateParams::default());
    isolate.set_host_initialize_import_meta_object_callback(import_meta);
    v8::scope!(let scope, isolate);
    let context = v8::Context::new(scope, Default::default());
    let scope = &mut v8::ContextScope::new(scope, context);
    install_host(scope);

    let js = root.join("standalone").join("js");
    if let Err(error) = run_script(scope, &js.join("prelude.js")) {
        return fatal(format!("Prelude failed: {error}"));
    }
    if let Err(error) = run_main(scope, &js.join("main.mjs")) {
        return fatal(format!("Start failed: {error}"));
    }
    // The event loop: due timers, then their promise jobs; wait for the next timer.
    loop {
        if let Err(error) = call_global(scope, "__runTimers") {
            return fatal(format!("Game error: {error}"));
        }
        scope.perform_microtask_checkpoint();
        match call_global(scope, "__nextTimer") {
            Ok(next) if next < 0.0 => std::thread::sleep(std::time::Duration::from_millis(5)),
            Ok(next) if next >= 1.0 => {
                std::thread::sleep(std::time::Duration::from_secs_f64(next / 1000.0))
            }
            Ok(_) => {}
            Err(error) => return fatal(format!("Game error: {error}")),
        }
    }
}
