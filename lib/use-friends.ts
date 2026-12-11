"use client";

import { useCallback, useSyncExternalStore } from "react";
import { decodeWeek, type Week } from "./friends";

// Per term, like the calendar: friends' weeks are only good for one term.
const STORAGE_KEY = "backpacker.friends.WN2027";
export const MAX_FRIENDS = 10;

export type Friend = { code: string; week: Week };

/** Friends' weeks, plus how this person shares their own. */
export type FriendsState = { name: string; shareBusy: boolean; friends: Friend[]; hidden: string[] };

const EMPTY: FriendsState = { name: "", shareBusy: true, friends: [], hidden: [] };

let cache: { raw: string | null; parsed: FriendsState } = { raw: null, parsed: EMPTY };

function read(): FriendsState {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw === cache.raw) return cache.parsed;
  let parsed = EMPTY;
  try {
    const value = raw ? JSON.parse(raw) : null;
    if (value && typeof value === "object") {
      const friends: Friend[] = [];
      for (const code of Array.isArray(value.friends) ? value.friends : []) {
        const week = decodeWeek(code);
        if (week && !friends.some((f) => f.code === code)) friends.push({ code, week });
      }
      parsed = {
        name: typeof value.name === "string" ? value.name.slice(0, 40) : "",
        shareBusy: value.shareBusy !== false,
        friends: friends.slice(0, MAX_FRIENDS),
        hidden: Array.isArray(value.hidden) ? value.hidden.filter((h: unknown) => typeof h === "string") : [],
      };
    }
  } catch {
    parsed = EMPTY;
  }
  cache = { raw, parsed };
  return parsed;
}

const listeners = new Set<() => void>();

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) cb();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

function write(next: FriendsState) {
  const stored = { name: next.name, shareBusy: next.shareBusy, friends: next.friends.map((f) => f.code), hidden: next.hidden };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
  for (const l of listeners) l();
}

export type AddResult = "added" | "updated" | "duplicate" | "full";

/**
 * Adds a friend's week. A new link from someone already on the list (same
 * name) replaces their old week rather than adding them twice.
 */
export function addFriend(code: string, week: Week): AddResult {
  const cur = read();
  if (cur.friends.some((f) => f.code === code)) return "duplicate";
  const same = week.name ? cur.friends.findIndex((f) => f.week.name.toLowerCase() === week.name.toLowerCase()) : -1;
  if (same >= 0) {
    const friends = cur.friends.map((f, i) => (i === same ? { code, week } : f));
    write({ ...cur, friends, hidden: cur.hidden.filter((h) => h !== cur.friends[same].code) });
    return "updated";
  }
  if (cur.friends.length >= MAX_FRIENDS) return "full";
  write({ ...cur, friends: [...cur.friends, { code, week }] });
  return "added";
}

/** Friends saved in this browser, and the share settings for your own week. */
export function useFriends() {
  const state = useSyncExternalStore(subscribe, read, () => EMPTY);
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);

  const removeFriend = useCallback((code: string) => {
    const cur = read();
    write({ ...cur, friends: cur.friends.filter((f) => f.code !== code), hidden: cur.hidden.filter((h) => h !== code) });
  }, []);

  /** Shows or hides someone ("me" or a friend's code) in the comparison. */
  const toggleHidden = useCallback((key: string) => {
    const cur = read();
    write({ ...cur, hidden: cur.hidden.includes(key) ? cur.hidden.filter((h) => h !== key) : [...cur.hidden, key] });
  }, []);

  const setName = useCallback((name: string) => {
    // Kept as typed (cleaned only when shared) so spaces can be typed.
    const cur = read();
    write({ ...cur, name: name.slice(0, 40) });
  }, []);

  const setShareBusy = useCallback((shareBusy: boolean) => write({ ...read(), shareBusy }), []);

  return { ...state, mounted, removeFriend, toggleHidden, setName, setShareBusy };
}
