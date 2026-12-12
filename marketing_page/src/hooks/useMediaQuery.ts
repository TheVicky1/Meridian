"use client";
import { useCallback, useSyncExternalStore } from "react";

/** Whether `query` matches. Server snapshot is `serverValue` (default true: desktop-first SSR). */
export function useMediaQuery(query: string, serverValue = true): boolean {
  const subscribe = useCallback(
    (cb: () => void) => {
      const mq = window.matchMedia(query);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => serverValue,
  );
}
