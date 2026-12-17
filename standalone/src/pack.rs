//! The game files: the repository folders while developing, or the pack embedded by
//! the release build (build.rs, tools/pack-standalone.mjs). Every read of a game file
//! (modules, scripts, assets, the bezel) goes through `read`.
//!
//! With the pack the game root is a folder that does not exist beside the program;
//! paths under it are looked up in the pack, others (saves, settings) on disk.

use std::collections::HashMap;
use std::io;
use std::path::{Component, Path, PathBuf};
use std::sync::OnceLock;

static PACK: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/game.pak"));
const MAGIC: &[u8] = b"SRPACK1\0";
// Index fields after the path: data offset, compressed size, original size.
const FIELD_BYTES: usize = 4;

static ROOT: OnceLock<PathBuf> = OnceLock::new();
static INDEX: OnceLock<HashMap<String, Entry>> = OnceLock::new();

#[derive(Clone, Copy)]
struct Entry {
    start: usize,
    length: usize,
    size: usize,
}

/// Whether the build embedded a pack.
pub fn embedded() -> bool {
    !PACK.is_empty()
}

/// Reads game files from the pack below the returned virtual root.
pub fn use_pack() -> Result<PathBuf, String> {
    index()?;
    let base = std::env::current_exe()
        .ok()
        .and_then(|exe| exe.parent().map(PathBuf::from))
        .unwrap_or_default();
    Ok(ROOT.get_or_init(|| base.join("shadowrun-game")).clone())
}

fn index() -> Result<&'static HashMap<String, Entry>, String> {
    if let Some(index) = INDEX.get() {
        return Ok(index);
    }
    let index = parse(PACK).ok_or("the embedded game pack is damaged")?;
    Ok(INDEX.get_or_init(|| index))
}

fn parse(pack: &[u8]) -> Option<HashMap<String, Entry>> {
    let mut at = MAGIC.len();
    if pack.get(..at)? != MAGIC {
        return None;
    }
    let u32_at = |at: usize| -> Option<usize> {
        Some(u32::from_le_bytes(pack.get(at..at + FIELD_BYTES)?.try_into().ok()?) as usize)
    };
    let count = u32_at(at)?;
    at += FIELD_BYTES;
    let mut entries = Vec::with_capacity(count);
    for _ in 0..count {
        let length = u16::from_le_bytes(pack.get(at..at + 2)?.try_into().ok()?) as usize;
        at += 2;
        let name = std::str::from_utf8(pack.get(at..at + length)?)
            .ok()?
            .to_owned();
        at += length;
        let (offset, compressed, size) = (
            u32_at(at)?,
            u32_at(at + FIELD_BYTES)?,
            u32_at(at + 2 * FIELD_BYTES)?,
        );
        at += 3 * FIELD_BYTES;
        entries.push((name, offset, compressed, size));
    }
    let mut index = HashMap::with_capacity(count);
    for (name, offset, length, size) in entries {
        let start = at + offset;
        pack.get(start..start + length)?;
        index.insert(
            name,
            Entry {
                start,
                length,
                size,
            },
        );
    }
    Some(index)
}

// The pack path of a file below the virtual root ('/' separators), if it is one.
fn packed_name(path: &Path) -> Option<String> {
    let relative = path.strip_prefix(ROOT.get()?).ok()?;
    let mut parts = Vec::new();
    for component in relative.components() {
        match component {
            Component::Normal(part) => parts.push(part.to_str()?),
            _ => return None,
        }
    }
    Some(parts.join("/"))
}

/// Reads a game file from the pack or the disk.
pub fn read(path: &Path) -> io::Result<Vec<u8>> {
    let Some(name) = packed_name(path) else {
        return std::fs::read(path);
    };
    let not_found = || {
        io::Error::new(
            io::ErrorKind::NotFound,
            format!("{name} is not in the game pack"),
        )
    };
    let entry = *index()
        .map_err(io::Error::other)?
        .get(&name)
        .ok_or_else(not_found)?;
    let data = &PACK[entry.start..entry.start + entry.length];
    let bytes =
        miniz_oxide::inflate::decompress_to_vec_with_limit(data, entry.size).map_err(|error| {
            io::Error::new(io::ErrorKind::InvalidData, format!("{name}: {error:?}"))
        })?;
    if bytes.len() != entry.size {
        return Err(io::Error::new(
            io::ErrorKind::InvalidData,
            format!("{name}: wrong size"),
        ));
    }
    Ok(bytes)
}

pub fn read_to_string(path: &Path) -> io::Result<String> {
    String::from_utf8(read(path)?)
        .map_err(|error| io::Error::new(io::ErrorKind::InvalidData, error))
}
