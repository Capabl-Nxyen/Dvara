import type { Metadata } from "next";
import { DoorSignView } from "@/components/DoorSignView";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const decoded = decodeURIComponent(slug);
  return {
    title: `${decoded} door sign`,
    description: `Live read-only availability and today's next bookings for ${decoded}.`,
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
