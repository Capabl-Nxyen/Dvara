"use client";

import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Lock, PackagePlus, Share2, X } from "lucide-react";
import { formatIstRange, formatIstTime, istToIso } from "@/lib/time";
import type { BookingView, ConflictPayload, FreeSlot, Resource } from "@/lib/types";
import { buildBookingWhatsAppUrl } from "@/lib/whatsapp";

interface BookingModalProps {
  open: boolean;
  onClose: () => void;
  resource: Resource;
  addOnResources: Resource[];
  dateIst: string;
  initialStartsAtIso: string;
  initialEndsAtIso: string;
  onSuccess: (booking: BookingView) => void;
}

export function BookingModal({
  open,
  onClose,
  resource,
  addOnResources,
  dateIst,
  initialStartsAtIso,
  initialEndsAtIso,
  onSuccess,
}: BookingModalProps) {
  const [startHHMM, setStartHHMM] = useState("18:00");
  const [endHHMM, setEndHHMM] = useState("19:00");
  const [purpose, setPurpose] = useState("");
  const [teamTag, setTeamTag] = useState("");
  const [mode, setMode] = useState<"confirmed" | "held">("confirmed");
  const [selectedAddOns, setSelectedAddOns] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [conflict, setConflict] = useState<ConflictPayload | null>(null);
  const [createdBooking, setCreatedBooking] = useState<BookingView | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setStartHHMM(formatIstTime(initialStartsAtIso));
      setEndHHMM(formatIstTime(initialEndsAtIso));
      setPurpose("");
      setTeamTag("");
      setMode("confirmed");
      setSelectedAddOns([]);
      setConflict(null);
      setCreatedBooking(null);
      setErrorMsg(null);
    }
  }, [open, initialStartsAtIso, initialEndsAtIso]);

  if (!open) return null;

  function toggleAddOn(id: string) {
    setSelectedAddOns((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  function applyAlternative(slot: FreeSlot) {
    setStartHHMM(formatIstTime(slot.startsAt));
    setEndHHMM(formatIstTime(slot.endsAt));
    setConflict(null);
    setErrorMsg(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setConflict(null);
    setErrorMsg(null);

    try {
      const startsAt = istToIso(dateIst, startHHMM);
      const endsAt = istToIso(dateIst, endHHMM);

      const res = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          resourceIds: [resource.id, ...selectedAddOns],
          startsAt,
          endsAt,
          purpose: purpose.trim() || `${resource.name} Session`,
          teamTag: teamTag.trim() || null,
          mode,
          holdMinutes: mode === "held" ? 15 : undefined,
          idempotencyKey: `ui-${crypto.randomUUID()}`,
        }),
      });

      const data = await res.json();
      if (res.status === 409) {
        setConflict(data as ConflictPayload);
        return;
      }
      if (!res.ok) {
        setErrorMsg(data.error ?? "Failed to create booking.");
        return;
      }

      setCreatedBooking(data.booking as BookingView);
      onSuccess(data.booking as BookingView);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Network error");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl shadow-xl border border-slate-200 overflow-hidden max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              {createdBooking ? "Booking Locked" : `Book ${resource.name}`}
            </h3>
            <p className="text-xs text-slate-500">
              {dateIst} (IST) · Atomic PostgreSQL GiST enforcement
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {createdBooking ? (
          <div className="p-5 space-y-4">
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              <div className="text-sm text-emerald-950">
                <p className="font-bold">
                  {createdBooking.status === "held" ? "Tentative hold created" : "Slot confirmed & locked"}
                </p>
                <p className="text-xs text-emerald-800 mt-1">
                  {createdBooking.allocations.map((a) => a.resourceName).join(" + ")} ·{" "}
                  {formatIstRange(createdBooking.startsAt, createdBooking.endsAt)}
                </p>
                <p className="text-[11px] font-mono text-emerald-700 mt-1">
                  Ref: {createdBooking.id.slice(0, 8)}
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <a
                href={buildBookingWhatsAppUrl(createdBooking)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 inline-flex items-center justify-center gap-2 text-sm font-semibold py-2.5 px-4 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 transition"
              >
                <Share2 className="w-4 h-4" />
                Share on WhatsApp (wa.me)
              </a>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl text-sm font-semibold border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs font-semibold text-slate-700">Start (IST)</span>
                <input
                  type="time"
                  value={startHHMM}
                  onChange={(e) => setStartHHMM(e.target.value)}
                  required
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </label>
              <label className="block">
                <span className="text-xs font-semibold text-slate-700">End (IST)</span>
                <input
                  type="time"
                  value={endHHMM}
                  onChange={(e) => setEndHHMM(e.target.value)}
                  required
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </label>
            </div>

            {resource.bufferMinutes > 0 && (
              <p className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                Display shows <span className="font-mono">{startHHMM}–{endHHMM}</span>. PostgreSQL
                automatically reserves an extra{" "}
                <strong>{resource.bufferMinutes} min turnover buffer</strong> via{" "}
                <code className="font-mono">effective_until</code>.
              </p>
            )}

            <label className="block">
              <span className="text-xs font-semibold text-slate-700">Purpose *</span>
              <input
                type="text"
                placeholder="e.g., Inter-Hostel Squash Practice"
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                required
                minLength={3}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs font-semibold text-slate-700">Club / Hostel Tag</span>
                <input
                  type="text"
                  placeholder="Optional (e.g., Lambda Club)"
                  value={teamTag}
                  onChange={(e) => setTeamTag(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </label>

              <div>
                <span className="text-xs font-semibold text-slate-700">Booking Mode</span>
                <div className="grid grid-cols-2 gap-1 mt-1 bg-slate-100 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setMode("confirmed")}
                    className={`py-1.5 text-xs font-semibold rounded-lg transition cursor-pointer ${
                      mode === "confirmed" ? "bg-white text-teal-800 shadow-sm" : "text-slate-600"
                    }`}
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode("held")}
                    className={`py-1.5 text-xs font-semibold rounded-lg transition cursor-pointer ${
                      mode === "held" ? "bg-white text-amber-800 shadow-sm" : "text-slate-600"
                    }`}
                  >
                    15m Hold
                  </button>
                </div>
              </div>
            </div>

            {/* Atomic multi-resource add-ons */}
            {!resource.isAddOn && addOnResources.length > 0 && (
              <div>
                <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                  <PackagePlus className="w-3.5 h-3.5 text-violet-600" />
                  Bundle Add-On Equipment (single atomic transaction)
                </span>
                <div className="mt-1.5 grid grid-cols-1 gap-1.5">
                  {addOnResources.map((addon) => {
                    const checked = selectedAddOns.includes(addon.id);
                    return (
                      <label
                        key={addon.id}
                        className={`flex items-center justify-between px-3 py-2 rounded-xl border text-xs cursor-pointer transition ${
                          checked
                            ? "border-violet-400 bg-violet-50 text-violet-950"
                            : "border-slate-200 hover:bg-slate-50 text-slate-700"
                        }`}
                      >
                        <span className="flex items-center gap-2 font-medium">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleAddOn(addon.id)}
                            className="rounded text-violet-600"
                          />
                          {addon.name}
                        </span>
                        <span className="text-[11px] text-slate-500">
                          {addon.bufferMinutes > 0 ? `+${addon.bufferMinutes}m reset` : "0m buffer"}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {conflict && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-300 space-y-2.5">
                <div className="flex items-start gap-2 text-xs text-rose-950">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">
                      HTTP 409 Conflict{" "}
                      {conflict.sqlstate && (
                        <span className="font-mono bg-rose-200 text-rose-900 px-1.5 py-0.5 rounded ml-1">
                          SQLSTATE {conflict.sqlstate}
                        </span>
                      )}
                    </p>
                    <p className="text-rose-800 mt-1">{conflict.error}</p>
                  </div>
                </div>

                {conflict.nearestFreeSlots && conflict.nearestFreeSlots.length > 0 && (
                  <div className="pt-1 border-t border-rose-200">
                    <p className="text-[11px] font-semibold text-rose-900 mb-1.5">
                      Next free slots (click to switch):
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {conflict.nearestFreeSlots.map((slot) => (
                        <button
                          key={slot.startsAt}
                          type="button"
                          onClick={() => applyAlternative(slot)}
                          className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-white border border-rose-300 text-rose-900 hover:bg-teal-50 hover:border-teal-500 hover:text-teal-900 cursor-pointer"
                        >
                          {slot.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 disabled:opacity-50 transition cursor-pointer"
            >
              <Lock className="w-4 h-4" />
              {submitting
                ? "Locking inside PostgreSQL..."
                : selectedAddOns.length > 0
                  ? `Lock ${1 + selectedAddOns.length} Resources Atomically`
                  : mode === "held"
                    ? "Create 15-Min Hold"
                    : "Confirm & Lock Slot"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
