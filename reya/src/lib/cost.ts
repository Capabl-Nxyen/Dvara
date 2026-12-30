import { getIstParts } from "./time";
import type { CostBreakdown } from "./types";

export const RATES = {
  weekdayAttenderPerHour: 217,
  weekdayAvPerHour: 317,
  weekendPerDay: 1736,
  weekendAvPerDay: 2536,
} as const;

/**
 * Pure room-booking cost estimate in IST (+05:30).
 * - Working days (Mon–Fri): hours after 5:00 pm IST x Rs 217 (attender) + Rs 317/hr if AV needed.
 * - Sat/Sun: Rs 1,736 per day + Rs 2,536 per day if AV needed.
 */
export function estimateBookingCost(
  startsAtIso: string,
  endsAtIso: string,
  avNeeded: boolean
): CostBreakdown {
  const start = new Date(startsAtIso);
  const end = new Date(endsAtIso);
  const startMs = start.getTime();
  const endMs = end.getTime();

  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
    return {
      isWeekend: false,
      billableDays: 0,
      afterFiveHours: 0,
      attenderCharge: 0,
      avCharge: 0,
      totalInr: 0,
      summary: "Select a valid time range.",
    };
  }

  // Walk IST calendar days overlapped by [start, end)
  const startParts = getIstParts(start);
  const endParts = getIstParts(new Date(endMs - 1));

  const dayStartUtcMs = (y: number, m: number, d: number, h = 0) =>
    Date.UTC(y, m - 1, d, h, 0, 0) - 5.5 * 60 * 60_000;

  let curY = startParts.year;
  let curM = startParts.month;
  let curD = startParts.day;

  const endKey = endParts.year * 10000 + endParts.month * 100 + endParts.day;

  let sawWeekend = false;
  let weekendDays = 0;
  let afterFiveHours = 0;
  let attenderCharge = 0;
  let avCharge = 0;

  for (let guard = 0; guard < 31; guard++) {
    const curKey = curY * 10000 + curM * 100 + curD;
    if (curKey > endKey) break;

    const istNoon = new Date(dayStartUtcMs(curY, curM, curD, 12));
    const dow = getIstParts(istNoon).dayOfWeek;
    const isWeekend = dow === 0 || dow === 6;

    if (isWeekend) {
      sawWeekend = true;
      weekendDays += 1;
      attenderCharge += RATES.weekendPerDay;
      if (avNeeded) avCharge += RATES.weekendAvPerDay;
    } else {
      const fivePmMs = dayStartUtcMs(curY, curM, curD, 17);
      const nextMidnightMs = dayStartUtcMs(curY, curM, curD, 24);
      const sliceStart = Math.max(startMs, fivePmMs);
      const sliceEnd = Math.min(endMs, nextMidnightMs);
      if (sliceEnd > sliceStart) {
        const hrs = (sliceEnd - sliceStart) / 3_600_000;
        afterFiveHours += hrs;
        attenderCharge += Math.round(hrs * RATES.weekdayAttenderPerHour);
        if (avNeeded) avCharge += Math.round(hrs * RATES.weekdayAvPerHour);
      }
    }

    const nextDay = getIstParts(new Date(dayStartUtcMs(curY, curM, curD, 36)));
    curY = nextDay.year;
    curM = nextDay.month;
    curD = nextDay.day;
  }

  const roundedHours = Math.round(afterFiveHours * 100) / 100;
  const totalInr = attenderCharge + avCharge;

  let summary: string;
  if (sawWeekend && weekendDays > 0 && afterFiveHours === 0) {
    summary = `${weekendDays} weekend day${weekendDays > 1 ? "s" : ""}: ₹${attenderCharge.toLocaleString("en-IN")}${avNeeded ? ` + ₹${avCharge.toLocaleString("en-IN")} AV` : ""}`;
  } else if (sawWeekend) {
    summary = `Weekend + weekday evening estimate`;
  } else if (roundedHours === 0) {
    summary = "Working day before 5 pm — no after-hours charge";
  } else {
    summary = `${roundedHours} hr${roundedHours === 1 ? "" : "s"} after 5 pm × ₹${RATES.weekdayAttenderPerHour}${avNeeded ? ` + ₹${RATES.weekdayAvPerHour}/hr AV` : ""}`;
  }

  return {
    isWeekend: sawWeekend,
    billableDays: weekendDays,
    afterFiveHours: roundedHours,
    attenderCharge,
    avCharge,
    totalInr,
    summary,
  };
}
