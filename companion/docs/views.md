# Views

The title bar switches between four views. Each remembers its own window size, Pin state and Opacity
([Window controls](window-controls.md)), so you can have a large reference
window and a small always-on-top one and move between them with one key.

## Keyboard

![Keyboard view](img/view-normal.png)

The full view, 1000 by 780 by default.

- Choose Physical, Red backlight or Grid. On narrow windows the grid keeps
  labels readable. Red backlight changes the picture, not the LEDs.
- Click a key or use arrow keys on the board. The inspector shows the key's
  gestures and lets you compare the same position on another layer.
- Select a related combo to highlight its partners. Select it again to clear.

## Compact

![The Compact view](img/view-compact.png)

The keyboard alone, 1000 by 620 by default, with no legend, details panel or
list. To make up for that, each key carries more information:

- Its label, then its gestures: for example `hold GUI` under `A`.
- In gold, every combo it takes part in, written as the other keys to press and
  a short name. On `Z` you see `+Shift Undo` and `+X Cut`: press Z together with
  Shift for Undo, or with X for Cut.
- Hovering a key shows a tooltip that spells out the same facts in full.

The gesture codes and combo names are listed in
[Reading a key](reading-keys.md).

## Finder

![Finder](img/view-shortcuts.png)

Search all layers by action, label, physical keys or gesture. Try `paste`,
`C V` or `caps word`. Use Up/Down to preview, Escape to clear, and Enter to
inspect on Keyboard. This manual selection turns Follow off. Mark frequently
used entries as favorites to filter to them later.

## RGB Studio

[Design a lighting profile](rgb-studio.md) with independent layer and pointer
mode overrides. The editor suspends automatic layer peeks.

## Switching views

| How                                       | Effect                                                       |
| ----------------------------------------- | ------------------------------------------------------------ |
| Keyboard, Compact, Finder, RGB Studio     | Select a view                                                |
| `kairos44-companion --view compact`       | Select a view by name from a script or key                   |
| `kairos44-companion --next-view`          | Cycle Keyboard, Compact, Finder; from Studio return to Keyboard |
| `SUPER + SHIFT + L`                       | The bound key for next view ([Key bindings](keybindings.md)) |

Switching resizes the window to the size that view last had, and applies that
view's Pin state.

## The manual

![The manual open on the Reading a key page](img/manual.png)

The Manual button in the title bar, the `F1` key and
`kairos44-companion --manual` open this manual in place of the current view.
Press them again, or Esc, to return to where you were.
