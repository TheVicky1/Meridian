import { describe, expect, it } from "vitest";
import { isExplorerLink, withLandingMark } from "./handoff";

const APP = "http://localhost:3000";

describe("isExplorerLink", () => {
  it("matches the Explorer root and its pages", () => {
    expect(isExplorerLink("http://localhost:3000", APP)).toBe(true);
    expect(isExplorerLink("http://localhost:3000/alarms", APP)).toBe(true);
  });
  it("leaves the public Weather page alone", () => {
    expect(isExplorerLink("http://localhost:3000/weather", APP)).toBe(false);
    expect(isExplorerLink("http://localhost:3000/weather/", APP)).toBe(false);
  });
  it("ignores other sites and in-page anchors", () => {
    expect(isExplorerLink("https://github.com/TheVicky1/Meridian", APP)).toBe(false);
    expect(isExplorerLink("mailto:hello@meridian.dev", APP)).toBe(false);
  });
  it("respects an app mounted under a path", () => {
    expect(isExplorerLink("https://meridian.dev/app/sessions", "https://meridian.dev/app")).toBe(true);
    expect(isExplorerLink("https://meridian.dev/pricing", "https://meridian.dev/app")).toBe(false);
    expect(isExplorerLink("https://meridian.dev/apple", "https://meridian.dev/app")).toBe(false);
  });
});

describe("withLandingMark", () => {
  it("adds from=landing and keeps other params", () => {
    expect(withLandingMark("http://localhost:3000/?x=1", APP)).toBe("http://localhost:3000/?x=1&from=landing");
    expect(withLandingMark("http://localhost:3000", APP)).toBe("http://localhost:3000/?from=landing");
  });
});
