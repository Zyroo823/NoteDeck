import { coverArt } from "./collectionArt";
import { useId } from "react";
import { cosmeticFor } from "../lib/cosmeticCatalog";
import type { EquippedCosmetics } from "../types/wallet";
import { ProfileAvatar } from "./ProfileAvatar";

export function ProfileArtwork({ name, equipped, avatarUrl, compact = false }: {
  name: string;
  equipped: EquippedCosmetics;
  avatarUrl?: string;
  compact?: boolean;
}) {
  const dots = useId();
  const cover = cosmeticFor("cover", equipped.cover)?.renderer ?? "default";
  return <div aria-hidden="true" className={compact ? "profile-art profile-art-small" : "profile-art"}>
    <div className="profile-landscape" data-cover={cover}>
      {coverArt.get(cover)}
      {cover === "crossline" && <svg className="crossline-field" width="100%" height="100%" aria-hidden="true">
        <defs><pattern id={dots} width="12" height="12" patternUnits="userSpaceOnUse">
          <circle cx="6" cy="6" r="1" fill="var(--midnight-slate)" />
        </pattern></defs>
        <rect width="100%" height="100%" fill={`url(#${dots})`} />
      </svg>}
    </div>
    <ProfileAvatar name={name} avatarId={equipped.avatar} frameId={equipped.frame} avatarUrl={avatarUrl}
      className="profile-portrait text-[1.6em]" />
  </div>;
}
