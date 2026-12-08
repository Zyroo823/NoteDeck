import assert from "node:assert/strict";
import test from "node:test";
import { canPlayMatch, createMatchTiles, formatMatchTime } from "./matchRound";
import { assessmentPath } from "./assessmentRoutes";

test("the Games picker and activity links open the full-screen set route", () => {
  assert.equal(assessmentPath("deck 1", "match"), "/sets/deck%201/match");
});

test("issues two uniquely identified tiles per eligible pair and caps a round at six", () => {
  for (const size of [0, 2, 3, 4, 5, 6, 40]) {
    const cards = Array.from({length: size}, (_, i) => ({id: String(i), term: "Term " + i, definition: "Answer " + i}));
    const tiles = createMatchTiles(cards);
    assert.equal(canPlayMatch(cards), size >= 3);
    assert.equal(tiles.length, size < 3 ? 0 : Math.min(size, 6) * 2);
    assert.equal(new Set(tiles.map(tile => tile.id)).size, tiles.length);
    for (const id of new Set(tiles.map(tile => tile.pairId))) {
      const pair = tiles.filter(tile => tile.pairId === id);
      assert.deepEqual(pair.map(tile => tile.kind).sort(), ["definition", "term"]);
      for (const tile of pair) assert.equal(tile.text, cards[Number(id)][tile.kind]);
    }
  }
});

test("can replace an earlier choice to avoid duplicate labels on either side", () => {
  const cards = [["a","b"], ["Ａ","c"], [" B ","d"], ["e","f"], ["f","E"], ["x","x"], ["","g"], ["h"," "]]
    .map(([term,definition], i) => ({term,definition,id:String(i)}));
  const tiles = createMatchTiles(cards);
  assert.equal(canPlayMatch(cards), true);
  assert.equal(tiles.length, 6);
  assert.equal(new Set(tiles.map(tile => tile.text.normalize("NFKC").trim().toLowerCase())).size, 6);
  assert.ok(tiles.every(tile => ["1","2","3","4"].includes(tile.pairId)));
  assert.equal(createMatchTiles(cards.slice(0,3)).length, 0);
  assert.equal(canPlayMatch(cards.slice(0,3)), false);
});

test("formats elapsed time at tenth-second and minute boundaries", () => {
  assert.equal(formatMatchTime(0), "0:00.0");
  assert.equal(formatMatchTime(59999), "0:59.9");
  assert.equal(formatMatchTime(60000), "1:00.0");
  assert.equal(formatMatchTime(125999), "2:05.9");
});
