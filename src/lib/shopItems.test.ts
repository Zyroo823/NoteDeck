import assert from "node:assert/strict";
import test from "node:test";
import { shopItems } from "./shopItems";
import { cosmeticCatalog } from "./cosmeticCatalog";
import type { StudyProfile } from "../types/wallet";

test("shop filters by slot and collection and orders equipped, owned and affordable items first", () => {
  const profile: StudyProfile = {
    name: "Ada", equipped: { cover: "contour-watershed" },
    wallet: { availablePoints: 90, lifetimePoints: 300, pointsToNextLevel: 100, level: 4, transactions: [] },
    cosmetics: cosmeticCatalog.map(item => ({ ...item, owned: item.price === 0 || ["contour-watershed", "afterglow"].includes(item.id) })),
  };
  const original = profile.cosmetics.map(item => item.id);
  assert.deepEqual(shopItems(profile, "cover", "All").map(item => item.name),
    ["Watershed", "Afterglow", "Moonrise", "Headland", "Crossline", "Ridgeline", "Listing", "Cutout"]);
  assert.deepEqual(shopItems(profile, "frame", "Studio").map(item => item.name), ["Offset"]);
  assert.deepEqual(shopItems(profile, "avatar", "Missing"), []);
  assert.deepEqual(profile.cosmetics.map(item => item.id), original);
});
