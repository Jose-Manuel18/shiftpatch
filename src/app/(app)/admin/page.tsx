import type { Metadata } from "next";
import { AdminPage } from "@/components/admin/admin-page";

export const metadata: Metadata = { title: "Admin · ShiftPatch" };

export default function Page() {
  return <AdminPage />;
}
