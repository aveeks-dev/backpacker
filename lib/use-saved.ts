"use client";

import { storedValue } from "./browser-storage";

import { useCallback, useSyncExternalStore } from "react";

const storage = storedValue("backpacker.saved.v1");
const subscribe = storage.subscribe;
const EMPTY: string[] = [];

let cache: { raw: string | null; parsed: string[] } = { raw: null, parsed: EMPTY };

function read(): string[] {
  const raw = storage.read();
  if (raw === cache.raw) return cache.parsed;
  let parsed = EMPTY;
  try {
    const value = raw ? JSON.parse(raw) : EMPTY;
    if (Array.isArray(value)) parsed = value.filter((x) => typeof x === "string");
  } catch {
    parsed = EMPTY;
  }
  cache = { raw, parsed };
  return parsed;
}

/** Courses the student bookmarked, stored only in this browser. */
export function useSaved() {
  const ids = useSyncExternalStore(subscribe, read, () => EMPTY);
  const toggle = useCallback((id: string) => {
    const cur = read();
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    storage.write(JSON.stringify(next));
  }, []);
  return { ids, toggle };
}
