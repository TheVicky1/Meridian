"use client";

import { useSyncExternalStore } from "react";
import { getRole, type Role } from "./api";

/**
 * The role lives in localStorage and the account menu changes it without an event, so
 * re-read it after any click (the menu item is a click) and on cross-tab storage changes.
 */
function subscribe(cb: () => void) {
  document.addEventListener("click", cb);
  window.addEventListener("storage", cb);
  return () => {
    document.removeEventListener("click", cb);
    window.removeEventListener("storage", cb);
  };
}

export function useRole(): Role {
  return useSyncExternalStore<Role>(subscribe, getRole, () => "Engineer");
}

/** The API refuses every change from a Viewer, so the UI disables change buttons for them. */
export function useCanWrite(): boolean {
  return useRole() !== "Viewer";
}

export const VIEWER_TIP = "Viewers can't make changes. Switch role in the account menu.";
