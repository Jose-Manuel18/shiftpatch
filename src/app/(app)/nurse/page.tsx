import type { Metadata } from "next";
import { RolePage } from "@/components/shell/role-page";

export const metadata: Metadata = { title: "Nurse · ShiftPatch" };

// Placeholder: the shell only. The sections of this page are task F2.
export default function NursePage() {
  return <RolePage role="nurse" />;
}
