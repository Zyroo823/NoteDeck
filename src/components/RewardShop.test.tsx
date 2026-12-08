import { readFileSync } from "node:fs";
import { cosmeticCatalog } from "../lib/cosmeticCatalog";
import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { ProfileArtwork } from "./ProfileArtwork";
import { ProfileAvatar } from "./ProfileAvatar";
import { RewardShop } from "./RewardShop";
import type { StudyProfile } from "../types/wallet";

test("cover previews use the equipped avatar and frame and show the exact unlock shortfall", () => {
  const profile: StudyProfile = {
    name: "Learner",
    wallet: { availablePoints: 44, lifetimePoints: 200, level: 3, pointsToNextLevel: 100, transactions: [] },
    cosmetics: [
      { id: "ridgeline", collection: "Originals", renderer: "ridgeline", name: "Ridgeline", kind: "cover", price: 90, owned: false },
      { id: "moonrise", collection: "Originals", renderer: "moonrise", name: "Moonrise", kind: "cover", price: 30, owned: false },
      { id: "afterglow", collection: "Originals", renderer: "afterglow", name: "Afterglow", kind: "cover", price: 130, owned: true },
    ],
    equipped: { avatar: "orbit", frame: "sea-glass", cover: "afterglow" },
  };
  const html = renderToStaticMarkup(<RewardShop profile={profile} pending={false} notice="" error=""
    onBrowse={() => {}} onPreview={() => {}} onReset={() => {}} />);
  assert.match(html, /Try on Moonrise, Originals cover, 30 Study Points, not owned/);
  assert.match(html, /46 more points needed/);
  assert.match(html, /Afterglow, Originals cover, 130 Study Points, equipped/);
  assert.match(html, /Restore default cover/);
  assert.ok(html.indexOf("Moonrise") < html.indexOf("Ridgeline"));
  assert.equal(html.match(/data-frame="sea-glass"/g)?.length, 3);
  assert.equal(html.match(/lucide-orbit/g)?.length, 3);
});



test("Midnight Grid uses the same scalable rings and monogram in the profile and header", () => {
  const equipped = { cover: "midnight-crossline", frame: "midnight-orbitals", avatar: "midnight-graph" };
  const profile = renderToStaticMarkup(<ProfileArtwork name="Ada" equipped={equipped} />);
  const header = renderToStaticMarkup(<ProfileAvatar name="Ada" className="size-7" avatarId={equipped.avatar} frameId={equipped.frame} />);
  assert.match(profile, /data-cover="crossline"/);
  for (const html of [profile, header]) {
    assert.match(html, /data-frame="orbitals"/);
    assert.match(html, /data-avatar="graph"/);
    assert.match(html, />A<\/text>/);
  }
  const fallback = renderToStaticMarkup(<ProfileArtwork name="Ada" equipped={{ cover: "removed", frame: "removed", avatar: "removed" }} />);
  assert.match(fallback, /data-cover="default"/);
  assert.match(fallback, /data-avatar="ink"/);
  assert.doesNotMatch(fallback, /data-frame=/);
});

test("each remaining collection resolves its cover, framed portrait and monogram in shop and header sizes", () => {
  const collections = [
    ["studio", "cutout", "offset", "block"],
    ["terminal", "listing", "brackets", "caret"],
    ["contour", "watershed", "intervals", "basin"],
    ["glasshouse", "headland", "aperture", "pane"],
  ];
  for (const [collection, cover, frame, avatar] of collections) {
    const equipped = { cover: collection + "-" + cover, frame: collection + "-" + frame, avatar: collection + "-" + avatar };
    const shop = renderToStaticMarkup(<ProfileArtwork name="Ana" equipped={equipped} compact />);
    const header = renderToStaticMarkup(<ProfileAvatar name="Ana" avatarId={equipped.avatar} frameId={equipped.frame} className="size-7" />);
    assert.ok(shop.includes('data-cover="' + cover + '"><svg'));
    for (const markup of [shop, header]) {
      assert.ok(markup.includes('data-avatar="' + avatar + '"><svg'));
      assert.ok(markup.includes('data-frame="' + frame + '"'));
      assert.match(markup, /class="collection-frame"/);
      assert.match(markup, />A<\/text>/);
    }
  }
});

test("every catalog renderer produces its own art or names an explicit CSS treatment", () => {
  const styles = readFileSync(new URL("./reward-shop.css", import.meta.url), "utf8");
  const cssOnly = new Set(["moonrise", "ridgeline", "afterglow", "halo", "sea-glass"]);
  for (const item of cosmeticCatalog) {
    const equipped = { [item.kind]: item.id };
    const html = renderToStaticMarkup(<ProfileArtwork name="Ada" equipped={equipped} />);
    const attr = 'data-' + item.kind + '="' + item.renderer + '"';
    assert.ok(html.includes(attr), item.id);
    if (item.kind === "avatar") {
      // Included initials use a colored face; the other avatars draw a motif or monogram.
      const face = html.slice(html.indexOf('class="cosmetic-face'));
      const hasDesign = face.includes("<svg") || /bg-(?:indigo|emerald|amber)-100/.test(face);
      assert.ok(hasDesign, item.id);
    } else {
      const art = item.kind === "cover" ? html.slice(0, html.indexOf("cosmetic-portrait")) : html;
      if (cssOnly.has(item.renderer)) assert.ok(styles.includes("[" + attr + "]"), item.id);
      else assert.ok(art.includes("<svg"), item.id);
    }
  }
});
