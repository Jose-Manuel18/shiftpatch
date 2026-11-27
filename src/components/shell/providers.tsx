"use client";

import type { ReactNode } from "react";
import { BannerProvider } from "@/components/ui/banner";
import type { ThemeChoice } from "@/lib/theme";
import { Analytics } from "./analytics";
import { SessionProvider } from "./session";
import { ThemeProvider } from "./theme-control";

/** Above every page, so the banner and the session survive moving between pages (a 401 lands on `/` with its message). */
export function Providers({ theme, children }: { theme: ThemeChoice; children: ReactNode }) {
  return (
    <ThemeProvider initial={theme}>
      <BannerProvider>
        <SessionProvider>
          <Analytics />
          {children}
        </SessionProvider>
      </BannerProvider>
    </ThemeProvider>
  );
}
