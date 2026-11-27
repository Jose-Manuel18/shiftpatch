import type { Metadata } from "next";
import { NurseRecordPage } from "@/components/records/person-pages";

export const metadata: Metadata = { title: "Nurse · ShiftPatch" };

export default async function Page({ params }: PageProps<"/nurses/[id]">) {
  const { id } = await params;
  return <NurseRecordPage id={id} />;
}
