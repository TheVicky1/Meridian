/** Pure URL logic for the landing → Explorer handoff ("Enter the Explorer"). */

/** True when a click on `href` should play the handoff: a link into the Explorer app, not its public Weather page. */
export function isExplorerLink(href: string, appUrl: string): boolean {
  let target: URL;
  let app: URL;
  try {
    app = new URL(appUrl);
    target = new URL(href, app);
  } catch {
    return false;
  }
  if (target.origin !== app.origin) return false;
  const appPath = app.pathname.replace(/\/+$/, "");
  if (!target.pathname.startsWith(appPath)) return false;
  const rest = target.pathname.slice(appPath.length);
  // "/apple" is not inside an app mounted at "/app".
  if (rest !== "" && !rest.startsWith("/")) return false;
  return !(rest === "/weather" || rest.startsWith("/weather/"));
}

/** The link with `from=landing`, so the Explorer knows to settle in from night. */
export function withLandingMark(href: string, appUrl: string): string {
  const url = new URL(href, appUrl);
  url.searchParams.set("from", "landing");
  return url.toString();
}

/** Length of the fade to night before the browser navigates, in ms. */
export const HANDOFF_MS = 280;
