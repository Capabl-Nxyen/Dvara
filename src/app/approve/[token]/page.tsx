"use client";

import { use, useCallback, useEffect, useState } from "react";
import { formatIstDateLabel, formatIstRange12, formatTimeRemaining, todayIstDate } from "@/lib/time";
import { REJECT_REASONS } from "@/lib/validation";

interface PreviewBooking {
  id: string;
  roomName: string;
  roomLocation: string;
  startsAt: string;
  endsAt: string;
  purpose: string;
  userName: string;
  rollNo: string | null;
  department: string;
  facultyName: string | null;
  avNeeded: boolean;
  costEstimateInr: number;
  status: string;
  holdExpiresAt: string | null;
  decisionReason: string | null;
}

export default function SignedApprovePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = use(params);
  const [booking, setBooking] = useState<PreviewBooking | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [selectedReason, setSelectedReason] = useState<string>(REJECT_REASONS[0]);
  const [customReason, setCustomReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [doneMessage, setDoneMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/approve/${encodeURIComponent(token)}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "This approval link is no longer valid.");
        return;
      }
      setBooking(data.booking);
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  async function decide(decision: "approve" | "reject") {
    setBusy(true);
    setError(null);
    try {
      const reason = decision === "reject" ? customReason.trim() || selectedReason : undefined;
      const res = await fetch(`/api/approve/${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, reason }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not save your decision.");
        return;
      }
      setBooking((prev) => (prev ? { ...prev, ...data.booking } : prev));
      setRejectOpen(false);
      setDoneMessage(
        decision === "approve"
          ? "Approved. A 6-digit key code has been sent to the student's pass."
          : "Rejected. The room slot is free again."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="max-w-[560px] mx-auto px-4 py-8 space-y-6">
      <div className="space-y-1">
        <p className="text-[13px] font-semibold text-brass">Dvara — Quick faculty approval</p>
        <h1 className="text-[34px] font-bold leading-tight text-board">Room request</h1>
      </div>

      {loading && (
        <div className="bg-sheet border-2 border-line p-6 space-y-3" aria-hidden="true">
          <div className="skeleton h-10 w-32" />
          <div className="skeleton h-5 w-64 max-w-full" />
          <div className="skeleton h-5 w-48 max-w-full" />
        </div>
      )}

      {!loading && error && (
        <div className="bg-sheet border border-alert text-alert p-5 space-y-3">
          <p className="text-[17px] font-semibold">{error}</p>
          <button
            type="button"
            onClick={() => void load()}
            className="min-h-[44px] px-4 radius border border-alert text-alert font-semibold cursor-pointer"
          >
            Try again
          </button>
        </div>
      )}

      {!loading && booking && (
        <section className="bg-sheet border-2 border-board p-6 space-y-5">
          <div className="space-y-1">
            <p className="text-[34px] font-bold leading-none text-board">{booking.roomName}</p>
            <p className="text-[17px] font-medium tabular text-board">
              {formatIstDateLabel(todayIstDate(new Date(booking.startsAt)))} ·{" "}
              {formatIstRange12(booking.startsAt, booking.endsAt)}
            </p>
            <p className="text-[15px] text-board/80">{booking.purpose}</p>
          </div>

          <dl className="border-t border-b border-line py-3 space-y-1.5 text-[15px]">
            <div className="flex justify-between gap-3">
              <dt className="text-board/75">Student</dt>
              <dd className="font-medium text-right">
                {booking.userName}
                {booking.rollNo ? ` (${booking.rollNo})` : ""}
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-board/75">Department</dt>
              <dd className="font-medium text-right">{booking.department}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-board/75">AV / projector</dt>
              <dd className="font-medium text-right">{booking.avNeeded ? "Needed" : "Not needed"}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-board/75">Estimated charges</dt>
              <dd className="font-medium text-right tabular">
                ₹{booking.costEstimateInr.toLocaleString("en-IN")}
              </dd>
            </div>
            {booking.holdExpiresAt && booking.status === "held" && (
              <div className="flex justify-between gap-3">
                <dt className="text-brass font-medium">Decision window</dt>
                <dd className="text-brass font-semibold tabular text-right">
                  {formatTimeRemaining(booking.holdExpiresAt)}
                </dd>
              </div>
            )}
          </dl>

          {doneMessage && (
            <p className="border-2 border-board bg-paper p-4 text-[17px] font-semibold text-board">
              {doneMessage}
            </p>
          )}

          {booking.status === "held" ? (
            !rejectOpen ? (
              <div className="flex flex-col sm:flex-row gap-3">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void decide("approve")}
                  className="flex-1 min-h-[52px] px-5 radius bg-board text-sheet text-[17px] font-bold cursor-pointer active:opacity-80 disabled:opacity-50"
                >
                  {busy ? "Saving..." : "Approve request"}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setRejectOpen(true)}
                  className="flex-1 min-h-[52px] px-5 radius border-2 border-alert bg-sheet text-alert text-[17px] font-bold cursor-pointer active:bg-paper disabled:opacity-50"
                >
                  Reject
                </button>
              </div>
            ) : (
              <div className="space-y-3 border border-line bg-paper p-4">
                <p className="text-[15px] font-semibold">Choose a reason</p>
                <div className="flex flex-wrap gap-2">
                  {REJECT_REASONS.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setSelectedReason(r)}
                      className={`min-h-[44px] px-3 radius border text-[15px] cursor-pointer ${
                        selectedReason === r
                          ? "bg-board text-sheet border-board"
                          : "bg-sheet text-board border-line"
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={customReason}
                  onChange={(e) => setCustomReason(e.target.value)}
                  placeholder="Optional note for the student"
                  className="w-full min-h-[44px] px-3 radius border border-line bg-sheet text-[15px]"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void decide("reject")}
                    className="flex-1 min-h-[48px] px-4 radius bg-alert text-sheet text-[15px] font-semibold cursor-pointer"
                  >
                    Confirm reject
                  </button>
                  <button
                    type="button"
                    onClick={() => setRejectOpen(false)}
                    className="min-h-[48px] px-4 radius border border-line bg-sheet text-board text-[15px] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )
          ) : (
            !doneMessage && (
              <p className="text-[15px] text-board/80">
                This request has already been handled ({booking.status === "confirmed" ? "approved" : booking.status.replace("_", " ")}).
                {booking.decisionReason ? ` Note: ${booking.decisionReason}` : ""}
              </p>
            )
          )}
        </section>
      )}
    </main>
  );
}
