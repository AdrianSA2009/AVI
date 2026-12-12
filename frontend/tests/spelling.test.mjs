import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_SPELLING_LENGTH, prepareSpelling } from "../features/dashboard/spelling.ts";

const UNSUPPORTED = ["J", "Z"];

test("upper-cases and keeps single spaces", () => {
  assert.deepEqual(prepareSpelling("sibi  hebat", UNSUPPORTED), { text: "SIBI HEBAT", notes: [] });
});

test("drops digits and punctuation and says so", () => {
  const result = prepareSpelling("Halo, apa kabar? 123", UNSUPPORTED);
  assert.equal(result.text, "HALO APA KABAR");
  assert.deepEqual(result.notes, ["Angka dan tanda baca dilewati."]);
});

test("refuses unsupported letters by default", () => {
  const result = prepareSpelling("jalan", UNSUPPORTED);
  assert.equal(result.text, "");
  assert.match(result.error, /J/);
});

test("skips unsupported letters when asked, and reports them", () => {
  const result = prepareSpelling("Jangan lupa", UNSUPPORTED, { skipUnsupported: true });
  assert.equal(result.text, "ANGAN LUPA");
  assert.ok(result.notes.some((note) => note.includes("J")));
});

test("a message made only of unsupported letters or symbols cannot be played", () => {
  assert.ok(prepareSpelling("jz", UNSUPPORTED, { skipUnsupported: true }).error);
  assert.ok(prepareSpelling("123 ?!", UNSUPPORTED).error);
});

test("long text is cut to the limit with a note", () => {
  const result = prepareSpelling("a".repeat(200), UNSUPPORTED);
  assert.equal(result.text.length, MAX_SPELLING_LENGTH);
  assert.ok(result.notes.some((note) => note.includes(String(MAX_SPELLING_LENGTH))));
});
