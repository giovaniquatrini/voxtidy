//! Reads the settings and the Groq key of VoxTidy 1.x, which was an Electron app.
//! Nothing is changed in the old folder.

use std::fs;
use std::path::Path;

use aes_gcm::aead::{Aead, KeyInit};
use aes_gcm::{Aes256Gcm, Nonce};
use base64::Engine;
use base64::prelude::BASE64_STANDARD;
use rusty_leveldb::{DB, Options};
use serde_json::Value;

use crate::settings::{Settings, unprotect};

pub fn settings(old: &Path) -> Option<Settings> {
    // The old app may be running, so its database is read from a copy.
    let copy = std::env::temp_dir().join(format!("voxtidy-import-{}", std::process::id()));
    let result = copy_folder(&old.join("Local Storage").join("leveldb"), &copy)
        .and_then(|()| read_settings(&copy));
    let _ = fs::remove_dir_all(copy);
    result
}

fn copy_folder(from: &Path, to: &Path) -> Option<()> {
    fs::create_dir_all(to).ok()?;
    for entry in fs::read_dir(from)
        .ok()?
        .flatten()
        .filter(|e| e.file_name() != "LOCK")
    {
        fs::copy(entry.path(), to.join(entry.file_name())).ok()?;
    }
    Some(())
}

fn read_settings(folder: &Path) -> Option<Settings> {
    let options = Options {
        create_if_missing: false,
        ..Options::default()
    };
    let mut database = DB::open(folder, options).ok()?;
    let value = database.get(b"_file://\0\x01VT_SETTINGS_V1")?;
    let (encoding, data) = value.split_first()?;
    let json = match encoding {
        0 => String::from_utf16(
            &data
                .chunks_exact(2)
                .map(|b| u16::from_le_bytes([b[0], b[1]]))
                .collect::<Vec<_>>(),
        )
        .ok()?,
        _ => data.iter().map(|&b| char::from(b)).collect(),
    };
    serde_json::from_str::<Settings>(&json)
        .ok()
        .map(Settings::sanitized)
}

pub fn api_key(old: &Path) -> Option<String> {
    let state: Value = serde_json::from_slice(&fs::read(old.join("Local State")).ok()?).ok()?;
    let master = BASE64_STANDARD
        .decode(state["os_crypt"]["encrypted_key"].as_str()?)
        .ok()?;
    let master = unprotect(master.strip_prefix(b"DPAPI")?).ok()?;

    let saved: Value =
        serde_json::from_slice(&fs::read(old.join("secure-settings.json")).ok()?).ok()?;
    let saved = BASE64_STANDARD.decode(saved["encrypted"].as_str()?).ok()?;
    let (nonce, data) = saved.strip_prefix(b"v10")?.split_at_checked(12)?;
    let key = Aes256Gcm::new_from_slice(&master)
        .ok()?
        .decrypt(Nonce::from_slice(nonce), data)
        .ok()?;
    String::from_utf8(key).ok().filter(|k| !k.is_empty())
}
