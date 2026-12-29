import type { Metadata } from "next";
import { DoorSignView } from "@/components/DoorSignView";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  return {
    title: `${decodeURIComponent(slug)} door sign`,
  };
}

export default async function DoorSignPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <DoorSignView roomSlug={slug} />;
}
