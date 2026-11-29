import type { Metadata } from "next";
import { CredentialPage } from "@/components/records/credential-page";

export async function generateMetadata({ params }: PageProps<"/credentials/[id]">): Promise<Metadata> {
  const { id } = await params;
  return { title: `${id} · ShiftPatch` };
}

export default async function Page({ params }: PageProps<"/credentials/[id]">) {
  const { id } = await params;
  return <CredentialPage id={id} />;
}
