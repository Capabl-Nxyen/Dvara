import { z } from "zod";

export const demoLoginSchema = z
  .object({
    role: z.enum(["student", "faculty", "security", "admin"]).optional(),
    personaKey: z.enum(["student", "faculty", "faculty2", "security", "admin"]).optional(),
  })
  .refine((d) => Boolean(d.role || d.personaKey), {
    message: "Provide role or personaKey.",
  });

export const createRoomRequestSchema = z
  .object({
    roomId: z.string().uuid(),
    startsAt: z.string().datetime({ offset: true }),
    endsAt: z.string().datetime({ offset: true }),
    purpose: z.string().trim().min(3, "Enter a short purpose for the booking.").max(140),
    facultyId: z.string().uuid("Select a faculty in charge."),
    rollNo: z.string().trim().min(3, "Enter your roll number.").max(32),
    department: z.string().trim().min(2, "Enter your department.").max(64),
    avNeeded: z.boolean().default(false),
    idempotencyKey: z.string().trim().min(4).max(120).optional(),
  })
  .refine((d) => new Date(d.endsAt).getTime() > new Date(d.startsAt).getTime(), {
    message: "End time must be after start time.",
    path: ["endsAt"],
  });

export const facultyDecisionSchema = z.object({
  decision: z.enum(["approve", "reject"]),
  reason: z.string().trim().max(200).optional(),
});

export const giveKeySchema = z.object({
  bookingId: z.string().uuid(),
  code: z.string().regex(/^\d{6}$/, "Enter the 6-digit key code."),
});

export const returnKeySchema = z.object({
  bookingId: z.string().uuid(),
  condition: z.enum(["fine", "not_cleaned", "damaged"]),
  note: z.string().trim().max(240).optional(),
});

export const clearStrikeSchema = z.object({
  strikeId: z.string().uuid(),
  reason: z.string().trim().min(3, "Provide a reason to clear this strike.").max(200),
});

export const maintenanceBlockSchema = z
  .object({
    roomId: z.string().uuid(),
    startsAt: z.string().datetime({ offset: true }),
    endsAt: z.string().datetime({ offset: true }),
    reason: z.string().trim().min(3).max(160),
    displaceExisting: z.boolean().default(false),
  })
  .refine((d) => new Date(d.endsAt).getTime() > new Date(d.startsAt).getTime(), {
    message: "End time must be after start time.",
    path: ["endsAt"],
  });

export const adminReleaseBookingSchema = z.object({
  reason: z.string().trim().min(3, "Enter a reason to release this booking.").max(200),
});

export const adminMoveBookingSchema = z.object({
  targetRoomId: z.string().uuid("Select a destination room."),
  reason: z.string().trim().min(3, "Enter a reason to move this booking.").max(200),
});

export const dateQuerySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD");

export const REJECT_REASONS = [
  "Academic event clash",
  "Purpose needs clearer details",
  "Try a smaller room",
  "AV support unavailable",
] as const;
