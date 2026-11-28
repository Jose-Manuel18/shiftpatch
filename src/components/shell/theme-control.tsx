"use client";

// The theme choice (docs/DESIGN.md "Theme choice"): System, Light or Dark, three native radios drawn as segments, one
// Tab stop, arrow keys choose at once. Choosing sets the cookie and `data-theme` in the same click, with no reload and
// no fade. It is not an action: the banner stays, focus stays, nothing is sent to the API.

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { track } from "@/lib/client/analytics";
import { applyTheme, parseTheme, themeCookie, THEMES, type ThemeChoice } from "@/lib/theme";

const LABELS: Record<ThemeChoice, string> = { system: "System", light: "Light", dark: "Dark" };

type ThemeApi = { choice: ThemeChoice; choose: (next: ThemeChoice) => void };
const ThemeContext = createContext<ThemeApi | null>(null);

/** `initial` is what the server read from the cookie, so the control agrees with the page it rendered. */
export function ThemeProvider({ initial, children }: { initial: ThemeChoice; children: ReactNode }) {
  const [choice, setChoice] = useState<ThemeChoice>(parseTheme(initial));
  const choose = useCallback((next: ThemeChoice) => {
    document.cookie = themeCookie(next);
    applyTheme(document.documentElement, next);
    setChoice(next);
    track.themeChanged(next);
  }, []);
  const value = useMemo(() => ({ choice, choose }), [choice, choose]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/** Shown in the signed-in top bar. The legend is read by screen readers, not shown. */
export function ThemeControl() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error("ThemeControl needs a ThemeProvider");
  const { choice, choose } = context;
  return (
    <fieldset className="theme">
      <legend className="sr-only">Theme</legend>
      <span className="segs">
        {THEMES.map((theme) => (
          <label key={theme}>
            <input type="radio" name="theme" value={theme} checked={choice === theme} onChange={() => choose(theme)} />
            {LABELS[theme]}
          </label>
        ))}
      </span>
    </fieldset>
  );
}
