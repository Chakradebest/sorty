# Development

GitHub holds the project. A copy on a computer is for working on it and can be thrown
away: everything in it is on GitHub or made again by a build.

## Start

Needs [Rust](https://rustup.rs) 1.95 or later, [Node.js](https://nodejs.org) 22.12 or
later, and on Windows the
[Visual Studio C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/).
CONTRIBUTING.md and `.github/workflows` have the packages for Linux. There are no keys,
accounts or environment variables to set up.

```powershell
git clone https://github.com/OWNER/sorty.git
cd sorty
git config core.hooksPath tools/hooks   # checks for personal details before each commit
npm ci
npm run tauri dev
```

## Work

1. `git pull` before you begin.
2. Change something, and run what it touches.
3. Run the checks below.
4. Commit, then push. GitHub runs the same checks on Windows, Mac and Linux.
5. `npm run clean` when you're done, to get the space back.

| Command | What it does |
|---|---|
| `npm run tauri dev` | Runs Sorty with live reload |
| `npm run lint`, `npm run typecheck`, `npm test` | Checks the interface |
| `cargo fmt --check` | Checks Rust's formatting |
| `cargo clippy --workspace --all-targets -- -D warnings` | Lints Rust |
| `cargo test --workspace` | Tests the engine, and updates `src/ipc/generated` |
| `cargo test --workspace -- --ignored --skip child --skip index_100_000` | Tests with the real Recycle Bin, using files the tests create |
| `npm run app:test` | Tests the real app with demo files (Windows, needs Python with Pillow) |
| `npm run app`, `npm run app:light` | Builds an installer |
| `npm run check:private` | Looks for personal details and keys |
| `npm run clean` | Removes build leftovers. With `-- --all`, packages too |

The Components screen in the sidebar shows every shared part of the interface. It exists
only in development builds.

## Space

| | Size | Comes back with |
|---|---|---|
| The project and its history | about 15 MB | `git clone` |
| `node_modules` | 430 MB | `npm ci`, from npm's cache |
| `target` | 3 to 6 GB while working | the next build |

Rust's and npm's caches in your user folder are shared with other projects and save
downloading everything again, so `npm run clean` leaves them alone. No file is large
enough to need Git LFS; the largest is under 1 MB.

## Release

1. Change `version` in `package.json` and `Cargo.toml`, run `npm install` and `cargo check`
   to update the lock files, and describe what's new in `docs/RELEASE_NOTES.md`.
2. Push, and wait until **Checks** is green on the **Actions** tab.
3. Open **Release** there and choose **Run workflow**. It builds installers for all three
   systems and puts them in a draft that only you can see.
4. Under **Releases**, open the draft. It should have 8 files: 2 for Windows, 2 for Mac and
   4 for Linux. Then choose **Publish release**.

The Mac installers are tried on two kinds of Mac, and one is enough. If the release says
that some installers are missing, "The job was not acquired by Runner" means that GitHub
had no free computer. Open the run and choose **Re-run failed jobs**.

## Rules for the repository

- Never rewrite what has been pushed: no force pushes.
- Installers belong in Releases, not in Git.
- `Cargo.lock` and `package-lock.json` are committed, so everyone builds the same thing.
