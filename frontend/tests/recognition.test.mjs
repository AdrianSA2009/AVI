// Run: npm test   (Node's built-in test runner; no camera or browser needed)
import assert from "node:assert/strict";
import { test } from "node:test";
import { appendToDraft, createRecognizer } from "../features/dashboard/recognition.ts";

const frame = (label, confidence = 0.9) => ({ label, confidence });
const feed = (recognizer, frames) => frames.map((item) => recognizer.push(item));

test("accepts a label only after 4 of the last 5 frames agree", () => {
  const r = createRecognizer();
  assert.deepEqual(feed(r, [frame("Makan"), frame("Makan"), frame("Makan")]), [null, null, null]);
  assert.equal(r.push(frame("Makan")), "Makan");
});

test("tolerates one wrong frame inside the window", () => {
  const r = createRecognizer();
  const out = feed(r, [frame("Aku"), frame("Aku"), frame("Kamu"), frame("Aku"), frame("Aku")]);
  assert.deepEqual(out.filter(Boolean), ["Aku"]);
});

test("ignores frames below the confidence threshold", () => {
  const r = createRecognizer();
  const out = feed(r, Array.from({ length: 10 }, () => frame("Makan", 0.69)));
  assert.deepEqual(out.filter(Boolean), []);
});

test("does not repeat a held sign, but accepts it again after the hand leaves", () => {
  const r = createRecognizer();
  const held = feed(r, Array.from({ length: 12 }, () => frame("Tidur")));
  assert.deepEqual(held.filter(Boolean), ["Tidur"]);
  feed(r, [null, null, null]); // hand leaves
  const again = feed(r, Array.from({ length: 5 }, () => frame("Tidur")));
  assert.deepEqual(again.filter(Boolean), ["Tidur"]);
});

test("a single low-confidence frame does not re-trigger the same label", () => {
  const r = createRecognizer();
  feed(r, Array.from({ length: 5 }, () => frame("Ibu")));
  const out = feed(r, [frame("Ibu"), frame("Ibu", 0.3), frame("Ibu"), frame("Ibu"), frame("Ibu")]);
  assert.deepEqual(out.filter(Boolean), []);
});

test("a different label is accepted without waiting for the hand to leave", () => {
  const r = createRecognizer();
  feed(r, Array.from({ length: 5 }, () => frame("Aku")));
  const out = feed(r, Array.from({ length: 5 }, () => frame("Kamu")));
  assert.deepEqual(out.filter(Boolean), ["Kamu"]);
});

test("reset forgets the window", () => {
  const r = createRecognizer();
  feed(r, Array.from({ length: 3 }, () => frame("Aku")));
  r.reset();
  assert.equal(r.push(frame("Aku")), null);
});

test("words are joined with spaces", () => {
  assert.equal(appendToDraft("", "Aku"), "Aku");
  assert.equal(appendToDraft("Aku", "Makan"), "Aku Makan");
  assert.equal(appendToDraft("Aku ", "Makan"), "Aku Makan");
});

test("letters are spelled together and a word starts a new token", () => {
  assert.equal(appendToDraft("", "A"), "A");
  assert.equal(appendToDraft("A", "B"), "AB");
  assert.equal(appendToDraft("AB", "C"), "ABC");
  assert.equal(appendToDraft("Makan", "A"), "Makan A");
  assert.equal(appendToDraft("Makan A", "B"), "Makan AB");
  assert.equal(appendToDraft("AB", "Makan"), "AB Makan");
});

test("affixes attach to the previous word without a hyphen", () => {
  assert.equal(appendToDraft("Makan", "-an"), "Makanan");
  assert.equal(appendToDraft("Tidur", "ber-"), "Tidurber");
  assert.equal(appendToDraft("", "me-"), "me");
});

test("the draft never exceeds 200 characters", () => {
  const full = "x".repeat(199);
  assert.equal(appendToDraft(full, "Aku"), full);
});
