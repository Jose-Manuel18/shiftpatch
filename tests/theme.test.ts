import { describe, expect, it } from "vitest";
import { applyTheme, parseTheme, THEME_COOKIE, themeAttribute, themeCookie } from "@/lib/theme";

function fakeRoot() {
  const attributes = new Map<string, string>();
  return {
    attributes,
    setAttribute: (name: string, value: string) => void attributes.set(name, value),
    removeAttribute: (name: string) => void attributes.delete(name),
  };
}

describe("theme choice", () => {
  it("accepts the three words and treats anything else as system", () => {
    expect(parseTheme("light")).toBe("light");
    expect(parseTheme("dark")).toBe("dark");
    expect(parseTheme("system")).toBe("system");
    for (const bad of [null, undefined, "", "Dark", "auto", "<script>", 3, {}]) expect(parseTheme(bad)).toBe("system");
  });

  it("renders data-theme for light and dark, and nothing for system (the server's side)", () => {
    expect(themeAttribute("light")).toBe("light");
    expect(themeAttribute("dark")).toBe("dark");
    expect(themeAttribute("system")).toBeUndefined();
    // What the server does with a cookie it finds: a bad value counts as no cookie.
    expect(themeAttribute(parseTheme("blue"))).toBeUndefined();
    expect(themeAttribute(parseTheme(undefined))).toBeUndefined();
    expect(themeAttribute(parseTheme("dark"))).toBe("dark");
  });

  it("pins light and dark with data-theme in the browser, and removes it for system", () => {
    const root = fakeRoot();
    applyTheme(root, "dark");
    expect(root.attributes.get("data-theme")).toBe("dark");
    applyTheme(root, "light");
    expect(root.attributes.get("data-theme")).toBe("light");
    applyTheme(root, "system");
    expect(root.attributes.has("data-theme")).toBe(false);
  });
});

describe("the theme cookie", () => {
  it("holds light or dark for a year, for the whole site, with SameSite=Lax", () => {
    expect(themeCookie("dark")).toBe(`${THEME_COOKIE}=dark; Max-Age=31536000; Path=/; SameSite=Lax`);
    expect(themeCookie("light")).toBe(`${THEME_COOKIE}=light; Max-Age=31536000; Path=/; SameSite=Lax`);
  });

  it("is named theme", () => {
    expect(THEME_COOKIE).toBe("theme");
  });

  it("is deleted by choosing system", () => {
    expect(themeCookie("system")).toBe("theme=; Max-Age=0; Path=/; SameSite=Lax");
  });

  it("holds only the one word, so what the browser writes is what the server reads back", () => {
    for (const choice of ["light", "dark"] as const) {
      const value = themeCookie(choice).split(";")[0].split("=")[1];
      expect(parseTheme(value)).toBe(choice);
    }
    const cleared = themeCookie("system").split(";")[0].split("=")[1];
    expect(parseTheme(cleared)).toBe("system");
  });
});
