//! The native half of the WebGL 2 subset the CRT filter uses (src/crt), on desktop
//! OpenGL 4.3 core, which compiles the filter's GLSL ES 3.00 shaders unchanged. The JS
//! half (js/webgl2.mjs) wraps these functions in WebGL's object API; WebGL enums are
//! the OpenGL values, so they pass through. The default framebuffer of WebGL (the
//! canvas) is an offscreen framebuffer here, sized by canvasResize and copied into the
//! window by `present`.

use std::cell::Cell;
use std::ffi::CString;

use crate::js::{bytes_of, set_function, string_arg};

thread_local! {
    // The canvas framebuffer, its colour texture and size.
    static CANVAS: Cell<(u32, u32, i32, i32)> = const { Cell::new((0, 0, 0, 0)) };
}

fn int(scope: &mut v8::PinScope, args: &v8::FunctionCallbackArguments, index: i32) -> i32 {
    args.get(index).int32_value(scope).unwrap_or(0)
}

fn uint(scope: &mut v8::PinScope, args: &v8::FunctionCallbackArguments, index: i32) -> u32 {
    args.get(index).uint32_value(scope).unwrap_or(0)
}

fn float(scope: &mut v8::PinScope, args: &v8::FunctionCallbackArguments, index: i32) -> f32 {
    args.get(index).number_value(scope).unwrap_or(0.0) as f32
}

fn info_log(length: i32, read: impl FnOnce(i32, *mut i32, *mut i8)) -> String {
    let mut text = vec![0u8; length.max(1) as usize];
    let mut written = 0;
    read(length.max(1), &mut written, text.as_mut_ptr().cast());
    text.truncate(written.max(0) as usize);
    String::from_utf8_lossy(&text).into_owned()
}

fn set_string(scope: &mut v8::PinScope, rv: &mut v8::ReturnValue, text: &str) {
    let value = v8::String::new(scope, text).unwrap();
    rv.set(value.into());
}

// A function that returns nothing; its body sees `s` (scope) and `a` (arguments).
macro_rules! gl_void {
    ($name:ident, |$s:ident, $a:ident| $body:block) => {
        fn $name($s: &mut v8::PinScope, $a: v8::FunctionCallbackArguments, _: v8::ReturnValue) {
            #[allow(unused_unsafe)]
            unsafe {
                $body
            }
        }
    };
}

// A function that returns a 32-bit integer.
macro_rules! gl_int {
    ($name:ident, |$s:ident, $a:ident| $body:block) => {
        fn $name(
            $s: &mut v8::PinScope,
            $a: v8::FunctionCallbackArguments,
            mut rv: v8::ReturnValue,
        ) {
            #[allow(unused_unsafe)]
            let value = unsafe { $body };
            rv.set_int32(value as i32);
        }
    };
}

gl_int!(create_shader, |s, a| { gl::CreateShader(uint(s, &a, 0)) });
gl_void!(shader_source, |s, a| {
    let text = CString::new(string_arg(s, &a, 1).replace('\0', " ")).unwrap();
    gl::ShaderSource(uint(s, &a, 0), 1, &text.as_ptr(), std::ptr::null());
});
gl_void!(compile_shader, |s, a| { gl::CompileShader(uint(s, &a, 0)) });
gl_int!(get_shader_parameter, |s, a| {
    let mut value = 0;
    gl::GetShaderiv(uint(s, &a, 0), uint(s, &a, 1), &mut value);
    value
});
fn get_shader_info_log(
    s: &mut v8::PinScope,
    a: v8::FunctionCallbackArguments,
    mut rv: v8::ReturnValue,
) {
    let shader = uint(s, &a, 0);
    let mut length = 0;
    unsafe { gl::GetShaderiv(shader, gl::INFO_LOG_LENGTH, &mut length) };
    let text = info_log(length, |n, w, t| unsafe {
        gl::GetShaderInfoLog(shader, n, w, t)
    });
    set_string(s, &mut rv, &text);
}
gl_void!(delete_shader, |s, a| { gl::DeleteShader(uint(s, &a, 0)) });

gl_int!(create_program, |_s, _a| { gl::CreateProgram() });
gl_void!(attach_shader, |s, a| {
    gl::AttachShader(uint(s, &a, 0), uint(s, &a, 1))
});
gl_void!(detach_shader, |s, a| {
    gl::DetachShader(uint(s, &a, 0), uint(s, &a, 1))
});
gl_void!(link_program, |s, a| { gl::LinkProgram(uint(s, &a, 0)) });
gl_int!(get_program_parameter, |s, a| {
    let mut value = 0;
    gl::GetProgramiv(uint(s, &a, 0), uint(s, &a, 1), &mut value);
    value
});
fn get_program_info_log(
    s: &mut v8::PinScope,
    a: v8::FunctionCallbackArguments,
    mut rv: v8::ReturnValue,
) {
    let program = uint(s, &a, 0);
    let mut length = 0;
    unsafe { gl::GetProgramiv(program, gl::INFO_LOG_LENGTH, &mut length) };
    let text = info_log(length, |n, w, t| unsafe {
        gl::GetProgramInfoLog(program, n, w, t)
    });
    set_string(s, &mut rv, &text);
}
gl_void!(delete_program, |s, a| { gl::DeleteProgram(uint(s, &a, 0)) });
gl_void!(use_program, |s, a| { gl::UseProgram(uint(s, &a, 0)) });

// [name, size, type] of an active uniform.
fn get_active_uniform(
    s: &mut v8::PinScope,
    a: v8::FunctionCallbackArguments,
    mut rv: v8::ReturnValue,
) {
    let (program, index) = (uint(s, &a, 0), uint(s, &a, 1));
    let mut length = 0;
    unsafe { gl::GetProgramiv(program, gl::ACTIVE_UNIFORM_MAX_LENGTH, &mut length) };
    let (mut size, mut kind) = (0, 0);
    let name = info_log(length, |n, w, t| unsafe {
        gl::GetActiveUniform(program, index, n, w, &mut size, &mut kind, t)
    });
    // WebGL names arrays by their first element with "[0]", as OpenGL does.
    let values = [
        v8::String::new(s, &name).unwrap().into(),
        v8::Integer::new(s, size).into(),
        v8::Integer::new_from_unsigned(s, kind).into(),
    ];
    let array = v8::Array::new_with_elements(s, &values);
    rv.set(array.into());
}
gl_int!(get_uniform_location, |s, a| {
    let name = CString::new(string_arg(s, &a, 1)).unwrap();
    gl::GetUniformLocation(uint(s, &a, 0), name.as_ptr())
});
gl_void!(uniform1i, |s, a| {
    gl::Uniform1i(int(s, &a, 0), int(s, &a, 1))
});
gl_void!(uniform1f, |s, a| {
    gl::Uniform1f(int(s, &a, 0), float(s, &a, 1))
});
gl_void!(uniform2f, |s, a| {
    gl::Uniform2f(int(s, &a, 0), float(s, &a, 1), float(s, &a, 2))
});
gl_void!(uniform3f, |s, a| {
    gl::Uniform3f(
        int(s, &a, 0),
        float(s, &a, 1),
        float(s, &a, 2),
        float(s, &a, 3),
    )
});
gl_void!(uniform4f, |s, a| {
    gl::Uniform4f(
        int(s, &a, 0),
        float(s, &a, 1),
        float(s, &a, 2),
        float(s, &a, 3),
        float(s, &a, 4),
    )
});
// uniformMatrix3fv(location, transpose, Float32Array of nine values)
gl_void!(uniform_matrix3fv, |s, a| {
    let bytes = bytes_of(a.get(2)).unwrap_or_default();
    let values: Vec<f32> = bytes
        .as_chunks::<4>()
        .0
        .iter()
        .map(|b| f32::from_le_bytes(*b))
        .collect();
    if values.len() >= 9 {
        let transpose = if a.get(1).is_true() {
            gl::TRUE
        } else {
            gl::FALSE
        };
        gl::UniformMatrix3fv(int(s, &a, 0), 1, transpose, values.as_ptr());
    }
});

gl_int!(create_texture, |_s, _a| {
    let mut id = 0;
    gl::GenTextures(1, &mut id);
    id
});
gl_void!(bind_texture, |s, a| {
    gl::BindTexture(uint(s, &a, 0), uint(s, &a, 1))
});
gl_void!(active_texture, |s, a| { gl::ActiveTexture(uint(s, &a, 0)) });
gl_void!(tex_parameteri, |s, a| {
    gl::TexParameteri(uint(s, &a, 0), uint(s, &a, 1), int(s, &a, 2))
});
gl_void!(tex_storage_2d, |s, a| {
    gl::TexStorage2D(
        uint(s, &a, 0),
        int(s, &a, 1),
        uint(s, &a, 2),
        int(s, &a, 3),
        int(s, &a, 4),
    )
});
// texSubImage2D(target, level, x, y, width, height, format, type, typed array)
gl_void!(tex_sub_image_2d, |s, a| {
    let data = bytes_of(a.get(8)).unwrap_or_default();
    gl::TexSubImage2D(
        uint(s, &a, 0),
        int(s, &a, 1),
        int(s, &a, 2),
        int(s, &a, 3),
        int(s, &a, 4),
        int(s, &a, 5),
        uint(s, &a, 6),
        uint(s, &a, 7),
        data.as_ptr().cast(),
    );
});
gl_void!(delete_texture, |s, a| {
    let id = uint(s, &a, 0);
    gl::DeleteTextures(1, &id);
});

gl_int!(create_framebuffer, |_s, _a| {
    let mut id = 0;
    gl::GenFramebuffers(1, &mut id);
    id
});
gl_void!(bind_framebuffer, |s, a| {
    gl::BindFramebuffer(uint(s, &a, 0), uint(s, &a, 1))
});
gl_void!(framebuffer_texture_2d, |s, a| {
    gl::FramebufferTexture2D(
        uint(s, &a, 0),
        uint(s, &a, 1),
        uint(s, &a, 2),
        uint(s, &a, 3),
        int(s, &a, 4),
    )
});
gl_int!(check_framebuffer_status, |s, a| {
    gl::CheckFramebufferStatus(uint(s, &a, 0))
});
// drawBuffers(array of attachments)
gl_void!(draw_buffers, |s, a| {
    let list: Vec<u32> = v8::Local::<v8::Array>::try_from(a.get(0))
        .map(|array| {
            (0..array.length())
                .map(|i| {
                    array
                        .get_index(s, i)
                        .and_then(|v| v.uint32_value(s))
                        .unwrap_or(gl::NONE)
                })
                .collect()
        })
        .unwrap_or_default();
    gl::DrawBuffers(list.len() as i32, list.as_ptr());
});
gl_void!(delete_framebuffer, |s, a| {
    let id = uint(s, &a, 0);
    gl::DeleteFramebuffers(1, &id);
});

gl_void!(viewport, |s, a| {
    gl::Viewport(int(s, &a, 0), int(s, &a, 1), int(s, &a, 2), int(s, &a, 3))
});
gl_void!(draw_arrays, |s, a| {
    gl::DrawArrays(uint(s, &a, 0), int(s, &a, 1), int(s, &a, 2))
});
// readPixels(x, y, width, height, format, type, Uint8Array to fill)
gl_void!(read_pixels, |s, a| {
    if let Ok(view) = v8::Local::<v8::ArrayBufferView>::try_from(a.get(6)) {
        let mut data = vec![0u8; view.byte_length()];
        gl::PixelStorei(gl::PACK_ALIGNMENT, 4);
        gl::ReadPixels(
            int(s, &a, 0),
            int(s, &a, 1),
            int(s, &a, 2),
            int(s, &a, 3),
            uint(s, &a, 4),
            uint(s, &a, 5),
            data.as_mut_ptr().cast(),
        );
        if let Some(buffer) = view.buffer(s)
            && let Some(start) = buffer.data()
        {
            let target = (start.as_ptr() as *mut u8).add(view.byte_offset());
            std::ptr::copy_nonoverlapping(data.as_ptr(), target, data.len());
        }
    }
});

// canvasResize(width, height): reallocates the canvas framebuffer; returns its id.
gl_int!(canvas_resize, |s, a| {
    let (width, height) = (int(s, &a, 0).max(1), int(s, &a, 1).max(1));
    let (mut framebuffer, mut texture, _, _) = CANVAS.get();
    if framebuffer == 0 {
        gl::GenFramebuffers(1, &mut framebuffer);
    }
    if texture != 0 {
        gl::DeleteTextures(1, &texture);
    }
    gl::GenTextures(1, &mut texture);
    gl::BindTexture(gl::TEXTURE_2D, texture);
    gl::TexStorage2D(gl::TEXTURE_2D, 1, gl::RGBA8, width, height);
    gl::BindFramebuffer(gl::FRAMEBUFFER, framebuffer);
    gl::FramebufferTexture2D(
        gl::FRAMEBUFFER,
        gl::COLOR_ATTACHMENT0,
        gl::TEXTURE_2D,
        texture,
        0,
    );
    gl::ClearColor(0.0, 0.0, 0.0, 1.0);
    gl::Clear(gl::COLOR_BUFFER_BIT);
    CANVAS.set((framebuffer, texture, width, height));
    framebuffer
});

/// Creates globalThis.__gl with the native functions.
pub fn install(scope: &mut v8::PinScope) {
    let object = v8::Object::new(scope);
    set_function(scope, object, "createShader", create_shader);
    set_function(scope, object, "shaderSource", shader_source);
    set_function(scope, object, "compileShader", compile_shader);
    set_function(scope, object, "getShaderParameter", get_shader_parameter);
    set_function(scope, object, "getShaderInfoLog", get_shader_info_log);
    set_function(scope, object, "deleteShader", delete_shader);
    set_function(scope, object, "createProgram", create_program);
    set_function(scope, object, "attachShader", attach_shader);
    set_function(scope, object, "detachShader", detach_shader);
    set_function(scope, object, "linkProgram", link_program);
    set_function(scope, object, "getProgramParameter", get_program_parameter);
    set_function(scope, object, "getProgramInfoLog", get_program_info_log);
    set_function(scope, object, "deleteProgram", delete_program);
    set_function(scope, object, "useProgram", use_program);
    set_function(scope, object, "getActiveUniform", get_active_uniform);
    set_function(scope, object, "getUniformLocation", get_uniform_location);
    set_function(scope, object, "uniform1i", uniform1i);
    set_function(scope, object, "uniform1f", uniform1f);
    set_function(scope, object, "uniform2f", uniform2f);
    set_function(scope, object, "uniform3f", uniform3f);
    set_function(scope, object, "uniform4f", uniform4f);
    set_function(scope, object, "uniformMatrix3fv", uniform_matrix3fv);
    set_function(scope, object, "createTexture", create_texture);
    set_function(scope, object, "bindTexture", bind_texture);
    set_function(scope, object, "activeTexture", active_texture);
    set_function(scope, object, "texParameteri", tex_parameteri);
    set_function(scope, object, "texStorage2D", tex_storage_2d);
    set_function(scope, object, "texSubImage2D", tex_sub_image_2d);
    set_function(scope, object, "deleteTexture", delete_texture);
    set_function(scope, object, "createFramebuffer", create_framebuffer);
    set_function(scope, object, "bindFramebuffer", bind_framebuffer);
    set_function(
        scope,
        object,
        "framebufferTexture2D",
        framebuffer_texture_2d,
    );
    set_function(
        scope,
        object,
        "checkFramebufferStatus",
        check_framebuffer_status,
    );
    set_function(scope, object, "drawBuffers", draw_buffers);
    set_function(scope, object, "deleteFramebuffer", delete_framebuffer);
    set_function(scope, object, "viewport", viewport);
    set_function(scope, object, "drawArrays", draw_arrays);
    set_function(scope, object, "readPixels", read_pixels);
    set_function(scope, object, "canvasResize", canvas_resize);
    let global = scope.get_current_context().global(scope);
    let key = v8::String::new(scope, "__gl").unwrap();
    global.set(scope, key.into(), object.into());
}

/// Prepares the context state WebGL implies: a vertex array for attribute-less draws
/// and WebGL's default pixel alignment.
pub unsafe fn prepare() {
    unsafe {
        let mut vertex_array = 0;
        gl::GenVertexArrays(1, &mut vertex_array);
        gl::BindVertexArray(vertex_array);
        gl::PixelStorei(gl::UNPACK_ALIGNMENT, 4);
    }
}

/// The window layout (js/display.mjs layout): boxes of left, top, width and height in
/// window pixels from the top left. The canvas box always; with the bezel shown also
/// the glass opening that clips the canvas, the monitor front that crops the artwork,
/// and the artwork's box. A zero width means no bezel.
#[derive(Clone, Copy, Default, PartialEq)]
pub struct Frame {
    pub canvas: [i32; 4],
    pub opening: [i32; 4],
    pub front: [i32; 4],
    pub artwork: [i32; 4],
}

thread_local! {
    static FRAME: Cell<Frame> = Cell::new(Frame::default());
    // The bezel artwork: program, texture (premultiplied, mipmapped), width, height.
    static BEZEL: Cell<(u32, u32, i32, i32)> = const { Cell::new((0, 0, 0, 0)) };
}

pub fn set_frame(frame: Frame) {
    FRAME.set(frame);
}

pub fn frame() -> Frame {
    FRAME.get()
}

/// The bezel artwork's size, if it loaded.
pub fn bezel_size() -> Option<(i32, i32)> {
    let (_, texture, width, height) = BEZEL.get();
    (texture != 0).then_some((width, height))
}

// Sets the scissor to a box from the top left of a window of the given height.
unsafe fn scissor(window_height: i32, [left, top, width, height]: [i32; 4]) {
    unsafe {
        gl::Enable(gl::SCISSOR_TEST);
        gl::Scissor(
            left,
            window_height - top - height,
            width.max(0),
            height.max(0),
        );
    }
}

thread_local! {
    // The window's picture is composed offscreen: framebuffer, texture, size.
    static COMPOSITE: Cell<(u32, u32, i32, i32)> = const { Cell::new((0, 0, 0, 0)) };
}

// Binds the composition framebuffer at the window's size, made or resized as needed.
// Drawing into the window itself costs a whole core: with any draw call into the
// default framebuffer, the NVIDIA driver busy-waits for the vertical blank in the
// swap (measured 2026-12-17: about 95 % of a core instead of 15 %); a single blit
// into it does not.
unsafe fn bind_composite(width: i32, height: i32) {
    let (mut framebuffer, mut texture, w, h) = COMPOSITE.get();
    unsafe {
        if framebuffer == 0 {
            gl::GenFramebuffers(1, &mut framebuffer);
        }
        gl::BindFramebuffer(gl::FRAMEBUFFER, framebuffer);
        if texture == 0 || w != width || h != height {
            if texture != 0 {
                gl::DeleteTextures(1, &texture);
            }
            gl::GenTextures(1, &mut texture);
            gl::BindTexture(gl::TEXTURE_2D, texture);
            gl::TexStorage2D(gl::TEXTURE_2D, 1, gl::RGBA8, width.max(1), height.max(1));
            gl::FramebufferTexture2D(
                gl::FRAMEBUFFER,
                gl::COLOR_ATTACHMENT0,
                gl::TEXTURE_2D,
                texture,
                0,
            );
            COMPOSITE.set((framebuffer, texture, width, height));
        }
    }
}

/// Copies the composed picture into the window; call after `present` and
/// `draw_menu`, before swapping.
pub unsafe fn show(window_width: i32, window_height: i32) {
    let (framebuffer, ..) = COMPOSITE.get();
    unsafe {
        gl::BindFramebuffer(gl::READ_FRAMEBUFFER, framebuffer);
        gl::BindFramebuffer(gl::DRAW_FRAMEBUFFER, 0);
        gl::BlitFramebuffer(
            0,
            0,
            window_width,
            window_height,
            0,
            0,
            window_width,
            window_height,
            gl::COLOR_BUFFER_BIT,
            gl::NEAREST,
        );
        gl::BindFramebuffer(gl::FRAMEBUFFER, 0);
    }
}

/// Composes the window's picture offscreen (`show` copies it into the window): clears
/// it and copies the canvas into its box; with the bezel, the canvas shows through the
/// glass opening only and the artwork is drawn over it, cropped to the monitor front
/// (as the page does with clip-path and overflow).
pub unsafe fn present(window_width: i32, window_height: i32) {
    let (framebuffer, _, width, height) = CANVAS.get();
    let frame = FRAME.get();
    let bezel = frame.opening[2] > 0 && bezel_size().is_some();
    let [left, top, _, box_height] = frame.canvas;
    let (x, y) = (left, window_height - top - box_height);
    unsafe {
        bind_composite(window_width, window_height);
        gl::Viewport(0, 0, window_width, window_height);
        gl::ClearColor(0.0, 0.0, 0.0, 1.0);
        gl::Clear(gl::COLOR_BUFFER_BIT);
        if framebuffer != 0 {
            if bezel {
                scissor(window_height, frame.opening);
            }
            gl::BindFramebuffer(gl::READ_FRAMEBUFFER, framebuffer);
            gl::BlitFramebuffer(
                0,
                0,
                width,
                height,
                x,
                y,
                x + width,
                y + height,
                gl::COLOR_BUFFER_BIT,
                gl::NEAREST,
            );
            gl::Disable(gl::SCISSOR_TEST);
        }
        if bezel {
            scissor(window_height, frame.front);
            draw_bezel(window_width, window_height, frame.artwork);
            gl::Disable(gl::SCISSOR_TEST);
        }
    }
}

// The bezel artwork: a textured box with premultiplied alpha.
//
// The layer shaders fix their uniform locations and sampler units (GLSL 4.30), so
// drawing asks the driver nothing: with NVIDIA's threaded optimization, a query such
// as glGetUniformLocation in each picture made the display thread busy-wait for the
// vertical blank (measured 2026-12-17: about 95 % of a core instead of 15 %).
const BEZEL_VERTEX: &str = "#version 430 core
layout(location = 0) uniform vec4 box;
out vec2 at;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  at = vec2(corner.x, 1.0 - corner.y);
  gl_Position = vec4(box.xy + corner * box.zw, 0.0, 1.0);
}
";
const BEZEL_FRAGMENT: &str = "#version 430 core
layout(binding = 0) uniform sampler2D artwork;
in vec2 at;
out vec4 colour;
void main() {
  colour = texture(artwork, at);
}
";

/// Decodes a PNG into RGBA bytes (rows from the top): width, height and pixels.
pub fn decode_png(bytes: &[u8]) -> Result<(i32, i32, Vec<u8>), String> {
    let mut decoder = png::Decoder::new(std::io::Cursor::new(bytes));
    decoder.set_transformations(png::Transformations::normalize_to_color8());
    let mut reader = decoder.read_info().map_err(|error| error.to_string())?;
    let mut pixels = vec![0; reader.output_buffer_size().ok_or("image too large")?];
    let info = reader
        .next_frame(&mut pixels)
        .map_err(|error| error.to_string())?;
    pixels.truncate(info.buffer_size());
    let pixels = match info.color_type {
        png::ColorType::Rgba => pixels,
        png::ColorType::Rgb => pixels
            .as_chunks::<3>()
            .0
            .iter()
            .flat_map(|&[r, g, b]| [r, g, b, 255])
            .collect(),
        png::ColorType::GrayscaleAlpha => pixels
            .as_chunks::<2>()
            .0
            .iter()
            .flat_map(|&[v, a]| [v, v, v, a])
            .collect(),
        png::ColorType::Grayscale => pixels.iter().flat_map(|&v| [v, v, v, 255]).collect(),
        other => return Err(format!("unexpected colour type {other:?}")),
    };
    Ok((info.width as i32, info.height as i32, pixels))
}

/// Loads the bezel artwork (a PNG) into a mipmapped texture with premultiplied alpha.
pub unsafe fn load_bezel(path: &std::path::Path) -> Result<(), String> {
    let bytes = std::fs::read(path).map_err(|error| error.to_string())?;
    let (width, height, mut pixels) = decode_png(&bytes)?;
    // Premultiplied alpha keeps mipmaps and linear filtering free of dark fringes.
    for pixel in pixels.as_chunks_mut::<4>().0 {
        let alpha = u32::from(pixel[3]);
        for channel in &mut pixel[..3] {
            *channel = ((u32::from(*channel) * alpha + 127) / 255) as u8;
        }
    }
    unsafe {
        let program = link(BEZEL_VERTEX, BEZEL_FRAGMENT, "Bezel");
        let mut texture = 0;
        gl::GenTextures(1, &mut texture);
        gl::BindTexture(gl::TEXTURE_2D, texture);
        let levels = 32 - (width.max(height) as u32).leading_zeros();
        gl::TexStorage2D(gl::TEXTURE_2D, levels as i32, gl::RGBA8, width, height);
        gl::TexSubImage2D(
            gl::TEXTURE_2D,
            0,
            0,
            0,
            width,
            height,
            gl::RGBA,
            gl::UNSIGNED_BYTE,
            pixels.as_ptr().cast(),
        );
        gl::GenerateMipmap(gl::TEXTURE_2D);
        gl::TexParameteri(
            gl::TEXTURE_2D,
            gl::TEXTURE_MIN_FILTER,
            gl::LINEAR_MIPMAP_LINEAR as i32,
        );
        gl::TexParameteri(gl::TEXTURE_2D, gl::TEXTURE_MAG_FILTER, gl::LINEAR as i32);
        for name in [gl::TEXTURE_WRAP_S, gl::TEXTURE_WRAP_T] {
            gl::TexParameteri(gl::TEXTURE_2D, name, gl::CLAMP_TO_EDGE as i32);
        }
        gl::BindTexture(gl::TEXTURE_2D, 0);
        BEZEL.set((program, texture, width, height));
    }
    Ok(())
}

unsafe fn draw_bezel(window_width: i32, window_height: i32, [left, top, width, height]: [i32; 4]) {
    let (program, texture, _, _) = BEZEL.get();
    let (w, h) = (window_width as f32, window_height as f32);
    unsafe {
        gl::UseProgram(program);
        // The box in clip space from its bottom left.
        gl::Uniform4f(
            0,
            left as f32 / w * 2.0 - 1.0,
            1.0 - (top + height) as f32 / h * 2.0,
            width as f32 / w * 2.0,
            height as f32 / h * 2.0,
        );
        gl::ActiveTexture(gl::TEXTURE0);
        gl::BindTexture(gl::TEXTURE_2D, texture);
        gl::Enable(gl::BLEND);
        gl::BlendFunc(gl::ONE, gl::ONE_MINUS_SRC_ALPHA);
        gl::DrawArrays(gl::TRIANGLE_STRIP, 0, 4);
        gl::Disable(gl::BLEND);
        gl::UseProgram(0);
    }
}

thread_local! {
    // The fence after the previous picture's swap.
    static PREVIOUS: Cell<gl::types::GLsync> = const { Cell::new(std::ptr::null()) };
}

/// Call after each swap: waits until the GPU has executed the previous picture's
/// swap, so the driver keeps at most one picture queued ahead of the screen (each
/// further one would add a refresh of input delay). Waiting for the current swap, as
/// glFinish or a fence right after it would, costs about 15 % of a core on NVIDIA,
/// which busy-waits for the vertical blank; the previous fence has mostly signalled
/// by now. Gives up after a quarter second.
pub unsafe fn wait_presented() {
    const LIMIT_NS: u64 = 250_000_000;
    unsafe {
        let previous = PREVIOUS.replace(gl::FenceSync(gl::SYNC_GPU_COMMANDS_COMPLETE, 0));
        if !previous.is_null() {
            gl::ClientWaitSync(previous, gl::SYNC_FLUSH_COMMANDS_BIT, LIMIT_NS);
            gl::DeleteSync(previous);
        }
    }
}

/// Writes the window's back buffer (picture and menu) as a 32-bit BMP (rows from the
/// bottom, as OpenGL reads them).
pub unsafe fn save_window(path: &std::path::Path, width: i32, height: i32) -> std::io::Result<()> {
    let framebuffer = 0;
    let mut pixels = vec![0u8; (width * height * 4) as usize];
    unsafe {
        gl::BindFramebuffer(gl::READ_FRAMEBUFFER, framebuffer);
        gl::PixelStorei(gl::PACK_ALIGNMENT, 4);
        gl::ReadPixels(
            0,
            0,
            width,
            height,
            gl::BGRA,
            gl::UNSIGNED_BYTE,
            pixels.as_mut_ptr().cast(),
        );
        gl::BindFramebuffer(gl::READ_FRAMEBUFFER, 0);
    }
    const HEADER: u32 = 14 + 40;
    let mut file = Vec::with_capacity(HEADER as usize + pixels.len());
    file.extend_from_slice(b"BM");
    file.extend_from_slice(&(HEADER + pixels.len() as u32).to_le_bytes());
    file.extend_from_slice(&0u32.to_le_bytes());
    file.extend_from_slice(&HEADER.to_le_bytes());
    file.extend_from_slice(&40u32.to_le_bytes());
    file.extend_from_slice(&width.to_le_bytes());
    file.extend_from_slice(&height.to_le_bytes());
    file.extend_from_slice(&1u16.to_le_bytes());
    file.extend_from_slice(&32u16.to_le_bytes());
    file.extend_from_slice(&[0u8; 24]);
    file.extend_from_slice(&pixels);
    std::fs::write(path, file)
}

// The menu layer (js/menu.mjs): an RGBA image in menu pixels, drawn over the window
// at a whole-number scale with alpha blending.
const MENU_VERTEX: &str = "#version 430 core
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}
";
const MENU_FRAGMENT: &str = "#version 430 core
layout(binding = 0) uniform sampler2D menu;
layout(location = 0) uniform float scale;
layout(location = 1) uniform float top;
out vec4 colour;
void main() {
  ivec2 size = textureSize(menu, 0);
  ivec2 at = ivec2(floor(gl_FragCoord.x / scale), floor((top - gl_FragCoord.y) / scale));
  if (at.x < 0 || at.y < 0 || at.x >= size.x || at.y >= size.y) discard;
  colour = texelFetch(menu, at, 0);
}
";

thread_local! {
    // Program, texture, image width and height, shown.
    static MENU: Cell<(u32, u32, i32, i32, bool)> = const { Cell::new((0, 0, 0, 0, false)) };
}

unsafe fn compile(kind: u32, text: &str) -> u32 {
    unsafe {
        let shader = gl::CreateShader(kind);
        let source = CString::new(text).unwrap();
        gl::ShaderSource(shader, 1, &source.as_ptr(), std::ptr::null());
        gl::CompileShader(shader);
        shader
    }
}

/// Compiles and links a program of two shaders; reports a failed link.
unsafe fn link(vertex: &str, fragment: &str, label: &str) -> u32 {
    unsafe {
        let program = gl::CreateProgram();
        for (kind, text) in [(gl::VERTEX_SHADER, vertex), (gl::FRAGMENT_SHADER, fragment)] {
            let shader = compile(kind, text);
            gl::AttachShader(program, shader);
            gl::DeleteShader(shader);
        }
        gl::LinkProgram(program);
        let mut linked = 0;
        gl::GetProgramiv(program, gl::LINK_STATUS, &mut linked);
        if linked == 0 {
            let mut length = 0;
            gl::GetProgramiv(program, gl::INFO_LOG_LENGTH, &mut length);
            let log = info_log(length, |n, w, t| gl::GetProgramInfoLog(program, n, w, t));
            eprintln!("{label} program failed: {log}");
        }
        program
    }
}

/// Replaces the menu image (rows from the top), or hides the layer with None.
pub unsafe fn set_menu(image: Option<(i32, i32, &[u8])>) {
    let (mut program, mut texture, mut width, mut height, _) = MENU.get();
    let Some((w, h, pixels)) = image else {
        MENU.set((program, texture, width, height, false));
        return;
    };
    unsafe {
        if program == 0 {
            program = link(MENU_VERTEX, MENU_FRAGMENT, "Menu");
        }
        if texture == 0 || w != width || h != height {
            if texture != 0 {
                gl::DeleteTextures(1, &texture);
            }
            gl::GenTextures(1, &mut texture);
            gl::BindTexture(gl::TEXTURE_2D, texture);
            gl::TexStorage2D(gl::TEXTURE_2D, 1, gl::RGBA8, w, h);
            for name in [gl::TEXTURE_MIN_FILTER, gl::TEXTURE_MAG_FILTER] {
                gl::TexParameteri(gl::TEXTURE_2D, name, gl::NEAREST as i32);
            }
            (width, height) = (w, h);
        }
        gl::ActiveTexture(gl::TEXTURE0);
        gl::BindTexture(gl::TEXTURE_2D, texture);
        gl::TexSubImage2D(
            gl::TEXTURE_2D,
            0,
            0,
            0,
            w,
            h,
            gl::RGBA,
            gl::UNSIGNED_BYTE,
            pixels.as_ptr().cast(),
        );
    }
    MENU.set((program, texture, width, height, true));
}

/// Draws the menu layer over the composed picture at the given scale (window pixels
/// per menu pixel); call after `present` and before `show`.
pub unsafe fn draw_menu(window_height: i32, scale: i32) {
    let (program, texture, _, _, shown) = MENU.get();
    if !shown || program == 0 {
        return;
    }
    unsafe {
        gl::UseProgram(program);
        gl::Uniform1f(0, scale as f32);
        gl::Uniform1f(1, window_height as f32);
        gl::ActiveTexture(gl::TEXTURE0);
        gl::BindTexture(gl::TEXTURE_2D, texture);
        gl::Enable(gl::BLEND);
        gl::BlendFunc(gl::SRC_ALPHA, gl::ONE_MINUS_SRC_ALPHA);
        gl::DrawArrays(gl::TRIANGLE_STRIP, 0, 4);
        gl::Disable(gl::BLEND);
        gl::UseProgram(0);
    }
}
