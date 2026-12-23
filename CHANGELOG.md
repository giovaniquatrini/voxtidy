# Changelog

Changes in VoxTidy up to 2.0.0. Later versions are described in the
[release notes](https://github.com/giovaniquatrini/voxtidy/releases), which are
written automatically.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [2.0.0]

### Added

- Added a portable version that keeps its settings in its own folder.

### Changed

- Rebuilt the app in Rust with Tauri instead of Electron. The download is much
  smaller.
- Settings, glossary and API key are brought over from VoxTidy 1.x.
- Smart cleanup now uses `openai/gpt-oss-120b`.
- The Portuguese word "um" is no longer removed as a filler word.

## [1.1.0] - 2026-07-11

### Added

- Added a microphone selector in Settings to choose which input device records
  the audio that gets transcribed.
- Added a live input level meter in Settings so you can speak and compare how
  well each microphone captures your voice.
- Added a live input level indicator to the recording overlay so you can see
  your voice being captured while dictating.

## [1.0.1] - 2026-06-09

### Changed

- Made the recording feedback overlay smaller and less intrusive.

### Fixed

- Kept the recording feedback overlay visible during long-running app sessions.

## [1.0.0] - 2026-06-09

### Added

- Added local transcript cleanup for repeated words, filler words, spacing,
  capitalization, and punctuation.
- Added a personal glossary for names, products, acronyms, and technical terms.
- Added optional smart cleanup through Groq Chat with a local-cleanup fallback.
- Added interface localization with Windows language detection and English,
  Portuguese, and Spanish overrides.
- Added an option to launch VoxTidy when signing in to Windows.
- Added Windows installer and ZIP release packages.
- Added an automated GitHub Actions release workflow.

### Changed

- Renamed the product from GroqVoice Desktop to VoxTidy.
- Redesigned the settings window for clearer navigation and configuration.
- Updated application icons across the tray, settings window, taskbar, and
  packaged builds.

### Fixed

- Fixed spacing and scrolling in the cleanup settings.
- Fixed packaged application icon resolution.

[2.0.0]: https://github.com/giovaniquatrini/voxtidy/compare/v1.1.0...v2.0.0
[1.1.0]: https://github.com/giovaniquatrini/voxtidy/compare/v1.0.1...v1.1.0
[1.0.1]: https://github.com/giovaniquatrini/voxtidy/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/giovaniquatrini/voxtidy/releases/tag/v1.0.0
