import { For, Show, createMemo, createSignal, onMount } from "solid-js";
import { keyPlacement, physical } from "./geometry";
import {
  GESTURE_INFO,
  KIND_INFO,
  LAYERS,
  comboKeyLabels,
  combosForKey,
  describeKey,
  type Combo,
  type LayerInfo,
} from "./layout";
import { lookup, type Match } from "./lookup";
import "./workspace.css";

function Chord(props: { labels: string[] }) {
  return (
    <span class="chord">
      <For each={props.labels}>
        {(label, i) => (
          <>
            {i() > 0 && <span>+</span>}
            <kbd>{label}</kbd>
          </>
        )}
      </For>
    </span>
  );
}

export function Board(props: {
  layer: LayerInfo;
  positions: number[];
  select?: (index: number, extend: boolean) => void;
  colors?: string[];
}) {
  const miniature = !props.select;
  function move(event: KeyboardEvent, index: number) {
    if (!props.select) return;
    const { row, col } = keyPlacement(index);
    const vertical =
      event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    const horizontal =
      event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!vertical && !horizontal) return;
    event.preventDefault();
    const candidates = props.layer.keys
      .map((_, i) => ({ ...keyPlacement(i), i }))
      .filter((key) =>
        vertical
          ? key.row === row + vertical
          : key.row === row && (key.col - col) * horizontal > 0,
      )
      .sort((a, b) => Math.abs(a.col - col) - Math.abs(b.col - col));
    const next = candidates[0];
    if (next) {
      props.select(next.i, event.shiftKey);
      document.getElementById(`position-${next.i}`)?.focus();
    }
  }

  return (
    <div
      class="board"
      classList={{ miniature, lighting: !!props.colors }}
      role="group"
      aria-label={`${props.layer.title} keyboard`}
    >
      <For each={props.layer.keys}>
        {(key, i) => {
          const { row, col } = keyPlacement(i());
          const active = () => props.positions.includes(i());
          const label = () =>
            key.kind !== "none"
              ? key.label
              : active() && props.positions.length > 1
                ? LAYERS[0].keys[i()].label
                : "–";
          const hint = key.gestures[0];
          return (
            <button
              type="button"
              id={`position-${i()}`}
              class={`cap cap-${key.kind}`}
              classList={{
                lit: active(),
                wide: label().length >= 4,
                long: label().length > 4,
                "right-start": col > 7 && row === 1,
              }}
              style={{
                ...physical[i()],
                "--led": props.colors?.[i()],
                "--col": col,
                "--row": row,
                "--half-col": col > 7 ? col - 7 : col,
                "--half-row": col > 7 ? row + 5 : row,
              }}
              disabled={miniature}
              tabIndex={!miniature && props.positions[0] === i() ? 0 : -1}
              aria-pressed={active()}
              aria-label={describeKey(props.layer.id, i())}
              title={describeKey(props.layer.id, i())}
              onClick={(event) =>
                props.select?.(
                  i(),
                  event.ctrlKey || event.metaKey || event.shiftKey,
                )
              }
              onKeyDown={(event) => move(event, i())}
            >
              <span>{miniature && label() === "Space" ? "Spc" : label()}</span>
              <Show when={!miniature && hint}>
                <small>
                  {hint.gesture === "hold" && hint.action.length <= 5
                    ? hint.action
                    : GESTURE_INFO[hint.gesture].short}
                </small>
              </Show>
            </button>
          );
        }}
      </For>
    </div>
  );
}

export function Dashboard(props: {
  layer: LayerInfo;
  position: number;
  combo?: Combo;
  selectCombo: (combo: Combo | undefined) => void;
  select: (position: number) => void;
  changeLayer: (layer: LayerInfo) => void;
}) {
  const key = () => props.layer.keys[props.position];
  const [compare, setCompare] = createSignal(-1);
  const related = createMemo(() =>
    combosForKey(props.layer.id, props.position),
  );
  return (
    <>
      <div class="layer-row" role="group" aria-label="Layers">
        <For each={LAYERS}>
          {(layer) => (
            <button
              aria-pressed={layer === props.layer}
              onClick={() => {
                props.selectCombo(undefined);
                props.changeLayer(layer);
              }}
            >
              {layer.title}
            </button>
          )}
        </For>
      </div>
      <section class="map-panel">
        <div class="map-caption">
          <strong>{props.layer.name}</strong>
          <span>{props.layer.reach}</span>
        </div>
        <Board
          layer={props.layer}
          positions={[props.position, ...(props.combo?.keys ?? [])]}
          select={(i) => {
            props.selectCombo(undefined);
            props.select(i);
          }}
        />
        <div class="map-legend">
          <span>Home-row mod</span>
          <span>Tap dance</span>
          <span>Layer / mode</span>
          <span>Arrow keys to explore</span>
        </div>
      </section>
      <div class="inspector">
        <section aria-live="polite">
          <div class="eyebrow">Key inspector</div>
          <h2>
            <kbd>{key().label}</kbd>
            {KIND_INFO[key().kind].name}
          </h2>
          <Show
            when={key().kind !== "transparent" && key().kind !== "none"}
            fallback={<p>{KIND_INFO[key().kind].description}</p>}
          >
            <dl>
              <dt>
                {["layer-hold", "layer-sticky", "layer-switch"].includes(
                  key().kind,
                )
                  ? "Action"
                  : "Tap"}
              </dt>
              <dd>{key().tap ?? key().label}</dd>
              <For each={key().gestures}>
                {(item) => (
                  <>
                    <dt>{GESTURE_INFO[item.gesture].name}</dt>
                    <dd>{item.action}</dd>
                  </>
                )}
              </For>
            </dl>
          </Show>
          <label>
            Compare key
            <select
              value={compare()}
              onChange={(e) => setCompare(Number(e.currentTarget.value))}
            >
              <option value="-1">Off</option>
              <For each={LAYERS}>
                {(l) => <option value={l.id}>{l.title}</option>}
              </For>
            </select>
          </label>
          <Show when={compare() >= 0}>
            <p style={{ "white-space": "pre-line" }}>
              {describeKey(compare(), props.position)}
            </p>
          </Show>
        </section>
        <section>
          <div class="eyebrow">Related combos · {related().length}</div>
          <For each={related()} fallback={<p>No combos on this key.</p>}>
            {(item) => (
              <button
                class="related"
                aria-pressed={props.combo === item}
                onClick={() =>
                  props.selectCombo(props.combo === item ? undefined : item)
                }
              >
                <span>{item.action}</span>
                <Chord labels={comboKeyLabels(props.layer.id, item)} />
              </button>
            )}
          </For>
        </section>
      </div>
    </>
  );
}

const filters = ["All", "Combo", "Key", "Gesture"] as const;

export function Finder(props: { open: (match: Match) => void }) {
  const [query, setQuery] = createSignal("");
  const [kind, setKind] = createSignal<(typeof filters)[number]>("All");
  const [cursor, setCursor] = createSignal(0);
  const [favorites, setFavorites] = createSignal(
    new Set(
      (localStorage.getItem("kairos44.favorites") ?? "")
        .split("|")
        .filter(Boolean),
    ),
  );
  const [onlyFavorites, setOnlyFavorites] = createSignal(false);
  const id = (row: Match) =>
    `${row.layer.id}:${row.kind}:${row.positions.join(",")}:${row.instruction}`;
  const results = createMemo(() =>
    lookup(query(), kind()).filter(
      (row) => !onlyFavorites() || favorites().has(id(row)),
    ),
  );
  const selected = () => results()[cursor()];
  let input!: HTMLInputElement;
  let list!: HTMLDivElement;
  onMount(() => input.focus());

  function reset() {
    setCursor(0);
    list.scrollTop = 0;
    input.focus();
  }

  function navigate(event: KeyboardEvent) {
    if (event.isComposing) return;
    if (event.key === "Escape") {
      setQuery("");
      reset();
    } else if (selected() && event.key === "Enter") {
      event.preventDefault();
      props.open(selected());
    } else if (selected() && ["ArrowDown", "ArrowUp"].includes(event.key)) {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setCursor((cursor() + step + results().length) % results().length);
      list.children[cursor()].scrollIntoView({ block: "nearest" });
    }
  }

  return (
    <div class="finder">
      <label class="query">
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          aria-hidden="true"
        >
          <circle cx="10" cy="10" r="7" />
          <path d="m15 15 6 6" />
        </svg>
        <input
          ref={input}
          type="text"
          role="combobox"
          aria-label="Search all layers"
          aria-controls="matches"
          aria-expanded="true"
          aria-autocomplete="list"
          aria-activedescendant={selected() ? `match-${cursor()}` : undefined}
          value={query()}
          placeholder="Search actions, keys or gestures…"
          onInput={(e) => {
            setQuery(e.currentTarget.value);
            reset();
          }}
          onKeyDown={navigate}
        />
        <kbd>Esc</kbd>
      </label>
      <div class="filters" role="group" aria-label="Filter results">
        <For each={filters}>
          {(filter) => (
            <button
              aria-pressed={kind() === filter}
              onClick={() => {
                setKind(filter);
                reset();
              }}
            >
              {filter === "All" ? "All" : `${filter}s`}
            </button>
          )}
        </For>
        <button
          aria-pressed={onlyFavorites()}
          onClick={() => {
            setOnlyFavorites(!onlyFavorites());
            reset();
          }}
        >
          Favorites
        </button>
        <span role="status">
          {results().length} {results().length === 1 ? "match" : "matches"}
        </span>
      </div>
      <div class="finder-body">
        <div ref={list} id="matches" role="listbox" aria-label="Matches">
          <For each={results()}>
            {(row, i) => (
              <div
                id={`match-${i()}`}
                role="option"
                aria-selected={cursor() === i()}
                onClick={() => {
                  setCursor(i());
                  input.focus({ preventScroll: true });
                }}
              >
                <span>
                  {row.action}
                  <small>
                    {row.layer.name} · {row.instruction}
                  </small>
                </span>
                <Chord labels={row.labels} />
              </div>
            )}
          </For>
        </div>
        <Show
          when={selected()}
          fallback={<p>No matches. Try “paste”, “C V” or “caps word”.</p>}
        >
          {(match) => (
            <section class="result-detail">
              <div class="eyebrow">
                {match().layer.name} · {match().kind}
              </div>
              <h2>{match().action}</h2>
              <p>
                {match().instruction} <Chord labels={match().labels} />
              </p>
              <Board layer={match().layer} positions={match().positions} />
              <p>{match().layer.reach}</p>
              <button class="open-map" onClick={() => props.open(match())}>
                Inspect on keyboard →
              </button>
              <button
                aria-pressed={favorites().has(id(match()))}
                onClick={() => {
                  const next = new Set(favorites());
                  const key = id(match());
                  if (next.has(key)) next.delete(key);
                  else next.add(key);
                  localStorage.setItem(
                    "kairos44.favorites",
                    [...next].join("|"),
                  );
                  if (onlyFavorites()) reset();
                  setFavorites(next);
                }}
              >
                {favorites().has(id(match()))
                  ? "Remove favorite"
                  : "Add favorite"}
              </button>
            </section>
          )}
        </Show>
      </div>
      <footer>↑ ↓ Navigate · Enter inspect · Esc clear</footer>
    </div>
  );
}
