import type { Metadata } from "next";
import { ShiftPage } from "@/components/records/shift-page";

export async function generateMetadata({ params }: PageProps<"/shifts/[id]">): Promise<Metadata> {
  const { id } = await params;
  return { title: `${id} · ShiftPatch` };
}

export default async function Page({ params }: PageProps<"/shifts/[id]">) {
  const { id } = await params;
  return <ShiftPage id={id} />;
}
