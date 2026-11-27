// The theme choice (owner decision, 2026-11-26; docs/DESIGN.md "Theme choice"): System, Light or Dark, System by default,
// remembered per browser in a cookie named `theme`. The server reads the cookie and renders `data-theme` on `<html>`,
// so the first paint is already right: no script in the head, no flash. "System" is the absence of the cookie and of
// `data-theme`, and then the stylesheet follows the device. This file has no React in it, so it is tested alone.

export const THEMES = ["system", "light", "dark"] as const;
export type ThemeChoice = (typeof THEMES)[number];

export const DEFAULT_THEME: ThemeChoice = "system";
export const THEME_COOKIE = "theme";

const ONE_YEAR = 60 * 60 * 24 * 365;

/** Anything that is not one of the three words (an old cookie, a typo, nothing at all) is "system". */
export function parseTheme(value: unknown): ThemeChoice {
  return THEMES.find((theme) => theme === value) ?? DEFAULT_THEME;
}

/** What goes in `data-theme`: the word for Light and Dark, nothing for System, so the media query decides. */
export const themeAttribute = (choice: ThemeChoice): "light" | "dark" | undefined => (choice === "system" ? undefined : choice);

type Root = { setAttribute(name: string, value: string): void; removeAttribute(name: string): void };

/** The same attribute the server renders, set in the browser the moment a choice is made. */
export function applyTheme(root: Root, choice: ThemeChoice) {
  const attribute = themeAttribute(choice);
  if (attribute) root.setAttribute("data-theme", attribute);
  else root.removeAttribute("data-theme");
}

/**
 * The value to assign to `document.cookie`. Light and Dark last a year. System deletes the cookie. The cookie holds only
 * that one word, and it is per browser, so it also holds on the sign-in page and after signing out.
 */
export function themeCookie(choice: ThemeChoice): string {
  const flags = "Path=/; SameSite=Lax";
  return choice === "system" ? `${THEME_COOKIE}=; Max-Age=0; ${flags}` : `${THEME_COOKIE}=${choice}; Max-Age=${ONE_YEAR}; ${flags}`;
}
