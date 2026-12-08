import assert from "node:assert/strict";
import test from "node:test";
import { cosmeticCatalog, cosmeticFor, resolveEquipped } from "./cosmeticCatalog";

test("catalog IDs and category names are unique and only the three included avatars cost zero", () => {
  const names = new Set<string>();
  const included = new Set(["ink", "jade", "gold"]);
  for (const item of cosmeticCatalog) {
    assert.ok(item.id.trim() && item.renderer.trim() && item.collection.trim());
    assert.ok(["cover", "avatar", "frame"].includes(item.kind), item.id);
    assert.ok(Number.isSafeInteger(item.price), item.id);
    if (included.has(item.id)) {
      assert.equal(item.kind, "avatar");
      assert.equal(item.price, 0);
    } else {
      assert.ok(item.price > 0, item.id);
    }
    const name = item.kind + "/" + item.name.trim().toLowerCase();
    assert.ok(item.name.trim() && !names.has(name), name);
    names.add(name);
  }
});

test("cosmetic lookups are unique, category-specific and include the Midnight Grid price ladder", () => {
  assert.equal(new Set(cosmeticCatalog.map(item => item.id)).size, cosmeticCatalog.length);
  for (const item of cosmeticCatalog) assert.equal(cosmeticFor(item.kind, item.id), item);
  assert.equal(cosmeticFor("frame", "ink"), undefined);
  assert.equal(cosmeticFor("cover", "removed"), undefined);
  assert.deepEqual(cosmeticCatalog.filter(item => item.collection === "Midnight Grid").map(item =>
    [item.kind, item.renderer, item.price]), [["cover", "crossline", 90], ["frame", "orbitals", 100], ["avatar", "graph", 40]]);
});

test("equipped slots preserve legacy items and recover independently from unknown or misplaced IDs", () => {
  assert.deepEqual(resolveEquipped(), { avatar: "ink" });
  const original = { avatar: "bloom", cover: "ridgeline", frame: "halo" };
  assert.deepEqual(resolveEquipped(original), original);
  assert.deepEqual(resolveEquipped({ avatar: "removed", frame: "jade", cover: "midnight-crossline" }),
    { avatar: "ink", cover: "midnight-crossline" });
});
