import type { Metadata } from "next";
import { PlaceDetailView } from "@/components/PlaceDetailView";
import { buildFallbackPlace, getPlaceBySlug } from "@/lib/campus-places";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const place = getPlaceBySlug(slug) ?? buildFallbackPlace(slug);
  return {
    title: place.name,
    description: `Live room availability and printable door QR for ${place.name} at IIT Hyderabad.`,
  };
}

export default async function PlacePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const place = getPlaceBySlug(slug) ?? buildFallbackPlace(slug);
  return <PlaceDetailView place={place} />;
}
