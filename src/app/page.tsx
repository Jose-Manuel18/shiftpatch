import type { Metadata } from "next";
import { LoginForm } from "@/components/shell/login-form";

export const metadata: Metadata = { title: "Sign in · ShiftPatch" };

// AGENTS.md rule 32: the root address shows the login form, always.
export default function Home() {
  return <LoginForm />;
}
