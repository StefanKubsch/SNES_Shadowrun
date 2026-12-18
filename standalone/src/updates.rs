//! Fetches the published version metadata on demand without blocking the display.

use std::ffi::c_void;
use std::io;
use std::ptr::{null, null_mut};
use std::sync::Mutex;

use windows_sys::Win32::Networking::WinHttp::*;
use windows_sys::w;

use crate::{display, js};

const TIMEOUT_MS: i32 = 5000;
const MAX_MANIFEST_BYTES: u32 = 2048;
const OK: u32 = 200;
const NOT_FOUND: u32 = 404;
const MANIFEST_PATH: &str = "/StefanKubsch/SNES_Shadowrun/main/src/browser/standalone-release.mjs";

struct Handle(*mut c_void);

impl Handle {
    fn new(raw: *mut c_void) -> io::Result<Self> {
        if raw.is_null() {
            return Err(io::Error::last_os_error());
        }
        Ok(Self(raw))
    }
}

impl Drop for Handle {
    fn drop(&mut self) {
        // SAFETY: the live WinHTTP handle belongs to this value.
        unsafe { WinHttpCloseHandle(self.0) };
    }
}

fn checked(success: i32) -> io::Result<()> {
    if success == 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(())
}

fn fetch_github_file(path: &str) -> io::Result<Option<String>> {
    let path: Vec<u16> = path.encode_utf16().chain([0]).collect();
    // SAFETY: the WinHTTP handles are kept in scope in dependency order. The
    // strings are NUL-terminated, and the status and response buffers are writable
    // for the lengths passed to the synchronous calls.
    unsafe {
        let session = Handle::new(WinHttpOpen(
            w!("Shadowrun Enhanced"),
            WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,
            null(),
            null(),
            0,
        ))?;
        checked(WinHttpSetTimeouts(
            session.0, TIMEOUT_MS, TIMEOUT_MS, TIMEOUT_MS, TIMEOUT_MS,
        ))?;
        let connection = Handle::new(WinHttpConnect(
            session.0,
            w!("raw.githubusercontent.com"),
            443,
            0,
        ))?;
        let request = Handle::new(WinHttpOpenRequest(
            connection.0,
            w!("GET"),
            path.as_ptr(),
            null(),
            null(),
            null(),
            WINHTTP_FLAG_SECURE,
        ))?;
        let redirects = WINHTTP_OPTION_REDIRECT_POLICY_NEVER;
        checked(WinHttpSetOption(
            request.0,
            WINHTTP_OPTION_REDIRECT_POLICY,
            (&raw const redirects).cast(),
            size_of::<u32>() as u32,
        ))?;
        checked(WinHttpSendRequest(request.0, null(), 0, null(), 0, 0, 0))?;
        checked(WinHttpReceiveResponse(request.0, null_mut()))?;
        let mut status = 0u32;
        let mut status_size = size_of::<u32>() as u32;
        checked(WinHttpQueryHeaders(
            request.0,
            WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
            null(),
            (&raw mut status).cast(),
            &mut status_size,
            null_mut(),
        ))?;
        match status {
            NOT_FOUND => return Ok(None),
            OK => {}
            _ => return Err(io::Error::other(format!("GitHub returned HTTP {status}"))),
        }

        let mut body = Vec::new();
        let mut buffer = [0u8; 512];
        loop {
            let mut read = 0;
            checked(WinHttpReadData(
                request.0,
                buffer.as_mut_ptr().cast(),
                buffer.len() as u32,
                &mut read,
            ))?;
            if read == 0 {
                return String::from_utf8(body)
                    .map(Some)
                    .map_err(|error| io::Error::new(io::ErrorKind::InvalidData, error));
            }
            if body.len() + read as usize > MAX_MANIFEST_BYTES as usize {
                return Err(io::Error::new(
                    io::ErrorKind::InvalidData,
                    "Version file is too large",
                ));
            }
            body.extend_from_slice(&buffer[..read as usize]);
        }
    }
}

enum Check {
    Idle,
    Pending,
    Ready(io::Result<Option<String>>),
}

static CHECK: Mutex<Check> = Mutex::new(Check::Idle);

fn check(_: &mut v8::PinScope, _: v8::FunctionCallbackArguments, _: v8::ReturnValue) {
    let mut state = CHECK.lock().unwrap();
    if matches!(*state, Check::Pending) {
        return;
    }
    *state = Check::Pending;
    if let Err(error) = std::thread::Builder::new()
        .name("update-check".into())
        .spawn(|| {
            let result = fetch_github_file(MANIFEST_PATH);
            *CHECK.lock().unwrap() = Check::Ready(result);
            display::wake();
        })
    {
        *state = Check::Ready(Err(error));
    }
}

fn poll(scope: &mut v8::PinScope, _: v8::FunctionCallbackArguments, mut rv: v8::ReturnValue) {
    let mut state = CHECK.lock().unwrap();
    if !matches!(*state, Check::Ready(_)) {
        return;
    }
    if let Check::Ready(result) = std::mem::replace(&mut *state, Check::Idle) {
        match result {
            Ok(Some(text)) => rv.set(js::string(scope, &text)),
            Ok(None) => rv.set_bool(false),
            Err(error) => {
                eprintln!("Update check failed: {error}");
                rv.set_null();
            }
        }
    }
}

pub fn install(scope: &mut v8::PinScope, host: v8::Local<v8::Object>) {
    js::set_function(scope, host, "checkForUpdate", check);
    js::set_function(scope, host, "pollUpdate", poll);
}

#[cfg(test)]
mod tests {
    #[test]
    #[ignore = "requires network access to GitHub"]
    fn reads_the_public_update_metadata() {
        let downloads =
            super::fetch_github_file("/StefanKubsch/SNES_Shadowrun/main/src/browser/downloads.mjs")
                .unwrap()
                .expect("the existing GitHub download module");
        assert!(downloads.contains("DOWNLOADS"));
        match super::fetch_github_file(super::MANIFEST_PATH).unwrap() {
            Some(body) => assert!(body.contains("export const STANDALONE_VERSION =")),
            None => println!("GitHub has no published version metadata yet."),
        }
    }
}
