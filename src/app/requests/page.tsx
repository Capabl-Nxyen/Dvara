"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useSession } from "@/components/AppShell";
import { formatIstDateLabel, formatIstRange12, formatTimeRemaining, todayIstDate } from "@/lib/time";
import type { BookingView } from "@/lib/types";
import { REJECT_REASONS } from "@/lib/validation";

function RequestsInboxInner() {
  const params = useSearchParams();
  const focusId = params.get("focus");
  const { user, switchRole, notify, refreshKey } = useSession();

  const [requests, setRequests] = useState<BookingView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [selectedReason, setSelectedReason] = useState<string>(REJECT_REASONS[0]);
  const [customReason, setCustomReason] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const canReview = user?.role === "faculty" || user?.role === "admin";

  const loadInbox = useCallback(async (silent = false) => {
    if (!canReview) {
      setLoading(false);
      return;
    }
    if (!silent) {
      setLoading(true);
      setError(null);
    }
    try {
      const res = await fetch("/api/bookings?facultyInbox=true", { cache: "no-store" });
      if (!res.ok) {
        if (!silent) {
          const d = await res.json().catch(() => ({}));
          setError(d.error ?? `Could not load requests (HTTP ${res.status}).`);
        }
        return;
      }
      const data = await res.json();
      const incoming: BookingView[] = Array.isArray(data.bookings) ? data.bookings : [];
      setRequests((prev) => {
        if (silent && incoming.length > prev.length) {
          notify("New room request received");
        }
        return incoming;
      });
    } catch (err) {
      if (!silent) {
        setError(err instanceof Error ? err.message : "Could not load requests.");
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [canReview, notify]);

  useEffect(() => {
    void loadInbox(false);
  }, [loadInbox, refreshKey]);

  // Fast 3-second live sync so faculty sees new student requests almost instantly
  useEffect(() => {
    if (!canReview) return;
    const id = window.setInterval(() => {
      if (!document.hidden) void loadInbox(true);
    }, 3_000);
    return () => window.clearInterval(id);
  }, [canReview, loadInbox]);

  async function decide(id: string, decision: "approve" | "reject", reason?: string) {
    setBusyId(id);
    try {
      const res = await fetch(`/api/bookings/${id}/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, reason }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error ?? "Could not save decision.", "alert");
        return;
      }
      notify(decision === "approve" ? "Request approved — key code issued" : "Request rejected");
      setRejectingId(null);
      setCustomReason("");
      void loadInbox();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[34px] font-bold leading-tight text-board">Requests</h1>
        <p className="text-[15px] text-board/75 mt-1">
          {user?.role === "faculty"
            ? `Showing pending requests naming ${user.fullName}.`
            : user?.role === "admin"
              ? "Admin view: all pending room requests."
              : "Faculty approval is required before a key code is issued."}
        </p>
      </div>

      {error && (
        <div className="border border-alert text-alert bg-sheet radius p-4 text-[15px] flex flex-wrap items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadInbox()}
            className="min-h-[44px] px-4 radius border border-alert bg-sheet text-alert font-semibold cursor-pointer"
          >
            Try again
          </button>
        </div>
      )}

      {!canReview ? (
        <div className="bg-sheet border border-line p-5 space-y-3">
          <p className="text-[17px] font-semibold">Faculty login required</p>
          <p className="text-[15px] text-board/75">
            Switch to Faculty in charge to approve or reject requests naming you.
          </p>
          <button
            type="button"
            onClick={() => void switchRole("faculty")}
            className="min-h-[44px] px-4 rounded bg-board text-sheet text-[15px] font-semibold cursor-pointer"
          >
            Switch to Faculty in charge
          </button>
        </div>
      ) : loading ? (
        <div className="divide-y divide-line border-t border-b border-line bg-sheet" aria-hidden="true">
          {[0, 1].map((i) => (
            <div key={i} className="p-4 flex items-center justify-between gap-4">
              <div className="space-y-2 flex-1">
                <div className="skeleton h-6 w-64 max-w-full" />
                <div className="skeleton h-4 w-48 max-w-full" />
              </div>
              <div className="flex gap-2">
                <div className="skeleton h-11 w-24" />
                <div className="skeleton h-11 w-20" />
              </div>
            </div>
          ))}
        </div>
      ) : requests.length === 0 ? (
        <div className="bg-sheet border border-line p-6 space-y-2 max-w-[70ch]">
          <p className="text-[17px] font-semibold">No pending requests.</p>
          <p className="text-[15px] text-board/75">
            Requests naming you appear here when students book a classroom.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-line border-t border-b border-line bg-sheet">
          {requests.map((r) => {
            const focused = focusId === r.id;
            const dateStr = formatIstDateLabel(todayIstDate(new Date(r.startsAt)));
            const isRejecting = rejectingId === r.id;

            return (
              <div
                key={r.id}
                className={`p-4 space-y-3 ${focused ? "border-l-4 border-l-brass bg-paper/60" : ""}`}
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <p className="text-[22px] font-bold text-board leading-tight">
                      {r.roomName} · {r.purpose}
                    </p>
                    <p className="text-[15px] text-board/80 tabular">
                      {dateStr}, {formatIstRange12(r.startsAt, r.endsAt)}
                      {r.avNeeded ? " · AV" : ""} · {r.userName}
                      {r.rollNo ? ` (${r.rollNo})` : ""}
                    </p>
                    {r.holdExpiresAt && (
                      <p className="text-[13px] text-brass font-medium tabular">
                        Expires: {formatTimeRemaining(r.holdExpiresAt)}
                      </p>
                    )}
                  </div>

                  {!isRejecting && (
                    <div className="flex gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => void decide(r.id, "approve")}
                        className="min-h-[44px] px-4 radius bg-board text-sheet text-[15px] font-semibold cursor-pointer active:opacity-80 disabled:opacity-50"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => {
                          setRejectingId(r.id);
                          setSelectedReason(REJECT_REASONS[0]);
                        }}
                        className="min-h-[44px] px-4 radius border border-line bg-sheet text-board text-[15px] font-semibold cursor-pointer active:bg-paper"
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </div>

                {isRejecting && (
                  <div className="border border-line bg-paper p-3 space-y-3">
                    <p className="text-[15px] font-semibold">Choose a reason</p>
                    <div className="flex flex-wrap gap-2">
                      {REJECT_REASONS.map((reason) => (
                        <button
                          key={reason}
                          type="button"
                          onClick={() => setSelectedReason(reason)}
                          className={`min-h-[44px] px-3 rounded border text-[15px] cursor-pointer ${
                            selectedReason === reason
                              ? "bg-board text-sheet border-board"
                              : "bg-sheet text-board border-line"
                          }`}
                        >
                          {reason}
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      value={customReason}
                      onChange={(e) => setCustomReason(e.target.value)}
                      placeholder="Optional note for the student"
                      className="w-full min-h-[44px] px-3 rounded border border-line bg-sheet text-[15px]"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() =>
                          void decide(r.id, "reject", customReason.trim() || selectedReason)
                        }
                        className="min-h-[44px] px-4 rounded bg-alert text-sheet text-[15px] font-semibold cursor-pointer"
                      >
                        Confirm reject
                      </button>
                      <button
                        type="button"
                        onClick={() => setRejectingId(null)}
                        className="min-h-[44px] px-4 rounded border border-line bg-sheet text-board text-[15px] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function RequestsPage() {
  return (
    <Suspense fallback={<p className="py-6 text-[15px] text-board/75">Loading requests...</p>}>
      <RequestsInboxInner />
    </Suspense>
  );
}
