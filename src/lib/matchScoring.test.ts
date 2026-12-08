import assert from "node:assert/strict";
import test from "node:test";
import { scoreRound } from "./matchScoring";

const pairs = Array.from({length:6}, (_,i) => ({a:"term"+i,b:"definition"+i}));
const tiles = pairs.flatMap(({a,b},i) => [a,b].map(id => ({id,pairId:String(i)})));
const miss = {a:pairs[4].a,b:pairs[5].b};

test("a perfect six-pair streak awards 10, 15, 20, 25, 30 and 30", () => {
  assert.deepEqual(pairs.map((_,i) => scoreRound(tiles,pairs.slice(0,i+1)).points), [10,25,45,70,100,130]);
  assert.deepEqual(scoreRound(tiles,pairs), {points:130,bestCombo:6,matches:6,mistakes:0});
});
test("a miss in the middle resets the streak and preserves earlier points", () => {
  assert.deepEqual(scoreRound(tiles,[...pairs.slice(0,3),miss,...pairs.slice(3)]), {points:90,bestCombo:3,matches:6,mistakes:1});
});
test("one or more misses before the first match do not reduce later awards", () => {
  for (const mistakes of [1,3]) {
    assert.deepEqual(scoreRound(tiles,[...Array(mistakes).fill(miss),...pairs]), {points:130,bestCombo:6,matches:6,mistakes});
  }
});
test("replay rejects unknown tiles, a double pick, and reuse after a match", () => {
  for (const move of [{a:"unknown",b:pairs[1].b},{a:pairs[1].a,b:pairs[1].a},pairs[0]]) {
    assert.throws(() => scoreRound(tiles,[pairs[0],move]), /Invalid tile/);
  }
});
