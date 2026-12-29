"use client";

import { useState } from "react";
import { Check, Share2, UserX, XCircle } from "lucide-react";
import { formatIstDateLabel, formatIstRange, todayIstDate } from "@/lib/time";
import type { BookingView, SessionUser } from "@/lib/types";
import { buildBookingWhatsAppUrl } from "@/lib/whatsapp";

interface BookingsListProps {
  bookings: BookingView[];
  user: SessionUser;
  loading: boolean;
  onRefresh: () => void;
  showAllToggle: boolean;
  includeInactive: boolean;
  onToggleInactive: () => void;
  onlyMine: boolean;
  onToggleMine: () => void;
}

function badgeClass(booking: BookingView): string {
  if (booking.status === "maintenance") return "bg-orange-100 text-orange-800 border-orange-200";
  if (booking.isExpiredHold) return "bg-rose-100 text-rose-800 border-rose-200";
  if (booking.status === "held") return "bg-amber-100 text-amber-800 border-amber-200";
  if (booking.status === "checked_in") return "bg-blue-100 text-blue-800 border-blue-200";
  if (booking.status === "confirmed") return "bg-emerald-100 text-emerald-800 border-emerald-200";
  return "bg-slate-100 text-slate-600 border-slate-200";
}

export function BookingsList({
  bookings,
  user,
  loading,
  onRefresh,
  includeInactive,
  onToggleInactive,
  onlyMine,
  onToggleMine,
}: BookingsListProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function transition(
    bookingId: string,
    targetStatus: "confirmed" | "checked_in" | "cancelled" | "no_show"
  ) {
    setBusyId(bookingId);
    setNotice(null);
    try {
      const res = await fetch(`/api/bookings/${bookingId}/transition`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetStatus }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice(`Error (${res.status}): ${data.error}`);
        return;
      }
      setNotice(
        targetStatus === "cancelled" || targetStatus === "no_show"
          ? `Updated to ${targetStatus.replace("_", " ")} — slot immediately released!`
          : `Updated booking to ${targetStatus.replace("_", " ")}.`
      );
      onRefresh();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Bookings Ledger</h2>
          <p className="text-xs text-slate-500">
            Cancelling or marking a no-show removes the row from the partial GiST exclusion predicate automatically.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-slate-100 px-3 py-1.5 rounded-xl cursor-pointer">
            <input type="checkbox" checked={onlyMine} onChange={onToggleMine} className="rounded" />
            My bookings only
          </label>
          <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-slate-100 px-3 py-1.5 rounded-xl cursor-pointer">
            <input
              type="checkbox"
              checked={includeInactive}
              onChange={onToggleInactive}
              className="rounded"
            />
            Show released / cancelled
          </label>
        </div>
      </div>

      {notice && (
        <div className="px-4 py-2.5 rounded-xl bg-teal-50 border border-teal-200 text-xs font-semibold text-teal-900">
          {notice}
        </div>
      )}

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
          Loading bookings...
        </div>
      ) : bookings.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
          No bookings match the selected filters.
        </div>
      ) : (
        <div className="space-y-2.5">
          {bookings.map((b) => {
            const canEdit = b.userId === user.id || user.role === "admin";
            const isAdmin = user.role === "admin";
            const isActive = ["held", "confirmed", "checked_in", "maintenance"].includes(b.status);
            const dateLabel = formatIstDateLabel(todayIstDate(new Date(b.startsAt)));

            return (
              <div
                key={b.id}
                className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-slate-900">{b.purpose}</span>
                    <span
                      className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${badgeClass(
                        b
                      )}`}
                    >
                      {b.isExpiredHold ? "Expired Hold" : b.status.replace("_", " ")}
                    </span>
                    {b.teamTag && (
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                        {b.teamTag}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600">
                    <strong>{b.allocations.map((a) => a.resourceName).join(" + ")}</strong> ·{" "}
                    {dateLabel}, {formatIstRange(b.startsAt, b.endsAt)}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    By {b.userName} ({b.userRole.replace("_", " ")}) · Ref{" "}
                    <span className="font-mono">{b.id.slice(0, 8)}</span>
                    {b.cancelledReason ? ` · ${b.cancelledReason}` : ""}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <a
                    href={buildBookingWhatsAppUrl(b)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 transition"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    WhatsApp
                  </a>

                  {isActive && canEdit && b.status !== "maintenance" && b.status !== "checked_in" && (
                    <button
                      type="button"
                      disabled={busyId === b.id}
                      onClick={() => transition(b.id, "checked_in")}
                      className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Check In
                    </button>
                  )}

                  {isActive && isAdmin && (b.status === "confirmed" || b.status === "held") && (
                    <button
                      type="button"
                      disabled={busyId === b.id}
                      onClick={() => transition(b.id, "no_show")}
                      className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 cursor-pointer"
                    >
                      <UserX className="w-3.5 h-3.5" />
                      No-Show
                    </button>
                  )}

                  {isActive && canEdit && (
                    <button
                      type="button"
                      disabled={busyId === b.id}
                      onClick={() => transition(b.id, "cancelled")}
                      className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100 cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Cancel
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
