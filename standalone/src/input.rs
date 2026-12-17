//! Keyboard, mouse and gamepad as the page reads them (src/browser/start.mjs and
//! src/browser/controls.mjs with the default bindings), published into the shared input
//! words: pad word, keyboard directions with A/X, pointer, buttons and wheel steps.

use std::collections::{HashMap, HashSet};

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
const MOUSE_MIDDLE: u8 = 1;
const MOUSE_SECONDARY: u8 = 2;

// Gamepad: a trigger counts above half travel, the left stick as D-pad beyond half way.
const AXIS_FULL: f32 = 32767.0;
const PRESS: f32 = 0.5;

/// The default key bindings: letters by their label (the layout's key), directions by
/// their position (controls.mjs DEFAULT_BINDINGS).
fn key_bits(scancode: SDL_Scancode, key: SDL_Keycode) -> i32 {
    let position = match scancode {
        SDL_SCANCODE_W | SDL_SCANCODE_UP => UP,
        SDL_SCANCODE_S | SDL_SCANCODE_DOWN => DOWN,
        SDL_SCANCODE_A | SDL_SCANCODE_LEFT => LEFT,
        SDL_SCANCODE_D | SDL_SCANCODE_RIGHT => RIGHT,
        _ => 0,
    };
    let label = match char::from_u32(key.0).map(|c| c.to_ascii_lowercase()) {
        Some('b') => B,
        Some('y') => Y,
        Some('g') => SELECT,
        Some('e') => START,
        Some('f') => A,
        Some('x') => X,
        Some('q') => L,
        _ => 0,
    };
    position | label
}

/// The default mouse bindings: left L, middle B, right R.
fn mouse_button_bits(button: u8) -> i32 {
    match button {
        MOUSE_PRIMARY => L,
        MOUSE_MIDDLE => B,
        MOUSE_SECONDARY => R,
        _ => 0,
    }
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

/// Where the game picture lies in render coordinates, and its size in SNES pixels.
#[derive(Clone, Copy)]
pub struct Picture {
    pub width: f32,
    pub height: f32,
    pub pixels_wide: i32,
    pub pixels_high: i32,
}

impl Picture {
    /// The SNES pixel under a point in render coordinates, if it lies on the picture.
    fn pixel(&self, x: f32, y: f32) -> Option<(i32, i32)> {
        let px = (x * self.pixels_wide as f32 / self.width).floor() as i32;
        let py = (y * self.pixels_high as f32 / self.height).floor() as i32;
        (px >= 0 && py >= 0 && px < self.pixels_wide && py < self.pixels_high).then_some((px, py))
    }
}

#[derive(Default)]
pub struct Input {
    // Held keys with the bits they had when pressed (release also counts after a
    // layout change), and the keys held as Back.
    held: HashMap<u32, i32>,
    back_keys: HashSet<u32>,
    // Held mouse buttons by browser number.
    mouse: HashSet<u8>,
    pointer: i32,
    wheel: i32,
    wheel_rest: f32,
    gamepads: Vec<*mut SDL_Gamepad>,
    gamepad: i32,
}

impl Input {
    /// Handles one event whose mouse coordinates are already in render coordinates
    /// (SDL_ConvertEventToRenderCoordinates). Returns true when the event was an input.
    pub unsafe fn handle(&mut self, event: &SDL_Event, picture: Picture) -> bool {
        unsafe {
            let kind = SDL_EventType(event.r#type);
            match kind {
                SDL_EVENT_KEY_DOWN if !event.key.repeat => {
                    let key = event.key;
                    let code = key.scancode.0 as u32;
                    if key.scancode == SDL_SCANCODE_ESCAPE {
                        self.back_keys.insert(code);
                    } else {
                        let bits = key_bits(key.scancode, key.key);
                        if bits != 0 {
                            self.held.insert(code, bits);
                        }
                    }
                }
                SDL_EVENT_KEY_UP => {
                    let code = event.key.scancode.0 as u32;
                    self.held.remove(&code);
                    self.back_keys.remove(&code);
                }
                // Buttons count on the picture; they are released anywhere.
                SDL_EVENT_MOUSE_BUTTON_DOWN => {
                    let button = event.button;
                    if picture.pixel(button.x, button.y).is_some()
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
                    let motion = event.motion;
                    if let Some((x, y)) = picture.pixel(motion.x, motion.y) {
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
                    if picture.pixel(wheel.mouse_x, wheel.mouse_y).is_some() {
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
        self.back_keys.clear();
        self.mouse.clear();
    }

    pub unsafe fn poll_gamepads(&mut self) {
        let mut word = 0;
        for &pad in &self.gamepads {
            word |= unsafe { gamepad_bits(pad) };
        }
        self.gamepad = word;
    }

    /// Publishes the words for the worker's next pad read (start.mjs publishPad).
    pub fn publish(&self) {
        let keys = self.held.values().fold(0, |word, bits| word | bits);
        let mouse_bits = self
            .mouse
            .iter()
            .fold(0, |word, &button| word | mouse_button_bits(button));
        let back = !self.back_keys.is_empty();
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
