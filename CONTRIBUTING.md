# Contributing to VoxTidy

Bug reports, cleanup examples where VoxTidy removes too much or too little, translations and small fixes are welcome. For a larger change, open an issue first so we can agree on the approach.

## Set up

You need Windows 10 or 11, Node.js 20 or newer, Rust and the Visual Studio C++ build tools.

```
npm install
npm run app
```

Only one copy of the app runs at a time, so close the installed one first.

## Test

```
npm test
npm run build
cargo test --lib --manifest-path src-tauri/Cargo.toml
```

The Rust code embeds the built interface, so run `npm run build` before the first `cargo` command.

The programs in `src-tauri/examples` check what automated tests cannot: `paste_check` types into real windows, `record_check` uses the microphone and `transcribe_check` calls Groq.

Cleanup must preserve meaning. When you change it, add a case to the tests at the end of `src-tauri/src/cleanup.rs`.

## Commit messages

The commit message decides the next version, following [Conventional Commits](https://www.conventionalcommits.org/):

| Message starts with | Use for | Version |
|---|---|---|
| `feat:` | something new for users | 2.0.0 → 2.1.0 |
| `fix:` or `perf:` | a bug fix or a speed improvement | 2.0.0 → 2.0.1 |
| `feat!:`, or `BREAKING CHANGE:` in the body | something that stops working as before | 2.0.0 → 3.0.0 |
| `docs:`, `test:`, `refactor:`, `ci:`, `chore:` | everything else | no release |

Messages are in English and describe what changes for the user: they become the release notes.

## Pull requests

- Create a branch such as `feat/short-name` or `fix/short-name`, and open the pull request against `main`. The tests must pass.
- Keep it focused on one thing. Say what changed and how you tested it, with screenshots for interface changes.
- Give it a title in the commit format above. Pull requests are squashed, and the title becomes the commit message.
- Do not include API keys, personal settings or generated files.

## Releases

Releases are automatic, so **do not create tags or edit version numbers by hand**. When a commit reaches `main`, GitHub Actions:

1. runs the tests;
2. works out the version from the commits since the last tag (`build/next-version.ps1`);
3. builds the installer and the portable zip (`build/package.ps1`);
4. creates the tag and publishes the release.

A `feat:` or `fix:` that reaches `main` is therefore published to everyone right away.

`npm run package` builds the same files on your computer, in `release/`.

## License

By contributing, you agree that your work is released under the [AGPL-3.0](LICENSE).
