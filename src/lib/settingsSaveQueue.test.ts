import assert from "node:assert/strict";
import test from "node:test";
import { defaultAccountSettings, type AccountSettings } from "./schemas";
import { createSettingsSaveQueue, type SettingsSaveState } from "./settingsSaveQueue";

test("settings saves debounce, preserve newer edits and roll back a failed batch", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const states: SettingsSaveState[] = [];
  const requests: {
    patch: Partial<AccountSettings>;
    signal: AbortSignal;
    resolve: (settings: AccountSettings) => void;
    reject: (error: Error) => void;
  }[] = [];
  const queue = createSettingsSaveQueue(defaultAccountSettings,
    (patch, signal) => new Promise((resolve, reject) => requests.push({ patch, signal, resolve, reject })),
    (state) => states.push(state));

  queue.update({ theme: "light" });
  t.mock.timers.tick(300);
  queue.update({ reduceMotion: true });
  t.mock.timers.tick(399);
  assert.equal(requests.length, 0);
  assert.equal(states.at(-1)?.settings.theme, "light");
  t.mock.timers.tick(1);
  assert.deepEqual(requests[0].patch, { theme: "light", reduceMotion: true });

  queue.update({ textSize: "large" });
  t.mock.timers.tick(400);
  assert.equal(requests.length, 1);
  assert.equal(states.at(-1)?.settings.theme, "light");
  requests[0].reject(new Error("Offline"));
  await Promise.resolve();
  assert.deepEqual(states.at(-1), {
    settings: { theme: "dark", reduceMotion: false, textSize: "large" },
    status: "error",
    error: "Offline",
  });
  assert.deepEqual(requests[1].patch, { textSize: "large" });
  requests[1].resolve({ ...defaultAccountSettings, textSize: "large" });
  await Promise.resolve();
  assert.equal(states.at(-1)?.status, "saved");
  assert.equal(states.at(-1)?.settings.textSize, "large");
});

test("disposing the settings queue cancels the active save without publishing stale state", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const states: SettingsSaveState[] = [];
  let signal: AbortSignal | undefined;
  let finish: ((value: AccountSettings) => void) | undefined;
  const queue = createSettingsSaveQueue(defaultAccountSettings,
    (_patch, requestSignal) => new Promise((resolve) => { signal = requestSignal; finish = resolve; }),
    (state) => states.push(state));
  queue.update({ theme: "system" });
  t.mock.timers.tick(400);
  queue.dispose();
  assert(signal?.aborted);
  finish?.({ ...defaultAccountSettings, theme: "system" });
  await Promise.resolve();
  assert.equal(states.length, 1);
});
