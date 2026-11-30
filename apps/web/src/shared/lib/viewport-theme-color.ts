import type { ResolvedTheme } from "@/shared/hooks/useTheme";

/**
 * Exact hex values of `--color-sidebar` in `globals.css`.
 * Used to paint `<meta name="theme-color">` and the root `<html>`/`<body>`
 * surfaces so iOS Safari's status bar, bottom bar, and overscroll bounce match
 * the sidebar chrome seamlessly in both themes.
 */
export const SIDEBAR_THEME_COLOR: Record<ResolvedTheme, string> = {
  light: "#ECEBE8",
  dark: "#0E0E11",
};

/** Login screen is intentionally light and independent from the app theme. */
export const LOGIN_THEME_COLOR = "#FFFFFF";

const THEME_COLOR_SELECTOR = 'meta[name="theme-color"]';

let baseColor: string = SIDEBAR_THEME_COLOR.light;
const overrides = new Map<string, string>();

function getActiveColor(): string {
  let active = baseColor;
  for (const color of overrides.values()) {
    active = color;
  }
  return active;
}

function paintViewport(color: string): void {
  if (typeof document === "undefined") return;

  document.documentElement.style.backgroundColor = color;
  if (document.body) {
    document.body.style.backgroundColor = color;
  }

  const metas = document.querySelectorAll(THEME_COLOR_SELECTOR);
  if (metas.length > 0) {
    metas.forEach((meta) => {
      meta.setAttribute("content", color);
    });
  } else if (document.head) {
    const meta = document.createElement("meta");
    meta.setAttribute("name", "theme-color");
    meta.setAttribute("content", color);
    document.head.appendChild(meta);
  }
}

/** Update the underlying app theme viewport color (sidebar color). */
export function setBaseViewportColor(theme: ResolvedTheme): void {
  baseColor = SIDEBAR_THEME_COLOR[theme];
  if (overrides.size === 0) {
    paintViewport(baseColor);
  }
}

/**
 * Override the viewport color for a specific holder (e.g. `"login"`).
 * Multiple holders can acquire/release independently without clobbering
 * the base theme color.
 */
export function acquireViewportColor(holder: string, color: string): void {
  overrides.set(holder, color);
  paintViewport(color);
}

/** Release a previously acquired viewport color override and restore. */
export function releaseViewportColor(holder: string): void {
  if (!overrides.delete(holder)) return;
  paintViewport(getActiveColor());
}

/** Test-only reset for module state. */
export function __resetViewportThemeColor(): void {
  baseColor = SIDEBAR_THEME_COLOR.light;
  overrides.clear();
}
