type Listener = () => void;

// Read the storage getter lazily. Even accessing window.localStorage can throw.
// After a failure, keep this document's drafts isolated until the next reload.
// Never flush them over data we couldn't read or another tab may have changed.
export function createBrowserStorage(getStorage: () => Pick<Storage, "getItem" | "setItem">) {
  const snapshots = new Map<string, string | null>();
  const observers = new Set<Listener>();
  let temporary = false;

  function fallback() {
    if (temporary) return;
    temporary = true;
    // A read may be running inside another component's getSnapshot.
    queueMicrotask(() => observers.forEach((notify) => notify()));
  }

  function read(key: string) {
    // A quota failure can leave other keys readable. Load each unseen key once.
    if (!temporary || !snapshots.has(key)) {
      try {
        snapshots.set(key, getStorage().getItem(key));
      } catch {
        fallback();
        if (!snapshots.has(key)) snapshots.set(key, null);
      }
    }
    return snapshots.get(key) ?? null;
  }

  function write(key: string, value: string) {
    if (!temporary) {
      try {
        getStorage().setItem(key, value);
      } catch {
        fallback();
      }
    }
    snapshots.set(key, value);
  }

  return {
    read, write,
    isTemporary: () => temporary,
    subscribe(notify: Listener) {
      observers.add(notify);
      return () => { observers.delete(notify); };
    },
  };
}

export const browserStorage = createBrowserStorage(() => window.localStorage);

export function storedValue(key: string) {
  const listeners = new Set<Listener>();
  return {
    read: () => browserStorage.read(key),
    write(value: string) {
      browserStorage.write(key, value);
      listeners.forEach((notify) => notify());
    },
    subscribe(notify: Listener) {
      listeners.add(notify);
      const onStorage = (event: StorageEvent) => {
        if (!browserStorage.isTemporary() && (event.key === key || event.key === null)) notify();
      };
      window.addEventListener("storage", onStorage);
      return () => {
        listeners.delete(notify);
        window.removeEventListener("storage", onStorage);
      };
    },
  };
}
