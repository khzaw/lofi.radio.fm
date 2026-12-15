import { toggleTheme, useTheme } from "./theme";

export function ThemeToggle() {
  const theme = useTheme();
  return (
    <button
      type="button"
      className="theme-toggle"
      // A click shouldn't take focus, or Space would switch theme instead of playing.
      onMouseDown={(event) => event.preventDefault()}
      onClick={toggleTheme}
      aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`}
    >
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <circle cx="10" cy="10" r="7.25" />
        <path d="M10 2.75 A7.25 7.25 0 0 1 10 17.25 Z" />
      </svg>
    </button>
  );
}
