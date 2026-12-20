import { frameArt, monogramArt } from "./collectionArt";
import { cosmeticFor } from "../lib/cosmeticCatalog";
import { Flame, Flower2, Orbit } from "lucide-react";
import { useState } from "react";
import type { AvatarAppearance } from "../types/api";

const motifs = new Map([["orbit", Orbit], ["bloom", Flower2], ["flare", Flame]]);
const avatarStyles = new Map([
  ["ink", "bg-indigo-100 text-indigo-900 dark:bg-indigo-400/25 dark:text-indigo-100"],
  ["jade", "bg-emerald-100 text-emerald-900 dark:bg-emerald-400/25 dark:text-emerald-100"],
  ["gold", "bg-amber-100 text-amber-900 dark:bg-amber-400/25 dark:text-amber-100"],
  ["orbit", "bg-linear-to-br from-indigo-700 to-violet-800 text-white"],
  ["bloom", "bg-linear-to-br from-rose-600 to-fuchsia-800 text-white"],
  ["flare", "bg-linear-to-br from-amber-600 to-red-800 text-white"],
]);

export function ProfileAvatar({ name, avatarId, frameId, avatarUrl, className }: AvatarAppearance & {
  name: string;
  className: string;
}) {
  const [failedUrl, setFailedUrl] = useState<string>();
  const avatar = cosmeticFor("avatar", avatarId)?.renderer ?? "ink";
  const frame = cosmeticFor("frame", frameId)?.renderer;
  const monogram = monogramArt.get(avatar);
  const frameShape = frame && frameArt.get(frame);
  const Motif = motifs.get(avatar);
  const initial = Array.from(name.trim())[0]?.toUpperCase() ?? "N";
  return <span aria-hidden="true" className={`cosmetic-portrait shrink-0 ${className}`} data-frame={frame}>
    <span className={`cosmetic-face grid size-full place-items-center rounded-full font-bold ${avatarStyles.get(avatar) ?? ""}`} data-avatar={avatar}>
      {avatarUrl && failedUrl !== avatarUrl ? <img src={avatarUrl} alt="" loading="lazy" decoding="async" width={128} height={128} className="size-full rounded-[inherit] object-cover" onError={() => setFailedUrl(avatarUrl)} /> : monogram ? <svg viewBox="0 0 40 40" width="100%" height="100%" aria-hidden="true">
        {monogram}
        <text x={avatar === "caret" ? 17 : 20} y="21" dominantBaseline="central" textAnchor="middle" fill="currentColor" fontSize="22">{initial}</text>
      </svg> : avatar === "graph" ? <svg viewBox="0 0 40 40" width="100%" height="100%" aria-hidden="true">
        <path d="M5 0v40M12 0v40M28 0v40M35 0v40M0 5h40M0 12h40M0 28h40M0 35h40"
          fill="none" stroke="var(--midnight-slate)" strokeWidth=".75" />
        <rect x="9" y="8" width="22" height="24" fill="var(--midnight-navy)" />
        <text x="20" y="21" dominantBaseline="central" textAnchor="middle" fill="currentColor" fontSize="22">{initial}</text>
      </svg> : Motif ? <Motif aria-hidden="true" className="size-[58%]" strokeWidth={1.7} /> : initial}
    </span>
    {frameShape && <svg className="collection-frame" viewBox="0 0 40 40" aria-hidden="true">{frameShape}</svg>}
    {frame === "orbitals" && <svg className="orbital-rings" viewBox="0 0 40 40" aria-hidden="true">
      <circle cx="20" cy="20" r="19.2" />
      <circle cx="20" cy="20" r="16.2" />
    </svg>}
  </span>;
}
