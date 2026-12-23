# Sorty: product specification

Status: approved 2026-12-22. "Sorty" is a working name taken from the project folder.

## 1. The product

Sorty is a Windows 11 desktop app for clearing out folders. You pick a folder and go through its files one at a time, like an inbox. Each file gets a decision, the next one appears, and the count goes down until the folder is done.

It solves one problem: folders such as Downloads fill up because Explorer shows everything at once and asks for nothing. Reviewing one file at a time, with a preview, makes each decision small.

### Principles

1. **The user's files come first.** When speed or looks conflict with file safety, safety wins.
2. **Every action can be undone, or it says beforehand that it can't.**
3. **Offline and private.** No account, network access, telemetry or AI.
4. **The file is the interface.** The preview gets the space and the controls stay quiet.
5. **Nothing happens on its own.** Rules and duplicate detection propose changes; the user applies them.

### Not in version 1

- Permanent deletion, in any form
- Background watching, tray icon or launch at startup
- Editing file contents, tags or cloud sync
- Reviewing folders as items (folders are containers; only files are reviewed)
- Rules that trash files or run automatically
- macOS build (the engine is designed for it; see ARCHITECTURE.md, section 10)

## 2. Review model

### Decisions

"Later" and "Skip" are easy to confuse, so they are defined precisely:

| Action | Meaning | File on disk | Leaves the inbox? | Comes back |
|---|---|---|---|---|
| **Keep** | Reviewed; it belongs here | Unchanged | Yes | Only if the user resets it |
| **Later** | Not deciding today | Unchanged | Yes, into the Later list | When the user opens Later |
| **Skip** | Not deciding right now | Unchanged | No | At the end of this session's queue |
| **Move** | It belongs somewhere else | Moved | Yes | Through undo |
| **Trash** | Not wanted | In the Recycle Bin | Yes | Through undo |

Skip is not saved as a decision. If only skipped files remain, Sorty says so and offers to go through them again.

### States of a file

`pending` → `kept` | `later` | `moved` | `trashed`. Undo returns the file to its previous state. A file that disappears outside Sorty becomes `missing` and is dropped from the queue without an error dialog.

### Input

| Action | Gesture | Keys | Button |
|---|---|---|---|
| Keep | Drag right | `→` or `K` | Yes |
| Later | Drag left | `←` or `L` | Yes |
| Skip | Drag up | `↑` or `S` | Yes |
| Trash | None, deliberately | `Delete` | Yes |
| Move | None | `M` | Yes |
| Rename | None | `F2` | Yes |
| Undo / Redo | None | `Ctrl+Z` / `Ctrl+Y` | Yes |
| Play or pause media | None | `Space` | Yes |
| Search | None | `Ctrl+F` | Yes |
| Shortcut list | None | `?` | Yes |

Rules:

- Dragging works with mouse, touch and pen. Two-finger touchpad swipes are left out: their inertia can trigger twice, and that can't be ruled out without testing on real touchpads.
- With touch, a drag that starts on a video player or a scrolling document belongs to it. The rest of the card still swipes.
- A drag commits past 28% of the card's width (22% of its height for Skip) or on a fast flick. Below that it returns to rest. The action's name shows during the drag, and changes state at the point where release will commit.
- Trash has no gesture, so a stray swipe can never remove a file.
- Single-letter keys are off while a text field has focus. Arrow keys belong to a media or PDF control while it has focus.
- An Undo offered in a message disappears as soon as anything else happens, so it can never undo a different action than the one it names.
- Input is locked while a file operation runs, so holding `Delete` cannot trash a run of files. Key auto-repeat is ignored for every decision.

## 3. Screens

**Main window.** Default 1200 × 780, minimum 880 × 600. Sidebar on the left, content on the right.

**Sidebar.** Search, the review folders with their remaining counts, then Later, Duplicates, Rules and Activity. Settings sits at the bottom.

**Review inbox.** The file preview, its name and location, a metadata panel that can be hidden, the action bar, and progress ("38 of 214 reviewed"). This is the home of the product.

**Folder browser.** Opened with "Show as list". The same files as a virtualized list with folder navigation, sorting, extension filters and multi-select. "Review from here" starts a review on the current filter.

**Later.** Files set aside, reviewed as a queue, folder by folder. Pressing Later again leaves a file set aside and moves on.

**Duplicates.** Groups of identical files with the space they take. The user picks what to trash; at least one copy in every group is always protected.

**Rules.** An ordered list. Each rule has conditions and a destination, and a preview of what it would affect.

**Activity.** Every operation with its time, result and an Undo control where undo is still possible.

**Settings.** Theme, transparency, trash confirmation, default sort, include subfolders, hidden files, and clearing Sorty's own data.

### States every screen must handle

- **Empty.** First run: one sentence and an "Add folder" button. Finished review: what was kept, moved and trashed, and the space moved to the Recycle Bin.
- **Loading.** Nothing for the first 150 ms, then a quiet placeholder. Indexing shows a running count and review can start before it finishes.
- **Error.** What happened, whether the file is safe, and what to do next. For example: "Couldn't move report.pdf. Another app is using it. The file hasn't moved." with Try again.

## 4. Requirements

### A. Folders

- A1. Add folders through the native Windows folder picker. More than one can be added.
- A2. Subfolders are included by default and can be turned off per folder.
- A3. Sorty indexes only folders the user added. Drive roots, the Windows folder, Program Files and AppData are refused with an explanation. A user profile root needs explicit confirmation.
- A4. Removing a folder from Sorty never touches its files.
- A5. A folder inside one already added is not indexed twice; Sorty offers to open it there instead.
- A6. Folders on disconnected drives stay in the list as unavailable.

### B. Previews

| Type | Version 1 | Notes |
|---|---|---|
| Images | PNG, JPEG, GIF, WebP, AVIF, BMP, ICO, SVG | SVG is shown as an image, so scripts inside it can't run |
| HEIC, RAW | Windows thumbnail if a codec is installed | Otherwise details only |
| PDF | Page view with scrolling | Scripts and external links are off |
| Text and code | First 256 KB, as plain text | HTML is shown as source and never rendered |
| Video | MP4 (H.264), WebM | Other formats depend on Windows codecs |
| Audio | MP3, M4A, WAV, FLAC, OGG | Plays only when asked |
| Office and others | Windows thumbnail if available | Otherwise icon and details |

- B1. Media never plays automatically.
- B2. An unsupported or damaged file shows its icon and details, and every action still works.
- B3. A OneDrive file that isn't on this PC is never downloaded just to preview it. Sorty shows the thumbnail Windows already has and a "Download and preview" button.
- B4. Sorty never runs a file. "Open" and "Show in Explorer" are explicit commands; Open asks first for programs, scripts, installers and shortcuts.

### C. Organizing

- C1. Move offers recent destinations first, then the folder picker, and can create a folder.
- C2. Rename keeps the extension unless the user edits it, and warns when it changes. Invalid Windows names are rejected as they are typed.
- C3. Sort by modified date, created date, size, name (natural order) and type.
- C4. Filter by extension; search by filename. Both work across all added folders.
- C5. Duplicates are exact matches by content. Before one is trashed, it's compared again, and it goes only if an identical file outside the selection is still there. Hard links to the same data are not counted as duplicates.
- C6. Rule conditions: extension, name contains, at least a size, unchanged for a number of days, folder. At least one is needed. Rules look at undecided files only. Rule result: move to a folder. Rules are previewed, then applied as one batch that can be undone.

### D. Safety

These are acceptance criteria. Each needs an automated test.

- D1. Sorty never overwrites a file, even if another program creates one with the same name mid-operation.
- D2. On a name conflict, the user chooses Keep both ("report (2).pdf") or Cancel. There is no Replace.
- D3. Trash uses the Recycle Bin or fails. If Windows can't recycle a file (for example on a network drive), nothing happens to it and Sorty explains why.
- D4. Before acting, Sorty checks that the file is still the one shown (identity, size and modified date). If not, it refreshes instead.
- D5. Every operation is written to the journal before the disk is touched. After a crash, Sorty works out what happened and reports anything unresolved.
- D6. Moving to another drive copies, verifies the content, and only then removes the original.
- D7. Undo checks before acting. If the original location is taken or the Recycle Bin was emptied, it says so and changes nothing. Edits made to a moved file since then are kept.
- D8. Anything that affects more than one file asks for confirmation with the count and total size.
- D9. Moving a file keeps its modified and created dates, and its "downloaded from the internet" security mark where the destination format supports it.

**Trash confirmation.** A single file is trashed without a dialog, because it is recoverable and an Undo message appears at once. A setting turns on confirmation for every file. Batches always confirm.

**Undo reach.** `Ctrl+Z` steps back through the current session, including Keep and Later. Older file operations can be undone from Activity while the file is still where Sorty put it.

### E. Accessibility

- E1. Everything works with the keyboard alone, with visible focus.
- E2. Screen readers announce each new file and the result of each action.
- E3. Text contrast is at least 4.5:1, and controls at least 3:1, including on glass.
- E4. Windows settings for reduced motion, transparency, contrast themes and text size are respected.
- E5. Color is never the only signal.

## 5. Performance targets

These are targets, not results. They will be measured in Stage 6 with a release build on this machine, and the results recorded.

| Measure | Target |
|---|---|
| Launch to usable window (warm) | under 800 ms |
| Index 50,000 files on local SSD | under 3 s, with the first file reviewable under 300 ms (Stage 3: 0.4 s and 10 ms) |
| Decision to next file visible (preloaded image) | under 100 ms (Stage 4: 18 ms for 12-megapixel photos) |
| Drag and transitions | No dropped frames at 60 Hz; 240 Hz checked on this display (Stage 4: 4.4 ms at the 99th percentile) |
| Memory, idle, including WebView2 processes | under 250 MB |
| Memory after reviewing 500 images | Returns to within 50 MB of idle (Stage 4: **not met yet**, see ARCHITECTURE.md, R5) |
| Installer | under 15 MB |

This machine is far faster than a typical PC, so results here will be treated as a best case. A pass with CPU throttling is part of Stage 6.
