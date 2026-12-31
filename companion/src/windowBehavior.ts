import { createEffect, on, onCleanup, onMount, untrack } from "solid-js";
import {
  SETTINGS_KEY,
  isViewId,
  nextView,
  normalizeSize,
  type WindowSettings,
} from "./settings";
import {
  alwaysOnTop,
  clickThrough,
  followKeyboard,
  keyboard,
  layerPeek,
  peekDurationMs,
  manualOpen,
  settingsOpen,
  opacity,
  setAlwaysOnTop,
  setClickThrough,
  setKeyboard,
  setLayerPeek,
  setManualOpen,
  setSelectedLayer,
  setSettingsOpen,
  setView,
  setViewSize,
  skipTaskbar,
  view,
  viewSettings,
} from "./store";
import { activeLayer, type KeyboardLink } from "./keyboard";
import {
  applyAlwaysOnTop,
  applyClickThrough,
  applySkipTaskbar,
  applyWindowSize,
  applyWindowVisibility,
  currentKeyboard,
  inTauri,
  onCommand,
  onWindowResized,
} from "./windowing";
import { createLayerPeek } from "./layerPeek";

const RESIZE_SETTLE_MS = 500;
// The compositor reports intermediate sizes while it applies the size of a newly selected view.
const VIEW_SWITCH_QUIET_MS = 1200;

export function useWindowBehavior(): void {
  let lastViewChange = Date.now();

  createEffect(() => void applyAlwaysOnTop(alwaysOnTop()));
  createEffect(() => void applySkipTaskbar(skipTaskbar()));
  createEffect(() => void applyClickThrough(clickThrough()));

  createEffect(
    on(view, (id) => {
      lastViewChange = Date.now();
      void applyWindowSize(untrack(() => viewSettings()[id].size));
    }),
  );

  createEffect(() => {
    const current = keyboard();
    if (followKeyboard() && current.connected && current.state) {
      setSelectedLayer(activeLayer(current.state.layers));
    }
  });

  createEffect(() => {
    document.documentElement.style.setProperty(
      "--ui-opacity",
      String(opacity()),
    );
  });

  createEffect(() => {
    const snapshot: WindowSettings = {
      view: view(),
      skipTaskbar: skipTaskbar(),
      layerPeek: layerPeek(),
      peekDurationMs: peekDurationMs(),
      views: viewSettings(),
    };
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(snapshot));
  });

  onMount(() => {
    document.documentElement.dataset.shell = inTauri() ? "tauri" : "browser";

    const peek = createLayerPeek(
      (visible) => void applyWindowVisibility(visible),
    );
    if (inTauri()) {
      createEffect(() =>
        peek.update({
          enabled: layerPeek(),
          durationMs: peekDurationMs(),
          following: followKeyboard(),
          browsing: manualOpen() || settingsOpen() || view() === "studio",
          keyboard: keyboard(),
        }),
      );
    }

    let settleTimer: ReturnType<typeof setTimeout> | undefined;
    let received = false;
    const subscribe = onCommand<KeyboardLink>("keyboard-state", (link) => {
      received = true;
      setKeyboard(link);
    });
    void subscribe.then(async () => {
      const initial = await currentKeyboard();
      if (!received && initial) setKeyboard(initial);
    });
    const listeners = Promise.all([
      subscribe,
      onCommand<boolean>("window-visibility", (visible) => {
        if (!visible) {
          setManualOpen(false);
          setSettingsOpen(false);
        }
        peek.manualVisibility(visible);
      }),
      onCommand("toggle-click-through", () => setClickThrough((on) => !on)),
      onCommand("toggle-pin", () => setAlwaysOnTop((on) => !on)),
      onCommand("toggle-layer-peek", () => setLayerPeek((on) => !on)),
      onCommand("next-view", () => setView(nextView(view()))),
      onCommand("toggle-manual", () => setManualOpen((open) => !open)),
      onCommand<string>("set-view", (name) => {
        if (isViewId(name)) setView(name);
      }),
      // Only a pinned window is a floating overlay; a tiled size would not be the user's choice.
      onWindowResized((size) => {
        clearTimeout(settleTimer);
        settleTimer = setTimeout(() => {
          if (!alwaysOnTop()) return;
          if (Date.now() - lastViewChange < VIEW_SWITCH_QUIET_MS) return;
          const current = viewSettings()[view()].size;
          setViewSize(view(), normalizeSize(size, current));
        }, RESIZE_SETTLE_MS);
      }),
    ]);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setClickThrough(false);
        setManualOpen(false);
        setSettingsOpen(false);
      } else if (event.key === "F1") {
        event.preventDefault();
        setManualOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", onKey);

    onCleanup(() => {
      clearTimeout(settleTimer);
      peek.dispose();
      window.removeEventListener("keydown", onKey);
      void listeners.then((stops) => stops.forEach((stop) => stop()));
    });
  });
}
