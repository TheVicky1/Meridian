import { describe, expect, it, vi } from "vitest";
import { watchDevicePixelRatio } from "./dpr";

/** A fake window whose DPR can be changed, firing the armed media query. */
function fakeWindow(initial: number) {
  const listeners = new Map<string, Set<() => void>>();
  const win = {
    devicePixelRatio: initial,
    matchMedia: vi.fn((query: string) => {
      const set = listeners.get(query) ?? new Set();
      listeners.set(query, set);
      return {
        media: query,
        addEventListener: (_: "change", cb: () => void) => set.add(cb),
        removeEventListener: (_: "change", cb: () => void) => set.delete(cb),
      } as unknown as MediaQueryList;
    }),
  };
  const setDpr = (next: number) => {
    const old = `(resolution: ${win.devicePixelRatio}dppx)`;
    win.devicePixelRatio = next;
    for (const cb of [...(listeners.get(old) ?? [])]) cb();
  };
  const armed = () => [...listeners.values()].reduce((n, s) => n + s.size, 0);
  return { win, setDpr, armed };
}

describe("watchDevicePixelRatio", () => {
  it("calls back when the pixel ratio changes", () => {
    const f = fakeWindow(1);
    const cb = vi.fn();
    watchDevicePixelRatio(cb, f.win);
    f.setDpr(2);
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it("re-arms for the new ratio, so a second change is caught", () => {
    const f = fakeWindow(1);
    const cb = vi.fn();
    watchDevicePixelRatio(cb, f.win);
    f.setDpr(2);
    f.setDpr(1.5);
    expect(cb).toHaveBeenCalledTimes(2);
    expect(f.win.matchMedia).toHaveBeenLastCalledWith("(resolution: 1.5dppx)");
    expect(f.armed()).toBe(1);
  });

  it("stops listening after cleanup", () => {
    const f = fakeWindow(2);
    const cb = vi.fn();
    const stop = watchDevicePixelRatio(cb, f.win);
    stop();
    expect(f.armed()).toBe(0);
    f.setDpr(1);
    expect(cb).not.toHaveBeenCalled();
  });
});
