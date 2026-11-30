import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  LOGIN_THEME_COLOR,
  SIDEBAR_THEME_COLOR,
  __resetViewportThemeColor,
  acquireViewportColor,
  releaseViewportColor,
  setBaseViewportColor,
} from "../viewport-theme-color";

function setupThemeColorMetas() {
  document.head.innerHTML = `
    <meta name="theme-color" content="#ECEBE8" media="(prefers-color-scheme: light)" />
    <meta name="theme-color" content="#0E0E11" media="(prefers-color-scheme: dark)" />
  `;
}

function getThemeColorContents(): (string | null)[] {
  return Array.from(document.querySelectorAll('meta[name="theme-color"]')).map((m) =>
    m.getAttribute("content"),
  );
}

describe("viewport-theme-color", () => {
  beforeEach(() => {
    __resetViewportThemeColor();
    setupThemeColorMetas();
    document.documentElement.style.backgroundColor = "";
    document.body.style.backgroundColor = "";
  });

  afterEach(() => {
    __resetViewportThemeColor();
    document.head.innerHTML = "";
  });

  it("paints all theme-color metas and html/body to the exact sidebar color for both themes", () => {
    setBaseViewportColor("dark");
    expect(getThemeColorContents()).toEqual([
      SIDEBAR_THEME_COLOR.dark,
      SIDEBAR_THEME_COLOR.dark,
    ]);
    expect(document.documentElement.style.backgroundColor).toBe("rgb(14, 14, 17)");
    expect(document.body.style.backgroundColor).toBe("rgb(14, 14, 17)");

    setBaseViewportColor("light");
    expect(getThemeColorContents()).toEqual([
      SIDEBAR_THEME_COLOR.light,
      SIDEBAR_THEME_COLOR.light,
    ]);
    expect(document.documentElement.style.backgroundColor).toBe("rgb(236, 235, 232)");
    expect(document.body.style.backgroundColor).toBe("rgb(236, 235, 232)");
  });

  it("holds an override (like login) across base theme changes and restores the latest base on release", () => {
    setBaseViewportColor("dark");
    acquireViewportColor("login", LOGIN_THEME_COLOR);
    expect(getThemeColorContents()).toEqual([LOGIN_THEME_COLOR, LOGIN_THEME_COLOR]);
    expect(document.documentElement.style.backgroundColor).toBe("rgb(255, 255, 255)");

    // Background theme change must not clobber active override
    setBaseViewportColor("light");
    expect(getThemeColorContents()).toEqual([LOGIN_THEME_COLOR, LOGIN_THEME_COLOR]);

    // Release restores the updated base color
    releaseViewportColor("login");
    expect(getThemeColorContents()).toEqual([
      SIDEBAR_THEME_COLOR.light,
      SIDEBAR_THEME_COLOR.light,
    ]);
  });

  it("supports multiple independent holders without clobbering each other", () => {
    setBaseViewportColor("dark");
    acquireViewportColor("a", "#FFFFFF");
    acquireViewportColor("b", "#111111");
    expect(getThemeColorContents()).toEqual(["#111111", "#111111"]);

    releaseViewportColor("b");
    expect(getThemeColorContents()).toEqual(["#FFFFFF", "#FFFFFF"]);

    releaseViewportColor("a");
    expect(getThemeColorContents()).toEqual([
      SIDEBAR_THEME_COLOR.dark,
      SIDEBAR_THEME_COLOR.dark,
    ]);
  });
});
