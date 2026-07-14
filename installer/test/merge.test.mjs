import { test } from "node:test";
import assert from "node:assert/strict";
import { deepMerge, isObj } from "../src/merge.mjs";

test("deepMerge merges nested objects, b wins on scalar conflict", () => {
  // Arrange
  const a = { enabledPlugins: { "ecc@ecc": true }, x: 1 };
  const b = { enabledPlugins: { "clovi@clovi": true }, x: 2 };
  // Act
  const out = deepMerge(a, b);
  // Assert
  assert.deepEqual(out.enabledPlugins, { "ecc@ecc": true, "clovi@clovi": true });
  assert.equal(out.x, 2);
});

test("deepMerge unions and de-duplicates arrays", () => {
  assert.deepEqual(deepMerge(["a", "b"], ["b", "c"]), ["a", "b", "c"]);
});

test("deepMerge does not mutate either input", () => {
  const a = { n: { k: 1 } };
  const b = { n: { j: 2 } };
  deepMerge(a, b);
  assert.deepEqual(a, { n: { k: 1 } });
  assert.deepEqual(b, { n: { j: 2 } });
});

test("isObj is true only for plain objects", () => {
  assert.equal(isObj({}), true);
  assert.equal(isObj([]), false);
  assert.equal(isObj(null), false);
  assert.equal(isObj("x"), false);
});
