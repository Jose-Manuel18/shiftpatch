import { AppShell } from "@/components/shell/app-shell";

// Every signed-in page: /nurse, /agency, /admin, and later the record pages. `/` is outside this group on purpose.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
