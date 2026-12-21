import { Skeleton, SkeletonFrame, useSkeletonLoading } from "./Skeleton";
import { useEffect, useRef, useState } from "react";
import { ConfirmDialog } from "@/src/components/ConfirmDialog";
import { ProfileArtwork } from "./ProfileArtwork";
import { RewardShop, RewardShopSkeleton } from "./RewardShop";
import { ProfilePhotoEditor } from "./ProfilePhotoEditor";
import type { AuthUser } from "../types/api";
import type { Cosmetic, EquippedCosmetics, PointTransaction, StudyProfile } from "@/src/types/wallet";

const panel = "rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#141926]";
const muted = "text-slate-600 dark:text-slate-400";
const button = "min-h-11 rounded-xl border border-slate-300 px-4 text-sm font-semibold hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:hover:bg-[#1C2336]";
const number = new Intl.NumberFormat();
const date = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
function transactionLabel(entry: PointTransaction) {
  if (entry.kind === "purchase") return entry.itemName;
  if (entry.kind === "match_reward") return "Match reward";
  if (entry.kind === "sprint_reward") return "Study Sprint reward";
  if (entry.kind === "group_mock_bonus") return "Group Mock Test bonus";
  return entry.kind === "mock_test_reward" ? "Mock Test reward" : "Test reward";
}

export function StudyProfileView({ user, onUserUpdated, onAppearanceChange }: {
  user: AuthUser; onUserUpdated: (user: AuthUser) => void; onAppearanceChange: (equipped: EquippedCosmetics) => void;
}) {
  const [profile, setProfile] = useState<StudyProfile>();
  const [error, setError] = useState("");
  const showLoading = useSkeletonLoading(!profile && !error);
  const [notice, setNotice] = useState("");
  const [retry, setRetry] = useState(0);
  const [pending, setPending] = useState(false);
  const [confirmItem, setConfirmItem] = useState<Cosmetic>();
  const [previewId, setPreviewId] = useState<string>();
  const previewTrigger = useRef<HTMLButtonElement>(null);
  const previewHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (previewId) {
      previewHeading.current?.focus({ preventScroll: true });
      previewHeading.current?.closest("section")?.scrollIntoView({ block: "start" });
    } else {
      previewTrigger.current?.focus();
    }
  }, [previewId]);
  const [visibleHistory, setVisibleHistory] = useState(10);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/profile", { signal: controller.signal });
        if (!response.ok) throw new Error();
        const data = await response.json() as StudyProfile;
        if (!controller.signal.aborted) setProfile(data);
      } catch {
        if (!controller.signal.aborted) setError("Could not load your profile. Try again.");
      }
    }
    void load();
    return () => controller.abort();
  }, [retry]);

  async function changeItem(input: { itemId: string } | { reset: "cover" | "frame" }, action: "purchase" | "equip", success: string) {
    if (pending) return;
    setPending(true);
    setNotice("");
    setError("");
    try {
      const response = await fetch(`/api/profile/cosmetics/${action}`, {
        method: action === "purchase" ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(15_000),
        body: JSON.stringify(input),
      });
      if (!response.ok) {
        const detail = await response.json().catch(() => null) as { error?: string } | null;
        setError(detail?.error ?? "Could not update your profile. Try again.");
        return;
      }
      const updated = await response.json() as StudyProfile;
      setProfile(updated);
      if (action === "purchase") window.dispatchEvent(new Event("study-wallet-updated"));
      onAppearanceChange(updated.equipped);
      setNotice(success);
    } catch {
      setError("Could not update your profile. Try again.");
    } finally {
      setPending(false);
      setConfirmItem(undefined);
    }
  }

  if (showLoading) return <StudyProfileSkeleton hasPhoto={Boolean(user.avatarUrl)} />;
  if (!profile) return <section className="space-y-3">
    <h1 className="text-2xl font-bold">Study profile</h1>
    {error ? <div className="space-y-2">
      <p role="alert">{error}</p>
      <button type="button" className={button} onClick={() => { setError(""); setRetry(count => count + 1); }}>Try again</button>
    </div> : null}
  </section>;

  const { wallet, equipped, name } = profile;
  const preview = profile.cosmetics.find(item => item.id === previewId);
  const appearance = preview ? { ...equipped, [preview.kind]: preview.id } : equipped;
  const shortfall = preview ? Math.max(0, preview.price - wallet.availablePoints) : 0;
  function closePreview() {
    setPreviewId(undefined);
  }
  return <div className="skeleton-content mx-auto max-w-4xl space-y-6">
    <section className={`scroll-mt-20 overflow-hidden ${panel}`} aria-labelledby="profile-name">
      <ProfileArtwork name={name} equipped={appearance} avatarUrl={preview?.kind === "avatar" ? undefined : user.avatarUrl} />
      <div className="flex flex-wrap items-end justify-between gap-4 px-6 pt-2 pb-5">
        <div className="min-w-0">
          <h1 id="profile-name" className="wrap-anywhere text-2xl font-bold">{name}</h1>
          <p className={`mt-1 text-sm ${muted}`}>Level {wallet.level} · {number.format(wallet.pointsToNextLevel)} points to the next level</p>
        </div>
        <dl><dt className={`text-sm ${muted}`}>Lifetime Study Points</dt>
          <dd className="font-mono-nums text-xl font-bold">{number.format(wallet.lifetimePoints)}</dd></dl>
      </div>
      {!preview && <div className="border-t border-slate-200 px-4 py-5 sm:px-6 dark:border-slate-800">
        <ProfilePhotoEditor user={user} disabled={pending} onUserUpdated={updated => {
          onUserUpdated(updated);
          setProfile(current => current && { ...current, avatarUrl: updated.avatarUrl });
        }} />
      </div>}
      {preview && <div className="shop-fitting" onKeyDown={event => {
        if (event.key === "Escape" && !pending && !confirmItem) closePreview();
      }}>
        <div>
          <h2 ref={previewHeading} tabIndex={-1} className="font-bold">Trying on {preview.name}</h2>
          <p className={`text-sm ${muted}`}>{preview.collection} · {preview.kind}</p>
        </div>
        <div className="shop-fitting-actions">
          <button className={button + " px-3"} type="button" disabled={pending} onClick={closePreview}>Back to shop</button>
          {equipped[preview.kind] === preview.id ? <span className="text-sm font-semibold">Equipped</span>
            : preview.owned ? <button className="shop-confirm" type="button" disabled={pending}
              onClick={() => void changeItem({ itemId: preview.id }, "equip", `${preview.name} equipped.`)}>Equip {preview.name}</button>
            : <button className="shop-confirm" type="button" disabled={pending || shortfall > 0} onClick={() => setConfirmItem(preview)}>
              {shortfall ? `${shortfall.toLocaleString()} more points needed` : `Buy for ${number.format(preview.price)} Study Points`}
            </button>}
        </div>
        <p role="status" className={notice ? "text-sm font-semibold" : "sr-only"}>{notice}</p>
        {error && <p role="alert">{error}</p>}
      </div>}
    </section>

    <RewardShop profile={profile} pending={pending} notice={preview ? "" : notice} error={preview ? "" : error}
      onPreview={(item, trigger) => {
        previewTrigger.current = trigger;
        setError("");
        setNotice("");
        setPreviewId(item.id);
        if (previewId === item.id) previewHeading.current?.focus();
      }}
      onBrowse={() => { previewTrigger.current = null; setPreviewId(undefined); setNotice(""); }}
      onReset={kind => void changeItem({ reset: kind }, "equip", `Default ${kind} restored.`)} />

    <section aria-labelledby="history-heading" className={`p-4 sm:p-6 ${panel}`}>
      <h2 id="history-heading" className="text-lg font-semibold">Point history</h2>
      {!wallet.transactions.length && <p className={`mt-2 text-sm ${muted}`}>Your Study Point earnings and purchases will appear here.</p>}
      <ul className="mt-2 divide-y divide-slate-200 dark:divide-slate-800">
        {wallet.transactions.slice(0, visibleHistory).map(entry => <li key={entry.id} className="flex items-center justify-between gap-3 py-3 text-sm">
          <div>
            <p className="font-medium">{transactionLabel(entry)}</p>
            <time dateTime={entry.createdAt} className={`text-xs ${muted}`}>{date.format(new Date(entry.createdAt))}</time>
          </div>
          <span className={`shrink-0 font-mono-nums font-semibold ${entry.amount > 0 ? "text-emerald-700 dark:text-emerald-300" : muted}`}>
            {entry.amount > 0 ? "+" : ""}{number.format(entry.amount)}
          </span>
        </li>)}
      </ul>
      {visibleHistory < wallet.transactions.length && <button type="button" className={`mt-2 ${button}`} onClick={() => setVisibleHistory(count => count + 10)}>Show more</button>}
    </section>

    <ConfirmDialog open={!!confirmItem} title={confirmItem ? `Buy ${confirmItem.name}?` : ""}
      message={confirmItem ? `Spend ${number.format(confirmItem.price)} Study Points. You’ll have ${number.format(wallet.availablePoints - confirmItem.price)} available after purchase.` : ""}
      confirmLabel="Buy cosmetic" loading={pending} loadingLabel="Buying…" tone="standard"
      onConfirm={() => {
        if (confirmItem) void changeItem({ itemId: confirmItem.id }, "purchase", `Bought ${confirmItem.name}.`);
      }}
      onCancel={() => setConfirmItem(undefined)} />
  </div>;
}

function StudyProfileSkeleton({ hasPhoto }: { hasPhoto: boolean }) {
  return <SkeletonFrame label="Loading your profile" className="mx-auto max-w-4xl space-y-6">
    <section className={`scroll-mt-20 overflow-hidden ${panel}`}>
      <div className="profile-art"><Skeleton variant="rect" className="profile-landscape w-full" /><Skeleton variant="circle" className="profile-portrait" /></div>
      <div className="flex flex-wrap items-end justify-between gap-4 px-6 pt-2 pb-5">
        <div className="min-w-0"><Skeleton className="h-8 w-40" /><Skeleton className="mt-1 h-5 w-56 max-w-full" /></div>
        <div><Skeleton className="h-5 w-36" /><Skeleton className="h-7 w-20" /></div>
      </div>
      <div className="border-t border-slate-200 px-4 py-5 sm:px-6 dark:border-slate-800">
        <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
          <Skeleton variant="circle" className="size-16" />
          <div className="min-w-0 flex-1 space-y-2"><div className="flex flex-wrap gap-2">
              <Skeleton variant="rect" className="h-11 w-36" />{hasPhoto && <Skeleton variant="rect" className="h-11 w-36" />}
            </div><Skeleton className="h-5 w-3/4" /></div>
        </div>
      </div>
    </section>
    <RewardShopSkeleton />
    <section className={`p-4 sm:p-6 ${panel}`}><Skeleton className="h-7 w-32" /><Skeleton className="mt-2 h-5 w-3/4" /></section>
  </SkeletonFrame>;
}
