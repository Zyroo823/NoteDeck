import type { AccountSettings } from "./schemas";

export type SettingsSaveState = {
  settings: AccountSettings;
  status: "saving" | "saved" | "error";
  error?: string;
};

export function createSettingsSaveQueue(
  initial: AccountSettings,
  save: (patch: Partial<AccountSettings>, signal: AbortSignal) => Promise<AccountSettings>,
  publish: (state: SettingsSaveState) => void,
  delayMs = 400,
) {
  let confirmed = initial;
  let pending: Partial<AccountSettings> = {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  let request: { controller: AbortController; patch: Partial<AccountSettings> } | undefined;
  let disposed = false;

  async function flush() {
    if (disposed || request || !Object.keys(pending).length) return;
    const patch = pending;
    pending = {};
    const active = new AbortController();
    request = { controller: active, patch };
    let error: string | undefined;
    try {
      confirmed = await save(patch, active.signal);
    } catch (failure) {
      error = failure instanceof Error ? failure.message : "Could not save settings.";
    } finally {
      request = undefined;
    }
    if (disposed) return;
    const hasPending = Object.keys(pending).length > 0;
    publish({
      settings: { ...confirmed, ...pending },
      status: error ? "error" : hasPending ? "saving" : "saved",
      error,
    });
    if (hasPending && timer === undefined) void flush();
  }

  return {
    update(patch: Partial<AccountSettings>) {
      if (disposed || !Object.keys(patch).length) return;
      pending = { ...pending, ...patch };
      publish({ settings: { ...confirmed, ...request?.patch, ...pending }, status: "saving" });
      clearTimeout(timer);
      timer = setTimeout(() => {
        timer = undefined;
        void flush();
      }, delayMs);
    },
    dispose() {
      disposed = true;
      clearTimeout(timer);
      request?.controller.abort();
    },
  };
}
