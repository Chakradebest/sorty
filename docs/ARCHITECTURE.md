# Sorty: architecture

Status: approved 2026-12-22, updated at the end of Stage 5. Behavior is defined in PRODUCT_SPEC.md; this file covers how it is built.

## 1. Environment

Inspected on 2026-12-22. **No system-level installation is required.**

| Item | Found | Status |
|---|---|---|
| Windows 11 Pro | build 26300 | Ready |
| Rust (MSVC toolchain) | 1.100.1, with clippy and rustfmt | Ready; Tauri needs 1.95 |
| MSVC Build Tools 2022 | 14.44.35207 | Ready; a test program compiled and linked |
| Windows SDK | 10.0.26100 | Ready |
| WebView2 Runtime | 159.0.4402.72 | Ready |
| Node.js / npm | 24.13.0 / 11.15.0 | Ready |
| Git | 2.52.0 | Ready; repository created in Stage 2 |
| pnpm, GitHub CLI | Missing | Not needed |

Windows long paths **are off by default on most PCs**, so the app must handle them itself.

### What would be installed, after approval

Everything stays in the project folder, apart from Cargo's normal download cache.

1. npm packages in section 8 (`node_modules`)
2. Rust crates in section 8
3. At the first installer build, Tauri downloads the free NSIS packager to its own cache

## 2. Overview

```
┌──────────────── WebView2 (React) ────────────────┐
│ screens · gestures · previews · local UI state   │
└──────┬───────────────────────────────▲───────────┘
       │ typed commands (IDs, no paths) │ progress channels, preview bytes
┌──────▼───────────────────────────────┴───────────┐
│ sorty-app   Tauri shell: commands, preview scheme │
├───────────────────────────────────────────────────┤
│ sorty-core  index · queue · operations · journal  │
│             duplicates · rules · database         │
├───────────────────────────────────────────────────┤
│ sorty-platform  trait Platform → Windows (macOS)  │
└───────────────────────────────────────────────────┘
```

Three crates, so the boundaries are enforced by the compiler:

- `sorty-platform`: the only crate allowed to use `unsafe` or OS APIs.
- `sorty-core`: all file logic. It does not depend on Tauri, so it can be tested without a window.
- `sorty-app`: thin command handlers and window setup.

```
Sorty/
├─ crates/sorty-core/  crates/sorty-platform/
├─ src-tauri/          sorty-app, capabilities/, tauri.conf.json
├─ src/
│  ├─ app/             shell, navigation, providers
│  ├─ features/        review, browser, duplicates, rules, activity, settings
│  ├─ components/      shared UI
│  ├─ ipc/             client.ts, generated types
│  └─ styles/          tokens.css
├─ tools/           icons, app tests, clean-up, privacy check
└─ docs/            specification, architecture, design, development
```

## 3. Security boundary

The interface is treated as untrusted. A malicious file that somehow ran script in a preview should gain nothing.

1. **IDs, not paths.** Commands take `file_id`, `folder_id` or a destination token. Rust resolves them against the folders the user added. The folder picker is opened from Rust, so a chosen path never originates in the interface.
2. **Commands are denied by default.** Tauri allows every registered command in every window unless told otherwise. `build.rs` will declare them through `AppManifest::commands`, and one capability file grants them to the `main` window only.
3. **No filesystem, shell or HTTP plugins** are exposed to the interface.
4. **Previews use a custom scheme**, `sorty-preview://<id>`, instead of Tauri's asset protocol. The asset protocol works from path patterns; ours serves only indexed files, read-only, with range requests for media, a fixed type list and `nosniff`.
5. **Strict content security policy**: no remote origins, inline script, `eval` or frames. `wasm-unsafe-eval` is allowed because the PDF library's image decoders are WebAssembly. The part of that library that runs scripts inside PDFs is not shipped. Navigation and new windows are blocked.
6. **Filenames are untrusted text.** Invisible and direction-changing characters are made visible, so a program can't use a hidden right-to-left mark (U+202E) to make its name appear to end in `.pdf`.

## 4. File operations

This is the most important part of the code.

### Lifecycle

```
planned ──► executing ──► done ──► undone
               │
               ├──► failed        (nothing changed)
               └──► needs_review  (outcome unclear after a crash)
```

1. Resolve the ID; confirm the path is still inside a permitted folder.
2. Compare the file's identity, size and modified date with the index.
3. Commit an `executing` row, with everything needed for recovery, to the journal.
4. Do the operation.
5. Commit the result and the new file state in one transaction.

A lock makes operations run one at a time. That removes races inside Sorty; races with other programs are handled by the calls below, which are chosen because they fail instead of overwriting.

### Move and rename, same volume

The file is opened, checked, and then renamed **through that same open handle** (`SetFileInformationByHandle` with `ReplaceIfExists` off). Another program can't swap the file between the check and the move, and an existing destination makes it fail with both files unchanged. Rust's `std::fs::rename` **replaces the destination** on Windows, so it is banned for user files through clippy's `disallowed-methods`. Same-volume moves preserve the internet security mark (also tested) and allow case-only renames.

### Move to another volume

1. Check free space and the destination's limits (for example 4 GB per file on FAT32).
2. Copy with `CopyFile2` to `.sorty-<operation id>.partial` in the destination folder, failing if it exists.
3. Set the created date, flush, and compare BLAKE3 hashes of source and copy.
4. Record the copy's identity in the journal, then rename it to its final name with the no-overwrite call.
5. Remove the source. It has been locked against changes since step 2.

Step 5 is **the only place Sorty permanently deletes a user's file**, and it happens only after a verified copy exists. `MOVEFILE_COPY_ALLOWED` is not used: Microsoft documents that it can report success while leaving the source behind.

### Trash

Use the Shell's `ITransferSource::RecycleItem`, **not** `IFileOperation::DeleteItem`. The maintained `trash` crate documents why: `DeleteItem` permanently deletes what it can't recycle, silently on network shares, and no flag makes it fail instead. `RecycleItem` leaves the file in place and returns an error.

We call it directly instead of through the crate because the crate discards the recycled item it returns. We need that to restore exactly the right file.

### Undo

| Operation | Reversal | Refused when |
|---|---|---|
| Keep, Later | Restore the previous state | Never |
| Move, Rename | No-overwrite move back | Original name is taken, or a different file is there now. Edits made since the move are kept |
| Trash | Restore the recorded Recycle Bin item | The bin was emptied, or the original name is taken |
| Batch | Undo each item in reverse | Reports per item; never stops halfway silently |

Restoring uses the same handle-based move, straight from the Recycle Bin folder to the original path. The `trash` crate and the Shell check for a conflict first and then move, which leaves a gap; this doesn't. Afterwards the bin's own record of the file (`$I…`) is removed so no broken entry remains.

A file that comes back from another drive has a new identity, so earlier journal entries for it are updated. Otherwise undoing further back would be refused.

### Crash recovery

At launch, each `executing` row is compared with the disk. If only the source exists, it becomes `failed`; if only the destination exists, `done`. Leftover partial files belonging to that operation are removed. A recycled file whose location wasn't recorded yet is found in the bin by its identity. Anything ambiguous becomes `needs_review`: for example, when a verified copy exists but the original wasn't removed yet, both stay. Sorty never guesses. The message for the user comes with the review screen, because until then no operation can be started.

## 5. Indexing

- Plain directory listing on a blocking thread, saving batches of 500 rows. Review can begin after the first batch.
- On Windows, directory listing already returns size, dates and attributes, so files aren't opened during the scan.
- Links and junctions are not followed. OneDrive placeholders are also reparse points, so they are recognized by tag and included.
- `RECALL_ON_DATA_ACCESS` and `OFFLINE` files are marked cloud-only. Nothing reads their contents without a user action, because reading downloads them.
- Unreadable folders are recorded and shown as a count. They don't stop the scan.
- A file moved while a scan is running isn't resurrected by the scan's older listing: rows remember the scan number they were changed in.
- A file that Sorty moves into a folder that is also being reviewed arrives there as kept.
- Folders are rescanned at launch, on request, and when the window regains focus. There is no background watcher in version 1.

**Identity.** Volume serial plus file ID, looked up lazily, with the path as fallback. This keeps a decision attached to a file renamed in Explorer. FAT and some network drives lack stable IDs, so there it falls back to path, size and date.

**Duplicates.** Group by size, then hash the first and last 64 KB, then the full file with BLAKE3. Files are read in fixed-size chunks and can be cancelled. Hashes are cached against size and modified date. Before trashing, both the file and a remaining copy are read again in full; without a verified copy outside the selection, the file stays. Hard links don't count as copies.

**Folders inside folders.** `contents.rs` lists them from the disk, so empty ones and those with only hidden files show up too, and never leaves the added folder: links aren't followed, and a path from the interface is checked against the real location. Sizes add up directory listings, four folders at a time. No file is opened, so nothing is downloaded from OneDrive. They count everything, as File Explorer does, and not only what Sorty has indexed.

**Groups** are worked out by the database from the same expression that sorts the list (`grouping.rs`), so a header can't stand above the wrong files. A test checks every pair of sorting and grouping. The interface turns groups into rows without an entry per row (`layout.ts`). With 100,000 files, grouping takes 0.05 to 0.2 s.

## 6. Data

SQLite through `rusqlite`, bundled, in `%LOCALAPPDATA%`. WAL mode, foreign keys on, `synchronous=FULL` because the journal must survive power loss. One connection behind a lock, never held during file work; numbered migrations. 

```sql
folders    (id, path, include_subfolders, added_at, last_scan_at, scan,
            unreadable, available)
files      (id, folder_id, rel_path, name, ext, size, created_at, modified_at,
            cloud_only, identity, state, state_at,
            first_scan, last_seen_scan, touched_scan)
operations (id, batch_id, kind, status, file_id, previous_state, new_state,
            source_path, source_identity, dest_path, dest_identity,
            size, error, created_at, finished_at)
hashes     (file_id, size, modified_at, hash)
rules      (id, position, name, enabled, folder_id, extensions, name_contains,
            min_size, min_age_days, destination_id)
destinations (id, path, last_used_at)
settings   (key, value)
```

- Indexes: `files(folder_id, state, <sort column>)`, `files(size)`, `operations(created_at)`.
- Paths are stored losslessly. Windows allows names that aren't valid Unicode; those are kept as raw bytes and displayed with replacement characters.
- Filename search compares every name, ignoring case in all scripts. Measured with 100,000 files: search 50 ms, first page of a list 40 ms, jumping near the end of a list sorted by name 0.4 s. Full-text search isn't needed.
- If the database is damaged, it is set aside and a new one created. The user's files don't depend on it.

## 7. Commands

Types are generated from Rust by `ts-rs`, and CI fails if they are out of date. Handlers are asynchronous; disk work runs on blocking threads.

| Area | Commands |
|---|---|
| Folders (built) | `folders_list`, `folder_add` (opens picker), `folder_add_confirmed`, `folder_remove`, `folder_rescan`; `scan` event |
| Review (built) | `review_queue`, `file_decide`, `file_move`, `file_rename`, `file_trash`, `undo`, `redo`, `recovery_report` |
| Files (built) | `file_open` (asks first for programs), `file_reveal`, `text_preview`, `name_check` |
| Destinations (built) | `destination_pick` (opens picker, which can create folders), `destinations_recent` |
| Lists | `files_page`, `files_groups`, `files_ids`, `files_summary`, `files_move`, `files_trash`, `subfolders`, `folder_sizes`, `folder_sizes_stop`, `file_types`; `folder-size` event |
| Activity | `activity_page`, `activity_undo` |
| Duplicates | `duplicates_find`, `duplicates_cancel`, `duplicates_trash`; `duplicates` event |
| Rules | `rules_list`, `rule_save`, `rule_delete`, `rules_plan`, `rules_apply` |
| Settings | `settings_get`, `settings_set`, `folder_set_subfolders`, `data_clear` |

```rust
#[derive(Serialize, TS)]
#[serde(tag = "code", rename_all = "snake_case")]
pub enum AppError {
    NameTaken { suggestion: String },
    FileChanged,
    FileMissing,
    InUse,
    AccessDenied,
    CannotRecycle { reason: RecycleFailure },
    NotEnoughSpace { needed: u64, available: u64 },
    UndoUnavailable { reason: UndoFailure },
    FolderUnavailable,
    Internal { detail: String },
}
```

Errors carry codes and the interface owns the wording. `rules_plan` returns a plan ID, and `rules_apply` accepts only that ID, once, so what runs is exactly what was shown. Actions on several files must send back the count and size the user agreed to, and are refused if either has changed.

**Appearance settings** are read from the web view's storage, so they apply before the first paint, without a flash. That storage is emptied without warning when its files are damaged, so `src/lib/memory.ts` also saves every change to the database, and `window::create` hands the saved values to the page before it runs. At every start, the database counts.

**Interface state.** Rust owns the truth. The interface holds the current file, the next two for preloading, and one page of any list. It never receives the whole index. Decisions wait for the journal commit (a few milliseconds) before the card leaves, so the screen never shows something that didn't happen. Slow cross-drive moves continue as visible jobs.

## 8. Dependencies

Versions are the current stable releases, checked against crates.io and npm on 2026-12-22. All licences are permissive. Exact versions are pinned by lockfiles.

### Rust

| Crate | Version | Reason |
|---|---|---|
| `tauri`, `tauri-build` | 2.13.1, 2.8.1 | App shell. **3.0 is in alpha; stay on 2** |
| `tauri-plugin-dialog` | 2.9.0 | Native folder picker, called only from Rust |
| `tauri-plugin-single-instance` | 2.5.5 | Two instances would compete over the journal |
| `rusqlite` (bundled) | 0.44 | SQLite without a separate install |
| `windows` | 0.101 | Shell, file and window APIs |
| `blake3` | 1.8 | Fast hashing |
| `serde`, `thiserror` | 1.0, 2.0 | Serialization, errors |
| `ts-rs` (tests) | 12.0 | Generated TypeScript types |
| `tempfile` (tests) | 3.27 | Disposable test folders |

### Frontend

| Package | Version | Reason |
|---|---|---|
| `react`, `react-dom` | 19.3 | Specified |
| `typescript` | 7.1 | Specified, strict mode |
| `vite`, `@vitejs/plugin-react` | 8.4, 6.4 | Specified |
| `tailwindcss`, `@tailwindcss/vite` | 4.3 | Specified, driven by our tokens |
| `radix-ui` | 1.9 | Accessible dialogs, menus and tooltips under shadcn/ui |
| `lucide-react` | 1.95 | Icons, imported individually |
| `motion` | 15.0 | Interruptible, velocity-aware drag. Loaded through `LazyMotion` |
| `@tanstack/react-virtual` | 3.15 | Long lists |
| `pdfjs-dist` | 6.5 | PDF pages; loaded on first use |
| `@tauri-apps/api`, `@tauri-apps/cli` | 2.13 | Tauri bridge and build tool |
| `@biomejs/biome` | 2.6 | Formatting and linting |
| `vitest`, `@testing-library/react` | 5.1, 16.3 | Tests |

Components follow the shadcn/ui pattern and use `class-variance-authority` for variants. `clsx` and `tailwind-merge` turned out not to be needed. Packages are added in the stage that first uses them, never before. `zustand` turned out not to be needed: React's `useSyncExternalStore` covers the two small stores.

`sorty-platform` also uses `webview2-com`, in the version Tauri already includes, to lower the web view's memory use while Sorty is in the background.

### Considered and left out

- **ESLint with `typescript-eslint`**: it supports TypeScript below 6.1 and we use 7.1. Biome covers formatting, linting and React hook rules in one tool.
- **`trash` crate**: see section 4. It remains a useful reference.
- **`walkdir`**: version 3 wraps its own file types; the standard library's listing already returns everything needed without opening files.
- **`tracing`**: nothing needs a log yet. To be reconsidered in Stage 6.
- **`tauri-specta`**: its Tauri 2 version is still a release candidate.
- **`notify`** (file watching): not needed without a background watcher.
- **`image` crate**: WebView2 decodes images, and Windows supplies thumbnails.
- **TanStack Query**: the data is local, so its caching isn't needed.
- **Bundled fonts**: Windows 11 includes Segoe UI Variable.
- **`tauri-plugin-window-state`**: a small settings entry does the same.

## 9. Windows decisions

| Topic | Decision |
|---|---|
| Window material | **Mica**, through Tauri's window effects. The underlying library lists no performance problem for Mica but warns of slow resizing with acrylic and blur on some Windows versions |
| In-app glass | CSS `backdrop-filter`, on floating surfaces only. It blurs app content, not the desktop |
| Window as glass | Windows gives apps only a blurred view of what is behind them. For **See-through**, `live_glass.rs` reads the screen without Sorty in it (desktop duplication, with the window excluded from capture) and draws it bent beneath the page with a shader. The picture stays in graphics memory and never reaches the interface. It rests while nothing behind changes or the window is hidden. The price: screenshots leave Sorty out. **Wallpaper**, also the fallback, bends the wallpaper's picture in the page |
| Title bar | Custom. Snap Layouts works through an invisible child window over the maximize button that answers Windows' hit test (`sorty-platform/src/snap_button.rs`). It needs `supportedOS` in the app manifest |
| Long paths | `longPathAware` in `src-tauri/app.manifest`, plus `\\?\` paths in the platform crate. The Shell has its own limits, so Trash is tested separately |
| Shell calls | A dedicated COM thread with a message loop |
| Touchpad | WebView2's swipe-to-go-back is disabled so it can't conflict with review gestures |
| Installer | NSIS, per user, no administrator rights. WebView2 is part of Windows 11 |
| Signing | Unsigned at first; see R6 |

## 10. Future macOS and Linux support

Nothing beyond the current tools is needed: Rust, Tauri and React build for all three systems. The interface carries over almost unchanged. `sorty-platform` needs a version for each system, and a few places in `sorty-core` still use Windows' own file dates and attributes and have to go through it as well.

`sorty-platform` exposes a trait covering recycle, restore, no-overwrite move, verified copy, identity, cloud status, thumbnails, open and reveal. `sorty-core` uses only the trait.

| Capability | Windows | macOS equivalent |
|---|---|---|
| No-overwrite move | `MoveFileExW` | `renamex_np` with `RENAME_EXCL` |
| Trash | `RecycleItem` | `NSFileManager trashItem`, which returns the new location |
| Identity | Volume serial and file ID | Device and inode |
| Thumbnails | Shell image factory | Quick Look |
| Material | Mica | `NSVisualEffectView` |

**Linux:** `renameat2` with `RENAME_NOREPLACE` for moves, the FreeDesktop trash (whose format is public, so exact restore is simpler than on Windows), device and inode for identity, and plain surfaces instead of Mica. Its web view, WebKitGTK, is slower and varies by distribution.

**The glass** relies on SVG filters inside `backdrop-filter`, which only Chromium-based web views support. On macOS and Linux it falls back to blur and tint, unless macOS uses the system's own glass.

**macOS builds** need a Mac. GitHub's free build machines for public repositories include them.

Costs to expect: Safari's engine supports different media formats, shortcuts use Command, folder access needs permission prompts, and distribution outside the App Store needs a paid Apple developer account. That last point conflicts with the free-only rule and would need a decision.

The trait is written for what Windows needs now. No macOS code is stubbed.

## 11. Quality

- **Core tests** run against real temporary folders: conflicts, locked files, read-only files, long and unusual names, a file changing mid-operation, and a full disk through an injected failure.
- **Crash tests** stop the process at each step of the lifecycle and check that recovery is correct.
- **Recycle Bin tests** use only files the test created. They run separately from the default suite because they touch the real bin.
- **Interface tests** cover gestures, shortcuts and focus.
- **App tests** (`tools/app-test`) drive the real app with real files, mouse and keys. They run on a developer's Windows PC, not on GitHub.
- **Checks on every stage:** `cargo fmt`, `cargo clippy -D warnings`, `cargo test`, `tsc`, `biome check`, `vitest`. Independent checks run in parallel.
- **Test data** is generated by a script, never taken from the user's folders.

## 12. Implementation plan

Each stage ends with passing checks, a working build and a short report. The next one starts after your approval.

| Stage | Work | Done when |
|---|---|---|
| **1. Architecture** | These documents | Approved |
| **2. Design foundation** | Project setup, tokens, window, sidebar, base components. **Spikes:** Mica with a custom title bar, Snap Layouts, glass at 240 Hz | Shell runs in both themes, resizes smoothly, and works by keyboard. Unbuilt screens are left out, not faked |
| **3. File engine** | Platform crate, indexing, database, journal, move, rename, trash, undo, recovery. **Spikes:** exact restore, OneDrive | Every safety requirement (D1 to D9) has a passing test |
| **4. Review** | Queue, gestures, shortcuts, previews, undo, progress | A real folder can be reviewed from start to finish |
| **5. Advanced** | Browser, search, filters, duplicates, rules, activity, settings | Each works end to end; list and search measured at 100,000 files |
| **6. Quality** | Failure cases, accessibility, performance measurements, visual pass, installer | Targets measured and recorded; installer tested on a clean Windows account |

The file engine comes before the review screen because the review screen's promises depend on it.

## 13. Risks and limitations

| # | Risk | Impact | Response |
|---|---|---|---|
| R1 | Restoring from the Recycle Bin without any overwrite window is not well documented | Undo of Trash | **Resolved in Stage 3.** It relies on how Windows names files in the bin (`$R…`/`$I…`), stable since Vista but not formally documented; if that changed, undo would refuse, not misbehave |
| R2 | OneDrive files download when read | Unwanted downloads and disk use | Detected from attributes; scanning never opens files. Still to be tested with a real online-only file |
| R3 | Custom title bar can lose Snap Layouts | Feels non-native | **Resolved in Stage 2.** If the helper window can't be created, the drawn button still works |
| R4 | Glass costs GPU time, more so at 240 Hz and on weak hardware | Dropped frames | At most two glass surfaces at once; never animate blur; solid fallback |
| R5 | WebView2 uses several processes and a large share of memory | Memory target | Stage 2 release build, nearly empty: 128 MB private memory in 7 processes, of which Sorty itself is 4 MB. Stage 4: about 250 MB while reviewing photos once the window has been switched away from. **Open:** a first long stretch can reach about 630 MB. It's bounded, and nearly all of it is the web view's graphics process keeping recently drawn pictures; Sorty's own page holds 6 MB. Graphics flags made no difference. Photos are now decoded at window size, and the web view is asked to release memory when Sorty loses focus. To be looked at again in Stage 6, also on other graphics hardware |
| R6 | An unsigned installer triggers a SmartScreen warning | Trust when sharing the app | Fine for your own use. Certificates generally cost money, so it's your decision before distribution |
| R7 | Video, HEIC and RAW depend on installed codecs | Uneven previews | Windows' own thumbnail or icon is shown instead; bundling codecs would add size and licensing problems |
| R8 | Permissions aren't fully preserved when moving between drives | Shared folders | Documented; matches Windows' own behavior |
| R9 | Network drives lack a Recycle Bin and may lack stable file IDs | Trash unavailable there | Refuse Trash with an explanation; Move still works |
| R10 | Tauri 3 is in alpha | Future migration | Core doesn't depend on Tauri |
| R12 | This PC has one drive, so moves between drives are tested by forcing the copy path | Real USB and network drives may differ | Test with a USB stick before release |
| R11 | Another program can change files at any moment | Wrong file affected | Pre-checks shrink the gap and no-overwrite calls prevent loss. A very small window can't be removed entirely |

**Liquid Glass.** Apple's material refracts and responds to content through a native renderer. Sorty uses blur, tint and edge light to get similar layering. It's an original interface and won't be described as Apple's.

## 14. Development tools

None of these become part of the app. Repositories were checked for existence, licence and recent activity on 2026-12-22. The two marked Install were reviewed and added to `.claude/skills` in Stage 2. The others have not been reviewed.

| Tool | Category | Reason |
|---|---|---|
| [Emil Kowalski's skills](https://github.com/emilkowalski/skills) | **Install** | MIT, active. Focused on interface motion, which matters most in the review screen |
| [Impeccable](https://github.com/pbakaus/impeccable) | **Install** (guidance only) | Apache-2.0, active. Its launcher downloads a prebuilt program into the user folder, so only the written guidance was added, without scripts or hooks |
| [shadcn MCP](https://github.com/shadcn-ui/ui) | Optional | The command-line tool already adds the few components needed |
| [Ponytail](https://github.com/DietrichGebert/ponytail) | Optional | MIT. Discourages excess code; the project rules already do |
| unslop | Optional | Already available here. Useful for interface wording |
| Brand identity (`brand-md`) | Optional | Already available here. Useful if the product gets a full brand |
| [Stageshow](https://github.com/benjitaylor/skills) | Optional | Product demos, so only relevant at launch. GitHub detects no licence |
| [21st.dev Magic MCP](https://github.com/21st-dev/magic-mcp) | Requires credentials | Needs an API key, and generation is reported as paid. Also encourages generic components |
| PostHog MCP | Unnecessary | Analytics. Sorty has no telemetry. |
| Awwwards | Unnecessary | A gallery website, not a tool. Mostly marketing pages |
| [Taste](https://github.com/Leonxlnx/taste-skill) | Unnecessary | Aimed at landing pages and portfolios; overlaps with Impeccable |
| [Oil UI](https://github.com/oil-oil/oil-ui) | Unnecessary | Overlaps with Impeccable; has a paid tier |
| [Dimensional Drawing](https://github.com/enesozturk/dimensional-drawing) | Unnecessary | Makes technical-drawing illustrations of components |
| [Cinetic](https://github.com/Leonxlnx/cinetic) | Unnecessary | Makes launch videos |
| [Reanimate](https://github.com/NiazMorshed2007/reanimate) | Unnecessary | Recreates existing animations; large dependencies |
| Agent Skills | Unnecessary | The file format skills use; nothing to install |
| Motionmaxxing | Unnecessary | No project by this name found. Send a link if you have one |
| Google EGM | Unnecessary | No tool by this name found. Send a link if you have one |

None of the listed tools is incompatible.

## Mac, Linux and Sorty Light

This section replaces earlier remarks that Mac and Linux aren't supported.

- **`sorty-platform/src/unix`:** the same promises as on Windows. Renames that refuse to replace (`renameat2`, `renamex_np`), the freedesktop.org trash on Linux and Finder's own call on a Mac.
- **Weaker than on Windows:** files are moved by path, so another program could swap one in the instant after the check, and there is no lock that every program respects. Contents are compared before an original is removed.
- **Tested:** the engine's tests and the app itself on Ubuntu 24.04. The Mac code has only been type-checked, never run.
- **Sorty Light:** `vite build --mode light` and the `light` feature leave out glass, effects, the PDF reader and the other icons. It has its own name and data.
