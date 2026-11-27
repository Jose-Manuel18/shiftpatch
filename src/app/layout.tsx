import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Atkinson_Hyperlegible_Mono, Atkinson_Hyperlegible_Next } from "next/font/google";
import { Providers } from "@/components/shell/providers";
import { consentRequired, posthogKey } from "@/lib/analytics/signals";
import { parseTheme, THEME_COOKIE, themeAttribute } from "@/lib/theme";
import "./globals.css";

// One family, made so that `07:00` is not read as `01:00` (DESIGN.md "Typography"). The mono cut carries all data.
const atkinson = Atkinson_Hyperlegible_Next({
  variable: "--font-atkinson",
  subsets: ["latin"],
  weight: ["400", "600", "700"],
});

const atkinsonMono = Atkinson_Hyperlegible_Mono({
  variable: "--font-atkinson-mono",
  subsets: ["latin"],
  weight: ["400", "600"],
});

export const metadata: Metadata = {
  title: "ShiftPatch",
  description: "Nurse shift marketplace",
};

// Reading the theme cookie here makes every page render on demand, the sign-in page included. That is the price of a
// first paint that is already the right theme, with no script in the head (docs/DESIGN.md "Theme choice").
export default async function RootLayout({ children }: LayoutProps<"/">) {
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <html lang="en" className={`${atkinson.variable} ${atkinsonMono.variable}`} data-theme={themeAttribute(theme)}>
      <body>
        <Providers theme={theme} posthogKey={posthogKey()} requireConsent={consentRequired()}>{children}</Providers>
      </body>
    </html>
  );
}
