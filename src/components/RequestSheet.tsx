"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { estimateBookingCost } from "@/lib/cost";
import { formatIstDateLabel, formatIstTime12, formatIstTime24, istToIso } from "@/lib/time";
import type {
  BookingView,
  ConflictAlternative,
  ConflictPayload,
  FacultySummary,
  FreeSlot,
  Room,
  SessionUser,
} from "@/lib/types";

interface RequestFormProps {
  room: Room;
  allRooms: Room[];
  dateIst: string;
  initialSlot: FreeSlot | null;
  faculty: FacultySummary[];
  user: SessionUser | null;
  onCreated: (booking: BookingView) => void;
  onPickRoom: (roomId: string) => void;
  onClose?: () => void;
  autoFocusFirst?: boolean;
}

const MIN_MINUTE = 8 * 60;
const MAX_MINUTE = 22 * 60;

function minsToHhmm(total: number): string {
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

function hhmmToMins(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

function minsToLabel(total: number): string {
  const h24 = Math.floor(total / 60);
  const m = total % 60;
  const suffix = h24 >= 12 ? "pm" : "am";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

export function RequestFormContent({
  room,
  allRooms,
  dateIst,
  initialSlot,
  faculty,
  user,
  onCreated,
  onPickRoom,
  onClose,
  autoFocusFirst = false,
}: RequestFormProps) {
  const firstInputRef = useRef<HTMLInputElement | null>(null);
  const [startMin, setStartMin] = useState(18 * 60);
  const [endMin, setEndMin] = useState(19 * 60);
  const [rollNo, setRollNo] = useState("");
  const [department, setDepartment] = useState("");
  const [purpose, setPurpose] = useState("");
  const [facultyId, setFacultyId] = useState("");
  const [avNeeded, setAvNeeded] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [conflict, setConflict] = useState<ConflictPayload | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);

  useEffect(() => {
    if (initialSlot) {
      const s = hhmmToMins(formatIstTime24(initialSlot.startsAt));
      const e = hhmmToMins(formatIstTime24(initialSlot.endsAt));
      setStartMin(Math.max(MIN_MINUTE, Math.min(MAX_MINUTE - 30, s)));
      setEndMin(Math.max(MIN_MINUTE + 30, Math.min(MAX_MINUTE, e)));
    } else {
      setStartMin(18 * 60);
      setEndMin(19 * 60);
    }
    setRollNo(user?.rollNo || "CS23BTECH1101");
    setDepartment(user?.department || "Computer Science");
    setFacultyId((prev) => prev || faculty[0]?.id || "");
    setAvNeeded(room.hasProjector);
    setConflict(null);
    setErrorText(null);
    if (autoFocusFirst) {
      window.setTimeout(() => firstInputRef.current?.focus(), 20);
    }
  }, [room.id, room.hasProjector, initialSlot, faculty, user, autoFocusFirst]);

  const startsAtIso = useMemo(() => istToIso(dateIst, minsToHhmm(startMin)), [dateIst, startMin]);
  const endsAtIso = useMemo(() => istToIso(dateIst, minsToHhmm(endMin)), [dateIst, endMin]);
  const cost = useMemo(
    () => estimateBookingCost(startsAtIso, endsAtIso, avNeeded),
    [startsAtIso, endsAtIso, avNeeded]
  );

  function stepStart(delta: number) {
    setConflict(null);
    setErrorText(null);
    setStartMin((prev) => {
      const next = Math.max(MIN_MINUTE, Math.min(MAX_MINUTE - 30, prev + delta));
      if (endMin <= next) setEndMin(Math.min(MAX_MINUTE, next + 30));
      return next;
    });
  }

  function stepEnd(delta: number) {
    setConflict(null);
    setErrorText(null);
    setEndMin((prev) => Math.max(startMin + 30, Math.min(MAX_MINUTE, prev + delta)));
  }

  function applyAlternative(alt: ConflictAlternative) {
    setConflict(null);
    setErrorText(null);
    if (alt.type === "other_room") {
      onPickRoom(alt.roomId);
      const target = allRooms.find((r) => r.id === alt.roomId);
      if (target) setAvNeeded(target.hasProjector);
    }
    setStartMin(hhmmToMins(formatIstTime24(alt.startsAt)));
    setEndMin(hhmmToMins(formatIstTime24(alt.endsAt)));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setConflict(null);
    setErrorText(null);

    try {
      const res = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomId: room.id,
          startsAt: startsAtIso,
          endsAt: endsAtIso,
          rollNo: rollNo.trim(),
          department: department.trim(),
          purpose: purpose.trim(),
          facultyId,
          avNeeded,
          idempotencyKey: `req-${crypto.randomUUID()}`,
        }),
      });
      const data = await res.json();
      if (res.status === 409) {
        setConflict(data as ConflictPayload);
        return;
      }
      if (!res.ok) {
        setErrorText(data.error ?? "Could not submit request.");
        return;
      }
      setPurpose("");
      onCreated(data.booking as BookingView);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : "Network error.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3 pb-3 border-b border-line">
        <div>
          <h2 className="text-[22px] font-bold leading-tight text-board">{room.name}</h2>
          <p className="text-[15px] text-board/75">
            {formatIstDateLabel(dateIst)} · {room.capacity} seats
            {room.hasProjector ? ", projector" : ""}
          </p>
          <Link
            href={`/room/${encodeURIComponent(room.name)}`}
            className="inline-block mt-1 text-[13px] text-brass underline underline-offset-4 hover:text-board"
          >
            Door sign
          </Link>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-2 text-[15px] font-semibold text-board/80 hover:text-board cursor-pointer active:opacity-70"
          >
            Close
          </button>
        )}
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <span className="block text-[13px] text-board/80 mb-1">Start</span>
            <div className="flex items-center border border-line radius bg-paper">
              <button
                type="button"
                onClick={() => stepStart(-30)}
                className="min-h-[44px] w-10 text-[22px] border-r border-line cursor-pointer active:bg-line"
                aria-label="Earlier start by 30 minutes"
              >
                −
              </button>
              <span className="flex-1 text-center text-[15px] font-semibold tabular">
                {minsToLabel(startMin)}
              </span>
              <button
                type="button"
                onClick={() => stepStart(30)}
                className="min-h-[44px] w-10 text-[22px] border-l border-line cursor-pointer active:bg-line"
                aria-label="Later start by 30 minutes"
              >
                +
              </button>
            </div>
          </div>

          <div>
            <span className="block text-[13px] text-board/80 mb-1">End</span>
            <div className="flex items-center border border-line radius bg-paper">
              <button
                type="button"
                onClick={() => stepEnd(-30)}
                className="min-h-[44px] w-10 text-[22px] border-r border-line cursor-pointer active:bg-line"
                aria-label="Earlier end by 30 minutes"
              >
                −
              </button>
              <span className="flex-1 text-center text-[15px] font-semibold tabular">
                {minsToLabel(endMin)}
              </span>
              <button
                type="button"
                onClick={() => stepEnd(30)}
                className="min-h-[44px] w-10 text-[22px] border-l border-line cursor-pointer active:bg-line"
                aria-label="Later end by 30 minutes"
              >
                +
              </button>
            </div>
          </div>
        </div>

        <label className="block">
          <span className="block text-[13px] text-board/80 mb-1">Purpose</span>
          <input
            ref={firstInputRef}
            type="text"
            required
            minLength={3}
            value={purpose}
            onChange={(e) => setPurpose(e.target.value)}
            placeholder="Club meet, reading group, or workshop"
            className="w-full min-h-[44px] px-3 radius border border-line bg-sheet text-[17px] text-board"
          />
        </label>

        <label className="block">
          <span className="block text-[13px] text-board/80 mb-1">Faculty in charge</span>
          <select
            required
            value={facultyId}
            onChange={(e) => setFacultyId(e.target.value)}
            className="w-full min-h-[44px] px-3 radius border border-line bg-sheet text-[17px] text-board"
          >
            {faculty.map((f) => (
              <option key={f.id} value={f.id}>
                {f.fullName} — {f.department}
              </option>
            ))}
          </select>
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="block text-[13px] text-board/80 mb-1">Roll number</span>
            <input
              type="text"
              required
              value={rollNo}
              onChange={(e) => setRollNo(e.target.value)}
              className="w-full min-h-[44px] px-3 radius border border-line bg-sheet text-[15px] tabular"
            />
          </label>
          <label className="block">
            <span className="block text-[13px] text-board/80 mb-1">Department</span>
            <input
              type="text"
              required
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="w-full min-h-[44px] px-3 radius border border-line bg-sheet text-[15px]"
            />
          </label>
        </div>

        <label className="min-h-[44px] flex items-center justify-between gap-3 py-1 cursor-pointer">
          <span className="text-[15px] text-board">AV operator needed</span>
          <input
            type="checkbox"
            checked={avNeeded}
            onChange={(e) => setAvNeeded(e.target.checked)}
            className="w-5 h-5 accent-board"
          />
        </label>

        <div className="border-t border-b border-line py-3 flex items-baseline justify-between gap-3">
          <div>
            <p className="text-[13px] text-board/80">Cost (estimate)</p>
            <p className="text-[13px] text-board/65">{cost.summary}</p>
          </div>
          <p className="text-[22px] font-bold tabular text-board shrink-0">
            ₹{cost.totalInr.toLocaleString("en-IN")}
          </p>
        </div>

        <p className="text-[13px] text-board/70 max-w-[70ch]">
          Collect key with ID card from{" "}
          <span className="tabular">
            {formatIstTime12(new Date(new Date(startsAtIso).getTime() - 15 * 60_000).toISOString())}
          </span>
          . Dirty room or lost key penalties apply.
        </p>

        {errorText && (
          <p className="border border-alert text-alert p-3 radius text-[15px]">{errorText}</p>
        )}

        {conflict && (
          <div className="border border-alert text-alert p-3 radius space-y-2">
            <p className="text-[15px] font-semibold">{conflict.error}</p>
            {(conflict.code === "QUOTA_EXCEEDED" || conflict.code === "STRIKE_SUSPENDED") && (
              <div className="text-[14px] text-board flex flex-wrap items-center gap-2 pt-1">
                <span>
                  {conflict.code === "QUOTA_EXCEEDED"
                    ? "Cancel an open request or wait for approval to free a slot."
                    : "Review your strike dates or ask Room Office to clear one."}
                </span>
                <Link
                  href="/bookings"
                  className="font-semibold underline underline-offset-4 text-board hover:text-alert"
                >
                  Open My bookings
                </Link>
              </div>
            )}
            {conflict.alternatives && conflict.alternatives.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {conflict.alternatives.map((alt) => (
                  <button
                    key={`${alt.roomId}-${alt.startsAt}`}
                    type="button"
                    onClick={() => applyAlternative(alt)}
                    className="min-h-[44px] px-3 radius border border-board bg-paper text-board text-[15px] cursor-pointer active:bg-line"
                  >
                    Switch to {alt.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full min-h-[48px] radius bg-board text-sheet text-[17px] font-semibold hover:opacity-95 active:opacity-80 disabled:opacity-50 cursor-pointer"
        >
          {submitting ? "Requesting..." : "Request room"}
        </button>
      </form>
    </div>
  );
}

interface RequestSheetProps extends Omit<RequestFormProps, "autoFocusFirst"> {
  open: boolean;
  onClose: () => void;
}

export function RequestSheet({ open, onClose, ...rest }: RequestSheetProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-40 bg-board/35 flex items-end justify-center md:hidden"
      onClick={onClose}
    >
      {/* The single shadowed surface in the app */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Request ${rest.room.name}`}
        onClick={(e) => e.stopPropagation()}
        className="w-full bg-sheet border-t border-line rounded-t-[4px] shadow-[0_-4px_24px_rgba(23,53,46,0.12)] max-h-[90vh] overflow-y-auto px-4 pt-4 pb-6"
      >
        <RequestFormContent {...rest} onClose={onClose} autoFocusFirst />
      </div>
    </div>
  );
}
