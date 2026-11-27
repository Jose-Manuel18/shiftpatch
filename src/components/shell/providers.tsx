"use client";

import type { ReactNode } from "react";
import { BannerProvider } from "@/components/ui/banner";
import type { ThemeChoice } from "@/lib/theme";
import { AnalyticsProvider } from "./analytics";
import { SessionProvider } from "./session";
import { ThemeProvider } from "./theme-control";

/** Above every page, so the banner and the session survive moving between pages (a 401 lands on `/` with its message). */
export function Providers({ theme, posthogKey, requireConsent, children }: { theme: ThemeChoice; posthogKey: string | undefined; requireConsent: boolean; children: ReactNode }) {
  return (
    <ThemeProvider initial={theme}>
      <BannerProvider>
        <SessionProvider>
          <AnalyticsProvider posthogKey={posthogKey} requireConsent={requireConsent}>{children}</AnalyticsProvider>
        </SessionProvider>
      </BannerProvider>
    </ThemeProvider>
  );
}
