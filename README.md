# VoxTidy

[![License: GPL-3.0](https://img.shields.io/badge/license-GPL--3.0-blue.svg)](LICENSE)
[![Built with Electron](https://img.shields.io/badge/built%20with-Electron-47848f.svg)](https://www.electronjs.org/)
[![Speech engine: Groq](https://img.shields.io/badge/speech-Groq%20Whisper-orange.svg)](https://groq.com/)
[![Latest release](https://img.shields.io/github/v/release/giovaniquatrini/voxtidy?display_name=tag)](https://github.com/giovaniquatrini/voxtidy/releases/latest)

Windows voice typing that cleans messy speech before paste.

VoxTidy is a tiny tray app for people who want to speak anywhere on Windows and paste a cleaner transcript into the active app. It records from the microphone, transcribes with Groq Whisper, removes common speech clutter, applies your personal glossary, then copies or pastes the final text.

## Why VoxTidy

- Global hotkey for fast dictation.
- Optional launch at Windows sign-in.
- Interface automatically follows Windows, with English, Portuguese, and Spanish overrides.
- Groq `whisper-large-v3-turbo` transcription by default.
- Local cleanup for repeated words, filler words, spacing, capitalization, and punctuation.
- Optional smart cleanup with Groq Chat for heavier rewrite cleanup without changing meaning.
- Personal glossary for names, products, acronyms, and technical terms.
- Secure API key storage with Electron `safeStorage`.
- Windows-first, lightweight, and GPL-3.0.

## Install

1. Download the Windows installer from the [latest release](https://github.com/giovaniquatrini/voxtidy/releases/latest).
2. Launch VoxTidy.
3. Add your Groq API key in Settings.
4. Use the tray app or global hotkey to dictate.

When auto paste is enabled, VoxTidy copies the cleaned transcript to the clipboard and sends `Ctrl+V` to the active Windows app. When disabled, it only copies the cleaned transcript.

### Downloads

- [Latest Windows release](https://github.com/giovaniquatrini/voxtidy/releases/latest)
- [All releases and release notes](https://github.com/giovaniquatrini/voxtidy/releases)
- [Full changelog](CHANGELOG.md)

Each release includes a Windows installer (`Setup.exe`) and a ZIP package.

## Build From Source

Requirements:

- Node.js 20 or newer
- Windows for automated paste
- Groq API key

Commands:

```bash
npm install
npm start
npm test
npm run package
npm run make
```

`npm run make` produces a Windows installer through Electron Forge Squirrel and a Windows ZIP package for portable-style release distribution.

Maintainers publish a release by pushing a version tag such as `v1.0.1`. GitHub Actions tests the project, builds the Windows artifacts, and attaches them to the corresponding GitHub Release.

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

Audio is sent to Groq for transcription. Smart cleanup sends the transcript text to Groq Chat. API keys are stored by the Electron main process using `safeStorage`; non-sensitive preferences stay in renderer `localStorage`.

Local transcription is planned, but it is not part of the first public release.

## Roadmap

- Better first-run onboarding and release screenshots.
- Local transcription provider behind the same engine interface.
- Import/export glossary.
- Per-app profiles for different cleanup behavior.
- Signed Windows builds.

## Contributing

Bug reports, focused feature requests, cleanup examples, and Windows compatibility reports are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).
