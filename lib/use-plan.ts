"use client";

import { withCourses } from "./shared-plan";
import { storedValue } from "./browser-storage";

import { useCallback, useSyncExternalStore } from "react";

const storage = storedValue("backpacker.plan.v1");
const subscribe = storage.subscribe;
const EMPTY: string[] = [];

// Cache the parsed value so getSnapshot returns a stable reference for
// unchanged data (required by useSyncExternalStore).
let cache: { raw: string | null; parsed: string[] } = { raw: null, parsed: EMPTY };

function readSnapshot(): string[] {
  const raw = storage.read();
  if (raw === cache.raw) return cache.parsed;
  let parsed: string[] = EMPTY;
  try {
    const value = raw ? JSON.parse(raw) : EMPTY;
    if (Array.isArray(value)) parsed = value.filter((x) => typeof x === "string");
  } catch {
    parsed = EMPTY;
  }
  cache = { raw, parsed };
  return parsed;
}

function write(next: string[]) {
  storage.write(JSON.stringify(next));
}

/**
 * Shared semester-plan state, persisted to localStorage and kept in sync
 * across every component (and browser tab) that uses it.
 */
export function usePlan() {
  const ids = useSyncExternalStore(subscribe, readSnapshot, () => EMPTY);
  // false during SSR/hydration, true immediately after — lets consumers
  // avoid flashing "empty plan" UI before storage has been read.
  const mounted = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );

  const add = useCallback((request: string | readonly string[]) => {
    const cur = readSnapshot();
    const next = withCourses(cur, typeof request === "string" ? [request] : request);
    if (!next) return false;
    if (next.length !== cur.length) write(next);
    return true;
  }, []);

  const remove = useCallback((id: string) => {
    write(readSnapshot().filter((x) => x !== id));
  }, []);

  const clear = useCallback(() => write([]), []);

  const replace = useCallback((next: string[]) => {
    write(Array.from(new Set(next)));
  }, []);

  return { ids, mounted, add, remove, clear, replace };
}
