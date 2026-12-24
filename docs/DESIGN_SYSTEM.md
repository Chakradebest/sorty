# Sorty: design system

Status: approved 2026-12-22, updated at the end of Stage 5. The values live in `src/styles/tokens.css`, and `tokens.test.ts` checks the contrast rules below. Components use tokens only; a raw color, size or duration in a component is a defect.

## 1. Direction

**A quiet desk with one thing on it.** The current file is the only prominent object. Everything else is background until needed.

- **Neutral by default.** The interface is graphite and white, so the user's files supply the color.
- **Primary buttons are ink, not blue.** Accent color is kept for focus, selection and links.
- **Decision colors appear only during a decision**: on the action icons and while dragging.
- **Glass means "floating above".** If a surface isn't above other content, it isn't glass.
- **Native manners.** Segoe UI Variable, Windows 11 corner sizes, Mica, standard window buttons and Windows shortcuts.

## 2. Color

| Token | Light | Dark | Use |
|---|---|---|---|
| `canvas` | `#F3F4F6` | `#17181B` | Window fallback when Mica is off |
| `surface` | `#FFFFFF` | `#26282D` | Content area |
| `raised` | `#FFFFFF` | `#2E3137` | Menus, dialogs, glass tint |
| `text` | `#16181D` | `#F2F3F5` | Primary text |
| `text-2` | `#4E545F` | `#B6BAC2` | Secondary text |
| `text-3` | `#626874` | `#9A9FA9` | Tertiary text; not on glass |
| `line` | `rgb(16 20 30 / .09)` | `rgb(255 255 255 / .08)` | Decorative dividers |
| `control-line` | `#7E8490` | `#7C818B` | Borders of inputs and checkboxes |
| `hover` | `rgb(16 20 30 / .05)` | `rgb(255 255 255 / .06)` | Hover fill |
| `pressed` | `rgb(16 20 30 / .09)` | `rgb(255 255 255 / .04)` | Pressed fill |
| `primary` / `on-primary` | `#16181D` / `#FFFFFF` | `#F2F3F5` / `#16181D` | Main button |
| `accent` | `#1F5FD0` | `#82B1FF` | Focus, selection, links |
| `keep` | `#1B7340` | `#5CCB8B` | Keep |
| `later` | `#855600` | `#E2B04A` | Later |
| `trash` | `#B92D27` | `#FF8A80` | Trash, errors |

Skip and Move are neutral.

### Measured contrast

Calculated with the WCAG formula. Lowest result across `canvas`, `surface` and `raised`:

| | Light | Dark | Required |
|---|---|---|---|
| `text` | 16.1 | 11.7 | 4.5 |
| `text-2` | 6.9 | 6.7 | 4.5 |
| `text-3` | 5.1 | 4.9 | 4.5 |
| `accent` | 5.3 | 6.0 | 4.5 |
| `keep` / `later` / `trash` | 5.3 / 5.7 / 5.5 | 6.4 / 6.5 / 5.7 | 4.5 |
| `control-line` | 3.4 | 3.3 | 3.0 |

## 3. Materials

| Material | Recipe | Where |
|---|---|---|
| **Mica** | Windows system material | Window background: title bar and sidebar |
| **Solid** | `surface`, 1 px `line` | Content area, lists, forms, dialogs |
| **Clear glass** | Refracting edge, tint behind text | Action bars, toasts, the label while dragging |
| **Frosted glass** | The same, with more blur and tint | Menus, which hold small text |
| **Scrim** | `rgb(10 12 16 / .32)`, no blur | Behind dialogs |

**How the glass works.** It behaves like a lens, not like a blurred panel. `<Glass>` draws a map of how a rounded glass edge bends light (Snell's law for a squircle-shaped rim, in `lens.ts`), and an SVG filter moves what's behind the pane accordingly. Red and blue bend slightly differently, which gives the rim its faint color. A thin light line runs around it, brightest at the top left and bottom right.

**Something to look through.** Photos fill the whole card, with a soft glow of their own colors around them, so the glass always has something to bend. Documents and text scroll beneath it. Players stay clear of it, because their controls are at the bottom.

**It adapts.** Over bright content the glass takes the light theme, over dark content the dark one, whatever the app's theme is. The preview reports how bright its top and bottom are (`tone.ts`).

**It stays readable.** The rim is completely clear, because no text is there. Behind text there's a soft tint that alone guarantees contrast over pure black and pure white. `tokens.test.ts` checks this in both themes:

- On clear glass, text uses `text` only. `keep`, `later` and `trash` are for icons (3:1).
- On frosted glass, `text-2` is allowed as well (4.5:1).
- No more than two panes at a time where it can be avoided. The filter itself is never animated.

**Fallback.** If transparency is off in Windows or Sorty, or a contrast theme is on, Mica becomes `canvas` and glass becomes solid `raised`. In contrast themes, system colors replace all tokens. Filled controls carry a transparent border, which Windows makes visible there. The layout doesn't change.

## 4. Typography

`"Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif`. Sizes of 20 px and up use `Segoe UI Variable Display`. Text previews use `"Cascadia Mono", Consolas, monospace`.

| Token | Size / line | Weight | Use |
|---|---|---|---|
| `title` | 20 / 28 | 600 | Screen title, empty-state title |
| `file-name` | 18 / 24 | 600 | Current file |
| `body` | 14 / 20 | 400 | Default |
| `body-strong` | 14 / 20 | 600 | Buttons, selected items |
| `caption` | 12 / 16 | 400 | Metadata labels, hints |
| `mono` | 13 / 20 | 400 | Text previews |

- 20 px is the largest size in the app and 12 px the smallest.
- Sentence case everywhere, with no all-caps labels.
- Counts, sizes and dates use tabular figures.
- Long filenames are shortened in the middle, so the extension stays visible. The full name is in the metadata panel.
- Sizes are in `rem` so that Windows text scaling works.

## 5. Space, shape and depth

**Spacing** (px): 2, 4, 8, 12, 16, 24, 32, 48. Related items 8, groups 16, regions 24.

**Radius:** 4 for small controls and tags, 6 for buttons, inputs and list rows, 8 for menus and the content area, 12 for the file card, menus and dialogs. Glass bars and toasts are capsules. A nested corner equals the outer radius minus the padding. The window's own corners are drawn by Windows.

**Shadow:**

| Token | Light | Dark |
|---|---|---|
| `shadow-card` | `0 1px 2px rgb(16 20 30/.06), 0 8px 24px rgb(16 20 30/.08)` | `0 1px 2px rgb(0 0 0/.3), 0 8px 24px rgb(0 0 0/.28)` |
| `shadow-float` | `0 2px 6px rgb(16 20 30/.08), 0 16px 40px rgb(16 20 30/.14)` | `0 2px 6px rgb(0 0 0/.35), 0 16px 40px rgb(0 0 0/.4)` |

Only the file card and floating surfaces cast shadows.

**Icons:** Lucide, 16 px with a 1.5 px stroke in lists and buttons, 20 px in the action bar. 32 px only in empty states. Icons take the text color. Icon-only buttons need a label and a tooltip that shows the shortcut.

## 6. Layout

```
┌─────────────────────────────────────────────────────────────┐
│ Sorty                                             —  □  ✕   │ 40, Mica
├──────────────┬──────────────────────────────────────────────┤
│ Search       │ Downloads           38 of 214      Undo   ⓘ  │ 48
│              │ ┌────────────────────────────┐               │
│ Folders      │ │                            │  Type         │
│  Downloads 176│ │                            │  Size         │
│  Desktop   12│ │        file preview        │  Modified     │
│  + Add folder│ │                            │  Created      │
│              │ │                            │  Location     │
│ Later      9 │ │  ┌──────────────────────┐  │               │
│ Duplicates   │ │  │ Later Skip Move 🗑 Keep│  │               │
│ Rules        │ └──┴──────────────────────┴──┘               │
│ Activity     │ Invoice-2026-11.pdf                          │
│              │ Downloads › Receipts                         │
│ Settings     │                                              │
└──────────────┴──────────────────────────────────────────────┘
   232, Mica       Solid content area               280, optional
```

(The trash symbol above is only for the sketch. The app uses the Lucide icon.)

- The content area sits on Mica with an 8 px top-left radius, following Windows 11 apps.
- Metadata is a plain two-column list, without boxes.
- Below 1040 px the metadata panel hides, and opens over the content on request.
- Players and icons stay clear of the action bar. Photos, text and PDF pages run beneath it.
- **Later is on the left and Keep on the right, matching their swipe directions and arrow keys.**
- Trash is separated from Keep by extra space.
- The next file's edge is not shown behind the card. A fake stack would be decoration.

## 7. Interaction states

| State | Treatment |
|---|---|
| Hover | `hover` fill |
| Pressed | `pressed` fill; no scaling |
| Focus (keyboard) | 2 px `accent` ring with a 2 px gap, never removed |
| Selected | `hover` fill, `body-strong`, 3 px accent bar on the left in the sidebar |
| Disabled | 40% opacity, with a tooltip explaining why |
| Busy | Label stays, spinner replaces the icon after 150 ms, width doesn't change |
| Error | `trash` icon and a message next to the cause |

Targets are at least 32 × 32 px, and 40 px high in the action bar.

## 8. Motion

Motion shows where something went. It never delays the next action.

| Token | Value | Use |
|---|---|---|
| `instant` | 80 ms | Hover, pressed |
| `quick` | 140 ms | Menus, tooltips, toasts |
| `standard` | 200 ms | Panels, file entering |
| `ease-out` | `cubic-bezier(.23, 1, .32, 1)` | Entering and leaving |
| `spring-card` | stiffness 520, damping 42, mass 1 | Card returning or being thrown |

- **Drag:** the card follows the pointer exactly, with up to 3° of rotation. Release continues from the pointer's velocity.
- **Label:** while dragging, the action's name appears at 60% opacity and turns solid where letting go would do it.
- **Decision:** Keep leaves right, Later left, Skip up, Move and Trash fade down slightly. The next file fades in over `standard`. Input is accepted as soon as the file is ready, without waiting for the animation.
- **Undo** brings the file back from the side it left.
- Only `transform` and `opacity` are animated.
- **Keyboard decisions don't animate.** They repeat hundreds of times, and any movement would feel like lag.
- **Nothing eases in.** A slow start delays the moment the user is watching.
- **Reduced motion:** all movement becomes an 80 ms fade. Dragging still follows the pointer.

## 9. Components

Built once in `src/components`: Button (primary, neutral, quiet, danger), IconButton, TextField, Checkbox, Switch, Select, Menu, Modal, ConfirmDialog, Glass, Tooltip, Toast, SidebarItem, EmptyState, InlineError, Progress. Lists that can be long go through `FileTable`, which draws only the visible rows.

Conventions:

- Components follow the shadcn/ui pattern (Radix for behavior, `cva` for variants) but are written against our tokens. Tailwind's default colors, sizes and shadows are switched off, so an off-system class doesn't compile.
- Every component in every state is in the Components screen, which exists only in development builds.
- A component gets a variant only when two real screens need it.
- One primary button per screen.
- In dialogs, the safe choice has initial focus. The confirming button names the action: "Move 12 files to Recycle Bin", not "OK".
- Toasts report results. Errors needing a decision appear inline or in a dialog.
- Toasts appear at the bottom right, clear of the action bar. Undo toasts stay for 8 seconds, pause on hover or focus, and are announced to screen readers. They go away as soon as another action makes them outdated.
- Cards are used only for the file under review.

## 10. Wording

Plain, short and specific. Say what happened, then what can be done.

| Instead of | Write |
|---|---|
| "Oops! Something went wrong" | "Couldn't move report.pdf. Another app is using it." |
| "Are you sure?" | "Move 12 files (48 MB) to the Recycle Bin?" |
| "Success!" | "Moved to Invoices" |
| "Delete" | "Move to Recycle Bin" |

No exclamation marks or emoji. Sorty says "Couldn't", never "You can't".

## 11. Review checklist

A screen is done when it:

- [ ] uses only tokens
- [ ] has been checked in light, dark, contrast theme and with transparency off
- [ ] works at 880 × 600, and at 100%, 150% and 200% scaling
- [ ] works by keyboard alone, with visible focus
- [ ] has its empty, loading and error states
- [ ] handles a 200-character filename and a right-to-left filename
- [ ] respects reduced motion

## Themes, icons and liquid behavior

This section replaces any earlier color values, breakpoints and glass numbers that differ from it.

- **Themes:** 24, in six groups (`src/themes/themes.ts`). A group sets corners, text size, contrast and title font; a theme sets the grays, accent and window frame. Keep, Later and Trash keep their colors in every theme. `themes.test.ts` checks contrast in light and dark.
- **Icons:** 32, drawn by `tools/icons/draw.mjs` (`npm run icons`). Each also needs an `.ico` in `src-tauri/icons/choices`, made with `tauri icon`. The choice changes the window and its taskbar button, not the exe or pinned shortcuts.
- **Glass bar:** a droplet flows to the button in use, swells when pressed, and goes to the action a dragged file would trigger. Menus grow out of their button, except when opened from the keyboard. Reduced motion turns this off.
- **Clarity:** the area beneath the bar is measured for photos, and the bar gets the least tint that keeps labels at 4.5:1. Elsewhere, and during a drag, it gets the full tint.
- **Narrow windows:** use `narrow:`, which follows the theme's text size, instead of a media query.

## Liquid glass everywhere

Follows what Apple describes in its WWDC25 session "Meet Liquid Glass", rebuilt from that description.

- **Layers:** colors of the current photo or theme at the back (`ambient.tsx`), content above them, panes of glass on top. The sidebar, top buttons, folder row, details, dialogs, menus, tips and the button bar are panes; buttons, fields and switches only imitate them.
- **Behavior:** glass bends into view instead of fading, flexes when pressed, lights up from the pointer, and steps back when the window loses focus. The droplet can be slid along the bar.
- **Cost:** a real lens over a large pane takes most of a frame. Panes marked `panel` have one only while a file is dragged beneath the sidebar.
- **Settings:** light, refraction, depth, dispersion, frost and splay, as in Figma; clarity; and what is behind the window. Frosted and Solid replace glass altogether.
- **Frost:** every `<Glass>` names its `part`, and each part can have a frost of its own. The shared slider replaces them all. Frost blurs, and makes large panes milkier.
- **Controls:** switches, sliders and the marker of what is selected are one drop of glass (`flow.tsx`, `switch.tsx`, `slider.tsx`): solid at rest, a lens while moving. The marker's whole journey is worked out first (`spring.ts`) and handed to the browser, so building a page can't make it stutter. Lenses over labels bend little and never split colors. `data-liquid` lets anything pressable swell, stretch and spring back (`liquid-touch.ts`).
- **Entrances:** whether something animates in is settled once, when it appears. Never tie it to `data-input` in CSS: it would replay on the first click after typing and move what is being clicked.
- **Window background:** the photo's colors; the wallpaper, bent by the whole window (`desktop-glass.tsx`); or what is really behind it, live (`live-glass.tsx`, drawn by `live_glass.rs`). Both use every glass setting.
- **Sounds:** `glass-sounds.ts` calculates water drops and a singing bowl. Keep them soothing: soft starts, nothing above 2 kHz, one open scale, a quiet long tail. Off by default.
- **Compact sidebar:** round icons only. Names come in tips, folders show their initial, and search opens beside it, so the layout never moves.
- **Own colors:** main, accent and folder colors go over any theme (`personal.ts`), adjusted until text on them is readable.
- **Contrast:** `themes.test.ts` covers text over any photo. A see-through window can't promise it, so quiet text gets stronger there, and the setting says so.
- **Mac and Linux:** their web views can't bend a backdrop, so they blur it.

## Playful sorting

Files fly into the button or folder used, runs of decisions are counted, the app icon hops along the progress line, and a finished folder is celebrated. A run counts every decision the same, so nothing rewards trashing. All of it can be turned off, and reduced motion turns it off too. Sounds are off until chosen.

## Lists and folders

- **Folders** use the same small folder as the row for throwing files, in their own color. They never look like files: a size on the right and an arrow say that they open.
- **Sizes that aren't known yet** are a quiet, pulsing bar and never a wrong number. Folders are sorted by size only once all of them are measured, so rows don't jump.
- **Headers of groups** are rows like any other, for the keyboard too. They carry the count and size of what is below.
- **Menus with several choices** (`MenuChoice`) stay open, so sorting and grouping can be set in one go.
