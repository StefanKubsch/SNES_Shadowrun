//! Embeds the packed game files (tools/pack-standalone.mjs) when they exist:
//! SHADOWRUN_PACK, else target/game.pak. Without a pack the program reads the files
//! from the repository folders (src/pack.rs).

use std::path::PathBuf;

fn main() {
    let out = PathBuf::from(std::env::var_os("OUT_DIR").unwrap()).join("game.pak");
    let pack = std::env::var_os("SHADOWRUN_PACK")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("target/game.pak"));
    println!("cargo:rerun-if-env-changed=SHADOWRUN_PACK");
    println!("cargo:rerun-if-changed={}", pack.display());
    let bytes = std::fs::read(&pack).unwrap_or_default();
    if bytes.is_empty() {
        println!(
            "cargo:warning=No game pack at {}: the program needs the repository folders",
            pack.display()
        );
    }
    std::fs::write(out, bytes).unwrap();
}
