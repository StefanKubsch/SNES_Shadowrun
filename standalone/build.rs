//! Embeds the packed game files (tools/pack-standalone.mjs) when they exist:
//! SHADOWRUN_PACK, else target/game.pak. Without a pack the program reads the files
//! from the repository folders (src/pack.rs).

use std::path::PathBuf;

const PRODUCT_NAME: &str = "Shadowrun Enhanced";

fn main() {
    let out = PathBuf::from(std::env::var_os("OUT_DIR").unwrap());
    println!("cargo:rustc-env=SHADOWRUN_PRODUCT_NAME={PRODUCT_NAME}");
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
    std::fs::write(out.join("game.pak"), bytes).unwrap();

    #[cfg(all(windows, target_env = "msvc"))]
    if std::env::var("CARGO_CFG_TARGET_ENV").as_deref() == Ok("msvc")
        && std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows")
    {
        add_windows_version_info(&out);
    }
}

#[cfg(all(windows, target_env = "msvc"))]
fn add_windows_version_info(out: &std::path::Path) {
    let version = env!("CARGO_PKG_VERSION");
    let [major, minor, patch] = [
        env!("CARGO_PKG_VERSION_MAJOR"),
        env!("CARGO_PKG_VERSION_MINOR"),
        env!("CARGO_PKG_VERSION_PATCH"),
    ]
    .map(|part| {
        part.parse::<u16>()
            .expect("Windows version fields must fit in 16 bits")
    });
    let script = out.join("version.rc");
    let resource = out.join("version.res");
    std::fs::write(
        &script,
        format!(
            r#"1 VERSIONINFO
FILEVERSION {major},{minor},{patch},0
PRODUCTVERSION {major},{minor},{patch},0
FILEOS 0x40004
FILETYPE 1
BEGIN
    BLOCK "StringFileInfo"
    BEGIN
        BLOCK "040904B0"
        BEGIN
            VALUE "FileDescription", "{PRODUCT_NAME}"
            VALUE "FileVersion", "{version}"
            VALUE "OriginalFilename", "{PRODUCT_NAME}.exe"
            VALUE "ProductName", "{PRODUCT_NAME}"
            VALUE "ProductVersion", "{version}"
        END
    END
    BLOCK "VarFileInfo"
    BEGIN
        VALUE "Translation", 0x0409, 1200
    END
END
"#
        ),
    )
    .expect("Failed to write the Windows version resource script");

    let arch = std::env::var("CARGO_CFG_TARGET_ARCH").unwrap();
    let rc = find_msvc_tools::find_windows_sdk(&arch)
        .and_then(|sdk| {
            sdk.path()
                .map(|dir| dir.join("rc.exe"))
                .find(|path| path.is_file())
        })
        .unwrap_or_else(|| PathBuf::from("rc.exe"));
    let status = std::process::Command::new(rc)
        .args(["/nologo", "/fo"])
        .arg(&resource)
        .arg(&script)
        .status()
        .expect("Failed to run the Windows SDK resource compiler (rc.exe)");
    assert!(
        status.success(),
        "Windows resource compilation failed: {status}"
    );
    println!("cargo:rustc-link-arg-bin=shadowrun={}", resource.display());
}
