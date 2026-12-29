import { NextResponse } from "next/server";
import { listResources } from "@/lib/booking-service";
import type { ResourceCategory } from "@/lib/types";

const VALID_CATEGORIES = new Set<ResourceCategory>(["sports", "room", "lab_equipment"]);

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const rawCat = searchParams.get("category");
    const category =
      rawCat && VALID_CATEGORIES.has(rawCat as ResourceCategory)
        ? (rawCat as ResourceCategory)
        : undefined;

    const resources = await listResources(category);
    return NextResponse.json({ resources });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to list resources" },
      { status: 500 }
    );
  }
}
