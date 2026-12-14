import { useEffect, useRef, useState } from "react";
import { accountSettingsSchema, type AccountSettings } from "./schemas";
import { createSettingsSaveQueue, type SettingsSaveState } from "./settingsSaveQueue";

type AccountSettingsState = {
  settings: AccountSettings | null;
  status: SettingsSaveState["status"] | "loading" | "ready";
  error?: string;
};

const loading: AccountSettingsState = { settings: null, status: "loading" };

async function readSettingsResponse(response: Response) {
  const data = await response.json() as { settings?: unknown; error?: { message?: string } };
  if (!response.ok) throw new Error(data.error?.message ?? "Could not load account settings.");
  return accountSettingsSchema.parse(data.settings);
}

export function useAccountSettings(userId?: string) {
  const [snapshot, setSnapshot] = useState<{ userId: string; state: AccountSettingsState }>();
  const [retry, setRetry] = useState(0);
  const activeQueue = useRef<{ userId: string; queue: ReturnType<typeof createSettingsSaveQueue> } | null>(null);

  useEffect(() => {
    if (!userId) return;
    const owner = userId;
    const request = new AbortController();
    const publish = (state: AccountSettingsState) => setSnapshot({ userId: owner, state });

    async function load() {
      publish(loading);
      try {
        const response = await fetch("/api/settings", { signal: request.signal, cache: "no-store" });
        const settings = await readSettingsResponse(response);
        if (request.signal.aborted) return;
        const queue = createSettingsSaveQueue(settings, async (patch, signal) => {
          try {
            const response = await fetch("/api/settings", {
              method: "PATCH", signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch),
            });
            return await readSettingsResponse(response);
          } catch {
            throw new Error("Could not save your preferences. Your last saved settings were restored.");
          }
        }, publish);
        activeQueue.current = { userId: owner, queue };
        publish({ settings, status: "ready" });
      } catch {
        if (!request.signal.aborted) publish({ settings: null, status: "error", error: "Could not load account preferences." });
      }
    }

    void load();
    return () => {
      request.abort();
      activeQueue.current?.queue.dispose();
      activeQueue.current = null;
    };
  }, [userId, retry]);

  return {
    state: snapshot && snapshot.userId === userId ? snapshot.state : loading,
    update(patch: Partial<AccountSettings>) {
      if (activeQueue.current?.userId === userId) activeQueue.current?.queue.update(patch);
    },
    reload: () => setRetry((value) => value + 1),
  };
}
