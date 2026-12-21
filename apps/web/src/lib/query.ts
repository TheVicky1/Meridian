"use client";

import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";

/**
 * A small stale-while-revalidate cache. Lists stay mounted while the detail pane changes,
 * so the same data is read from many places; this keeps one request per key, one poll
 * timer per key however many components read it, and lets a mutation refresh every
 * reader with invalidate("prefix").
 */

type Entry = { data?: unknown; error?: Error; loading: boolean; at: number; promise?: Promise<unknown>; seq: number };

const cache = new Map<string, Entry>();
const listeners = new Set<() => void>();
const fetchers = new Map<string, () => Promise<unknown>>();
const pollers = new Map<string, { users: number; ms: number; timer: number }>();
let version = 0;
let seqCounter = 0;

function emit() {
  version += 1;
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/**
 * Start a load. `force` starts a new request even if one is in flight (after a mutation);
 * every load carries a sequence number and only the newest one may write the cache, so a
 * slow poll that started before a mutation can never overwrite the fresher result.
 */
function load(key: string, fn: () => Promise<unknown>, force = false): Promise<unknown> {
  const cur = cache.get(key);
  if (cur?.promise && !force) return cur.promise;
  const seq = ++seqCounter;
  const promise = fn().then(
    (data) => {
      if (cache.get(key)?.seq === seq) {
        cache.set(key, { data, loading: false, at: Date.now(), seq });
        emit();
      }
      return data;
    },
    (error: Error) => {
      const now = cache.get(key);
      if (now?.seq === seq) {
        cache.set(key, { data: now.data, error, loading: false, at: Date.now(), seq });
        emit();
      }
      throw error;
    },
  );
  cache.set(key, { data: cur?.data, error: cur?.error, at: cur?.at ?? 0, loading: true, promise, seq });
  emit();
  return promise;
}

function startPolling(key: string, ms: number) {
  const p = pollers.get(key);
  if (p) {
    p.users += 1;
    return;
  }
  const timer = window.setInterval(() => {
    const fn = fetchers.get(key);
    // A poll never interrupts a load that is already running.
    if (fn && document.visibilityState === "visible") load(key, fn).catch(() => undefined);
  }, ms);
  pollers.set(key, { users: 1, ms, timer });
}

function stopPolling(key: string) {
  const p = pollers.get(key);
  if (!p) return;
  p.users -= 1;
  if (p.users <= 0) {
    window.clearInterval(p.timer);
    pollers.delete(key);
  }
}

export interface Query<T> {
  data: T | undefined;
  error: Error | undefined;
  loading: boolean;
  reload: () => Promise<unknown>;
}

export function useQuery<T>(
  key: string | null,
  fn: () => Promise<T>,
  opts: { staleMs?: number; refreshMs?: number } = {},
): Query<T> {
  const { staleMs = 15_000, refreshMs } = opts;
  const fnRef = useRef(fn);
  fnRef.current = fn;
  useSyncExternalStore(subscribe, () => version, () => 0);

  useEffect(() => {
    if (!key) return;
    fetchers.set(key, () => fnRef.current());
    const cur = cache.get(key);
    if (!cur || (!cur.loading && Date.now() - cur.at > staleMs)) {
      load(key, () => fnRef.current()).catch(() => undefined);
    }
    if (!refreshMs) return;
    startPolling(key, refreshMs);
    return () => stopPolling(key);
  }, [key, staleMs, refreshMs]);

  const reload = useCallback(() => (key ? load(key, () => fnRef.current(), true) : Promise.resolve()), [key]);
  const entry = key ? cache.get(key) : undefined;
  return {
    data: entry?.data as T | undefined,
    error: entry?.error,
    loading: key ? !entry || (entry.loading && entry.data === undefined) : false,
    reload,
  };
}

/** Refetch every cached key that starts with one of the prefixes. */
export function invalidate(...prefixes: string[]) {
  for (const key of Array.from(cache.keys())) {
    if (prefixes.some((p) => key.startsWith(p))) {
      const fn = fetchers.get(key);
      if (fn) load(key, fn, true).catch(() => undefined);
      else cache.delete(key);
    }
  }
}

/** Optimistically replace cached data for a key (and drop any older in-flight response). */
export function setCached<T>(key: string, update: (prev: T | undefined) => T) {
  const cur = cache.get(key);
  cache.set(key, {
    data: update(cur?.data as T | undefined),
    loading: false,
    at: Date.now(),
    seq: ++seqCounter,
  });
  emit();
}
