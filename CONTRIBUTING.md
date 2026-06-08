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
- Do not commit API keys, generated release artifacts, or local settings.

## License

By contributing, you agree that your contributions are licensed under GPL-3.0-only.
