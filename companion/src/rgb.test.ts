import { describe, expect, it } from "vitest";
import {
  color,
  defaultLight,
  editLights,
  fromHex,
  newProfile,
  parseProfile,
  resolveLight,
} from "./rgb";

describe("RGB Studio", () => {
  it("resolves per-key mode, layer and base overrides without editing the original", () => {
    const base = newProfile("test");
    const nav = editLights(base, 1, [3, 15], 1, "normal", { hue: 120 });
    const scroll = editLights(nav, 9, [15], 1, "scroll", { enabled: false });
    expect(resolveLight(scroll, 15, 1, "scroll")).toMatchObject({
      enabled: false,
      hue: 120,
    });
    expect(resolveLight(scroll, 3, 1, "scroll").hue).toBe(120);
    expect(resolveLight(scroll, 15, 2, "precision")).toEqual(defaultLight);
    expect(editLights(scroll, 9, [15], 1, "scroll", null)).toEqual(nav);
    expect(base.scenes[1][15]).toBeNull();
    expect(() => editLights(base, 0, [3], 0, "normal", null)).toThrow();
  });

  it("round-trips a library entry and rejects invalid profiles", () => {
    const profile = newProfile("example");
    expect(parseProfile(JSON.parse(JSON.stringify(profile)))).toEqual(profile);
    expect(() => parseProfile({ ...profile, scenes: [] })).toThrow();
    profile.scenes[1][0] = { ...defaultLight, brightness: 101 };
    expect(() => parseProfile(profile)).toThrow();
    profile.scenes[1][0] = null;
    profile.scenes[0][42] = null;
    expect(() => parseProfile(profile)).toThrow();
  });

  it("previews all effects with a one-second period at maximum speed", () => {
    const red = { ...defaultLight, ...fromHex("#ff0000"), speed: 100 };
    expect(color(red, 500)).toBe("#ff0000");
    expect(color({ ...red, enabled: false }, 0)).toBe("#000000");
    expect(color({ ...red, effect: "Breathing" }, 250)).toBe("#800000");
    expect(color({ ...red, effect: "Pulse" }, 500)).toBe("#000000");
    expect(color({ ...red, effect: "Rainbow" }, 500)).toBe("#00ffff");
    expect(color({ ...red, effect: "Rainbow", speed: 0 }, 4000)).toBe(
      "#00ffff",
    );
  });
});
