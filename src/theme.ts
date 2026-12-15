import { useSyncExternalStore } from "react";

export type Theme = "light" | "dark";

const KEY = "theme"; // also read in index.html

const root = document.documentElement;
const prefersLight = matchMedia("(prefers-color-scheme: light)");
const system = (): Theme => (prefersLight.matches ? "light" : "dark");
// index.html sets this before the first paint.
const current = () => root.dataset.theme as Theme;
const listeners = new Set<() => void>();

function apply(theme: Theme) {
  root.dataset.theme = theme;
  tintBars();
  listeners.forEach((notify) => notify());
}

const bars = document.querySelectorAll<HTMLMetaElement>(
  'meta[name="theme-color"]',
);
let frame = 0;

/** Keeps the browser's own bars the colour of the page, all through a fade. */
function tintBars() {
  cancelAnimationFrame(frame);
  const { backgroundColor } = getComputedStyle(root);
  for (const meta of bars) meta.content = backgroundColor;
  if (root.getAnimations().length) frame = requestAnimationFrame(tintBars);
}

function hasChoice() {
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    return false; // storage is blocked
  }
}

apply(current());
prefersLight.addEventListener("change", () => {
  if (!hasChoice()) apply(system());
});

/** Switches theme. Choosing the system's own theme goes back to following the system. */
export function toggleTheme() {
  const theme = current() === "light" ? "dark" : "light";
  try {
    if (theme === system()) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, theme);
  } catch {
    // Storage is blocked; the choice lasts until the page closes.
  }
  apply(theme);
}

export function useTheme() {
  return useSyncExternalStore((onChange) => {
    listeners.add(onChange);
    return () => listeners.delete(onChange);
  }, current);
}
