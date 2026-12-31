import { Match, Show, Switch, createMemo, createSignal } from "solid-js";
import { Keyboard } from "./components/Keyboard";
import { KeyboardStatus } from "./components/KeyboardStatus";
import { LayerTabs } from "./components/LayerTabs";
import { Manual } from "./components/Manual";
import { WindowBar } from "./components/WindowBar";
import { LAYERS, type Combo } from "./layout";
import {
  followKeyboard,
  keyboard,
  manualOpen,
  selectedLayer,
  setFollowKeyboard,
  setSelectedLayer,
  setView,
  view,
} from "./store";
import { useWindowBehavior } from "./windowBehavior";
import { Dashboard, Finder } from "./Workspace";
import { Studio } from "./Studio";

export default function App() {
  useWindowBehavior();
  const layer = createMemo(() => LAYERS[selectedLayer()]);
  const [position, setPosition] = createSignal(16);
  const [combo, setCombo] = createSignal<Combo>();
  const [layout, setLayout] = createSignal(
    localStorage.getItem("kairos44.layout") ?? "physical",
  );
  function browse(id: number) {
    setFollowKeyboard(false);
    setSelectedLayer(id);
    setCombo(undefined);
  }
  return (
    <main class={`view-${view()}`}>
      <WindowBar />
      <Show when={!manualOpen()} fallback={<Manual />}>
        <header>
          <KeyboardStatus
            link={keyboard()}
            follow={followKeyboard()}
            onFollow={setFollowKeyboard}
          />
          <Show when={view() === "normal" || view() === "studio"}>
            <select
              aria-label="Keyboard layout"
              value={
                view() === "studio" && layout() === "red"
                  ? "physical"
                  : layout()
              }
              onChange={(e) => {
                setLayout(e.currentTarget.value);
                localStorage.setItem("kairos44.layout", layout());
              }}
            >
              <option value="physical">Physical</option>
              <Show when={view() !== "studio"}>
                <option value="red">Red backlight</option>
              </Show>
              <option value="grid">Grid</option>
            </select>
          </Show>
        </header>
        <Show when={view() === "compact"}>
          <LayerTabs
            layers={LAYERS}
            selected={selectedLayer()}
            onSelect={browse}
          />
          <p class="reach">{layer().reach}</p>
          <Keyboard layer={layer()} variant="compact" />
        </Show>
        <div
          class="workspace"
          data-layout={
            view() === "studio" && layout() === "red" ? "physical" : layout()
          }
        >
          <Switch>
            <Match when={view() === "normal"}>
              <Dashboard
                layer={layer()}
                position={position()}
                combo={
                  combo()?.layers.includes(selectedLayer())
                    ? combo()
                    : undefined
                }
                selectCombo={setCombo}
                select={setPosition}
                changeLayer={(next) => browse(next.id)}
              />
            </Match>
            <Match when={view() === "shortcuts"}>
              <Finder
                open={(match) => {
                  browse(match.layer.id);
                  setPosition(match.positions[0]);
                  setCombo(match.combo);
                  setView("normal");
                  queueMicrotask(() =>
                    document
                      .getElementById(`position-${match.positions[0]}`)
                      ?.focus(),
                  );
                }}
              />
            </Match>
            <Match when={view() === "studio"}>
              <Studio />
            </Match>
          </Switch>
        </div>
      </Show>
    </main>
  );
}
