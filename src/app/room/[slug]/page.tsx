import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DoorSignView } from "@/components/DoorSignView";
import { getDoorSign } from "@/lib/booking-service";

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
  const data = await getDoorSign(slug);
  if (!data) {
    notFound();
  }
  return <DoorSignView roomSlug={slug} />;
}
