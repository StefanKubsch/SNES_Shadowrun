//! Keyboard, mouse and gamepad as the page reads them (src/browser/start.mjs and
//! src/browser/controls.mjs), published into the shared input words: pad word, keyboard
//! directions with A/X, pointer, buttons and wheel steps. Keyboard and mouse follow the
//! bindings js/display.mjs sets (set_bindings), in the page's input names: code:<key
//! position as KeyboardEvent.code>, key:<letter or digit label>, mouse:<button>.

use std::collections::{HashMap, HashSet};
use std::sync::Mutex;

use sdl3_sys::everything::*;

use crate::shared;

// Pad bits (src/constants/buttons.mjs).
const B: i32 = 0x8000;
const Y: i32 = 0x4000;
const SELECT: i32 = 0x2000;
const START: i32 = 0x1000;
const UP: i32 = 0x0800;
const DOWN: i32 = 0x0400;
const LEFT: i32 = 0x0200;
const RIGHT: i32 = 0x0100;
const A: i32 = 0x0080;
const X: i32 = 0x0040;
const L: i32 = 0x0020;
const R: i32 = 0x0010;
const DIRECTIONS: i32 = UP | DOWN | LEFT | RIGHT;
const PAD_BUTTONS: i32 = 0xfff0;

// The page's words (src/browser/shared-input.mjs).
const MOUSE_COUNTER_SHIFT: i32 = 16;
const MOUSE_COUNTER_MASK: i32 = 0x7fff;
const MOUSE_Y_SHIFT: i32 = 8;
const WORD_MASK: i32 = 0xffff;
const MOUSE_LEFT: i32 = 1 << 16;
const MOUSE_RIGHT: i32 = 1 << 17;
const BACK_HELD: i32 = 1 << 18;

// Mouse buttons as the browser numbers them (mouse:0 left, 1 middle, 2 right, 3/4 side).
const MOUSE_PRIMARY: u8 = 0;
const MOUSE_SECONDARY: u8 = 2;

// Gamepad: a trigger counts above half travel, the left stick as D-pad beyond half way.
const AXIS_FULL: f32 = 32767.0;
const PRESS: f32 = 0.5;

/// The bindings: pad bits, or BACK_HELD for Back, by input name.
static BINDINGS: Mutex<Option<HashMap<String, i32>>> = Mutex::new(None);

/// Replaces the bindings: "input=bits" pairs separated by newlines (display.mjs).
pub fn set_bindings(text: &str) {
    let map = text
        .lines()
        .filter_map(|line| {
            let (input, bits) = line.rsplit_once('=')?;
            Some((input.to_owned(), bits.parse().ok()?))
        })
        .collect();
    *BINDINGS.lock().unwrap() = Some(map);
}

fn bits_of(inputs: &[String]) -> i32 {
    let bindings = BINDINGS.lock().unwrap();
    let Some(map) = bindings.as_ref() else {
        return 0;
    };
    inputs
        .iter()
        .fold(0, |word, input| word | map.get(input).copied().unwrap_or(0))
}

/// The KeyboardEvent.code of a key position (SDL scancodes are USB HID usages).
pub fn key_code(scancode: SDL_Scancode) -> Option<String> {
    const DIGITS: &str = "1234567890";
    const NAMED: [(i32, &str); 58] = [
        (40, "Enter"),
        (41, "Escape"),
        (42, "Backspace"),
        (43, "Tab"),
        (44, "Space"),
        (45, "Minus"),
        (46, "Equal"),
        (47, "BracketLeft"),
        (48, "BracketRight"),
        (49, "Backslash"),
        (50, "Backslash"),
        (51, "Semicolon"),
        (52, "Quote"),
        (53, "Backquote"),
        (54, "Comma"),
        (55, "Period"),
        (56, "Slash"),
        (57, "CapsLock"),
        (70, "PrintScreen"),
        (71, "ScrollLock"),
        (72, "Pause"),
        (73, "Insert"),
        (74, "Home"),
        (75, "PageUp"),
        (76, "Delete"),
        (77, "End"),
        (78, "PageDown"),
        (79, "ArrowRight"),
        (80, "ArrowLeft"),
        (81, "ArrowDown"),
        (82, "ArrowUp"),
        (83, "NumLock"),
        (84, "NumpadDivide"),
        (85, "NumpadMultiply"),
        (86, "NumpadSubtract"),
        (87, "NumpadAdd"),
        (88, "NumpadEnter"),
        (89, "Numpad1"),
        (90, "Numpad2"),
        (91, "Numpad3"),
        (92, "Numpad4"),
        (93, "Numpad5"),
        (94, "Numpad6"),
        (95, "Numpad7"),
        (96, "Numpad8"),
        (97, "Numpad9"),
        (98, "Numpad0"),
        (99, "NumpadDecimal"),
        (100, "IntlBackslash"),
        (101, "ContextMenu"),
        (224, "ControlLeft"),
        (225, "ShiftLeft"),
        (226, "AltLeft"),
        (227, "MetaLeft"),
        (228, "ControlRight"),
        (229, "ShiftRight"),
        (230, "AltRight"),
        (231, "MetaRight"),
    ];
    let usage = scancode.0;
    match usage {
        4..=29 => Some(format!("Key{}", (b'A' + (usage - 4) as u8) as char)),
        30..=39 => Some(format!("Digit{}", &DIGITS[(usage - 30) as usize..][..1])),
        58..=69 => Some(format!("F{}", usage - 57)),
        _ => NAMED
            .iter()
            .find(|(code, _)| *code == usage)
            .map(|(_, name)| (*name).to_owned()),
    }
}

/// The page's inputs of a key press (controls.mjs keyInputs): its position, and its
/// label for letters and digits.
pub fn key_inputs(scancode: SDL_Scancode, key: SDL_Keycode) -> Vec<String> {
    let mut inputs: Vec<String> = key_code(scancode)
        .map(|code| format!("code:{code}"))
        .into_iter()
        .collect();
    if let Some(label) = char::from_u32(key.0).map(|c| c.to_ascii_lowercase())
        && (label.is_ascii_lowercase() || label.is_ascii_digit())
    {
        inputs.push(format!("key:{label}"));
    }
    inputs
}

fn mouse_button_bits(button: u8) -> i32 {
    bits_of(&[format!("mouse:{button}")])
}

/// controls.mjs cleanPad: opposite directions cancel.
fn clean_pad(mut word: i32) -> i32 {
    if word & (UP | DOWN) == UP | DOWN {
        word &= !(UP | DOWN);
    }
    if word & (LEFT | RIGHT) == LEFT | RIGHT {
        word &= !(LEFT | RIGHT);
    }
    word & PAD_BUTTONS
}

/// controls.mjs gamepadBits for one gamepad (SDL's positional names match the W3C
/// standard mapping: south B, east A, west Y, north X).
unsafe fn gamepad_bits(pad: *mut SDL_Gamepad) -> i32 {
    const BUTTONS: [(SDL_GamepadButton, i32); 12] = [
        (SDL_GAMEPAD_BUTTON_SOUTH, B),
        (SDL_GAMEPAD_BUTTON_EAST, A),
        (SDL_GAMEPAD_BUTTON_WEST, Y),
        (SDL_GAMEPAD_BUTTON_NORTH, X),
        (SDL_GAMEPAD_BUTTON_LEFT_SHOULDER, L),
        (SDL_GAMEPAD_BUTTON_RIGHT_SHOULDER, R),
        (SDL_GAMEPAD_BUTTON_BACK, SELECT),
        (SDL_GAMEPAD_BUTTON_START, START),
        (SDL_GAMEPAD_BUTTON_DPAD_UP, UP),
        (SDL_GAMEPAD_BUTTON_DPAD_DOWN, DOWN),
        (SDL_GAMEPAD_BUTTON_DPAD_LEFT, LEFT),
        (SDL_GAMEPAD_BUTTON_DPAD_RIGHT, RIGHT),
    ];
    let mut word = 0;
    unsafe {
        for (button, bit) in BUTTONS {
            if SDL_GetGamepadButton(pad, button) {
                word |= bit;
            }
        }
        let axis = |axis| SDL_GetGamepadAxis(pad, axis) as f32 / AXIS_FULL;
        if axis(SDL_GAMEPAD_AXIS_LEFT_TRIGGER) > PRESS {
            word |= L;
        }
        if axis(SDL_GAMEPAD_AXIS_RIGHT_TRIGGER) > PRESS {
            word |= R;
        }
        let (x, y) = (axis(SDL_GAMEPAD_AXIS_LEFTX), axis(SDL_GAMEPAD_AXIS_LEFTY));
        if x <= -PRESS {
            word |= LEFT;
        }
        if x >= PRESS {
            word |= RIGHT;
        }
        if y <= -PRESS {
            word |= UP;
        }
        if y >= PRESS {
            word |= DOWN;
        }
    }
    word
}

#[derive(Default)]
pub struct Input {
    // Held keys with the bits they had when pressed (release also counts after a
    // layout change or a new binding); BACK_HELD marks Back.
    held: HashMap<u32, i32>,
    // Held mouse buttons by browser number.
    mouse: HashSet<u8>,
    pointer: i32,
    wheel: i32,
    wheel_rest: f32,
    gamepads: Vec<*mut SDL_Gamepad>,
    gamepad: i32,
}

impl Input {
    /// Handles one event; `pointer` is the SNES pixel under the mouse for mouse events
    /// (None off the picture). Returns true when the event was an input.
    pub unsafe fn handle(&mut self, event: &SDL_Event, pointer: Option<(i32, i32)>) -> bool {
        unsafe {
            let kind = SDL_EventType(event.r#type);
            match kind {
                SDL_EVENT_KEY_DOWN if !event.key.repeat => {
                    let key = event.key;
                    let code = key.scancode.0 as u32;
                    // Esc, P, F9 and F11 belong to the host (main.rs) and cannot be bound.
                    let bits = bits_of(&key_inputs(key.scancode, key.key));
                    if bits != 0 {
                        self.held.insert(code, bits);
                    }
                }
                SDL_EVENT_KEY_UP => {
                    let code = event.key.scancode.0 as u32;
                    self.held.remove(&code);
                }
                // Buttons count on the picture; they are released anywhere.
                SDL_EVENT_MOUSE_BUTTON_DOWN => {
                    let button = event.button;
                    if pointer.is_some()
                        && let Some(number) = browser_button(button.button)
                    {
                        self.mouse.insert(number);
                    }
                }
                SDL_EVENT_MOUSE_BUTTON_UP => {
                    if let Some(number) = browser_button(event.button.button) {
                        self.mouse.remove(&number);
                    }
                }
                // Movement on the picture in SNES pixels; the counter reports every movement.
                SDL_EVENT_MOUSE_MOTION => {
                    if let Some((x, y)) = pointer {
                        let counter =
                            ((self.pointer >> MOUSE_COUNTER_SHIFT) + 1) & MOUSE_COUNTER_MASK;
                        let packed = (counter << MOUSE_COUNTER_SHIFT) | (y << MOUSE_Y_SHIFT) | x;
                        if packed & WORD_MASK != self.pointer & WORD_MASK {
                            self.pointer = packed;
                        }
                    }
                }
                // Whole wheel steps; positive is toward the user, as the browser's deltaY.
                SDL_EVENT_MOUSE_WHEEL => {
                    let wheel = event.wheel;
                    if pointer.is_some() {
                        let flipped = wheel.direction == SDL_MOUSEWHEEL_FLIPPED;
                        self.wheel_rest += if flipped { wheel.y } else { -wheel.y };
                        let steps = self.wheel_rest.trunc();
                        self.wheel_rest -= steps;
                        self.wheel = self.wheel.wrapping_add(steps as i32);
                    }
                }
                SDL_EVENT_GAMEPAD_ADDED => {
                    let pad = SDL_OpenGamepad(event.gdevice.which);
                    if !pad.is_null() {
                        self.gamepads.push(pad);
                    }
                }
                SDL_EVENT_GAMEPAD_REMOVED => {
                    let which = event.gdevice.which;
                    self.gamepads.retain(|&pad| {
                        let gone = SDL_GetGamepadID(pad) == which;
                        if gone {
                            SDL_CloseGamepad(pad);
                        }
                        !gone
                    });
                }
                SDL_EVENT_WINDOW_FOCUS_LOST => self.release_all(),
                _ => return false,
            }
            true
        }
    }

    /// Releases every held key and button (the page does this on blur).
    pub fn release_all(&mut self) {
        self.held.clear();
        self.mouse.clear();
    }

    pub unsafe fn poll_gamepads(&mut self) {
        let mut word = 0;
        for &pad in &self.gamepads {
            word |= unsafe { gamepad_bits(pad) };
        }
        self.gamepad = word;
    }

    /// No input while the menu is open (start.mjs publishes zero under an overlay).
    pub fn publish_idle(&self) {
        shared::store(shared::PAD, 0);
        shared::store(shared::KEYS, 0);
        shared::store(shared::BUTTONS, 0);
    }

    /// Publishes the words for the worker's next pad read (start.mjs publishPad).
    pub fn publish(&self) {
        let keys = self.held.values().fold(0, |word, bits| word | bits);
        let mouse_bits = self
            .mouse
            .iter()
            .fold(0, |word, &button| word | mouse_button_bits(button));
        let back = (keys | mouse_bits) & BACK_HELD != 0;
        let (keys, mouse_bits) = (keys & PAD_BUTTONS, mouse_bits & PAD_BUTTONS);
        let buttons = mouse_bits
            | if self.mouse.contains(&MOUSE_PRIMARY) {
                MOUSE_LEFT
            } else {
                0
            }
            | if self.mouse.contains(&MOUSE_SECONDARY) {
                MOUSE_RIGHT
            } else {
                0
            }
            | if back { BACK_HELD } else { 0 };
        shared::store(shared::PAD, clean_pad(self.gamepad | mouse_bits | keys));
        shared::store(shared::KEYS, clean_pad(keys) & (DIRECTIONS | A | X));
        shared::store(shared::MOUSE, self.pointer);
        shared::store(shared::BUTTONS, buttons);
        shared::store(shared::WHEEL, self.wheel);
    }
}

/// SDL's button numbers (1 left, 2 middle, 3 right, 4/5 side) as the browser's.
fn browser_button(button: u8) -> Option<u8> {
    (1..=5).contains(&button).then(|| button - 1)
}
