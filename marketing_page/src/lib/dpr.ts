type DprWindow = Pick<Window, "devicePixelRatio" | "matchMedia">;

/**
 * Calls `onChange` whenever `devicePixelRatio` changes (window dragged to
 * another display, browser zoom). A resolution media query only fires once,
 * when the ratio leaves its value, so it is re-armed for the new ratio each
 * time. Returns a cleanup function.
 */
export function watchDevicePixelRatio(
  onChange: () => void,
  win: DprWindow = window,
): () => void {
  let mql: MediaQueryList | null = null;
  const handler = () => {
    arm();
    onChange();
  };
  const arm = () => {
    mql?.removeEventListener("change", handler);
    mql = win.matchMedia(`(resolution: ${win.devicePixelRatio}dppx)`);
    mql.addEventListener("change", handler);
  };
  arm();
  return () => {
    mql?.removeEventListener("change", handler);
    mql = null;
  };
}
