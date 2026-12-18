//! The JavaScript runtime shared by the game and audio threads: one V8 isolate per
//! thread, ES modules loaded from the repository, the common host functions on
//! globalThis.__host and the helpers to run scripts and call global functions.

use std::cell::RefCell;
use std::collections::HashMap;
use std::path::{Component, Path, PathBuf};
use std::sync::OnceLock;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Instant;

static START: OnceLock<Instant> = OnceLock::new();
static RANDOM: AtomicU64 = AtomicU64::new(0);

thread_local! {
    // Compiled modules by path, and each module's path by its identity hash.
    static MODULES: RefCell<HashMap<PathBuf, v8::Global<v8::Module>>> = RefCell::new(HashMap::new());
    static PATHS: RefCell<HashMap<i32, PathBuf>> = RefCell::new(HashMap::new());
}

// Paths and file URLs ---------------------------------------------------------------

/// Joins and removes "." and ".." without touching the file system.
pub fn normalize(path: &Path) -> PathBuf {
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

pub fn file_url(path: &Path) -> String {
    let text = path.to_string_lossy().replace('\\', "/");
    if text.starts_with('/') {
        format!("file://{text}")
    } else {
        format!("file:///{text}")
    }
}

pub fn url_path(url: &str) -> PathBuf {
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

pub fn string_arg(
    scope: &mut v8::PinScope,
    args: &v8::FunctionCallbackArguments,
    index: i32,
) -> String {
    args.get(index).to_rust_string_lossy(scope)
}

pub fn bytes_of(value: v8::Local<v8::Value>) -> Option<Vec<u8>> {
    let view = v8::Local::<v8::ArrayBufferView>::try_from(value).ok()?;
    let mut bytes = vec![0; view.byte_length()];
    view.copy_contents(&mut bytes);
    Some(bytes)
}

pub fn array_buffer<'s>(
    scope: &mut v8::PinScope<'s, '_>,
    bytes: Vec<u8>,
) -> v8::Local<'s, v8::ArrayBuffer> {
    let store = v8::ArrayBuffer::new_backing_store_from_vec(bytes).make_shared();
    v8::ArrayBuffer::with_backing_store(scope, &store)
}

fn host_log(scope: &mut v8::PinScope, args: v8::FunctionCallbackArguments, _: v8::ReturnValue) {
    println!("{}", string_arg(scope, &args, 0));
}

/// Milliseconds since the runtime started, as performance.now() gives them.
pub fn elapsed_ms() -> f64 {
    START.get_or_init(Instant::now).elapsed().as_secs_f64() * 1000.0
}

fn host_now(_: &mut v8::PinScope, _: v8::FunctionCallbackArguments, mut rv: v8::ReturnValue) {
    rv.set_double(elapsed_ms());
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
    match crate::pack::read(&path) {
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

// The data folder's name before the product name (until 2026-12-18).
const FORMER_DATA_DIR: &str = "Shadowrun";

/// The folder of the save and the settings: %APPDATA%/Shadowrun Enhanced on Windows,
/// $XDG_DATA_HOME/Shadowrun Enhanced (default ~/.local/share) elsewhere. The first call
/// moves a former Shadowrun folder there; if that fails, the former folder stays in use.
pub fn data_dir() -> PathBuf {
    static DIR: std::sync::OnceLock<PathBuf> = std::sync::OnceLock::new();
    DIR.get_or_init(|| {
        let base = if cfg!(windows) {
            std::env::var_os("APPDATA").map(PathBuf::from)
        } else {
            std::env::var_os("XDG_DATA_HOME")
                .map(PathBuf::from)
                .or_else(|| {
                    std::env::var_os("HOME").map(|home| PathBuf::from(home).join(".local/share"))
                })
        }
        .unwrap_or_else(|| PathBuf::from("."));
        let name = crate::PRODUCT_NAME.to_str().expect("product name is UTF-8");
        adopt_former_dir(&base.join(FORMER_DATA_DIR), &base.join(name))
    })
    .clone()
}

/// The data folder at `current`, moved there from `former` when only that one exists.
fn adopt_former_dir(former: &Path, current: &Path) -> PathBuf {
    if !current.exists() && former.is_dir() && std::fs::rename(former, current).is_err() {
        return former.to_path_buf();
    }
    current.to_path_buf()
}

/// Writes beside, then replaces, so a crash never leaves half a file.
pub fn write_file(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let mut temporary = path.as_os_str().to_owned();
    temporary.push(".new");
    std::fs::write(&temporary, bytes)?;
    std::fs::rename(&temporary, path)
}

fn settings_path() -> PathBuf {
    data_dir().join("settings.json")
}

fn host_read_settings(
    scope: &mut v8::PinScope,
    _: v8::FunctionCallbackArguments,
    mut rv: v8::ReturnValue,
) {
    match std::fs::read_to_string(settings_path()) {
        Ok(text) => {
            let value = v8::String::new(scope, &text).unwrap();
            rv.set(value.into());
        }
        Err(_) => rv.set_undefined(),
    }
}

fn host_write_settings(
    scope: &mut v8::PinScope,
    args: v8::FunctionCallbackArguments,
    _: v8::ReturnValue,
) {
    let text = string_arg(scope, &args, 0);
    if let Err(error) = write_file(&settings_path(), text.as_bytes()) {
        eprintln!("Could not save the settings: {error}");
    }
}

/// Creates globalThis.__host with the common functions; callers add their own.
pub fn install_host<'s>(scope: &mut v8::PinScope<'s, '_>) -> v8::Local<'s, v8::Object> {
    START.get_or_init(Instant::now);
    let host = v8::Object::new(scope);
    set_function(scope, host, "log", host_log);
    set_function(scope, host, "now", host_now);
    set_function(scope, host, "randomByte", host_random_byte);
    set_function(scope, host, "readFile", host_read_file);
    set_function(scope, host, "utf8", host_utf8);
    set_function(scope, host, "readSettings", host_read_settings);
    set_function(scope, host, "writeSettings", host_write_settings);
    let global = scope.get_current_context().global(scope);
    let key = v8::String::new(scope, "__host").unwrap();
    global.set(scope, key.into(), host.into());
    host
}

pub fn set_function(
    scope: &mut v8::PinScope,
    object: v8::Local<v8::Object>,
    name: &str,
    callback: impl v8::MapFnTo<v8::FunctionCallback>,
) {
    let key = v8::String::new(scope, name).unwrap();
    let function = v8::Function::new(scope, callback).unwrap();
    object.set(scope, key.into(), function.into());
}

/// A new isolate that resolves import.meta.url for the modules this thread loads.
pub fn new_isolate() -> v8::OwnedIsolate {
    let mut isolate = v8::Isolate::new(v8::CreateParams::default());
    isolate.set_host_initialize_import_meta_object_callback(import_meta);
    isolate
}

// Calls from the host -------------------------------------------------------------

pub fn int16_array<'s>(
    scope: &mut v8::PinScope<'s, '_>,
    samples: &[i16],
) -> v8::Local<'s, v8::Value> {
    let bytes = samples.iter().flat_map(|s| s.to_le_bytes()).collect();
    let buffer = array_buffer(scope, bytes);
    v8::Int16Array::new(scope, buffer, 0, samples.len())
        .unwrap()
        .into()
}

pub fn string<'s>(scope: &mut v8::PinScope<'s, '_>, text: &str) -> v8::Local<'s, v8::Value> {
    v8::String::new(scope, text).unwrap().into()
}

/// Calls object[name](...args) and returns its number result (NaN if none).
pub fn call_method(
    scope: &mut v8::PinScope,
    object: &v8::Global<v8::Object>,
    name: &str,
    args: &dyn for<'s, 'i> Fn(&mut v8::PinScope<'s, 'i>) -> Vec<v8::Local<'s, v8::Value>>,
) -> Result<f64, String> {
    v8::scope!(let scope, scope);
    v8::tc_scope!(let tc, scope);
    let object = v8::Local::new(tc, object);
    let key = v8::String::new(tc, name).unwrap();
    let function = object
        .get(tc, key.into())
        .and_then(|value| v8::Local::<v8::Function>::try_from(value).ok())
        .ok_or_else(|| format!("{name} is missing"))?;
    let values = args(tc);
    match function.call(tc, object.into(), &values) {
        Some(value) => Ok(value.number_value(tc).unwrap_or(f64::NAN)),
        None => Err(exception_text(tc)),
    }
}

pub fn uint8_array<'s>(scope: &mut v8::PinScope<'s, '_>, bytes: &[u8]) -> v8::Local<'s, v8::Value> {
    let length = bytes.len();
    let buffer = array_buffer(scope, bytes.to_vec());
    v8::Uint8Array::new(scope, buffer, 0, length)
        .unwrap()
        .into()
}

pub fn number<'s>(scope: &mut v8::PinScope<'s, '_>, value: f64) -> v8::Local<'s, v8::Value> {
    v8::Number::new(scope, value).into()
}

/// The bytes of a typed-array property of an object, if it has one.
pub fn property_bytes(
    scope: &mut v8::PinScope,
    object: &v8::Global<v8::Object>,
    name: &str,
) -> Option<Vec<u8>> {
    v8::scope!(let scope, scope);
    let object = v8::Local::new(scope, object);
    let key = v8::String::new(scope, name).unwrap();
    let value = object.get(scope, key.into())?;
    bytes_of(value)
}

/// A global object by name, kept beyond the current scope.
pub fn global_object(
    scope: &mut v8::PinScope,
    name: &str,
) -> Result<v8::Global<v8::Object>, String> {
    v8::scope!(let scope, scope);
    let global = scope.get_current_context().global(scope);
    let key = v8::String::new(scope, name).unwrap();
    let object = global
        .get(scope, key.into())
        .and_then(|value| v8::Local::<v8::Object>::try_from(value).ok())
        .ok_or_else(|| format!("{name} is missing"))?;
    Ok(v8::Global::new(scope, object))
}

// Modules ---------------------------------------------------------------------------

fn compile_module<'s>(
    scope: &mut v8::PinScope<'s, '_>,
    path: &Path,
) -> Result<v8::Local<'s, v8::Module>, String> {
    if let Some(module) = MODULES.with(|m| m.borrow().get(path).cloned()) {
        return Ok(v8::Local::new(scope, &module));
    }
    let code = crate::pack::read_to_string(path).map_err(|e| format!("{}: {e}", path.display()))?;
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

pub fn exception_text(tc: &mut v8::PinnedRef<'_, v8::TryCatch<v8::HandleScope>>) -> String {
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

pub fn call_global(scope: &mut v8::PinScope, name: &str) -> Result<f64, String> {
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

pub fn run_script(scope: &mut v8::PinScope, path: &Path) -> Result<(), String> {
    v8::tc_scope!(let tc, scope);
    let code = crate::pack::read_to_string(path).map_err(|e| format!("{}: {e}", path.display()))?;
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

pub fn run_main(scope: &mut v8::PinScope, path: &Path) -> Result<(), String> {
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

#[cfg(test)]
mod tests {
    use super::adopt_former_dir;

    #[test]
    fn former_data_folder_moves_once_and_never_over_a_current_one() {
        let base = std::env::temp_dir().join(format!("shadowrun-data-dir-{}", std::process::id()));
        let former = base.join("Shadowrun");
        let current = base.join("Shadowrun Enhanced");
        std::fs::create_dir_all(&former).unwrap();
        std::fs::write(former.join("settings.json"), b"{}").unwrap();

        assert_eq!(adopt_former_dir(&former, &current), current);
        assert!(current.join("settings.json").is_file());
        assert!(!former.exists());

        // With both present, the current folder stays and the former is left alone.
        std::fs::create_dir_all(&former).unwrap();
        assert_eq!(adopt_former_dir(&former, &current), current);
        assert!(former.is_dir());

        std::fs::remove_dir_all(&base).unwrap();
    }
}
