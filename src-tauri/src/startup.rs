//! "Start with Windows", kept in the registry under the same name VoxTidy 1.x used.

use windows_registry::CURRENT_USER;

const RUN: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
const NAME: &str = "com.voxtidy.desktop";

fn command() -> Option<String> {
    std::env::current_exe()
        .ok()
        .map(|exe| format!("\"{}\"", exe.display()))
}

pub fn enabled() -> bool {
    let saved = CURRENT_USER
        .open(RUN)
        .and_then(|key| key.get_string(NAME))
        .ok();
    saved.is_some() && saved == command()
}

pub fn set(enable: bool) -> windows_registry::Result<()> {
    if enable == enabled() {
        return Ok(());
    }
    let key = CURRENT_USER.create(RUN)?;
    match command() {
        Some(command) if enable => key.set_string(NAME, command),
        _ => key.remove_value(NAME),
    }
}
