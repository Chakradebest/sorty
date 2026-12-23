# Contributing

Run these before opening a pull request. The same checks run on GitHub.

```powershell
npm run lint
npm run typecheck
npm test
cargo fmt --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
```

`cargo test` also regenerates `src/ipc/generated`. Commit those files if they
change.

Some tests use the real Recycle Bin, with files they create themselves, so they
run only when asked:

```powershell
cargo test --workspace -- --ignored --skip child --skip index_100_000
```

## Ground rules

- Code that moves, renames or removes a user's file goes through
  `sorty-platform`. The standard library's versions overwrite without asking, and
  Clippy rejects them.
- Every change to a file is written to the journal first and can be undone.
- Unsafe code belongs in `sorty-platform`, with a comment saying why it's sound.
- Colors, sizes and durations come from `src/styles/tokens.css`.
- No network access, telemetry or background services.
