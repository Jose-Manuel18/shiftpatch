import type { Metadata } from "next";
import { NursePage } from "@/components/nurse/nurse-page";

export const metadata: Metadata = { title: "Nurse · ShiftPatch" };

export default function Page() {
  return <NursePage />;
}
