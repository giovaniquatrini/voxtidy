//! Settings and the Groq key. The key is encrypted by Windows for the current user.

use std::path::{Path, PathBuf};
use std::{env, fs, io};

use serde::{Deserialize, Serialize};
use windows::Win32::Foundation::{HLOCAL, LocalFree};
use windows::Win32::Security::Cryptography::{
    CRYPT_INTEGER_BLOB, CryptProtectData, CryptUnprotectData,
};
use windows::core::PCWSTR;

use crate::cleanup::{GlossaryEntry, Mode, sanitize_glossary};

pub const DEFAULT_HOTKEY: &str = "Control+Space";

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub ui_language: String,
    pub language: Option<String>,
    pub auto_paste: bool,
    pub auto_paste_delay_ms: u64,
    pub auto_punctuation: bool,
    pub cleanup_mode: Mode,
    pub glossary: Vec<GlossaryEntry>,
    pub hotkey: String,
    /// Name of the microphone, or none for the Windows default.
    pub microphone: Option<String>,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            ui_language: "system".into(),
            language: None,
            auto_paste: true,
            auto_paste_delay_ms: 180,
            auto_punctuation: true,
            cleanup_mode: Mode::Light,
            glossary: Vec::new(),
            hotkey: DEFAULT_HOTKEY.into(),
            microphone: None,
        }
    }
}

impl Settings {
    pub fn sanitized(mut self) -> Self {
        self.auto_paste_delay_ms = self.auto_paste_delay_ms.clamp(50, 500);
        self.glossary = sanitize_glossary(&self.glossary);
        self.hotkey = match self.hotkey.trim() {
            "" => DEFAULT_HOTKEY.into(),
            hotkey => hotkey.into(),
        };
        self.language = self.language.filter(|l| !l.is_empty());
        self.microphone = self.microphone.filter(|m| !m.is_empty());
        self
    }
}

/// Folder with the settings file and the encrypted key.
pub struct Store(PathBuf);

impl Store {
    /// The portable version ships `portable.txt`, which keeps the data next to the app.
    pub fn locate() -> Self {
        let app = env::current_exe()
            .ok()
            .and_then(|exe| exe.parent().map(Path::to_path_buf));
        match app {
            Some(folder) if folder.join("portable.txt").exists() => Self(folder.join("data")),
            _ => Self(roaming().join("com.voxtidy.desktop")),
        }
    }

    pub fn at(folder: PathBuf) -> Self {
        Self(folder)
    }

    /// Settings saved by this version, or none on the first run.
    pub fn load(&self) -> Option<Settings> {
        let text = fs::read_to_string(self.0.join("settings.json")).ok()?;
        serde_json::from_str::<Settings>(&text)
            .ok()
            .map(Settings::sanitized)
    }

    pub fn save(&self, settings: &Settings) -> io::Result<()> {
        self.write("settings.json", &serde_json::to_vec_pretty(settings)?)
    }

    pub fn api_key(&self) -> Option<String> {
        let data = fs::read(self.0.join("api-key.bin")).ok()?;
        String::from_utf8(unprotect(&data).ok()?)
            .ok()
            .filter(|key| !key.is_empty())
    }

    pub fn save_api_key(&self, key: &str) -> io::Result<()> {
        self.write("api-key.bin", &protect(key.trim().as_bytes())?)
    }

    /// Written to the side and then renamed, so a crash never leaves half a file.
    fn write(&self, name: &str, data: &[u8]) -> io::Result<()> {
        fs::create_dir_all(&self.0)?;
        let temporary = self.0.join(format!("{name}.tmp"));
        fs::write(&temporary, data)?;
        fs::rename(temporary, self.0.join(name))
    }
}

pub fn roaming() -> PathBuf {
    env::var_os("APPDATA")
        .map(PathBuf::from)
        .unwrap_or_default()
}

pub fn protect(data: &[u8]) -> windows::core::Result<Vec<u8>> {
    let mut output = CRYPT_INTEGER_BLOB::default();
    unsafe {
        CryptProtectData(
            &blob(data),
            PCWSTR::null(),
            None,
            None,
            None,
            0,
            &mut output,
        )?
    };
    Ok(take(output))
}

pub fn unprotect(data: &[u8]) -> windows::core::Result<Vec<u8>> {
    let mut output = CRYPT_INTEGER_BLOB::default();
    unsafe { CryptUnprotectData(&blob(data), None, None, None, None, 0, &mut output)? };
    Ok(take(output))
}

fn blob(data: &[u8]) -> CRYPT_INTEGER_BLOB {
    CRYPT_INTEGER_BLOB {
        cbData: data.len() as u32,
        pbData: data.as_ptr().cast_mut(),
    }
}

fn take(output: CRYPT_INTEGER_BLOB) -> Vec<u8> {
    unsafe {
        let data = std::slice::from_raw_parts(output.pbData, output.cbData as usize).to_vec();
        LocalFree(Some(HLOCAL(output.pbData.cast())));
        data
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn settings_and_key_survive_a_save() {
        let folder = env::temp_dir().join(format!("voxtidy-test-{}", std::process::id()));
        let store = Store::at(folder.clone());
        assert!(store.load().is_none() && store.api_key().is_none());

        let settings = Settings {
            hotkey: "Alt+Z".into(),
            microphone: Some("Mesa".into()),
            ..Settings::default()
        };
        store.save(&settings).unwrap();
        store.save_api_key(" secret ").unwrap();
        assert_eq!(store.load(), Some(settings));
        assert_eq!(store.api_key().as_deref(), Some("secret"));
        let raw = fs::read(folder.join("api-key.bin")).unwrap();
        assert!(!raw.windows(6).any(|w| w == b"secret"));
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn missing_and_invalid_values_get_defaults() {
        let s: Settings =
            serde_json::from_str(r#"{"hotkey":" ","autoPasteDelayMs":9000,"language":""}"#)
                .unwrap();
        let s = s.sanitized();
        assert_eq!(
            (s.hotkey.as_str(), s.auto_paste_delay_ms, s.language),
            (DEFAULT_HOTKEY, 500, None)
        );
    }
}
