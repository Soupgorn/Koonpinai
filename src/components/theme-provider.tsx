"use client";

import { ThemeProvider as NextThemeProvider, useTheme } from "next-themes";
import { Monitor, Moon, Sun } from "lucide-react";
import { useRef, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextThemeProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      storageKey="koonpinai-theme"
    >
      {children}
    </NextThemeProvider>
  );
}

function subscribe() {
  return () => {};
}

function useMounted() {
  return useSyncExternalStore(subscribe, () => true, () => false);
}

type ManualTheme = "dark" | "light";

export function ThemeControl() {
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = useMounted();
  const reveal = useRef<{ transition: ViewTransition; theme: ManualTheme }>(null);
  const dark = mounted && resolvedTheme === "dark";
  const label = dark ? "Switch to Light Mode" : "Switch to Dark Mode";

  function toggle(button: HTMLButtonElement) {
    const theme = (reveal.current?.theme ?? resolvedTheme) === "dark" ? "light" : "dark";
    if (reveal.current) {
      // Skip the old snapshot on rapid input; its pending callback must not overwrite this choice.
      reveal.current.transition.skipTransition();
      reveal.current = null;
      clearReveal();
      flushSync(() => setTheme(theme));
      return;
    }

    if (
      typeof document.startViewTransition !== "function" ||
      !CSS.supports("selector(::view-transition-new(root))") ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      setTheme(theme);
      return;
    }

    const root = document.documentElement;
    const rect = button.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    root.style.setProperty("--theme-reveal-x", `${x}px`);
    root.style.setProperty("--theme-reveal-y", `${y}px`);
    root.style.setProperty("--theme-reveal-radius", `${radius}px`);
    root.dataset.themeReveal = "";

    const transition = document.startViewTransition(() => {
      if (reveal.current?.transition === transition) {
        flushSync(() => setTheme(theme));
      }
    });
    reveal.current = { transition, theme };
    const finish = () => {
      if (reveal.current?.transition === transition) {
        reveal.current = null;
        clearReveal();
      }
    };
    void transition.ready.catch(() => {});
    void transition.finished.then(finish, finish);
  }

  return (
    <button
      className="theme-switch"
      type="button"
      disabled={!mounted}
      onClick={(event) => toggle(event.currentTarget)}
      aria-label={label}
      title={label}
    >
      {dark ? <Sun size={19} aria-hidden /> : <Moon size={19} aria-hidden />}
    </button>
  );
}

function clearReveal() {
  const root = document.documentElement;
  delete root.dataset.themeReveal;
  root.style.removeProperty("--theme-reveal-x");
  root.style.removeProperty("--theme-reveal-y");
  root.style.removeProperty("--theme-reveal-radius");
}

const preferences = [
  ["light", "Light", Sun],
  ["dark", "Dark", Moon],
  ["system", "System", Monitor],
] as const;

export function AppearanceSettings() {
  const { theme, setTheme } = useTheme();
  const mounted = useMounted();
  return (
    <fieldset id="theme-preferences" className="appearance-settings" disabled={!mounted}>
      <legend>Appearance</legend>
      <div className="appearance-options">
        {preferences.map(([value, label, Icon]) => (
          <label key={value}>
            <input
              className="sr-only"
              type="radio"
              name="theme"
              value={value}
              checked={mounted && theme === value}
              onChange={() => setTheme(value)}
            />
            <Icon size={16} aria-hidden />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
