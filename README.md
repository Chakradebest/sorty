# Sorty

Clear out a messy folder one file at a time. Sorty shows you each file with a
preview, you decide, and the next one appears. For Windows, Mac and Linux.

![A photo sliding under Sorty's glass sidebar](docs/sorty.png)

- **Decide quickly.** Drag right to keep, left for later, up to skip. Or use the
  arrow keys, `M` to move, `Delete` to trash and `Ctrl+Z` to undo.
- **Throw files into folders.** Drop a file on a folder below it, or press its number.
  Sorty notices where each kind of file goes and points out the likely one.
- **See what it is.** Photos, PDFs, video, audio and text, without opening
  another app.
- **See where the space went.** Every folder inside a folder shows its full size. Open
  it to go deeper, and sort or group everything the way you like.
- **Tidy in bulk.** Search, filter, find true duplicates by content, and write
  rules that show what they would move before they move it.
- **Nothing gets lost.** Files go to the Recycle Bin, never straight to
  deletion. Sorty never overwrites a file, and works out what happened if it was
  interrupted.
- **Private.** Works offline. No account, no telemetry, no AI.
- **Yours.** 25 themes, your own colors for the app and for each folder, 32 app icons,
  and liquid glass you can shape with sliders, or plain surfaces if you prefer.

> **Early software.** It is tested carefully, but by few people so far. Try it on
> a folder of copies first.

## Install

[**Download Sorty**](../../releases/latest) and pick the file for your
computer:

| Your computer | File ending in |
|---|---|
| Windows 11 or 10 | `x64-setup.exe` |
| Mac, macOS 14 or later | `universal.dmg` |
| Linux, any | `amd64.AppImage` |
| Linux, Ubuntu or Debian | `amd64.deb` |

**Sorty Light** is a smaller download without glass, effects and the PDF reader.

Sorty isn't signed, so your computer warns you the first time. On Windows, choose
**More info**, then **Run anyway**. On a Mac, open **System Settings, Privacy &
Security** and choose **Open Anyway**. An AppImage has to be allowed to run as a
program in its **Properties**.

The liquid glass bends light only on Windows. Mac and Linux show a frosted version,
and both are newer and less tested. Phones and tablets aren't supported.

## Build

On Windows you need [Rust](https://rustup.rs) 1.95 or later, [Node.js](https://nodejs.org)
22.12 or later, and the
[Visual Studio C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/).

```powershell
npm install
npm run tauri dev      # run with live reload
npm run app            # build the app and its installer
npm run app:light      # the same for Sorty Light
```

See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) for the whole workflow, and
[CONTRIBUTING.md](CONTRIBUTING.md) for tests and checks.

## How it's built

A Rust engine does everything that touches files. The interface is React in a
[Tauri](https://tauri.app) window, and can only refer to files by number, never by
path. Start with [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md);
[docs/PRODUCT_SPEC.md](docs/PRODUCT_SPEC.md) and
[docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) cover what it does and how it looks.

Everything specific to one system is in one crate, `sorty-platform`.

## License

[MIT](LICENSE). The libraries it includes have their own licenses, listed in
[THIRD_PARTY.md](THIRD_PARTY.md).
