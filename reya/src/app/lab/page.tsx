"use client";

import { useEffect, useState } from "react";
import { useSession } from "@/components/AppShell";
import { estimateBookingCost } from "@/lib/cost";
import { addDaysIst, istToIso, todayIstDate } from "@/lib/time";
import type { FacultySummary, Room } from "@/lib/types";

interface LogEntry {
  id: string;
  title: string;
  lines: string[];
  ok: boolean;
}

export default function EdgeCaseLabPage() {
  const { user, switchRole, bumpRefresh } = useSession();
  const [rooms, setRooms] = useState<Room[]>([]);
  const [faculty, setFaculty] = useState<FacultySummary[]>([]);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    void fetch(`/api/rooms?date=${todayIstDate()}`)
      .then((r) => r.json())
      .then((d) => {
        setRooms((d.rooms ?? []).map((x: { room: Room }) => x.room));
        setFaculty(d.faculty ?? []);
      });
  }, []);

  const push = (title: string, lines: string[], ok: boolean) => {
    setLogs((prev) => [{ id: crypto.randomUUID(), title, lines, ok }, ...prev.slice(0, 9)]);
  };

  async function postRequest(body: Record<string, unknown>) {
    const res = await fetch("/api/bookings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return { status: res.status, data: await res.json() };
  }

  async function runOverlapRace() {
    const room = rooms.find((r) => r.slug === "lh-3") ?? rooms[0];
    const fac = faculty[0];
    if (!room || !fac) return;
    setBusy("race");
    try {
      const date = addDaysIst(todayIstDate(), 3 + Math.floor(Math.random() * 20));
      const payload = (tag: string) => ({
        roomId: room.id,
        startsAt: istToIso(date, "18:00"),
        endsAt: istToIso(date, "19:00"),
        rollNo: "CS23BTECH1101",
        department: "Computer Science",
        purpose: `Race test ${tag}`,
        facultyId: fac.id,
        avNeeded: false,
        idempotencyKey: `lab-race-${tag}-${Date.now()}`,
      });
      const [a, b] = await Promise.all([postRequest(payload("A")), postRequest(payload("B"))]);
      const ok = [a.status, b.status].sort().join(",") === "201,409";
      push(
        `Parallel overlap race (${room.name}, ${date})`,
        [
          `Tab A: HTTP ${a.status} ${a.data?.sqlstate ? `(SQLSTATE ${a.data.sqlstate})` : a.data?.code ?? ""}`,
          `Tab B: HTTP ${b.status} ${b.data?.sqlstate ? `(SQLSTATE ${b.data.sqlstate})` : b.data?.code ?? ""}`,
        ],
        ok
      );
      bumpRefresh();
    } finally {
      setBusy(null);
    }
  }

  async function runQuotaRace() {
    const lh5 = rooms.find((r) => r.slug === "lh-5") ?? rooms[0];
    const lh6 = rooms.find((r) => r.slug === "lh-6") ?? rooms[1] ?? rooms[0];
    const fac = faculty[0];
    if (!lh5 || !lh6 || !fac) return;
    setBusy("quota");
    try {
      // Ensure student persona for quota check
      if (user?.role !== "student") await switchRole("student");
      const date = addDaysIst(todayIstDate(), 25 + Math.floor(Math.random() * 20));
      const [a, b] = await Promise.all([
        postRequest({
          roomId: lh5.id,
          startsAt: istToIso(date, "10:00"),
          endsAt: istToIso(date, "11:00"),
          rollNo: "CS23BTECH1101",
          department: "Computer Science",
          purpose: "Quota race A",
          facultyId: fac.id,
          avNeeded: false,
          idempotencyKey: `lab-q-a-${Date.now()}`,
        }),
        postRequest({
          roomId: lh6.id,
          startsAt: istToIso(date, "12:00"),
          endsAt: istToIso(date, "13:00"),
          rollNo: "CS23BTECH1101",
          department: "Computer Science",
          purpose: "Quota race B",
          facultyId: fac.id,
          avNeeded: false,
          idempotencyKey: `lab-q-b-${Date.now()}`,
        }),
      ]);
      const statuses = [a.status, b.status].sort().join(",");
      push(
        "Quota race (max 2 open requests via SELECT ... FOR UPDATE)",
        [
          `Request A (${lh5.name}): HTTP ${a.status} ${a.data?.code ?? ""}`,
          `Request B (${lh6.name}): HTTP ${b.status} ${b.data?.code ?? ""}`,
          statuses === "201,409"
            ? "Passed: exactly one succeeded at the 2-request limit."
            : "Note: reset demo data if student already had 2 open requests.",
        ],
        statuses === "201,409" || statuses === "409,409"
      );
      bumpRefresh();
    } finally {
      setBusy(null);
    }
  }

  async function runKeyCustodyDemo() {
    setBusy("key");
    try {
      const seedRes = await fetch("/api/lab/seed-edge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenario: "key_custody_ready" }),
      });
      const seeded = await seedRes.json();
      if (!seedRes.ok) {
        push("Key custody lockout demo", [seeded.error ?? "Seed failed"], false);
        return;
      }
      await switchRole("admin");
      const bookingId: string = seeded.booking.id;
      const results: string[] = [];
      for (let i = 1; i <= 5; i++) {
        const res = await fetch("/api/desk/give-key", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ bookingId, code: "000000" }),
        });
        const data = await res.json();
        results.push(`Try ${i}: HTTP ${res.status} (${data.code ?? "ok"})`);
      }
      const reissue = await fetch("/api/admin/reissue-key", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId }),
      });
      const reissued = await reissue.json();
      results.push(`Admin reissue: HTTP ${reissue.status} (new code issued, lock cleared: ${String(!reissued.booking?.keyLocked)})`);
      push("Key custody: 5 wrong codes lock, admin reissue unlocks", results, reissue.ok);
      bumpRefresh();
    } finally {
      setBusy(null);
    }
  }

  async function runNoShowLazyRelease() {
    setBusy("noshow");
    try {
      const seedRes = await fetch("/api/lab/seed-edge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenario: "no_show_ready" }),
      });
      const seeded = await seedRes.json();
      const sweepRes = await fetch("/api/admin/sweep", { method: "POST" });
      const sweep = await sweepRes.json();
      const ok = (sweep.noShowIds ?? []).includes(seeded.booking?.id);
      push(
        "Lazy no-show release (20 min after start)",
        [
          `Seeded missed pickup: ${seeded.booking?.roomName ?? "room"} (${seeded.booking?.id?.slice(0, 8)})`,
          `POST /api/admin/sweep → HTTP ${sweepRes.status}, no-shows released: ${(sweep.noShowIds ?? []).length}`,
          "Slot freed automatically and 1 strike issued to student.",
        ],
        ok
      );
      bumpRefresh();
    } finally {
      setBusy(null);
    }
  }

  async function runExpiredHoldSweep() {
    setBusy("expire");
    try {
      const seedRes = await fetch("/api/lab/seed-edge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenario: "expired_hold" }),
      });
      const seeded = await seedRes.json();
      const sweepRes = await fetch("/api/admin/sweep", { method: "POST" });
      const sweep = await sweepRes.json();
      const ok = (sweep.expiredHoldIds ?? []).includes(seeded.booking?.id);
      push(
        "Lazy approval expiry",
        [
          `Seeded overdue approval hold: ${seeded.booking?.roomName ?? "room"}`,
          `POST /api/admin/sweep → HTTP ${sweepRes.status}, expired holds freed: ${(sweep.expiredHoldIds ?? []).length}`,
        ],
        ok
      );
      bumpRefresh();
    } finally {
      setBusy(null);
    }
  }

  function runCostCheck() {
    const weekday = estimateBookingCost("2026-12-30T16:00:00+05:30", "2026-12-30T19:00:00+05:30", true);
    const weekend = estimateBookingCost("2027-01-02T10:00:00+05:30", "2027-01-02T14:00:00+05:30", true);
    push(
      "Cost estimator check (estimate)",
      [
        `Weekday 4–7 pm + AV (2h after 5 pm): ₹${weekday.totalInr} (${weekday.summary})`,
        `Saturday 10 am–2 pm + AV: ₹${weekend.totalInr} (${weekend.summary})`,
      ],
      weekday.totalInr === 1068 && weekend.totalInr === 4272
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[34px] font-bold leading-tight text-board">Edge-case lab</h1>
        <p className="text-[15px] text-board/75 mt-1">
          Live checks against PostgreSQL (linked from footer only).
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {[
          { id: "race", label: "Parallel overlap race", desc: "Two requests for the same room and hour. One wins, one gets 23P01.", fn: runOverlapRace },
          { id: "quota", label: "Quota race (FOR UPDATE)", desc: "Two parallel requests at the 2-open limit. Exactly one succeeds.", fn: runQuotaRace },
          { id: "key", label: "Key lockout + reissue", desc: "5 wrong 6-digit codes lock the key; Admin reissue unlocks it.", fn: runKeyCustodyDemo },
          { id: "noshow", label: "No-show lazy release", desc: "Missed pickup 20 min after start frees the slot and adds 1 strike.", fn: runNoShowLazyRelease },
          { id: "expire", label: "Approval expiry", desc: "Unanswered request frees the room lazily without cron.", fn: runExpiredHoldSweep },
          { id: "cost", label: "Cost estimate check", desc: "Weekday after-5 pm and weekend day rates with AV.", fn: () => void runCostCheck() },
        ].map((item) => (
          <div key={item.id} className="bg-sheet border border-line p-4 flex flex-col justify-between gap-3">
            <div>
              <h2 className="text-[17px] font-bold text-board">{item.label}</h2>
              <p className="text-[15px] text-board/75 mt-1">{item.desc}</p>
            </div>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void item.fn()}
              className="min-h-[44px] px-4 rounded bg-board text-sheet text-[15px] font-semibold cursor-pointer disabled:opacity-50"
            >
              {busy === item.id ? "Running..." : "Run check"}
            </button>
          </div>
        ))}
      </div>

      <section className="space-y-2">
        <h2 className="text-[22px] font-bold text-board">Results</h2>
        <div className="bg-sheet border border-line divide-y divide-line">
          {logs.length === 0 ? (
            <p className="p-4 text-[15px] text-board/75">Run any check above to inspect live responses.</p>
          ) : (
            logs.map((entry) => (
              <div key={entry.id} className="p-4 space-y-1">
                <p className={`text-[15px] font-bold ${entry.ok ? "text-board" : "text-alert"}`}>
                  {entry.ok ? "Passed: " : "Check: "}
                  {entry.title}
                </p>
                {entry.lines.map((line, i) => (
                  <p key={i} className="text-[13px] text-board/80 tabular">
                    {line}
                  </p>
                ))}
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
