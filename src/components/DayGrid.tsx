"use client";

import {
  AlertTriangle,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Clock,
  Share2,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import {
  GRID_END_HOUR,
  GRID_START_HOUR,
  addDaysIst,
  formatIstDateLabel,
  formatIstRange,
  formatIstTime,
  istToIso,
  minutesFromGridStart,
  todayIstDate,
} from "@/lib/time";
import type { AllocationView, FreeSlot, Resource } from "@/lib/types";
import { buildDailyDigestWhatsAppUrl } from "@/lib/whatsapp";

interface DayGridProps {
  resource: Resource;
  dateIst: string;
  allocations: AllocationView[];
  freeSlots: FreeSlot[];
  loading: boolean;
  onDateChange: (nextDate: string) => void;
  onBookSlot: (startsAtIso: string, endsAtIso: string) => void;
  onSweepHolds: () => void;
  sweeping: boolean;
}

const HOUR_HEIGHT = 54;
const TOTAL_MINUTES = (GRID_END_HOUR - GRID_START_HOUR) * 60;

function statusStyles(alloc: AllocationView) {
  if (alloc.status === "maintenance") {
    return "maintenance-hatch border-orange-400 text-orange-950";
  }
  if (alloc.status === "held" && alloc.isExpiredHold) {
    return "bg-rose-50 border-rose-400 border-dashed text-rose-950";
  }
  if (alloc.status === "held") {
    return "bg-amber-50 border-amber-400 text-amber-950";
  }
  if (alloc.status === "checked_in") {
    return "bg-blue-50 border-blue-400 text-blue-950";
  }
  return "bg-emerald-50 border-emerald-400 text-emerald-950";
}

function statusBadge(alloc: AllocationView) {
  if (alloc.status === "maintenance") return "bg-orange-200 text-orange-900";
  if (alloc.status === "held" && alloc.isExpiredHold) return "bg-rose-200 text-rose-900";
  if (alloc.status === "held") return "bg-amber-200 text-amber-900";
  if (alloc.status === "checked_in") return "bg-blue-200 text-blue-900";
  return "bg-emerald-200 text-emerald-900";
}

export function DayGrid({
  resource,
  dateIst,
  allocations,
  freeSlots,
  loading,
  onDateChange,
  onBookSlot,
  onSweepHolds,
  sweeping,
}: DayGridProps) {
  const hours = Array.from(
    { length: GRID_END_HOUR - GRID_START_HOUR },
    (_, i) => GRID_START_HOUR + i
  );
  const expiredHolds = allocations.filter((a) => a.isExpiredHold);
  const whatsappUrl = buildDailyDigestWhatsAppUrl(resource, dateIst, allocations);
  const isToday = dateIst === todayIstDate();

  return (
    <section className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
      {/* Header */}
      <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
                {resource.name}
              </h2>
              {!resource.isOperational && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-orange-100 text-orange-800 border border-orange-200">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Offline / Renovation
                </span>
              )}
              {resource.bufferMinutes > 0 && (
                <span className="inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                  <Clock className="w-3 h-3" />+{resource.bufferMinutes}m turnover buffer
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              {resource.locationLabel} · {resource.description}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 transition"
              title="Share today's canonical schedule to a WhatsApp group without an API"
            >
              <Share2 className="w-3.5 h-3.5" />
              Share Ledger
            </a>
            <button
              type="button"
              disabled={!resource.isOperational}
              onClick={() => onBookSlot(istToIso(dateIst, "18:00"), istToIso(dateIst, "19:00"))}
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2 rounded-xl bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-45 disabled:cursor-not-allowed transition cursor-pointer"
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              Book Slot
            </button>
          </div>
        </div>

        {/* Date Controls + Legend */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => onDateChange(addDaysIst(dateIst, -1))}
              className="p-1.5 rounded-lg hover:bg-white text-slate-700 transition cursor-pointer"
              aria-label="Previous day"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onDateChange(todayIstDate())}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                isToday ? "bg-white text-teal-800 shadow-sm" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Today
            </button>
            <span className="px-2 text-xs font-semibold text-slate-800">
              {formatIstDateLabel(dateIst)} (IST)
            </span>
            <button
              type="button"
              onClick={() => onDateChange(addDaysIst(dateIst, 1))}
              className="p-1.5 rounded-lg hover:bg-white text-slate-700 transition cursor-pointer"
              aria-label="Next day"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-emerald-400" /> Confirmed
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-blue-400" /> Checked-in
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-amber-400" /> Held
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm border border-slate-400 buffer-hatch" /> Buffer
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm border border-orange-400 maintenance-hatch" /> Maintenance
            </span>
          </div>
        </div>

        {/* Expired hold alert banner */}
        {expiredHolds.length > 0 && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
            <div className="flex items-start gap-2 text-xs text-rose-900">
              <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>
                <strong>{expiredHolds.length} expired tentative hold</strong> still blocks this
                calendar because PostgreSQL exclusion constraints cannot call non-immutable{" "}
                <code className="font-mono bg-rose-100 px-1 rounded">now()</code>.
              </span>
            </div>
            <button
              type="button"
              onClick={onSweepHolds}
              disabled={sweeping}
              className="shrink-0 text-xs font-semibold px-3 py-1.5 rounded-lg bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
            >
              {sweeping ? "Sweeping..." : "Sweep & Release Now"}
            </button>
          </div>
        )}
      </div>

      {/* Quick free slots strip */}
      {resource.isOperational && freeSlots.length > 0 && (
        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center gap-2 overflow-x-auto">
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 shrink-0">
            <Sparkles className="w-3.5 h-3.5 text-teal-600" />
            Quick open 1h:
          </span>
          {freeSlots.map((slot) => (
            <button
              key={slot.startsAt}
              type="button"
              onClick={() => onBookSlot(slot.startsAt, slot.endsAt)}
              className="shrink-0 text-xs font-medium px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 hover:border-teal-500 hover:text-teal-800 transition cursor-pointer"
            >
              {slot.label.replace(" IST", "")}
            </button>
          ))}
        </div>
      )}

      {/* Timeline Grid */}
      <div className="relative p-3 sm:p-4 overflow-x-auto">
        {loading && (
          <div className="absolute inset-0 bg-white/70 z-20 flex items-center justify-center">
            <span className="text-xs font-semibold text-slate-600 px-3 py-1.5 rounded-full bg-white border border-slate-200 shadow-sm">
              Querying PostgreSQL GiST index...
            </span>
          </div>
        )}

        <div
          className="relative min-w-[420px]"
          style={{ height: `${hours.length * HOUR_HEIGHT}px` }}
        >
          {/* Clickable hourly rows */}
          {hours.map((hour, idx) => {
            const hh = String(hour).padStart(2, "0");
            const nextHh = String(hour + 1).padStart(2, "0");
            return (
              <div
                key={hour}
                className="absolute left-0 right-0 flex border-t border-slate-100 group"
                style={{ top: `${idx * HOUR_HEIGHT}px`, height: `${HOUR_HEIGHT}px` }}
              >
                <div className="w-14 pr-2.5 pt-1 text-right text-[11px] font-mono text-slate-400 shrink-0 select-none">
                  {hh}:00
                </div>
                <button
                  type="button"
                  disabled={!resource.isOperational}
                  onClick={() =>
                    onBookSlot(istToIso(dateIst, `${hh}:00`), istToIso(dateIst, `${nextHh}:00`))
                  }
                  className="flex-1 text-left px-2 transition hover:bg-teal-50/50 disabled:hover:bg-transparent disabled:cursor-not-allowed cursor-pointer"
                  aria-label={`Book ${hh}:00 to ${nextHh}:00 IST`}
                >
                  {resource.isOperational && (
                    <span className="opacity-0 group-hover:opacity-100 text-[11px] font-medium text-teal-700 transition">
                      + Book [{hh}:00, {nextHh}:00)
                    </span>
                  )}
                </button>
              </div>
            );
          })}

          {/* Active booking allocations + turnover buffer tails */}
          {allocations.map((alloc) => {
            const rawStart = minutesFromGridStart(alloc.startsAt, dateIst);
            const rawEnd = minutesFromGridStart(alloc.endsAt, dateIst);
            const rawEffectiveEnd = minutesFromGridStart(alloc.effectiveUntil, dateIst);

            const clampedStart = Math.max(0, rawStart);
            const clampedEnd = Math.min(TOTAL_MINUTES, rawEnd);
            const clampedEffectiveEnd = Math.min(TOTAL_MINUTES, rawEffectiveEnd);
            if (clampedEffectiveEnd <= 0 || clampedStart >= TOTAL_MINUTES) return null;

            const topPx = (clampedStart / 60) * HOUR_HEIGHT;
            const mainHeightPx = Math.max(28, ((clampedEnd - clampedStart) / 60) * HOUR_HEIGHT);
            const bufferHeightPx = Math.max(
              0,
              ((clampedEffectiveEnd - clampedEnd) / 60) * HOUR_HEIGHT
            );

            return (
              <div
                key={alloc.id}
                className="absolute left-14 right-1 z-10 pointer-events-auto"
                style={{ top: `${topPx}px` }}
              >
                <div
                  className={`rounded-xl border px-3 py-1.5 shadow-sm flex flex-col justify-between overflow-hidden ${statusStyles(
                    alloc
                  )}`}
                  style={{ height: `${mainHeightPx}px` }}
                >
                  <div className="flex items-start justify-between gap-2 min-w-0">
                    <div className="min-w-0">
                      <p className="text-xs font-bold truncate leading-tight">
                        {alloc.purpose}
                      </p>
                      <p className="text-[11px] opacity-80 truncate">
                        {formatIstRange(alloc.startsAt, alloc.endsAt)} · {alloc.userName}
                        {alloc.teamTag ? ` (${alloc.teamTag})` : ""}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded ${statusBadge(
                        alloc
                      )}`}
                    >
                      {alloc.isExpiredHold ? "Expired Hold" : alloc.status.replace("_", " ")}
                    </span>
                  </div>
                </div>

                {bufferHeightPx > 0 && (
                  <div
                    className="buffer-hatch border border-t-0 border-dashed border-slate-400 rounded-b-lg px-2.5 flex items-center justify-between text-[10px] font-mono text-slate-600"
                    style={{ height: `${Math.max(18, bufferHeightPx)}px` }}
                    title={`Database blocks until ${formatIstTime(alloc.effectiveUntil)} IST`}
                  >
                    <span>
                      +{alloc.bufferMinutes}m reset buffer (enforced in DB)
                    </span>
                    <span>until {formatIstTime(alloc.effectiveUntil)}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Half-open legend footer */}
      <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
        <span>
          Intervals use half-open PostgreSQL{" "}
          <code className="font-mono bg-white border border-slate-200 px-1 rounded text-slate-700">
            tstzrange(start, effective_until, &apos;[)&apos;)
          </code>{" "}
          so 18:00–19:00 and 19:00–20:00 pack cleanly.
        </span>
        <span className="font-mono text-slate-400">UTC stored · IST displayed</span>
      </div>
    </section>
  );
}
