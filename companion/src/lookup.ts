import {
  GESTURE_INFO,
  KIND_INFO,
  LAYERS,
  comboKeyLabels,
  combosForLayer,
  type Combo,
  type LayerInfo,
} from "./layout";

export interface Match {
  layer: LayerInfo;
  kind: "Combo" | "Key" | "Gesture";
  action: string;
  instruction: string;
  positions: number[];
  labels: string[];
  combo?: Combo;
}

// Only use the display-safe reference, never the firmware macro definitions.
const entries = LAYERS.flatMap((layer) => {
  const rows: Match[] = [];
  for (const combo of combosForLayer(layer.id)) {
    rows.push({
      layer,
      kind: "Combo",
      action: combo.action,
      instruction: "Press together",
      positions: combo.keys,
      labels: comboKeyLabels(layer.id, combo),
      combo,
    });
  }
  layer.keys.forEach((key, index) => {
    const location = { layer, positions: [index], labels: [key.label] };
    rows.push({
      ...location,
      kind: "Key",
      action: key.tap ?? key.label,
      instruction: KIND_INFO[key.kind].name,
    });
    for (const gesture of key.gestures) {
      rows.push({
        ...location,
        kind: "Gesture",
        action: gesture.action,
        instruction: GESTURE_INFO[gesture.gesture].name,
      });
    }
  });
  return rows;
});

export function lookup(
  query: string,
  kind: Match["kind"] | "All" = "All",
): Match[] {
  const terms = query
    .toLowerCase()
    .trim()
    .replace(/\s*\+\s*/g, "+")
    .split(/\s+/);
  return entries.filter((row) => {
    if (kind !== "All" && kind !== row.kind) return false;
    const fields = [
      row.layer.name,
      row.layer.title,
      row.action,
      row.instruction,
      ...row.labels,
      row.labels.join("+"),
    ].map((text) => text.toLowerCase());
    return terms.every((term) =>
      fields.some((field) =>
        term.length === 1 ? field === term : field.includes(term),
      ),
    );
  });
}
