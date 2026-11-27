import type { Metadata } from "next";
import { AgencyScreen } from "@/components/agency/agency-screen";

export const metadata: Metadata = { title: "Agency · ShiftPatch" };

export default function AgencyPage() {
  return <AgencyScreen />;
}
