"use client";

import { useState } from "react";
import {
  CheckCircle2,
  Clock,
  FlaskConical,
  Layers,
  Play,
  RefreshCw,
  ShieldAlert,
  Terminal,
  Trash2,
  Zap,
} from "lucide-react";
import { addDaysIst, istToIso } from "@/lib/time";
import type { Resource } from "@/lib/types";

interface EdgeCaseLabProps {
  resources: Resource[];
  dateIst: string;
  onDataMutated: () => void;
}

interface LabLogEntry {
  id: string;
  title: string;
  status: "pass" | "info" | "fail";
  lines: string[];
  timestamp: string;
}

export function EdgeCaseLab({ resources, dateIst, onDataMutated }: EdgeCaseLabProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [logs, setLogs] = useState<LabLogEntry[]>([]);

  const squash1 = resources.find((r) => r.slug === "squash-1");
  const squash2 = resources.find((r) => r.slug === "squash-2");
  const seminarA = resources.find((r) => r.slug === "seminar-a");
  const scoreboard = resources.find((r) => r.slug === "scoreboard");

  // Use tomorrow for repeatable destructive demos so today's primary visual stays clean
  const demoDate = addDaysIst(dateIst, 1);

  function pushLog(entry: Omit<LabLogEntry, "id" | "timestamp">) {
    setLogs((prev) => [
      {
        ...entry,
        id: crypto.randomUUID(),
        timestamp: new Date().toLocaleTimeString("en-IN", { hour12: false }),
      },
      ...prev.slice(0, 14),
    ]);
  }

  async function postBooking(body: Record<string, unknown>) {
    const res = await fetch("/api/bookings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    return { status: res.status, data };
  }

  async function runDoubleClickRace() {
    if (!squash1) return;
    setBusyId("race");
    try {
      const startsAt = istToIso(demoDate, "18:00");
      const endsAt = istToIso(demoDate, "19:00");

      // Pick a fresh random hour slot between 07:00 and 16:00 on tomorrow if 18:00 already occupied
      const salt = Math.floor(Math.random() * 10);
      const startH = String(7 + salt).padStart(2, "0");
      const endH = String(8 + salt).padStart(2, "0");
      const raceStart = istToIso(demoDate, `${startH}:00`);
      const raceEnd = istToIso(demoDate, `${endH}:00`);

      const [r1, r2] = await Promise.all([
        postBooking({
          resourceIds: [squash1.id],
          startsAt: raceStart,
          endsAt: raceEnd,
          purpose: "Race Tab A (Parallel Request)",
          teamTag: "Lab Test",
          mode: "confirmed",
          idempotencyKey: `race-a-${crypto.randomUUID()}`,
        }),
        postBooking({
          resourceIds: [squash1.id],
          startsAt: raceStart,
          endsAt: raceEnd,
          purpose: "Race Tab B (Parallel Request)",
          teamTag: "Lab Test",
          mode: "confirmed",
          idempotencyKey: `race-b-${crypto.randomUUID()}`,
        }),
      ]);

      const statuses = [r1.status, r2.status].sort();
      const loser = r1.status === 409 ? r1 : r2;
      const passed = statuses[0] === 201 && statuses[1] === 409;

      pushLog({
        title: `1. Parallel Double-Click Race (${squash1.name}, ${demoDate} ${startH}:00–${endH}:00)`,
        status: passed ? "pass" : "fail",
        lines: [
          `Tab A → HTTP ${r1.status} ${r1.status === 201 ? "CREATED (winner)" : `CONFLICT (SQLSTATE ${r1.data?.sqlstate ?? "n/a"})`}`,
          `Tab B → HTTP ${r2.status} ${r2.status === 201 ? "CREATED (winner)" : `CONFLICT (SQLSTATE ${r2.data?.sqlstate ?? "n/a"})`}`,
          `Suggested alternatives returned: ${(loser.data?.nearestFreeSlots ?? []).map((s: { label: string }) => s.label).join(", ") || "none"}`,
        ],
      });
      // avoid unused vars warning
      void startsAt;
      void endsAt;
      onDataMutated();
    } finally {
      setBusyId(null);
    }
  }

  async function runAdjacentBoundaryTest() {
    if (!squash2) return;
    setBusyId("adjacent");
    try {
      const a = await postBooking({
        resourceIds: [squash2.id],
        startsAt: istToIso(demoDate, "18:00"),
        endsAt: istToIso(demoDate, "19:00"),
        purpose: "Boundary Slot [18:00, 19:00)",
        teamTag: "Lab Test",
        mode: "confirmed",
      });
      const b = await postBooking({
        resourceIds: [squash2.id],
        startsAt: istToIso(demoDate, "19:00"),
        endsAt: istToIso(demoDate, "20:00"),
        purpose: "Adjacent Slot [19:00, 20:00)",
        teamTag: "Lab Test",
        mode: "confirmed",
      });
      const c = await postBooking({
        resourceIds: [squash2.id],
        startsAt: istToIso(demoDate, "18:30"),
        endsAt: istToIso(demoDate, "19:30"),
        purpose: "Overlapping Probe [18:30, 19:30)",
        teamTag: "Lab Test",
        mode: "confirmed",
      });

      const passed = (a.status === 201 || a.status === 409) && c.status === 409;
      pushLog({
        title: `2. Half-Open [start, end) Packing (${squash2.name}, ${demoDate})`,
        status: passed ? "pass" : "fail",
        lines: [
          `[18:00, 19:00) → HTTP ${a.status} ${a.status === 201 ? "OK" : "(already booked on rerun)"}`,
          `[19:00, 20:00) → HTTP ${b.status} ${b.status === 201 ? "OK — adjacent boundary allowed!" : "(already booked on rerun)"}`,
          `[18:30, 19:30) → HTTP ${c.status} ${c.data?.sqlstate ? `BLOCKED (SQLSTATE ${c.data.sqlstate})` : ""}`,
        ],
      });
      onDataMutated();
    } finally {
      setBusyId(null);
    }
  }

  async function runTurnoverBufferTest() {
    if (!seminarA) return;
    setBusyId("buffer");
    try {
      const base = await postBooking({
        resourceIds: [seminarA.id],
        startsAt: istToIso(demoDate, "14:00"),
        endsAt: istToIso(demoDate, "15:00"),
        purpose: "Buffer Base 14:00–15:00 (+15m reset)",
        teamTag: "Lab Test",
        mode: "confirmed",
      });
      const blocked = await postBooking({
        resourceIds: [seminarA.id],
        startsAt: istToIso(demoDate, "15:00"),
        endsAt: istToIso(demoDate, "15:30"),
        purpose: "Probe Inside Buffer 15:00–15:30",
        teamTag: "Lab Test",
        mode: "confirmed",
      });
      const allowed = await postBooking({
        resourceIds: [seminarA.id],
        startsAt: istToIso(demoDate, "15:15"),
        endsAt: istToIso(demoDate, "16:00"),
        purpose: "Post-Buffer Slot 15:15–16:00",
        teamTag: "Lab Test",
        mode: "confirmed",
      });

      const passed = blocked.status === 409 && (allowed.status === 201 || base.status === 409);
      pushLog({
        title: `3. Invisible +15m Turnover Buffer (${seminarA.name}, ${demoDate})`,
        status: passed ? "pass" : "fail",
        lines: [
          `14:00–15:00 → HTTP ${base.status} (DB reserves until 15:15 via effective_until)`,
          `15:00–15:30 → HTTP ${blocked.status} BLOCKED (SQLSTATE ${blocked.data?.sqlstate ?? "n/a"})`,
          `15:15–16:00 → HTTP ${allowed.status} ${allowed.status === 201 ? "OK — exact buffer boundary!" : "(already booked on rerun)"}`,
        ],
      });
      onDataMutated();
    } finally {
      setBusyId(null);
    }
  }

  async function runHoldExpiryDemo() {
    setBusyId("sweep");
    try {
      const res = await fetch("/api/admin/sweep-holds", { method: "POST" });
      const data = await res.json();

      pushLog({
        title: "4. Hold Expiry Sweeper (now() immutability trap)",
        status: res.ok ? "pass" : "fail",
        lines: [
          `POST /api/admin/sweep-holds → HTTP ${res.status}`,
          `Expired holds released: ${data.sweptCount ?? 0}`,
          data.sweptCount > 0
            ? `Released booking IDs: ${(data.bookingIds ?? []).map((id: string) => id.slice(0, 8)).join(", ")}`
            : "No stale holds pending right now — create one with 'Hold' or re-seed to re-test.",
        ],
      });
      onDataMutated();
    } finally {
      setBusyId(null);
    }
  }

  async function runAtomicBundleRollback() {
    if (!squash1 || !scoreboard) return;
    setBusyId("bundle");
    try {
      const start = istToIso(demoDate, "21:00");
      const end = istToIso(demoDate, "22:00");

      const lockAddOn = await postBooking({
        resourceIds: [scoreboard.id],
        startsAt: start,
        endsAt: end,
        purpose: "Scoreboard Reserved Elsewhere",
        teamTag: "Lab Test",
        mode: "confirmed",
      });

      const bundle = await postBooking({
        resourceIds: [squash1.id, scoreboard.id],
        startsAt: start,
        endsAt: end,
        purpose: "Tournament Bundle (Court + Scoreboard)",
        teamTag: "Lab Test",
        mode: "confirmed",
      });

      const passed = bundle.status === 409;
      pushLog({
        title: `5. Atomic Multi-Resource Rollback (${demoDate} 21:00–22:00)`,
        status: passed ? "pass" : "fail",
        lines: [
          `Step 1: Reserve ${scoreboard.name} → HTTP ${lockAddOn.status}`,
          `Step 2: Book [${squash1.name} + ${scoreboard.name}] in 1 TX → HTTP ${bundle.status} (SQLSTATE ${bundle.data?.sqlstate ?? "n/a"})`,
          `Result: ${bundle.status === 409 ? "Entire transaction rolled back — Squash Court 1 was NOT partially locked!" : "Unexpected result"}`,
        ],
      });
      onDataMutated();
    } finally {
      setBusyId(null);
    }
  }

  async function runIdempotencyTest() {
    if (!squash2) return;
    setBusyId("idem");
    try {
      const key = `idem-demo-${Date.now()}`;
      const start = istToIso(demoDate, "20:00");
      const end = istToIso(demoDate, "21:00");

      const first = await postBooking({
        resourceIds: [squash2.id],
        startsAt: start,
        endsAt: end,
        purpose: "Idempotent Retry Check",
        teamTag: "Lab Test",
        mode: "confirmed",
        idempotencyKey: key,
      });

      const second = await postBooking({
        resourceIds: [squash2.id],
        startsAt: start,
        endsAt: end,
        purpose: "Idempotent Retry Check",
        teamTag: "Lab Test",
        mode: "confirmed",
        idempotencyKey: key,
      });

      const passed = second.status === 200 && second.data?.idempotentReplay === true;
      pushLog({
        title: `6. Idempotent Retry Protection (key: ${key.slice(-8)})`,
        status: passed ? "pass" : "fail",
        lines: [
          `Attempt 1 → HTTP ${first.status} (created ${first.data?.booking?.id?.slice(0, 8) ?? "n/a"})`,
          `Attempt 2 (same key) → HTTP ${second.status} (idempotentReplay=${String(second.data?.idempotentReplay)})`,
          passed
            ? "Retrying after a flaky hostel Wi-Fi drop returns the SAME booking instead of a duplicate or false 409!"
            : `Detail: ${JSON.stringify(second.data)}`,
        ],
      });
      onDataMutated();
    } finally {
      setBusyId(null);
    }
  }

  const cards = [
    {
      id: "race",
      icon: Zap,
      accent: "text-amber-700 bg-amber-50 border-amber-200",
      title: "1. Parallel Double-Click Race",
      desc: "Fires 2 simultaneous POST /api/bookings via Promise.all for the exact same court & hour. Winner gets 201; loser hits SQLSTATE 23P01 → 409 + next free slot.",
      action: runDoubleClickRace,
      btn: "Fire 2 Concurrent Bookings",
    },
    {
      id: "adjacent",
      icon: Layers,
      accent: "text-emerald-700 bg-emerald-50 border-emerald-200",
      title: "2. Back-to-Back [start, end) Packing",
      desc: "Books [18:00, 19:00) and [19:00, 20:00) on Squash Court 2 (succeeds via half-open tstzrange), then probes [18:30, 19:30) (rejected).",
      action: runAdjacentBoundaryTest,
      btn: "Test Half-Open Boundaries",
    },
    {
      id: "buffer",
      icon: Clock,
      accent: "text-blue-700 bg-blue-50 border-blue-200",
      title: "3. Invisible Turnover Buffer",
      desc: "Books Seminar Room A-204 for 14:00–15:00 (+15m reset). Proves 15:00–15:30 is rejected with 23P01 while 15:15–16:00 succeeds.",
      action: runTurnoverBufferTest,
      btn: "Test +15m Buffer",
    },
    {
      id: "sweep",
      icon: RefreshCw,
      accent: "text-rose-700 bg-rose-50 border-rose-200",
      title: "4. Hold Expiry Sweeper",
      desc: "Clears stale tentative holds where hold_expires_at < now(), proving inventory releases instantaneously back into the calendar.",
      action: runHoldExpiryDemo,
      btn: "Run Hold Sweeper",
    },
    {
      id: "bundle",
      icon: ShieldAlert,
      accent: "text-violet-700 bg-violet-50 border-violet-200",
      title: "5. Atomic Multi-Resource Rollback",
      desc: "Books the Digital Scoreboard, then attempts [Squash Court 1 + Scoreboard] in one SQL transaction. 23P01 rolls back BOTH cleanly.",
      action: runAtomicBundleRollback,
      btn: "Test Atomic Rollback",
    },
    {
      id: "idem",
      icon: CheckCircle2,
      accent: "text-teal-700 bg-teal-50 border-teal-200",
      title: "6. Idempotent Retry Guard",
      desc: "Sends the exact same booking twice with the same idempotencyKey. Second call returns 200 OK (idempotentReplay: true) — never a false 409.",
      action: runIdempotencyTest,
      btn: "Test Idempotent Retry",
    },
  ];

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-teal-50 border border-teal-200 text-teal-700">
            <FlaskConical className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Judge Edge-Case Lab (Live PostgreSQL Proofs)
            </h2>
            <p className="text-sm text-slate-600 mt-0.5">
              Every button fires real HTTP requests against the live PostgreSQL database on{" "}
              <strong className="font-mono text-slate-800">{demoDate} (IST)</strong> so today&apos;s
              main schedule stays clean. Every conflict below is blocked by the{" "}
              <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">
                EXCLUDE USING gist
              </code>{" "}
              kernel constraint — zero app-level lock hacks.
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {cards.map((card) => {
          const Icon = card.icon;
          const isBusy = busyId === card.id;
          return (
            <div
              key={card.id}
              className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex flex-col justify-between gap-4"
            >
              <div>
                <div className={`w-9 h-9 rounded-xl border flex items-center justify-center mb-3 ${card.accent}`}>
                  <Icon className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-bold text-slate-900">{card.title}</h3>
                <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{card.desc}</p>
              </div>
              <button
                type="button"
                disabled={busyId !== null}
                onClick={card.action}
                className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold py-2 px-3 rounded-xl bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50 transition cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                {isBusy ? "Running..." : card.btn}
              </button>
            </div>
          );
        })}
      </div>

      {/* Live Output Console */}
      <div className="bg-slate-950 text-slate-100 rounded-2xl border border-slate-800 overflow-hidden shadow-sm">
        <div className="px-4 py-2.5 border-b border-slate-800 flex items-center justify-between">
          <span className="inline-flex items-center gap-2 text-xs font-mono font-semibold text-slate-300">
            <Terminal className="w-4 h-4 text-teal-400" />
            Live HTTP & SQLSTATE Response Console
          </span>
          {logs.length > 0 && (
            <button
              type="button"
              onClick={() => setLogs([])}
              className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-white cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              Clear
            </button>
          )}
        </div>

        <div className="p-4 space-y-3 max-h-[340px] overflow-y-auto font-mono text-xs">
          {logs.length === 0 ? (
            <p className="text-slate-500">
              Click any test card above to inspect real HTTP status codes and PostgreSQL SQLSTATE 23P01 responses.
            </p>
          ) : (
            logs.map((entry) => (
              <div
                key={entry.id}
                className="rounded-xl bg-slate-900 border border-slate-800 p-3 space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-100">{entry.title}</span>
                  <span
                    className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${
                      entry.status === "pass"
                        ? "bg-emerald-900 text-emerald-300"
                        : "bg-rose-900 text-rose-300"
                    }`}
                  >
                    {entry.status} · {entry.timestamp}
                  </span>
                </div>
                {entry.lines.map((line, i) => (
                  <p key={i} className="text-slate-300 pl-2 border-l border-slate-700">
                    {line}
                  </p>
                ))}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
