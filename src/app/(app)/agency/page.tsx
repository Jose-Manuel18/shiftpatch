import type { Metadata } from "next";
import { RolePage } from "@/components/shell/role-page";

export const metadata: Metadata = { title: "Agency · ShiftPatch" };

// Placeholder: the shell only. The sections of this page are task F3.
export default function AgencyPage() {
  return <RolePage role="agency" />;
}
