# VoxTidy

[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](LICENSE)
[![Built with Rust and Tauri](https://img.shields.io/badge/built%20with-Rust%20%2B%20Tauri-24c8db.svg)](https://tauri.app/)
[![Speech engine: Groq](https://img.shields.io/badge/speech-Groq%20Whisper-orange.svg)](https://groq.com/)
[![Latest release](https://img.shields.io/github/v/release/giovaniquatrini/voxtidy?display_name=tag)](https://github.com/giovaniquatrini/voxtidy/releases/latest)

Windows voice typing that cleans messy speech before paste.

VoxTidy is a tiny tray app for people who want to speak anywhere on Windows and paste a cleaner transcript into the active app. It records from the microphone, transcribes with Groq Whisper, removes common speech clutter, applies your personal glossary, then copies or pastes the final text.

![A messy spoken sentence and the clean text VoxTidy pasted in an e-mail](docs/images/overview.png)

## How it works

![The three steps: press the hotkey and speak, press it again, and the clean text is pasted](docs/images/steps.png)

### Speed

![Bar chart: 5 seconds of audio take 470 ms, 30 seconds 647 ms, 60 seconds 923 ms and 90 seconds 1,036 ms](docs/images/speed.png)

The time includes compressing the audio, connecting, transcribing and cleaning. Pasting adds the paste delay, 50 ms by default, and the time the other app takes to accept the text.

<details>
<summary>All the measurements</summary>

| Audio | Fastest | Median | Slowest |
|---|---|---|---|
| 5 s | 425 ms | 470 ms | 529 ms |
| 10 s | 501 ms | 561 ms | 1,227 ms |
| 20 s | 517 ms | 590 ms | 696 ms |
| 30 s | 627 ms | 647 ms | 1,107 ms |
| 60 s | 824 ms | 923 ms | 950 ms |
| 90 s | 951 ms | 1,036 ms | 1,506 ms |

Measured with a computer voice in English, using [`speed_check`](src-tauri/examples/speed_check.rs).

</details>

## Why VoxTidy

- Global hotkey for fast dictation.
- Optional launch at Windows sign-in.
- Interface automatically follows Windows, with English, Portuguese, and Spanish overrides.
- Groq `whisper-large-v3-turbo` transcription by default.
- Local cleanup for repeated words, filler words, spacing, capitalization, and punctuation.
- Optional smart cleanup with Groq Chat for heavier rewrite cleanup without changing meaning.
- Personal glossary for names, products, acronyms, and technical terms.
- API key encrypted with your Windows account.
- Windows-first, with a small download, and AGPL-3.0.

## Install

Download one of these from the [latest release](https://github.com/giovaniquatrini/voxtidy/releases/latest):

- **Installer** (`setup.exe`): recommended. It does not ask for administrator rights.
- **Portable** (`portable.zip`): extract it anywhere and open `VoxTidy.exe`. Settings stay in that folder. The API key is encrypted for your Windows account, so type it again on another computer.

Then add your [Groq API key](https://console.groq.com/keys) in Settings, and use the global hotkey to dictate: once to start, again to finish.

The files are not digitally signed yet, so Windows may show a warning the first time.

When auto paste is enabled, VoxTidy copies the cleaned transcript to the clipboard and sends `Ctrl+V` to the active Windows app. When disabled, it only copies the cleaned transcript.

![The settings window, with the General and Cleanup tabs](docs/images/settings.png)

### Coming from VoxTidy 1.x

The installer replaces the old version. Your settings, glossary and API key are brought over the first time the new one opens.

## Build From Source

You need Windows 10 or 11, [Node.js](https://nodejs.org/) 20 or newer, [Rust](https://rustup.rs/) and the Visual Studio C++ build tools.

```bash
npm install
npm run app
npm test
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for the Rust tests, commit messages and releases.

## Cleanup Modes

- `Off`: normalize text and optional punctuation only.
- `Light`: local cleanup plus glossary replacements.
- `Smart`: local cleanup, then Groq Chat cleanup with a short timeout. If the smart cleanup fails, VoxTidy keeps the local cleanup and still copies or pastes.

Glossary lines use this format:

```text
grok => Groq
open ai => OpenAI
voxtidy => VoxTidy
```

## Privacy

Audio is sent to Groq for transcription. Smart cleanup sends the transcript text to Groq Chat. The API key is encrypted by Windows for your account, and the other preferences are in a settings file on your computer.

Local transcription is planned, but not available yet.

## Roadmap

- Better first-run onboarding and screenshots.
- Local transcription provider behind the same engine interface.
- Import/export glossary.
- Per-app profiles for different cleanup behavior.
- Signed Windows builds.

## Contributing

Bug reports, focused feature requests, cleanup examples, and Windows compatibility reports are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).
