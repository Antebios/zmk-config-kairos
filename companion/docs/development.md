# Development

This page is for working on the app itself. The project plan and a dated log of
what was done are in `docs/kairos44-companion-app.md` in the repository root,
outside this manual.

## Layout of the code

```text
companion/
  docs/                  This manual (MkDocs pages, read in the app too)
  mkdocs.yml             MkDocs site configuration
  src/                   Web UI (SolidJS)
    index.tsx            Entry point
    App.tsx              Shell: title bar, layer tabs, the selected view
    store.ts             Signals: layer, view, per-view settings, manual
    settings.ts          Settings schema, defaults, parsing and migration
    windowing.ts         Calls into Tauri (window actions, resize, events)
    windowBehavior.ts    Effects: pin, opacity, size, saved settings, commands
    layerPeek.ts         Layer-change visibility and auto-hide timer
    keys.ts              Key types, gestures, key builders
    layers.ts            The seven layers (hand-written key data)
    generated/keymap.json  The compiled firmware keymap the tests compare against
    layout.ts            Combos, short names, hints, descriptions, filtering
    geometry.ts          Grid and physical positions from generated/geometry.json
    Workspace.tsx        Physical board, inspector, Finder and favorites
    lookup.ts            Search the display-safe layer, combo and gesture data
    Studio.tsx, rgb.ts   Lighting editor, profile validation and preview
    components/          Compact keyboard,
                         LayerTabs, KeyboardStatus, WindowBar, Settings, Manual
    keyboard.ts          Layer, mode, modifier and lock logic for the live state
    manual/              Loads and renders the pages in docs/
  src-tauri/             Rust shell (Tauri 2)
    src/lib.rs           Commands, command-line parsing, show and hide
    src/tray.rs          Tray icon and menu
    src/keyboard.rs      Reads the keyboard's USB report (hidapi) on a thread
    src/studio.rs        RGB capability, chain mapping and explicit USB transfers
    src/hyprland.rs      Hyprland control through hyprctl
    tauri.conf.json      Window and bundle configuration
    capabilities/        Permissions the web UI is granted
```

## Data model

`src/keys.ts` defines the vocabulary.

- A `KeyCell` has a `label`, a `kind` (one of twelve), an optional `tap`
  description and a list of `gestures`. Transparent cells also carry the kind of
  the BASE key they inherit.
- Builders create cells: `key`, `homeRowMod`, `layerTap`, `tapDance`,
  `momentary`, `sticky`, `switchTo`, `mouse`, `system`, `media`, `unassigned`
  and `transparent`.

`src/layers.ts` builds the seven layers, each exactly 44 cells in the keymap's
order: three rows of twelve (six left then six right), then six thumb keys, then
the two extra Kairos44 thumbs. Transparent cells are resolved against BASE once
every layer exists.

`src/layout.ts` holds the combos. A `Combo` has a name, an action, a short name,
the key positions, the layers it applies to and a kind. Helper functions give a
layer's combos, the combos on one key (`comboHints`), the keys to press
(`comboKeyLabels`), a tooltip text (`describeKey`) and the Shortcuts filter
(`filterCombos`).

Key positions are numbered as in `boards/shields/common/kairos/positions.keymap`:
0 to 35 for the main rows, 36 to 41 for the thumbs, 42 and 43 for the extra
Kairos44 thumbs.

## Changing the keyboard data

| To change                 | Edit                                                                            | Then                                             |
| ------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------ |
| A key on a layer          | `src/layers.ts`                                                                 | Run the tests                                    |
| A combo or its short name | `src/layout.ts`                                                                 | `npm run docs:reference`                         |
| Add a layer               | `RAW_LAYERS` in `src/layers.ts`, `LAYER` and the layer lists in `src/layout.ts` | Update the layer count test and `docs:reference` |
| A key type or gesture     | `src/keys.ts` and the colours in `src/styles.css`                               | Update the legend text in `docs/reading-keys.md` |

The tests catch a wrong key count, a combo that uses an invalid position, two
combos on the same keys and layer, and key labels that are empty.

### Checked against the firmware

`src/generated/keymap.json` is the compiled keymap of the trackpad left build:
every layer's 44 bindings and every combo, written by
`scripts/generate_companion_keymap.py` in the repository root (it reads the
compiled devicetree, as `scripts/validate_firmware.py` does). `src/keymap.test.ts`
fails when the hand-written data disagrees with it, for example a key drawn as
the wrong kind, a wrong label or hold action, a missing or extra combo, or a
combo on the wrong keys or layers. It prints the layer, position and binding.

When you change the keymap, build the firmware, then run
`npm run keymap:generate` to refresh the file, and fix whatever
`npm test` now reports. `npm run keymap:check` fails when the file is out of
date; `scripts/verify-local.sh --trackpad` runs the same check, so a keymap
change cannot pass the firmware gate without updating the app. The scripts read
the compiled build from `~/kairos-build/zmk` (change it with `KAIROS_BUILD_DIR`
and `ZEPHYR_BASE`) and need Python 3. Labels, hold-action text and the short
combo names stay hand-written; only what the firmware does is checked.

Never write what the private-text combos type. They are shown only as "Private
text macro", so the window is safe to share on screen.

## Settings

Settings are stored in the web view's `localStorage` under `kairos44.window` as
JSON:

```json
{
  "view": "normal",
  "skipTaskbar": false,
  "layerPeek": false,
  "peekDurationMs": 5000,
  "views": {
    "normal": {
      "alwaysOnTop": true,
      "opacity": 1,
      "size": { "width": 1000, "height": 780 }
    },
    "compact": {
      "alwaysOnTop": true,
      "opacity": 1,
      "size": { "width": 1000, "height": 620 }
    },
    "shortcuts": {
      "alwaysOnTop": true,
      "opacity": 1,
      "size": { "width": 460, "height": 760 }
    },
    "studio": {
      "alwaysOnTop": true,
      "opacity": 1,
      "size": { "width": 1100, "height": 850 }
    }
  }
}
```

`parseSettings` in `src/settings.ts` validates every field, clamps opacity to
0.3 to 1 and sizes to 240 to 4000, falls back to defaults for anything invalid,
and migrates the earlier single-window format (`alwaysOnTop`, `skipTaskbar`,
`opacity`) to every view. Click-through is deliberately never stored.
Layer peek defaults off, including for old settings. Its duration is finite,
rounded to milliseconds and clamped to 500–60000 ms. The Settings panel edits
seconds; manual/Settings open state and explicit-show overrides are not saved.

`layerPeek.ts` compares `activeLayer`, not the raw layer mask or `highest`
(which can include pointer-mode layers). It uses the first connected state as
a baseline, resets on disconnect, and only peeks while following live state.
Explicit shows and browsing hold visibility until manual hide. The UI serializes
visibility requests; the native side serializes compositor operations as well.
The native command completes after the operation, not after launching a detached
show/hide thread, so a delayed show cannot overtake the timer's hide.

## Rust side

| Item                                     | Purpose                                                                                       |
| ---------------------------------------- | --------------------------------------------------------------------------------------------- |
| Command `set_always_on_top(pinned)`      | Sets the toolkit's always-on-top and, on Hyprland, floats and pins the window                 |
| Command `set_window_size(width, height)` | Resizes the window; on Hyprland also resizes it through the compositor and keeps it on screen |
| Event `toggle-click-through`             | Emitted by `--toggle-click-through`                                                           |
| Event `toggle-pin`                       | Emitted by `--toggle-pin`                                                                     |
| Event `toggle-layer-peek`                | Emitted by `--toggle-layer-peek` and the tray toggle                                           |
| Event `window-visibility`                | Boolean explicit show/hide notification from CLI, tray or close; updates the peek override    |
| Command `set_window_visible(visible)`     | Automatic non-focusing show/hide through the native/Hyprland path; does not emit a manual override |
| Event `next-view`                        | Emitted by `--next-view`                                                                      |
| Event `set-view`                         | Emitted by `--view <name>`, carrying the name                                                 |
| Event `toggle-manual`                    | Emitted by `--manual`                                                                         |
| Command `get_keyboard()`                 | Returns the latest keyboard connection and state, for a UI that starts after the first event  |
| Event `keyboard-state`                   | Emitted by the keyboard reader when the connection or the reported state changes              |
| Plugin single-instance                   | Forwards a second launch's arguments to the running app                                       |
| Plugin window-state                      | Restores the window position only; sizes belong to the views                                  |

`parse_command` in `src/lib.rs` turns the arguments into a `Command`. All
Hyprland calls are in `src/hyprland.rs`; pure parts (parsing `hyprctl` JSON,
building dispatcher expressions, keeping a window on screen) are unit tested.
The `hyprctl` calls themselves were checked against a running Hyprland.

The `write_rgb` command validates and sends the current ten scenes only on
explicit Apply or Save. The Rust backend requires a matching USB feature
report and positive confirmation. Profiles are stored under `kairos44.rgb.v1`.

The keyboard reader in `src/keyboard.rs` finds the keyboard's vendor interface
(usage page `0xFF4B`, usage `1`), asks for a snapshot, then reads reports and
emits `keyboard-state`. It retries every 3 seconds while the keyboard is absent.
`parse_report` is checked against the golden bytes in
`docs/kairos44-host-telemetry.md` in the repository root, so the format cannot
drift from the firmware. The UI side, which layer to show and what the chips
say, is in `src/keyboard.ts`.

## Tests

```sh
npm run check          # typecheck, frontend tests, Rust tests, cargo check
npm test               # frontend tests only
npm run test:rust      # Rust tests only
```

| File                        | Covers                                                                          |
| --------------------------- | ------------------------------------------------------------------------------- |
| `src/layout.test.ts`        | Layer sizes, labels, transparent keys, combo validity and conflicts, key labels |
| `src/views.test.ts`         | Combo hints, key descriptions, the filter, private-text safety                  |
| `src/geometry.test.ts`      | The grid position of every key                                                  |
| `src/settings.test.ts`      | Settings parsing, clamping, migration and view cycling                          |
| `src/layerPeek.test.ts`     | Exact peek deadlines, reconnect baselines, noise, browsing, overrides and cleanup |
| `src/windowing.test.ts`     | Serialized native visibility requests, logged failures and browser isolation    |
| `src/keyboard.test.ts`      | Active layer, pointer mode, modifiers, locks and output labels                  |
| `src/keymap.test.ts`        | Hand-written layers and combos against the compiled firmware keymap             |
| `src/reference.test.ts`     | The generated reference page is up to date                                      |
| `src/docs.test.ts`          | Manual pages, navigation, links and images are consistent                       |
| `src-tauri/src/lib.rs`      | The command-line parser                                                         |
| `src-tauri/src/tray.rs`     | Tray menu ids map to commands                                                   |
| `src-tauri/src/hyprland.rs` | `hyprctl` parsing, dispatcher expressions, on-screen clamping                   |
| `src-tauri/src/keyboard.rs` | Keyboard report parsing against the golden bytes, and the snapshot request      |
| `src/release.test.ts`       | One version everywhere, the udev rule in the Linux packages, the desktop entry  |

## Releasing

1. Change the version in `package.json`, `src-tauri/tauri.conf.json`,
   `src-tauri/Cargo.toml` and `pkgver` in `packaging/arch/PKGBUILD`;
   `npm test` fails until all four agree. Run `cargo check` once so `Cargo.lock`
   follows.
2. Run `npm run check`.
3. Run `npm run package` on each platform you ship for. The files and their
   `SHA256SUMS` are in `release/` ([Install and run](install.md)).

The Linux packages declare their libraries (WebKitGTK 4.1, GTK 3, the tray
library and libudev) and ship the udev rule from `contrib/udev`. Bundle settings
are in `src-tauri/tauri.conf.json` under `bundle`; the Arch package is
`packaging/arch/PKGBUILD`.

## The manual

The pages in `docs/` are plain Markdown with relative links between pages and
images in `docs/img/`. The same files are used twice.

- **In the app.** `src/manual/pages.ts` imports every page at build time and the
  Manual component renders it with the `marked` library. Links between pages
  switch page; other links are shown but do not open, so the web view can never
  navigate away from the app.
- **As a website.** `mkdocs.yml` points MkDocs at `docs/`. Install the tools with
  `pip install -r requirements-docs.txt`, then run `npm run docs:serve` to
  preview or `npm run docs:build` to write the site to `site/`. With `uv`
  installed, `uvx --from mkdocs-material mkdocs serve` works without installing.

Use only features both renderers understand: headings, paragraphs, lists,
tables, fenced code, inline code, bold and italic, images and links to other
pages. Do not use MkDocs-only syntax such as admonitions, tabs or in-page
anchors.

When you add a page, list it in three places: `mkdocs.yml`, `src/manual/pages.ts`
and the table in `docs/index.md`. `src/docs.test.ts` fails if they disagree or a
link or image is missing.

`docs/reference.md` is generated. After changing layers or combos, run
`npm run docs:reference`; `src/reference.test.ts` fails when the file is stale.

Screenshots in `docs/img/` are of the app at the default sizes. Retake them if
the look changes.

## Conventions

- Comments say only what the code cannot show; one short line.
- Anything a keyboard user could do by key is reachable from the command line.
- The app never opens a network connection and never runs a shell command except
  `hyprctl`.
- Keep `npm run check` green before committing. Nothing here is committed
  automatically.
