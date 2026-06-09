# Contributing to VoxTidy

Thanks for helping improve VoxTidy.

## Good First Contributions

- Reproducible Windows bug reports.
- Cleanup examples where VoxTidy removes too much or too little.
- Glossary edge cases for names, acronyms, products, and code terms.
- Small UI fixes that keep the tray app compact.
- Documentation improvements.

## Development

```bash
npm install
npm start
npm test
```

Before opening a pull request, run:

```bash
npm test
```

## Cleanup Changes

Cleanup behavior should preserve meaning. Add or update tests in `scripts/run-cleanup-tests.cjs` for:

- duplicated words or phrases
- filler words
- glossary replacements
- technical terms that must keep casing
- fallback behavior when cleanup is disabled

## Pull Requests

- Keep changes focused.
- Avoid unrelated formatting churn.
- Include screenshots or a short recording for UI changes.
- Add user-visible changes to the `[Unreleased]` section of `CHANGELOG.md`.
- Do not commit API keys, generated release artifacts, or local settings.

## Releases

VoxTidy follows [Semantic Versioning](https://semver.org/). Before creating a
release:

1. Move relevant entries from `[Unreleased]` into a versioned section.
2. Add the release date in `YYYY-MM-DD` format.
3. Update the comparison links at the bottom of `CHANGELOG.md`.
4. Update the version in `package.json` and `package-lock.json`.
5. Run `npm test`.
6. Commit the release preparation before creating the version tag.

Changelog entries should describe user-visible behavior. Do not copy commit
messages directly into the changelog.

## License

By contributing, you agree that your contributions are licensed under GPL-3.0-only.
