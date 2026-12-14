import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

const script = readFileSync(new URL("../../public/theme-init.js", import.meta.url), "utf8");

function startAppearance({
  storage = {},
  prefersLight = false,
  prefersReducedMotion = false,
  storageBlocked = false,
}: {
  storage?: Record<string, string>;
  prefersLight?: boolean;
  prefersReducedMotion?: boolean;
  storageBlocked?: boolean;
} = {}) {
  let dark = false;
  const dataset: { textSize?: string; reduceMotion?: string } = {};
  runInNewContext(script, {
    document: { documentElement: { classList: { toggle: (_name: string, active: boolean) => { dark = active; } }, dataset } },
    localStorage: {
      getItem(key: string) {
        if (storageBlocked) throw new Error("Storage is blocked");
        return storage[key] ?? null;
      },
    },
    window: { matchMedia: (query: string) => ({ matches: query.includes("color-scheme") ? prefersLight : prefersReducedMotion }) },
  });
  return { dark, ...dataset };
}

test("the first paint defaults to Dark and normal text with unavailable storage", () => {
  assert.deepEqual(startAppearance({ storageBlocked: true, prefersLight: true }),
    { dark: true, textSize: "normal", reduceMotion: "false" });
  assert.equal(startAppearance({ storageBlocked: true, prefersReducedMotion: true }).reduceMotion, "true");
});

test("the first paint uses cached text and motion settings and resolves System for this device", () => {
  const storage = {
    "notedeck-theme": "system",
    "notedeck-text-size": "large",
    "notedeck-reduce-motion": "true",
  };
  assert.deepEqual(startAppearance({ storage, prefersLight: true }), { dark: false, textSize: "large", reduceMotion: "true" });
  assert.equal(startAppearance({ storage }).dark, true);
  assert.equal(startAppearance({ storage: { "notedeck-theme": "light" } }).dark, false);
});
