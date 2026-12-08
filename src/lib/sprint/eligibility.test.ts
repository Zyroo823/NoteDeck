import assert from "node:assert/strict";
import test from "node:test";
import { countSprintPairs } from "./eligibility";

test("the picker and start check count distinct complete pairs after normalizing both sides", () => {
  assert.equal(countSprintPairs([
    { term: "Study hall", definition: "Reading room" },
    { term: "  STUDY   HALL ", definition: " reading\nROOM " },
    { term: "", definition: "Empty term" },
    { term: "Empty definition", definition: "   " },
    { term: "Study hall", definition: "Another meaning" },
    { term: "Library", definition: "Reading room" },
  ]), 3);
});
