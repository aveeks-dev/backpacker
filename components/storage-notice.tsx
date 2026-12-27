"use client";

import { useSyncExternalStore } from "react";
import { browserStorage } from "@/lib/browser-storage";

export function useTemporaryStorage() {
  return useSyncExternalStore(browserStorage.subscribe, browserStorage.isTemporary, () => false);
}

export function StorageNotice() {
  const temporary = useTemporaryStorage();
  if (!temporary) return null;
  return (
    <div role="alert" className="border-b border-amber-300 bg-amber-50 px-6 py-3 text-sm text-amber-950">
      <p className="mx-auto max-w-6xl">
        <strong>Temporary mode.</strong> Browser storage is unavailable or full. New changes stay in this tab
        and disappear on reload or close. Copy your plan link to keep the course list.
      </p>
    </div>
  );
}
