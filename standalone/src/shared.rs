//! The shared input words between the display thread and the game worker
//! (src/browser/shared-input.mjs). The game thread's SharedArrayBuffer backs them; the
//! display thread stores the pad and the pictures shown, the worker reads them with
//! Atomics.load and waits on the pictures shown (Atomics.wait, js/prelude.js).

use std::sync::atomic::{AtomicI32, AtomicPtr, AtomicUsize, Ordering};
use std::sync::{Condvar, Mutex};
use std::time::{Duration, Instant};

// Word indices of src/browser/shared-input.mjs.
pub const PAD: usize = 0;
pub const SHOWN: usize = 1;
pub const KEYS: usize = 2;
pub const MOUSE: usize = 3;
pub const BUTTONS: usize = 4;
pub const WHEEL: usize = 5;

static WORDS: AtomicPtr<AtomicI32> = AtomicPtr::new(std::ptr::null_mut());
static COUNT: AtomicUsize = AtomicUsize::new(0);
static LOCK: Mutex<()> = Mutex::new(());
static CHANGED: Condvar = Condvar::new();

/// Binds the words to the SharedArrayBuffer's memory, which lives as long as the program.
pub fn bind(words: *mut AtomicI32, count: usize) {
    COUNT.store(count, Ordering::SeqCst);
    WORDS.store(words, Ordering::SeqCst);
}

fn word(index: usize) -> Option<&'static AtomicI32> {
    let words = WORDS.load(Ordering::SeqCst);
    if words.is_null() || index >= COUNT.load(Ordering::SeqCst) {
        return None;
    }
    // SAFETY: the buffer is aligned for Int32Array and never freed (game.rs keeps it).
    Some(unsafe { &*words.add(index) })
}

pub fn is_bound() -> bool {
    !WORDS.load(Ordering::SeqCst).is_null()
}

/// Stores a word and wakes a waiting worker when the value changed.
pub fn store(index: usize, value: i32) {
    if let Some(word) = word(index)
        && word.swap(value, Ordering::SeqCst) != value
    {
        let _guard = LOCK.lock().unwrap();
        CHANGED.notify_all();
    }
}

/// Atomics.wait semantics: "not-equal" when the word differs at once, else "ok" after a
/// store or "timed-out".
pub fn wait(index: usize, value: i32, timeout_ms: f64) -> &'static str {
    let Some(word) = word(index) else {
        return "not-equal";
    };
    let mut guard = LOCK.lock().unwrap();
    if word.load(Ordering::SeqCst) != value {
        return "not-equal";
    }
    let deadline = (timeout_ms.is_finite())
        .then(|| Instant::now() + Duration::from_secs_f64(timeout_ms.max(0.0) / 1000.0));
    loop {
        match deadline {
            Some(deadline) => {
                let now = Instant::now();
                if now >= deadline {
                    return "timed-out";
                }
                guard = CHANGED.wait_timeout(guard, deadline - now).unwrap().0;
            }
            None => guard = CHANGED.wait(guard).unwrap(),
        }
        if word.load(Ordering::SeqCst) != value {
            return "ok";
        }
    }
}
