import {
  For,
  Show,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
} from "solid-js";
import { invoke } from "@tauri-apps/api/core";
import { keyPlacement } from "./geometry";
import { activeLayer, pointerMode, type PointerMode } from "./keyboard";
import { LAYERS } from "./layout";
import {
  color,
  editLights,
  EFFECTS,
  fromHex,
  MODES,
  newProfile,
  parseProfile,
  resolveLight,
  SCENES,
  type Light,
  type Profile,
} from "./rgb";
import { keyboard } from "./store";
import { inTauri } from "./windowing";
import { Board } from "./Workspace";

const storageKey = "kairos44.rgb.v1";
const sliders = ["hue", "saturation", "brightness", "speed"] as const;
const keys = LAYERS[0].keys.map((_, i) => i);
const groups = [
  { name: "All", positions: keys },
  { name: "Left", positions: keys.filter((i) => keyPlacement(i).col < 7) },
  { name: "Right", positions: keys.filter((i) => keyPlacement(i).col > 7) },
  ...["Top", "Home", "Bottom", "Thumbs"].map((name, row) => ({
    name,
    positions: keys.filter((i) => Math.min(4, keyPlacement(i).row) === row + 1),
  })),
];

function loadProfiles(): Profile[] {
  const stored = localStorage.getItem(storageKey);
  if (stored === null) return [newProfile("Daily driver")];
  const data: unknown = JSON.parse(stored);
  if (!Array.isArray(data) || !data.length)
    throw new Error("Invalid RGB library");
  const profiles = data.map(parseProfile);
  if (new Set(profiles.map((p) => p.name)).size !== profiles.length)
    throw new Error("Duplicate RGB profiles");
  return profiles;
}

// Keep drafts alive when switching views, but never write a draft to the device implicitly.
const [notice, setNotice] = createSignal("");
const [busy, setBusy] = createSignal(false);
let library: Profile[] = [];
try {
  library = loadProfiles();
} catch (error) {
  setNotice(
    `Could not read RGB library. Saving disabled to protect your data: ${error}`,
  );
}
const [profiles, setProfiles] = createSignal(library);
const [original, setOriginal] = createSignal(
  library[0] ?? newProfile("Recovery"),
);
const [draft, setDraft] = createSignal(original());

export function Studio() {
  const [selection, setSelection] = createSignal([16]);
  const [multiple, setMultiple] = createSignal(false);
  const [layer, setLayer] = createSignal(0);
  const [mode, setMode] = createSignal<PointerMode>("normal");
  const [follow, setFollow] = createSignal(false);
  const [animate, setAnimate] = createSignal(
    !matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const [time, setTime] = createSignal(0);
  const [json, setJson] = createSignal("");
  const [confirm, setConfirm] = createSignal<"delete" | "save">();
  const dirty = () => original() !== draft();
  const scene = () =>
    mode() === "normal" ? layer() : LAYERS.length - 1 + MODES.indexOf(mode());
  const lights = createMemo(() =>
    keys.map((i) => resolveLight(draft(), i, layer(), mode())),
  );
  const current = () => lights()[selection()[0]];
  const animated = createMemo(() =>
    lights().some((l) => l.enabled && l.effect !== "Solid"),
  );
  const colors = createMemo(() =>
    lights().map((l) =>
      !l.enabled
        ? "#000000"
        : color(l, animate() && animated() ? time() : undefined),
    ),
  );
  const canWrite = () =>
    inTauri() && keyboard().connected && keyboard().studio && !busy();

  createEffect(() => {
    if (animate() && animated()) {
      const interval = setInterval(() => setTime(performance.now()), 50);
      onCleanup(() => clearInterval(interval));
    }
  });
  createEffect(() => {
    const state = keyboard().state;
    if (follow() && state) {
      setLayer(activeLayer(state.layers));
      setMode(pointerMode(state.layers));
    }
  });

  function select(i: number, extend: boolean) {
    if (!(extend || multiple())) return setSelection([i]);
    const rest = selection().filter((k) => k !== i);
    setSelection(selection().includes(i) && rest.length ? rest : [i, ...rest]);
  }
  function edit(change: Partial<Light> | null) {
    setConfirm(undefined);
    setNotice("");
    setDraft(
      editLights(draft(), scene(), selection(), layer(), mode(), change),
    );
  }
  function open(profile: Profile) {
    setConfirm(undefined);
    setOriginal(profile);
    setDraft(profile);
    setNotice("");
  }
  function save(next: Profile[], selected: Profile) {
    try {
      if (!library.length) throw new Error("RGB library could not be loaded.");
      if (new Set(next.map((p) => p.name)).size !== next.length)
        throw new Error("Choose a unique profile name.");
      localStorage.setItem(storageKey, JSON.stringify(next));
      setProfiles(next);
      open(selected);
      setNotice(`Saved locally · ${selected.name}`);
    } catch (error) {
      setNotice(`Not saved: ${error}`);
    }
  }
  function add(profile: Profile) {
    let name = profile.name;
    for (let i = 2; profiles().some((p) => p.name === name); i++) {
      name = `${profile.name.slice(0, 54)} ${i}`;
    }
    const copy = { ...profile, name };
    save([...profiles(), copy], copy);
  }
  async function send(persist: boolean) {
    if (!canWrite()) return;
    setBusy(true);
    setConfirm(undefined);
    setNotice("Transferring to both halves…");
    try {
      await invoke("write_rgb", { scenes: draft().scenes, save: persist });
      setNotice(
        persist
          ? "Saved on both halves."
          : "Applied on both halves until restart.",
      );
    } catch (error) {
      setNotice(`Transfer not confirmed: ${error}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div class="studio">
      <fieldset disabled={busy()}>
        <Show when={notice()}>
          <div class="notice" role="status">
            {notice()}
          </div>
        </Show>
        <div class="studio-tools">
          <select
            aria-label="Saved profiles"
            disabled={dirty()}
            value={original().name}
            onChange={(e) => open(profiles()[e.currentTarget.selectedIndex])}
          >
            <For each={profiles()}>
              {(p) => <option value={p.name}>{p.name}</option>}
            </For>
          </select>
          <input
            aria-label="Profile name"
            value={draft().name}
            maxlength={64}
            onInput={(e) => {
              setNotice("");
              setConfirm(undefined);
              setDraft({ ...draft(), name: e.currentTarget.value });
            }}
          />
          <button
            class="primary"
            disabled={!draft().name.trim() || !library.length}
            onClick={() => {
              const profile = { ...draft(), name: draft().name.trim() };
              save(
                profiles().map((p) => (p === original() ? profile : p)),
                profile,
              );
            }}
          >
            Save profile{dirty() ? " *" : ""}
          </button>
          <Show when={dirty()}>
            <button onClick={() => open(original())}>Discard</button>
          </Show>
          <button
            disabled={dirty()}
            onClick={() => add(newProfile("New profile"))}
          >
            New
          </button>
          <button
            disabled={!draft().name.trim()}
            onClick={() => add({ ...draft(), name: draft().name.trim() })}
          >
            Duplicate
          </button>
          <button
            disabled={dirty() || profiles().length < 2}
            onClick={() => setConfirm("delete")}
          >
            Delete
          </button>
        </div>
        <div class="layer-row" role="group" aria-label="Edit layer">
          <For each={LAYERS}>
            {(l) => (
              <button
                aria-pressed={layer() === l.id}
                onClick={() => {
                  setFollow(false);
                  setLayer(l.id);
                  setMode("normal");
                }}
              >
                {l.title}
              </button>
            )}
          </For>
          <label>
            Mode
            <select
              aria-label="Mode"
              value={mode()}
              onChange={(e) => {
                setFollow(false);
                setMode(MODES[e.currentTarget.selectedIndex]);
              }}
            >
              <For each={MODES}>{(m) => <option value={m}>{m}</option>}</For>
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={follow()}
              disabled={!keyboard().state && !follow()}
              onChange={(e) => setFollow(e.currentTarget.checked)}
            />{" "}
            Follow live
          </label>
        </div>
        <section class="map-panel">
          <div class="map-caption">
            <strong>Editing · {SCENES[scene()]}</strong>
            <span>Mode overrides layer, then Base</span>
            <button
              aria-pressed={animate()}
              onClick={() => setAnimate(!animate())}
            >
              {animate() ? "Pause preview" : "Animate preview"}
            </button>
          </div>
          <Board
            layer={LAYERS[layer()]}
            positions={selection()}
            select={select}
            colors={colors()}
          />
          <div class="studio-tools">
            <button
              aria-pressed={multiple()}
              onClick={() => setMultiple(!multiple())}
            >
              Multi-select
            </button>
            <For each={groups}>
              {(group) => (
                <button onClick={() => setSelection(group.positions)}>
                  {group.name}
                </button>
              )}
            </For>
          </div>
        </section>
        <div class="inspector">
          <section>
            <div class="eyebrow">
              {selection().length} selected ·{" "}
              {LAYERS[layer()].keys[selection()[0]].label}
              {draft().scenes[scene()][selection()[0]] === null
                ? " · inherited"
                : ""}
            </div>
            <div class="studio-tools">
              <input
                type="color"
                aria-label="Color"
                value={color(current())}
                onInput={(e) => edit(fromHex(e.currentTarget.value))}
              />
              <input
                class="hex"
                aria-label="Hex color"
                value={color(current())}
                maxlength={7}
                onChange={(e) => {
                  try {
                    edit(fromHex(e.currentTarget.value));
                  } catch (error) {
                    setNotice(String(error));
                    e.currentTarget.value = color(current());
                  }
                }}
              />
              <select
                aria-label="Effect"
                value={current().effect}
                onChange={(e) =>
                  edit({ effect: EFFECTS[e.currentTarget.selectedIndex] })
                }
              >
                <For each={EFFECTS}>
                  {(effect) => <option>{effect}</option>}
                </For>
              </select>
            </div>
            <div class="studio-tools">
              <button
                aria-pressed={current().enabled}
                onClick={() => edit({ enabled: true })}
              >
                On
              </button>
              <button
                aria-pressed={!current().enabled}
                onClick={() => edit({ enabled: false })}
              >
                Off
              </button>
              <button disabled={!scene()} onClick={() => edit(null)}>
                Inherit
              </button>
              <button onClick={() => edit(current())}>Match first key</button>
            </div>
            <small>
              Ctrl / Shift + click to group. Controls show the first key;
              changes affect only the edited field.
            </small>
          </section>
          <section class="sliders">
            <For each={sliders}>
              {(field) => (
                <label>
                  {field}
                  <input
                    type="range"
                    aria-label={field}
                    min="0"
                    max={field === "hue" ? 359 : 100}
                    value={current()[field]}
                    onInput={(e) =>
                      edit({ [field]: e.currentTarget.valueAsNumber })
                    }
                  />
                  <output>
                    {current()[field]}
                    {field === "hue" ? "°" : "%"}
                  </output>
                </label>
              )}
            </For>
          </section>
        </div>
        <div class="studio-tools">
          <button disabled={!canWrite()} onClick={() => void send(false)}>
            Apply temporarily
          </button>
          <button
            class="primary"
            disabled={!canWrite()}
            onClick={() => setConfirm("save")}
          >
            Save to device
          </button>
          <small>
            {!keyboard().studio
              ? "Local preview · requires RGB Studio firmware on both halves and USB on the left."
              : "USB · device brightness limited to 20% of full scale. Enable RGB on the keyboard."}
          </small>
        </div>
        <Show when={confirm()}>
          <div class="studio-tools" role="alert">
            {confirm() === "save"
              ? "Replace the saved lighting on both halves?"
              : `Delete ${original().name}?`}
            <button
              class="primary"
              disabled={confirm() === "save" && !canWrite()}
              onClick={() => {
                if (confirm() === "save") return void send(true);
                const rest = profiles().filter((p) => p !== original());
                save(rest, rest[0]);
              }}
            >
              Confirm
            </button>
            <button onClick={() => setConfirm(undefined)}>Cancel</button>
          </div>
        </Show>
        <details>
          <summary>Import / export profile</summary>
          <p>
            Copy the exported JSON or paste a profile to import as a new copy.
          </p>
          <textarea
            rows={4}
            aria-label="Profile JSON"
            value={json()}
            onInput={(e) => setJson(e.currentTarget.value)}
          />
          <button onClick={() => setJson(JSON.stringify(draft()))}>
            Export JSON
          </button>
          <button
            disabled={dirty()}
            onClick={() => {
              try {
                add(parseProfile(JSON.parse(json())));
              } catch (error) {
                setNotice(`Import failed: ${error}`);
              }
            }}
          >
            Import JSON
          </button>
        </details>
      </fieldset>
    </div>
  );
}
