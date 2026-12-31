# RGB Studio

Start here without installing firmware. The browser and stock desktop firmware
support local editing and preview, not writing to the keyboard.

![Editing the navigation arrows](img/studio.png)

## Design a profile

1. Create a new profile or duplicate one. Name it and select **Base**.
2. Select a key, a row, a half, all thumbs or the entire keyboard. Use
   Ctrl/Shift + click or Multi-select for a custom group. Controls show the
   first selected key. Editing a slider changes that field on the group;
   **Match first key** copies all fields.
3. Choose a color or enter a hex value. Set hue (0–359 degrees), saturation,
   brightness and speed (0–100), and On or Off. Solid does not use speed.
   Breathing fades, Pulse alternates on/off and Rainbow rotates hue. Speed
   varies the cycle from eight seconds to one. Pause shows the base colors.
4. To highlight arrows, choose Navigate, select the four arrows, and set
   green. Other keys still inherit Base. A changed key gets its own complete
   light definition. **Inherit** removes that override. Off is an explicit
   override, not inheritance.
5. Optional: choose Fast, Precision or Scroll. A mode override applies across
   all layers. Each key uses the active mode override, then the highest active
   keyboard layer's override, then Base. **Follow live** previews USB state
   independently of the Keyboard view. Choosing a layer or mode stops live
   preview; editing never changes the keyboard's actual layer.
6. **Save profile** saves locally. Discard reverts unsaved edits. A draft
   survives switching views but not restarting. To move profiles between
   browsers or to the desktop, expand Import / export, export and copy the
   JSON, then paste and import at the destination. Imports create new copies.

## Experimental device controls

These controls require the native app, a USB cable to the left half and
matching experimental RGB Studio firmware on both halves. The existing split
link carries settings to the right; there is no wireless desktop connection.
Do not flash to try the UI. Hardware operation has not been verified.

- **Apply temporarily** sends the full current draft, including all overrides,
  to RAM. Restart both halves to return to their saved settings.
- **Save to device** asks for confirmation and replaces the one onboard
  configuration on each half. It does not save a named desktop profile.
- The normal keyboard RGB toggle and idle blanking are still global. Enable
  RGB to see the lights. A Studio profile overrides stock color/effect
  controls. Its maximum channel output is capped at 20% of full scale for
  initial testing. The preview illustrates the colors, not measured intensity.
- A transfer error or interruption can leave the two halves different. Check
  the split link, then retry the entire operation. Acknowledgment confirms
  processing, not physical brightness or LED order. Do not turn off external
  power to blank lights: the trackpad shares that supply.
