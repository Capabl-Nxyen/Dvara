"use client";

import { useCallback, useEffect, useState } from "react";
import { useSession } from "@/components/AppShell";
import { loadLocalDemoBookings } from "@/lib/iith-rooms-data";
import { formatIstDateLabel, formatIstRange12, formatTimeRemaining, todayIstDate } from "@/lib/time";
import type { BookingView } from "@/lib/types";

interface FacultyRequestItem {
  id: string;
  building: string;
  roomName: string;
  dateStr: string;
  timeRange: string;
  studentName: string;
  clubOrDept: string;
  purpose: string;
  expiresInLabel: string;
}

interface DecidedRequestItem extends FacultyRequestItem {
  decision: "approved" | "rejected";
  keyCode?: string;
  reason?: string;
  decidedAtLabel: string;
}

const SEEDED_FACULTY_QUEUE: FacultyRequestItem[] = [
  {
    id: "fac-q-1",
    building: "Convention Centre (CCE)",
    roomName: "Seminar Room 2",
    dateStr: "Today",
    timeRange: "6:00 pm – 8:00 pm",
    studentName: "Riya Sharma",
    clubOrDept: "Robotics Club · EE23BTECH1109",
    purpose: "ROS2 Autonomous Navigation & Sensor Fusion Build",
    expiresInLabel: "18m",
  },
  {
    id: "fac-q-2",
    building: "Lecture Hall Complex (LHC)",
    roomName: "LH-2",
    dateStr: "Today",
    timeRange: "4:00 pm – 6:00 pm",
    studentName: "Aarav Kulkarni",
    clubOrDept: "Lambda Coding Club · CS23BTECH1101",
    purpose: "Hackathon Team Formation & Systems Architecture Prep",
    expiresInLabel: "24m",
  },
  {
    id: "fac-q-3",
    building: "Convention Centre (CCE)",
    roomName: "Auditorium 1",
    dateStr: "Tomorrow",
    timeRange: "5:00 pm – 7:00 pm",
    studentName: "Kabir Verma",
    clubOrDept: "Design & Photography Club · BD23BDES1104",
    purpose: "Annual Campus Portfolio Critique & Showcase",
    expiresInLabel: "29m",
  },
];

export function FacultyApprovalQueue() {
  const { notify } = useSession();
  const [activeTab, setActiveTab] = useState<"pending" | "decided">("pending");
  const [pending, setPending] = useState<FacultyRequestItem[]>(SEEDED_FACULTY_QUEUE);
  const [decided, setDecided] = useState<DecidedRequestItem[]>([]);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  const loadQueue = useCallback(async () => {
    try {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 1200);
      const res = await fetch("/api/bookings?facultyInbox=true", {
        cache: "no-store",
        signal: controller.signal,
      });
      window.clearTimeout(timeout);
      if (res.ok) {
        const data = await res.json();
        const bookings: BookingView[] = Array.isArray(data.bookings) ? data.bookings : [];
        if (bookings.length > 0) {
          setPending(
            bookings.map((b) => ({
              id: b.id,
              building: b.roomLocation,
              roomName: b.roomName,
              dateStr: formatIstDateLabel(todayIstDate(new Date(b.startsAt))),
              timeRange: formatIstRange12(b.startsAt, b.endsAt),
              studentName: b.userName,
              clubOrDept: `${b.department}${b.rollNo ? ` · ${b.rollNo}` : ""}`,
              purpose: b.purpose,
              expiresInLabel: b.holdExpiresAt ? formatTimeRemaining(b.holdExpiresAt) : "18m",
            }))
          );
          return;
        }
      }
    } catch {
      // Offline fallback below
    }

    const localHeld = loadLocalDemoBookings(todayIstDate()).filter((b) => b.status === "held");
    const mappedLocal: FacultyRequestItem[] = localHeld.map((b) => ({
      id: b.id,
      building: b.roomLocation,
      roomName: b.roomName,
      dateStr: formatIstDateLabel(todayIstDate(new Date(b.startsAt))),
      timeRange: formatIstRange12(b.startsAt, b.endsAt),
      studentName: b.userName,
      clubOrDept: `${b.department}${b.rollNo ? ` · ${b.rollNo}` : ""}`,
      purpose: b.purpose,
      expiresInLabel: b.holdExpiresAt ? formatTimeRemaining(b.holdExpiresAt) : "18m",
    }));

    setPending([
      ...mappedLocal,
      ...SEEDED_FACULTY_QUEUE.filter((s) => !mappedLocal.some((m) => m.id === s.id)),
    ]);
  }, []);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  const handleApprove = async (item: FacultyRequestItem) => {
    let generatedCode = String(Math.floor(100000 + Math.random() * 900000));
    try {
      const res = await fetch(`/api/bookings/${item.id}/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision: "approve" }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.booking?.keyCode) {
          generatedCode = data.booking.keyCode;
        }
      }
    } catch {
      // Ignore offline error
    }

    try {
      const existing = loadLocalDemoBookings(todayIstDate());
      const updated = existing.map((b) =>
        b.id === item.id ? { ...b, status: "confirmed" as const, keyCode: generatedCode } : b
      );
      localStorage.setItem("dvara_demo_bookings", JSON.stringify(updated));
    } catch {
      // ignore
    }

    setPending((prev) => prev.filter((q) => q.id !== item.id));
    setDecided((prev) => [
      {
        ...item,
        decision: "approved",
        keyCode: generatedCode,
        decidedAtLabel: "Just now",
      },
      ...prev,
    ]);
    notify(`Approved ${item.roomName} — 6-digit guard code ${generatedCode} issued`);
  };

  const handleReject = async (item: FacultyRequestItem) => {
    const reason = rejectReason.trim() || "Schedule conflict";
    try {
      await fetch(`/api/bookings/${item.id}/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision: "reject", reason }),
      });
    } catch {
      // Ignore offline error
    }

    try {
      const existing = loadLocalDemoBookings(todayIstDate());
      const updated = existing.map((b) =>
        b.id === item.id ? { ...b, status: "rejected" as const, decisionReason: reason } : b
      );
      localStorage.setItem("dvara_demo_bookings", JSON.stringify(updated));
    } catch {
      // ignore
    }

    setPending((prev) => prev.filter((q) => q.id !== item.id));
    setDecided((prev) => [
      {
        ...item,
        decision: "rejected",
        reason,
        decidedAtLabel: "Just now",
      },
      ...prev,
    ]);
    setRejectingId(null);
    setRejectReason("");
    notify(`Rejected ${item.roomName}`);
  };

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#E84A27]">
          Faculty Approval Queue
        </p>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0B132B] mt-0.5">
          Room Requests
        </h1>
        <p className="text-[14px] text-[#475569] mt-0.5">
          Tap Approve to immediately issue the student&rsquo;s 6-digit Security Desk key code.
        </p>
      </div>

      {/* Pending / Decided Tabs */}
      <div className="flex items-center gap-2 border-b border-[#E2E8F0]">
        <button
          type="button"
          onClick={() => setActiveTab("pending")}
          className={`px-4 py-2.5 text-[13.5px] font-bold border-b-2 transition-colors cursor-pointer ${
            activeTab === "pending"
              ? "border-[#E84A27] text-[#E84A27]"
              : "border-transparent text-[#475569] hover:text-[#0B132B]"
          }`}
        >
          Pending ({pending.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("decided")}
          className={`px-4 py-2.5 text-[13.5px] font-bold border-b-2 transition-colors cursor-pointer ${
            activeTab === "decided"
              ? "border-[#0B132B] text-[#0B132B]"
              : "border-transparent text-[#475569] hover:text-[#0B132B]"
          }`}
        >
          Decided ({decided.length})
        </button>
      </div>

      {activeTab === "pending" ? (
        pending.length === 0 ? (
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-8 text-center">
            <p className="text-[16px] font-bold text-[#0B132B]">All caught up</p>
            <p className="text-[13.5px] text-[#475569] mt-1">
              No pending room requests. Check the Decided tab to review issued codes.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {pending.map((item) => (
              <article
                key={item.id}
                className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4 shadow-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#475569]">
                      {item.building}
                    </p>
                    <h2 className="text-xl font-bold text-[#0B132B]">{item.roomName}</h2>
                    <p className="text-[13.5px] font-semibold text-[#0B132B] mt-0.5">
                      {item.dateStr} · {item.timeRange}
                    </p>
                  </div>

                  <span className="px-2.5 py-1 rounded-full bg-[#FEF3C7] text-[#D97706] font-mono text-[11px] font-bold shrink-0">
                    Expires in {item.expiresInLabel}
                  </span>
                </div>

                <div className="pt-3 border-t border-[#E2E8F0] space-y-1">
                  <p className="text-[13px] font-bold text-[#0B132B]">
                    {item.studentName}{" "}
                    <span className="font-normal text-[#475569]">({item.clubOrDept})</span>
                  </p>
                  <p className="text-[14px] text-[#334155]">{item.purpose}</p>
                </div>

                {rejectingId === item.id ? (
                  <div className="space-y-2 pt-1">
                    <input
                      type="text"
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      placeholder="Optional 1-line reason (e.g., Lab maintenance)"
                      className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#E2E8F0] text-[14px] text-[#0B132B] outline-none focus:border-[#0B132B]"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleReject(item)}
                        className="min-h-[42px] px-4 rounded-lg bg-[#0B132B] text-white text-[13.5px] font-bold cursor-pointer"
                      >
                        Confirm Reject
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRejectingId(null);
                          setRejectReason("");
                        }}
                        className="min-h-[42px] px-4 rounded-lg border border-[#E2E8F0] text-[#475569] text-[13.5px] font-bold cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => void handleApprove(item)}
                      className="min-h-[46px] px-4 py-2.5 rounded-lg bg-[#059669] hover:bg-[#047857] text-white text-[14.5px] font-bold cursor-pointer transition-colors"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => setRejectingId(item.id)}
                      className="min-h-[46px] px-4 py-2.5 rounded-lg border-2 border-[#0B132B] bg-white hover:bg-[#FAFAFA] text-[#0B132B] text-[14.5px] font-bold cursor-pointer transition-colors"
                    >
                      Reject
                    </button>
                  </div>
                )}
              </article>
            ))}
          </div>
        )
      ) : decided.length === 0 ? (
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-8 text-center">
          <p className="text-[15px] font-bold text-[#0B132B]">No decided requests yet</p>
          <p className="text-[13px] text-[#475569] mt-1">
            Approved or rejected requests will appear here with their 6-digit guard code or reason.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {decided.map((item) => (
            <article
              key={item.id}
              className="bg-white border border-[#E2E8F0] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold uppercase ${
                      item.decision === "approved"
                        ? "bg-[#ECFDF5] text-[#059669]"
                        : "bg-[#F1F5F9] text-[#334155]"
                    }`}
                  >
                    {item.decision}
                  </span>
                  <span className="text-[11.5px] text-[#64748B]">{item.decidedAtLabel}</span>
                </div>
                <h2 className="text-[17px] font-bold text-[#0B132B]">
                  {item.building} · {item.roomName}
                </h2>
                <p className="text-[13px] text-[#475569]">
                  {item.dateStr} · {item.timeRange} · {item.studentName}
                </p>
                {item.decision === "rejected" && item.reason && (
                  <p className="text-[12.5px] text-[#E84A27] font-medium">Reason: {item.reason}</p>
                )}
              </div>

              {item.decision === "approved" && item.keyCode && (
                <div className="px-4 py-2 rounded-lg border border-[#059669]/30 bg-[#ECFDF5] text-right">
                  <p className="font-mono text-[10px] font-bold uppercase text-[#059669]">
                    Guard Code
                  </p>
                  <p className="font-mono text-[22px] font-black text-[#0B132B] leading-tight">
                    {item.keyCode.slice(0, 3)} · {item.keyCode.slice(3)}
                  </p>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
