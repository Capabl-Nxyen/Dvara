import { z } from "zod";

export const demoLoginSchema = z.object({
  role: z.enum(["student", "club_rep", "admin"]),
});

export const createBookingSchema = z
  .object({
    resourceIds: z.array(z.string().uuid()).min(1, "Select at least one resource").max(4),
    startsAt: z.string().datetime({ offset: true }),
    endsAt: z.string().datetime({ offset: true }),
    purpose: z.string().trim().min(3, "Enter a brief purpose").max(120),
    teamTag: z.string().trim().max(48).optional().nullable(),
    mode: z.enum(["confirmed", "held"]).default("confirmed"),
    holdMinutes: z.number().int().min(-60).max(180).optional(),
    idempotencyKey: z.string().trim().min(4).max(120).optional(),
    runOpportunisticSweep: z.boolean().optional().default(true),
  })
  .refine((d) => new Date(d.endsAt).getTime() > new Date(d.startsAt).getTime(), {
    message: "End time must be after start time (half-open [start, end) interval).",
    path: ["endsAt"],
  });

export const transitionBookingSchema = z.object({
  targetStatus: z.enum(["confirmed", "checked_in", "cancelled", "no_show"]),
  reason: z.string().trim().max(200).optional(),
});

export const maintenanceBlockSchema = z
  .object({
    resourceId: z.string().uuid(),
    startsAt: z.string().datetime({ offset: true }),
    endsAt: z.string().datetime({ offset: true }),
    reason: z.string().trim().min(3).max(160),
    displaceExisting: z.boolean().default(false),
  })
  .refine((d) => new Date(d.endsAt).getTime() > new Date(d.startsAt).getTime(), {
    message: "End time must be after start time.",
    path: ["endsAt"],
  });

export const dateQuerySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD");
