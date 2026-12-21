import { Skeleton } from "./Skeleton";
import { cosmeticCatalog } from "../lib/cosmeticCatalog";
import { shopItems } from "../lib/shopItems";
import { useState } from "react";
import { Check, CircleStar } from "lucide-react";
import { ProfileArtwork } from "./ProfileArtwork";
import type { Cosmetic, CosmeticKind, StudyProfile } from "../types/wallet";

const categories = [
  { kind: "cover", label: "Covers" },
  { kind: "avatar", label: "Avatars" },
  { kind: "frame", label: "Frames" },
] as const;

interface ShopProps {
  profile: StudyProfile;
  pending: boolean;
  notice: string;
  error: string;
  onBrowse: () => void;
  onPreview: (item: Cosmetic, trigger: HTMLButtonElement) => void;
  onReset: (kind: "frame" | "cover") => void;
}

export function RewardShop({ profile, pending, notice, error, onPreview, onBrowse, onReset }: ShopProps) {
  const [kind, setKind] = useState<CosmeticKind>("cover");
  const { cosmetics, equipped, wallet, name } = profile;
  const [collection, setCollection] = useState("All");
  const collections = ["All", ...new Set(cosmetics.map(item => item.collection))];
  const items = shopItems(profile, kind, collection);
  return <section aria-labelledby="shop-heading" className="shop-surface rounded-2xl border p-4 sm:p-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 id="shop-heading" className="text-2xl font-bold tracking-tight">Reward shop</h2>
        <p className="shop-muted mt-1 text-sm">Select an item to try it on your profile.</p>
      </div>
      <p className="shop-balance inline-flex items-center gap-2 rounded-full px-3 py-2 text-sm font-semibold">
        <CircleStar aria-hidden="true" size={17} /> {wallet.availablePoints.toLocaleString()} points available
      </p>
    </div>
    <div className="shop-categories" role="group" aria-label="Reward category">
      {categories.map(category => <button type="button" key={category.kind}
        className="shop-category min-h-11 rounded-lg px-4 text-sm font-semibold" aria-pressed={kind === category.kind}
        onClick={() => { setKind(category.kind); onBrowse(); }}>{category.label}</button>)}
    </div>
    <div className="shop-filters" role="group" aria-label="Collection">
      {collections.map(label => <button type="button" key={label} aria-pressed={collection === label}
        onClick={() => { setCollection(label); onBrowse(); }}>{label}</button>)}
    </div>
    <p role="status" className={notice ? "mb-3 text-sm font-semibold text-emerald-700 dark:text-emerald-300" : "sr-only"}>{notice}</p>
    {error && <p role="alert" className="mb-3 text-sm text-red-700 dark:text-red-300">{error}</p>}
    <ul aria-label={categories.find(category => category.kind === kind)?.label} data-kind={kind} className="shop-grid">
      {items.map(item => {
        const active = equipped[kind] === item.id;
        const missing = Math.max(0, item.price - wallet.availablePoints);
        const state = active ? "Equipped" : item.owned ? "Owned" : "Not owned";
        const price = item.price.toLocaleString() + " Study Points";
        return <li key={item.id}>
          <button type="button" className="shop-card" disabled={pending}
            aria-label={`Try on ${item.name}, ${item.collection} ${kind}, ${price}, ${state.toLowerCase()}${missing && !item.owned ? ", " + missing + " more points needed" : ""}`}
            onClick={event => onPreview(item, event.currentTarget)}>
            <ProfileArtwork name={name} equipped={{ ...equipped, [kind]: item.id }} avatarUrl={kind === "avatar" ? undefined : profile.avatarUrl} compact />
            <span className="shop-tile-copy">
              <span className="shop-muted text-xs">{item.collection}</span>
              <strong>{item.name}</strong>
              <span className="shop-tile-state">{active && <Check size={14} aria-hidden="true" />}{item.owned ? state : price}</span>
              {!item.owned && missing > 0 && <span className="shop-muted text-xs">{missing.toLocaleString()} more points needed</span>}
            </span>
          </button>
        </li>;
      })}
    </ul>
    <div className="shop-footer mt-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t pt-3 text-sm">
      <a href="/practice-test" className="shop-link inline-flex min-h-11 items-center font-semibold underline underline-offset-4">Earn points with a Test</a>
      {kind !== "avatar" && equipped[kind] && <button type="button" disabled={pending} className="min-h-11 underline underline-offset-4"
        onClick={() => onReset(kind)}>Restore default {kind}</button>}
    </div>
  </section>;
}

export function RewardShopSkeleton() {
  const covers = cosmeticCatalog.filter(item => item.kind === "cover");
  const collections = new Set(cosmeticCatalog.map(item => item.collection));
  return <section className="shop-surface rounded-2xl border p-4 sm:p-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><Skeleton className="h-8 w-36" /><Skeleton className="mt-1 h-5 w-56 max-w-full" /></div>
      <Skeleton variant="rect" className="h-9 w-44" />
    </div>
    <div className="shop-categories">
      {categories.map(category => <Skeleton key={category.kind} variant="rect" className="h-11 w-20" />)}
    </div>
    <div className="shop-filters">
      {Array.from({ length: collections.size + 1 }, (_, index) => <Skeleton key={index} className="h-11 w-24" />)}
    </div>
    <div data-kind="cover" className="shop-grid">
      {covers.map(item => <div key={item.id} className="shop-card">
        <div className="profile-art profile-art-small"><Skeleton className="profile-landscape w-full" /><Skeleton variant="circle" className="profile-portrait" /></div>
        <div className="shop-tile-copy"><Skeleton className="h-4 w-20 max-w-full" /><Skeleton className="h-6 w-3/4" /><Skeleton className="h-5 w-4/5" /></div>
      </div>)}
    </div>
    <div className="shop-footer mt-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t pt-3 text-sm"><Skeleton className="h-11 w-36" /></div>
  </section>;
}
