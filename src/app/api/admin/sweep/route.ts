import { NextResponse } from "next/server";
import { runLazySweep } from "@/lib/booking-service";

export async function POST() {
  try {
    const result = await runLazySweep();
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Sweep failed." },
      { status: 500 }
    );
  }
}
