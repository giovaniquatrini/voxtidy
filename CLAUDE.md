# VoxTidy

Windows tray app for dictation: a hotkey records the microphone, Groq transcribes it, the text is cleaned and pasted in the active app. Rust and Tauri 2, with a TypeScript interface. See [README.md](README.md) for what it does.

**Read [CONTRIBUTING.md](CONTRIBUTING.md) before committing.** It covers tests, commit messages, pull requests and releases.

## Rules

- A `feat:` or `fix:` pushed to `main` is published to everyone within minutes. Never push without the maintainer's explicit approval.
- Never create tags, releases or version numbers by hand.
- Do not add attribution trailers, such as `Co-Authored-By`, to commits.
- The repository is public. Keep out API keys, personal paths and personal data.
- Code, comments and documentation are in English. Text shown to users goes in `src/shared/i18n.ts`, in English, Portuguese and Spanish. Rust sends message keys, and the interface translates them.

## Where things are

| Path | Role |
|---|---|
| `src-tauri/src/lib.rs` | Start-up, tray and hotkey |
| `src-tauri/src/dictation.rs` | The steps of a dictation |
| `src-tauri/src/recorder.rs` | Microphone and FLAC |
| `src-tauri/src/groq.rs` | Transcription and smart cleanup requests |
| `src-tauri/src/cleanup.rs` | Local cleanup and glossary |
| `src-tauri/src/paste.rs` | Clipboard and Ctrl+V |
| `src-tauri/src/settings.rs`, `import.rs` | Settings and key; import from VoxTidy 1.x |
| `src-tauri/src/windows.rs` | Overlay and settings windows |
| `src/renderer` | Interface |
| `build/` | Version, package and installer scripts, run by `.github/workflows/release.yml` |

## Good to know

- The overlay must never take the focus, or the text is pasted in the wrong place.
- Groq retires models. The names are constants in `groq.rs`; a 404 from Groq usually means one of them is gone.
- `portable.txt` next to the app makes it keep its data in `data\`. This is also the way to test without touching the installed app's settings.
- The settings window is destroyed when closed, to free its memory.
