import type { Metadata } from "next";
import { RolePage } from "@/components/shell/role-page";

export const metadata: Metadata = { title: "Admin · ShiftPatch" };

// Placeholder: the shell only. The sections of this page are task F4.
export default function AdminPage() {
  return <RolePage role="admin" />;
}
