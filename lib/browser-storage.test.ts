import { test } from "node:test";
import assert from "node:assert/strict";
import { createBrowserStorage } from "./browser-storage.ts";

test("denied storage starts an isolated draft and never writes it back after access returns", async () => {
  let denied = true;
  const data = new Map([["plan", "saved"]]);
  const storage = createBrowserStorage(() => {
    if (denied) throw new DOMException("Denied", "SecurityError");
    return {
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => data.set(key, value),
    };
  });
  let notices = 0;
  const stop = storage.subscribe(() => notices++);
  assert.equal(storage.read("plan"), null);
  assert.equal(storage.isTemporary(), true);
  denied = false;
  assert.equal(storage.read("plan"), null);
  storage.write("plan", "local");
  storage.write("calendar", "Monday");
  assert.equal(storage.read("plan"), "local");
  assert.equal(storage.read("calendar"), "Monday");
  assert.deepEqual([...data], [["plan", "saved"]]);
  await Promise.resolve();
  assert.equal(notices, 1);
  stop();
});

test("quota exhaustion keeps the failed edit, reads unseen keys and isolates subsequent tab changes", () => {
  const data = new Map([["plan", "before"], ["friends", "Sam"]]);
  let full = false;
  const storage = createBrowserStorage(() => ({
    getItem: (key) => data.get(key) ?? null,
    setItem(key, value) {
      if (full) throw new DOMException("Full", "QuotaExceededError");
      data.set(key, value);
    },
  }));
  storage.write("plan", "first");
  assert.equal(data.get("plan"), "first");
  data.set("plan", "another tab");
  assert.equal(storage.read("plan"), "another tab");
  full = true;
  storage.write("plan", "latest");
  assert.equal(storage.read("plan"), "latest");
  assert.equal(storage.read("friends"), "Sam");
  full = false;
  data.set("friends", "Jordan");
  assert.equal(storage.read("friends"), "Sam");
  storage.write("plan", "next");
  assert.equal(data.get("plan"), "another tab");
});

test("losing read access preserves the last known contents", () => {
  let blocked = false;
  const storage = createBrowserStorage(() => ({
    getItem() {
      if (blocked) throw new Error("unavailable");
      return "Monday";
    },
    setItem: () => assert.fail("unexpected persistent write"),
  }));
  assert.equal(storage.read("calendar"), "Monday");
  blocked = true;
  assert.equal(storage.read("calendar"), "Monday");
  storage.write("calendar", "Friday");
  assert.equal(storage.read("calendar"), "Friday");
});
