import type { Metadata } from "next";
import { AgencyRecordPage } from "@/components/records/person-pages";

export const metadata: Metadata = { title: "Agency · ShiftPatch" };

export default async function Page({ params }: PageProps<"/agencies/[id]">) {
  const { id } = await params;
  return <AgencyRecordPage id={id} />;
}
