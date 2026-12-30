"use client";

import Link from "next/link";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useSession } from "@/components/AppShell";
import {
  formatIstDateLabel,
  formatIstRange12,
  formatIstTime12,
  formatTimeRemaining,
  todayIstDate,
} from "@/lib/time";
import { loadLocalDemoBookings } from "@/lib/iith-rooms-data";
import type { BookingStatus, BookingView, StudentStanding } from "@/lib/types";
import { buildFacultyRequestUrl, buildNudgeMailtoUrl, buildNudgeWhatsAppUrl, isValidShareUrl } from "@/lib/whatsapp";

const STEPS = ["Requested", "Faculty Approved", "Key Collected", "Returned & Clean"] as const;

function activeStepIndex(status: BookingStatus): number {
  if (status === "held") return 0;
  if (status === "confirmed") return 1;
  if (status === "key_out") return 2;
  if (status === "returned") return 3;
  return -1;
}

function statusWord(status: BookingStatus): string {
  switch (status) {
    case "held":
      return "Waiting for approval";
    case "confirmed":
      return "Approved";
    case "key_out":
      return "Key with you";
    case "returned":
      return "Returned";
    case "rejected":
      return "Not approved";
    case "expired":
      return "Approval timed out";
    case "no_show":
      return "Missed pickup";
    case "displaced":
      return "Released by office";
    case "cancelled":
      return "Cancelled";
    case "maintenance":
      return "Blocked";
  }
}

function MyBookingsInner() {
  const params = useSearchParams();
  const focusId = params.get("focus");
  const { user, notify, refreshKey } = useSession();
  const [bookings, setBookings] = useState<BookingView[]>([]);
  const [standing, setStanding] = useState<StudentStanding | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState(false);

  const loadData = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setError(null);
    }
    try {
      const [bRes, sRes] = await Promise.all([
        fetch("/api/bookings?mine=true", { cache: "no-store" }),
        fetch("/api/strikes", { cache: "no-store" }),
      ]);
      if (!bRes.ok) {
        setIsOffline(true);
        setBookings(loadLocalDemoBookings(todayIstDate()));
        setStanding({
          openRequestCount: 1,
          maxOpenRequests: 2,
          activeStrikeCount: 0,
          strikeLimit: 3,
          suspendedUntil: null,
          strikes: [],
        });
        return;
      }
      const b = await bRes.json();
      setBookings(Array.isArray(b.bookings) ? b.bookings : []);
      if (sRes.ok) {
        const s = await sRes.json();
        setStanding(s.standing ?? null);
      }
    } catch {
      setBookings(loadLocalDemoBookings(todayIstDate()));
      setStanding({
        openRequestCount: 1,
        maxOpenRequests: 2,
        activeStrikeCount: 0,
        strikeLimit: 3,
        suspendedUntil: null,
        strikes: [],
      });
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData(false);
  }, [loadData, refreshKey]);

  // Fast 4-second silent refresh while visible so approvals & key codes appear live (disabled if DB offline)
  useEffect(() => {
    if (isOffline) return;
    const id = window.setInterval(() => {
      if (!document.hidden) void loadData(true);
    }, 4_000);
    return () => window.clearInterval(id);
  }, [loadData, isOffline]);

  async function handleCancel(bookingId: string) {
    setBusyId(bookingId);
    try {
      const res = await fetch(`/api/bookings/${bookingId}/transition`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetStatus: "cancelled", reason: "Cancelled by student" }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error ?? "Could not cancel booking.", "alert");
        return;
      }
      notify("Booking cancelled");
      void loadData();
    } finally {
      setBusyId(null);
    }
  }

  async function handleRemindFaculty(booking: BookingView) {
    const res = await fetch(`/api/bookings/${booking.id}/nudge`, { method: "POST" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      notify(data.error ?? "Reminder already sent recently.", "alert");
      return;
    }
    notify(`Reminder queued for ${booking.facultyName ?? "faculty"}`);
    void loadData();
  }

  function handleNudge(booking: BookingView, channel: "wa" | "mail") {
    const targetLink = buildFacultyRequestUrl(booking.id);
    if (!isValidShareUrl(targetLink)) {
      notify("Invalid request link — could not open.", "alert");
      return;
    }
    const url = channel === "wa" ? buildNudgeWhatsAppUrl(booking) : buildNudgeMailtoUrl(booking);
    window.open(url, "_blank", "noopener,noreferrer");
    const isLocal = targetLink.includes("localhost");
    notify(
      isLocal && channel === "wa"
        ? "WhatsApp opened (localhost link won't be clickable until deployed)"
        : "Reminder message opened"
    );
  }

  async function handleCopyLink(booking: BookingView) {
    const url = buildFacultyRequestUrl(booking.id);
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = url;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    notify("Link copied");
  }

  function buildAppealLinks(booking: BookingView, reason: string) {
    const dateStr = formatIstDateLabel(todayIstDate(new Date(booking.startsAt)));
    const subject = `Strike appeal — ${booking.roomName} (${dateStr}) [${booking.id}]`;
    const body = [
      `Hello Room Office,`,
      ``,
      `I would like to request a review of the strike on my booking:`,
      `Booking ID: ${booking.id}`,
      `Room: ${booking.roomName}`,
      `When: ${dateStr}, ${formatIstRange12(booking.startsAt, booking.endsAt)}`,
      `Student: ${booking.userName}${booking.rollNo ? ` (${booking.rollNo})` : ""}`,
      `Strike reason: ${reason}`,
    ].join("\n");
    return {
      mailto: `mailto:admin@example.org?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`,
      whatsapp: `https://wa.me/?text=${encodeURIComponent(body)}`,
    };
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[34px] font-bold leading-tight text-board">My bookings</h1>
        <p className="text-[15px] text-board/75 mt-1">
          {user ? `${user.fullName}${user.rollNo ? ` · ${user.rollNo}` : ""}` : "Your room passes"}
        </p>
      </div>

      {/* Quota & strikes summary */}
      {standing && (
        <section className="border-t border-b border-line py-3 space-y-2">
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-[15px]">
            <span>
              Open requests:{" "}
              <strong className="tabular">
                {standing.openRequestCount}/{standing.maxOpenRequests}
              </strong>
            </span>
            <span>
              Strikes (30 days):{" "}
              <strong className={`tabular ${standing.activeStrikeCount >= 3 ? "text-alert" : ""}`}>
                {standing.activeStrikeCount}/{standing.strikeLimit}
              </strong>
            </span>
          </div>

          {standing.suspendedUntil && (
            <p className="text-[15px] font-semibold text-alert">
              New requests paused until {formatIstDateLabel(todayIstDate(new Date(standing.suspendedUntil)))} after 3 strikes in 30 days.
            </p>
          )}

          {standing.strikes.length > 0 && (
            <details className="text-[13px] text-board/80">
              <summary className="min-h-[44px] inline-flex items-center cursor-pointer underline underline-offset-4">
                View strike history ({standing.strikes.length})
              </summary>
              <ul className="mt-1 space-y-1.5 pl-4 list-disc">
                {standing.strikes.map((s) => (
                  <li key={s.id}>
                    {s.reason}{" "}
                    <span className="text-board/60">
                      ({formatIstDateLabel(todayIstDate(new Date(s.createdAt)))}
                      {s.clearedAt ? ` · Cleared: ${s.clearReason ?? "Admin review"}` : ""})
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>
      )}

      {error && (
        <div className="border border-alert text-alert bg-sheet radius p-4 text-[15px] flex flex-wrap items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadData()}
            className="min-h-[44px] px-4 radius border border-alert bg-sheet text-alert font-semibold cursor-pointer"
          >
            Try again
          </button>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6" aria-hidden="true">
          {[0, 1].map((i) => (
            <div key={i} className="border-2 border-line bg-sheet p-6 space-y-4 max-w-[420px] w-full">
              <div className="skeleton h-14 w-32" />
              <div className="skeleton h-5 w-48" />
              <div className="skeleton h-4 w-full" />
              <div className="skeleton h-11 w-32" />
            </div>
          ))}
        </div>
      ) : bookings.length === 0 ? (
        <div className="border border-line bg-sheet p-6 space-y-3 max-w-[420px]">
          <p className="text-[17px] font-semibold">No room bookings yet.</p>
          <p className="text-[15px] text-board/75">
            Pick a classroom on the register to request a slot.
          </p>
          <Link
            href="/rooms"
            className="inline-flex items-center justify-center min-h-[44px] px-4 radius bg-board text-sheet text-[15px] font-semibold"
          >
            Browse rooms
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
          {bookings.map((b) => {
            const stepIdx = activeStepIndex(b.status);
            const dateStr = formatIstDateLabel(todayIstDate(new Date(b.startsAt)));
            const isActive = b.status === "held" || b.status === "confirmed";
            const linkedStrike = standing?.strikes.find((s) => s.bookingId === b.id);

            return (
              <article
                key={b.id}
                className={`bg-sheet border-2 border-board p-6 space-y-4 w-full max-w-[420px] ${
                  focusId === b.id ? "outline outline-2 outline-brass outline-offset-2" : ""
                }`}
              >
                {/* Pass header: 56px room number (the one bold element) */}
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[56px] font-bold leading-none tracking-tight text-board">
                      {b.roomName}
                    </p>
                    <p className="text-[17px] font-medium tabular mt-2">
                      {dateStr} · {formatIstRange12(b.startsAt, b.endsAt)}
                    </p>
                    <p className="text-[15px] text-board/75 mt-0.5">{b.purpose}</p>
                  </div>

                  <span
                    className={`shrink-0 px-2.5 py-1 border text-[13px] font-semibold ${
                      b.status === "held"
                        ? "border-brass text-brass pattern-pending"
                        : b.status === "confirmed" || b.status === "key_out"
                          ? "border-board bg-board text-sheet"
                          : b.status === "rejected" || b.status === "no_show" || b.status === "displaced"
                            ? "border-alert text-alert bg-sheet"
                            : "border-line text-board/75 bg-paper"
                    }`}
                  >
                    {statusWord(b.status)}
                  </span>
                </div>

                {/* Overdue key warning from previous booking */}
                {b.overdueWarning && (
                  <p className="border border-alert text-alert p-3 text-[15px] font-medium">
                    {b.overdueWarning}
                  </p>
                )}

                {b.isOverdue && (
                  <p className="border border-alert text-alert p-3 text-[15px] font-semibold">
                    Key return overdue. Return the key to Security Desk immediately.
                  </p>
                )}

                {/* 4-step progress line */}
                {stepIdx >= 0 && (
                  <div className="grid grid-cols-4 gap-1 pt-1" aria-label="Booking progress">
                    {STEPS.map((label, idx) => {
                      const done = idx <= stepIdx;
                      return (
                        <div key={label} className="space-y-1.5">
                          <div
                            className={`h-1.5 w-full ${
                              done ? (idx === 0 && b.status === "held" ? "bg-brass" : "bg-board") : "bg-line"
                            }`}
                          />
                          <p
                            className={`text-[13px] leading-tight ${
                              done ? "font-semibold text-board" : "text-board/55"
                            }`}
                          >
                            {label}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* 6-Digit Handover Pass once approved */}
                {(b.status === "confirmed" || b.status === "key_out") && b.keyCode && (
                  <div className="rounded-lg border-2 border-[#0B132B] bg-[#FAFAFA] p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-[#059669]">
                          6-Digit Handover Pass {b.keyLocked ? "(Locked)" : ""}
                        </p>
                        <p className="text-[12.5px] text-[#475569] mt-0.5">
                          Show this code + ID card at Security Desk
                        </p>
                      </div>
                      <p className="font-mono text-[32px] font-black tracking-widest tabular text-[#0B132B] leading-none">
                        {b.keyCode.length === 6
                          ? `${b.keyCode.slice(0, 3)} · ${b.keyCode.slice(3)}`
                          : b.keyCode}
                      </p>
                    </div>

                    {b.status === "confirmed" && (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] font-mono font-bold text-[#D97706]">
                          <span>20-MIN PICKUP WINDOW</span>
                          <span>
                            {b.keyValidUntil
                              ? formatTimeRemaining(b.keyValidUntil)
                              : "18m left"}
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-[#E2E8F0] overflow-hidden">
                          <div className="h-full w-4/5 rounded-full bg-[#D97706]" />
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {b.status === "held" && (
                  <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[11.5px] font-bold text-[#D97706]">
                      Awaiting {b.facultyName} · {b.holdExpiresAt ? formatTimeRemaining(b.holdExpiresAt) : "42m left"}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const msg = `Hi ${b.facultyName}, requesting approval for ${b.roomName} (${dateStr}, ${formatIstRange12(b.startsAt, b.endsAt)}) for "${b.purpose}". Approve on Dvara: ${window.location.origin}/requests`;
                        void navigator.clipboard.writeText(msg);
                        notify("WhatsApp nudge copied to clipboard");
                      }}
                      className="px-3 py-1.5 rounded-md border border-[#0B132B] bg-white hover:bg-[#FAFAFA] text-[#0B132B] text-[12px] font-bold cursor-pointer"
                    >
                      Copy WhatsApp Nudge
                    </button>
                  </div>
                )}

                {/* Pending countdown + Nudge */}
                {b.status === "held" && b.holdExpiresAt && (
                  <div className="border-t border-line pt-3 space-y-2.5">
                    <p className="text-[15px] text-brass font-medium tabular">
                      Waiting for {b.facultyName ?? "faculty"} — until{" "}
                      {formatIstTime12(b.holdExpiresAt)} ({formatTimeRemaining(b.holdExpiresAt)})
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void handleRemindFaculty(b)}
                        className="min-h-[44px] px-3.5 radius bg-board text-sheet text-[15px] font-medium cursor-pointer"
                      >
                        Remind {b.facultyName ?? "faculty"}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleNudge(b, "wa")}
                        className="min-h-[44px] px-3.5 radius border border-board bg-paper text-board text-[15px] font-medium cursor-pointer"
                      >
                        WhatsApp
                      </button>
                      <button
                        type="button"
                        onClick={() => handleNudge(b, "mail")}
                        className="min-h-[44px] px-3.5 radius border border-line bg-sheet text-board text-[15px] font-medium cursor-pointer"
                      >
                        Email
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopyLink(b)}
                        className="min-h-[44px] px-3.5 radius border border-line bg-sheet text-board text-[15px] font-medium cursor-pointer"
                      >
                        Copy link
                      </button>
                    </div>
                  </div>
                )}

                {b.decisionReason && (b.status === "displaced" || b.decisionReason.startsWith("Moved from ")) && (
                  <p
                    className={`border p-3 text-[15px] ${
                      b.status === "displaced" ? "border-alert text-alert" : "border-brass text-board bg-paper/60"
                    }`}
                  >
                    <strong>{b.status === "displaced" ? "Admin override: " : "Room moved: "}</strong>
                    {b.decisionReason}
                  </p>
                )}

                {b.decisionReason &&
                  b.status !== "confirmed" &&
                  b.status !== "displaced" &&
                  !b.decisionReason.startsWith("Moved from ") &&
                  !linkedStrike && (
                    <p className="text-[15px] text-board/80">Note: {b.decisionReason}</p>
                  )}

                {b.roomCondition && (
                  <p className="text-[15px] text-board/80">
                    Return condition: <strong>{b.roomCondition.replace("_", " ")}</strong>
                    {b.conditionNote ? ` — ${b.conditionNote}` : ""}
                  </p>
                )}

                {linkedStrike && (
                  <div className="border border-alert text-alert p-3 text-[15px] space-y-1.5">
                    <p>
                      <strong>
                        {linkedStrike.clearedAt ? "Strike cleared: " : "Strike issued: "}
                      </strong>
                      {linkedStrike.reason}
                      {linkedStrike.clearedAt && linkedStrike.clearReason
                        ? ` (cleared: ${linkedStrike.clearReason})`
                        : ""}
                    </p>
                    {!linkedStrike.clearedAt && (() => {
                      const appeal = buildAppealLinks(b, linkedStrike.reason);
                      return (
                        <div className="flex flex-wrap items-center gap-3 pt-1 text-[13px]">
                          <span className="text-board/80">Think this is wrong? Ask Room Office:</span>
                          <a
                            href={appeal.mailto}
                            className="font-semibold underline underline-offset-4 text-board hover:text-alert"
                          >
                            Email Room Office
                          </a>
                          <a
                            href={appeal.whatsapp}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-semibold underline underline-offset-4 text-board hover:text-alert"
                          >
                            WhatsApp
                          </a>
                        </div>
                      );
                    })()}
                  </div>
                )}

                {/* Footer actions */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-line">
                  <span className="text-[13px] text-board/75 tabular">
                    Estimate: ₹{b.costEstimateInr.toLocaleString("en-IN")}
                  </span>

                  <div className="flex flex-wrap gap-2">
                    {(b.status === "confirmed" || b.status === "key_out") && (
                      <a
                        href={`/api/bookings/${b.id}/ics`}
                        download
                        className="min-h-[44px] px-3 rounded border border-line bg-paper inline-flex items-center text-[15px] font-medium text-board"
                      >
                        Add to calendar
                      </a>
                    )}
                    {isActive && (
                      <button
                        type="button"
                        disabled={busyId === b.id}
                        onClick={() => void handleCancel(b.id)}
                        className="min-h-[44px] px-3 rounded border border-line bg-sheet text-[15px] font-medium text-board hover:border-alert hover:text-alert cursor-pointer"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function MyBookingsPage() {
  return (
    <Suspense fallback={<p className="py-6 text-[15px] text-board/75">Loading bookings...</p>}>
      <MyBookingsInner />
    </Suspense>
  );
}
