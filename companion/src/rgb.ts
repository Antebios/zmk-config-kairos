import { KEY_COUNT } from "./keys";
import { LAYERS } from "./layout";
import type { PointerMode } from "./keyboard";

export const EFFECTS = ["Solid", "Breathing", "Pulse", "Rainbow"] as const;
export const MODES: PointerMode[] = ["normal", "fast", "precision", "scroll"];
export const SCENES = [
  ...LAYERS.map((layer) => layer.title),
  "Fast",
  "Precision",
  "Scroll",
];
export type Light = {
  hue: number;
  saturation: number;
  brightness: number;
  speed: number;
  enabled: boolean;
  effect: (typeof EFFECTS)[number];
};
export interface Profile {
  version: 1;
  name: string;
  scenes: (Light | null)[][];
}
export const defaultLight: Light = {
  hue: 350,
  saturation: 90,
  brightness: 50,
  speed: 50,
  enabled: true,
  effect: "Solid",
};

export function newProfile(name: string): Profile {
  return {
    version: 1,
    name,
    scenes: SCENES.map((_, i) =>
      Array.from({ length: KEY_COUNT }, () => (i ? null : { ...defaultLight })),
    ),
  };
}

function validLight(value: unknown): value is Light {
  if (typeof value !== "object" || !value) return false;
  const range = (n: unknown, max = 100) =>
    typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= max;
  return (
    Object.keys(value).length === 6 &&
    "enabled" in value &&
    typeof value.enabled === "boolean" &&
    "effect" in value &&
    EFFECTS.some((effect) => effect === value.effect) &&
    "hue" in value &&
    range(value.hue, 359) &&
    "brightness" in value &&
    range(value.brightness) &&
    "saturation" in value &&
    range(value.saturation) &&
    "speed" in value &&
    range(value.speed)
  );
}

export function parseProfile(value: unknown): Profile {
  if (
    !value ||
    typeof value !== "object" ||
    !("version" in value) ||
    value.version !== 1 ||
    !("name" in value) ||
    typeof value.name !== "string" ||
    !value.name.trim() ||
    value.name.length > 64 ||
    !("scenes" in value) ||
    !Array.isArray(value.scenes) ||
    value.scenes.length !== SCENES.length ||
    !value.scenes.every(
      (row, i) =>
        Array.isArray(row) &&
        row.length === KEY_COUNT &&
        row.every((light) => (i > 0 && light === null) || validLight(light)),
    )
  ) {
    throw new Error(
      "Invalid Kairos44 RGB profile. Expected version 1 and ten scenes of 44 keys.",
    );
  }
  return { version: 1, name: value.name.trim(), scenes: value.scenes };
}

export function resolveLight(
  profile: Profile,
  key: number,
  layer: number,
  mode: PointerMode,
): Light {
  const override =
    mode === "normal"
      ? null
      : profile.scenes[LAYERS.length - 1 + MODES.indexOf(mode)][key];
  return override ?? profile.scenes[layer][key] ?? profile.scenes[0][key]!;
}

export function editLights(
  profile: Profile,
  scene: number,
  keys: number[],
  layer: number,
  mode: PointerMode,
  change: Partial<Light> | null,
): Profile {
  if (change === null && scene === 0)
    throw new Error("Base keys cannot inherit.");
  const scenes = profile.scenes.slice();
  scenes[scene] = scenes[scene].slice();
  for (const key of keys) {
    scenes[scene][key] =
      change === null
        ? null
        : {
            ...resolveLight(profile, key, layer, mode),
            ...change,
          };
  }
  return { ...profile, scenes };
}

export function color(light: Light, time?: number): string {
  let { hue, brightness } = light;
  if (time !== undefined) {
    if (!light.enabled) return "#000000";
    const period = 8000 - light.speed * 70;
    const phase = (time % period) / period;
    if (light.effect === "Breathing") brightness *= 1 - Math.abs(2 * phase - 1);
    if (light.effect === "Pulse" && phase >= 0.5) brightness = 0;
    if (light.effect === "Rainbow") hue = (hue + phase * 360) % 360;
  }
  const channel = (offset: number) => {
    const k = (offset + hue / 60) % 6;
    const intensity =
      1 - (light.saturation / 100) * Math.max(0, Math.min(k, 4 - k, 1));
    return Math.round(((255 * brightness) / 100) * intensity)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${channel(5)}${channel(3)}${channel(1)}`;
}

export function fromHex(hex: string) {
  if (!/^#[0-9a-f]{6}$/i.test(hex))
    throw new Error("Enter a color like #ff5500.");
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const v = Math.max(r, g, b);
  const d = v - Math.min(r, g, b);
  const sector =
    d === 0
      ? 0
      : v === r
        ? (g - b) / d
        : v === g
          ? (b - r) / d + 2
          : (r - g) / d + 4;
  return {
    hue: Math.round(sector * 60 + 360) % 360,
    saturation: v ? Math.round((d * 100) / v) : 0,
    brightness: Math.round((v * 100) / 255),
  };
}
