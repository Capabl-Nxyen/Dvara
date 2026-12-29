"use client";

import { useCallback, useEffect, useState } from "react";
import { useSession } from "@/components/AppShell";
import { formatIstDateLabel, formatIstRange12, istToIso, todayIstDate } from "@/lib/time";
import type { AuditLogEntry, BookingView, Room, StrikeRecord } from "@/lib/types";

export default function AdminPage() {
  const { user, switchRole, notify, refreshKey, bumpRefresh } = useSession();
  const [rooms, setRooms] = useState<Room[]>([]);
  const [strikes, setStrikes] = useState<StrikeRecord[]>([]);
  const [lockedBookings, setLockedBookings] = useState<BookingView[]>([]);
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);

  const [clearReasons, setClearReasons] = useState<Record<string, string>>({});
  const [roomId, setRoomId] = useState("");
  const [dateIst, setDateIst] = useState(todayIstDate());
  const [startHHMM, setStartHHMM] = useState("18:00");
  const [endHHMM, setEndHHMM] = useState("20:00");
  const [maintReason, setMaintReason] = useState("Projector servicing");
  const [displace, setDisplace] = useState(false);
  const [maintError, setMaintError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const isAdmin = user?.role === "admin";

  const loadAll = useCallback(async () => {
    const [rRes, aRes] = await Promise.all([
      fetch(`/api/rooms?date=${todayIstDate()}`),
      fetch("/api/admin/audit-logs?limit=30"),
    ]);
    if (rRes.ok) {
      const r = await rRes.json();
      const list: Room[] = (r.rooms ?? []).map((x: { room: Room }) => x.room);
      setRooms(list);
      setRoomId((prev) => prev || list[0]?.id || "");
    }
    if (aRes.ok) {
      const a = await aRes.json();
      setLogs(a.logs ?? []);
    }
    if (isAdmin) {
      const [sRes, bRes] = await Promise.all([
        fetch("/api/strikes"),
        fetch("/api/bookings?status=confirmed"),
      ]);
      if (sRes.ok) {
        const s = await sRes.json();
        setStrikes(s.strikes ?? []);
      }
      if (bRes.ok) {
        const b = await bRes.json();
        setLockedBookings((b.bookings ?? []).filter((x: BookingView) => x.keyLocked));
      }
    }
  }, [isAdmin]);

  useEffect(() => {
    void loadAll();
  }, [loadAll, refreshKey]);

  async function handleClearStrike(strikeId: string) {
    const reason = (clearReasons[strikeId] ?? "").trim();
    if (reason.length < 3) {
      notify("Enter a short reason to clear this strike.", "alert");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/admin/strikes/clear", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ strikeId, reason }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error ?? "Could not clear strike.", "alert");
        return;
      }
      notify("Strike cleared");
      bumpRefresh();
      void loadAll();
    } finally {
      setBusy(false);
    }
  }

  async function handleReissueKey(bookingId: string) {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/reissue-key", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error ?? "Could not reissue code.", "alert");
        return;
      }
      notify(`New key code issued: ${data.booking.keyCode}`);
      void loadAll();
    } finally {
      setBusy(false);
    }
  }

  async function handleMaintenance(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMaintError(null);
    try {
      const res = await fetch("/api/admin/maintenance-block", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomId,
          startsAt: istToIso(dateIst, startHHMM),
          endsAt: istToIso(dateIst, endHHMM),
          reason: maintReason.trim(),
          displaceExisting: displace,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMaintError(data.error ?? "Could not block room.");
        return;
      }
      notify(`Room blocked (${data.displacedBookings?.length ?? 0} displaced)`);
      bumpRefresh();
      void loadAll();
    } finally {
      setBusy(false);
    }
  }

  async function handleResetDemo() {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/reset-demo", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error ?? "Could not reset demo data.", "alert");
        return;
      }
      notify("Demo register reset");
      bumpRefresh();
      void loadAll();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-7">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[34px] font-bold leading-tight text-board">Admin</h1>
          <p className="text-[15px] text-board/75">Strikes, locked keys, room blocks, and log.</p>
        </div>
        {isAdmin && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleResetDemo()}
            className="min-h-[44px] px-4 rounded border border-board bg-sheet text-board text-[15px] font-semibold cursor-pointer"
          >
            Reset demo data
          </button>
        )}
      </div>

      {!isAdmin && (
        <div className="bg-sheet border border-line p-5 space-y-3">
          <p className="text-[17px] font-semibold">Admin login required</p>
          <p className="text-[15px] text-board/75">
            Switch to Admin to clear strikes, reissue key codes, block rooms, or reset demo data.
          </p>
          <button
            type="button"
            onClick={() => void switchRole("admin")}
            className="min-h-[44px] px-4 rounded bg-board text-sheet text-[15px] font-semibold cursor-pointer"
          >
            Switch to Admin
          </button>
        </div>
      )}

      {isAdmin && (
        <>
          {/* Locked key codes */}
          <section className="space-y-2">
            <h2 className="text-[22px] font-bold text-board">Locked key codes</h2>
            <div className="border border-line bg-sheet divide-y divide-line">
              {lockedBookings.length === 0 ? (
                <p className="p-4 text-[15px] text-board/75">No locked key codes right now.</p>
              ) : (
                lockedBookings.map((b) => (
                  <div key={b.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-[17px] font-semibold">{b.roomName} · {b.userName}</p>
                      <p className="text-[15px] text-board/75 tabular">
                        {formatIstRange12(b.startsAt, b.endsAt)} · {b.keyFailedAttempts} wrong tries
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleReissueKey(b.id)}
                      className="min-h-[44px] px-4 rounded bg-board text-sheet text-[15px] font-semibold cursor-pointer"
                    >
                      Reissue code
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Strikes */}
          <section className="space-y-2">
            <h2 className="text-[22px] font-bold text-board">Strikes</h2>
            <div className="border border-line bg-sheet divide-y divide-line">
              {strikes.length === 0 ? (
                <p className="p-4 text-[15px] text-board/75">No strikes recorded.</p>
              ) : (
                strikes.map((s) => (
                  <div key={s.id} className="p-4 space-y-2">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-[17px] font-semibold">
                        {s.userName} {s.rollNo ? `(${s.rollNo})` : ""}
                      </p>
                      <span className="text-[13px] text-board/70">
                        {s.clearedAt ? "Cleared" : s.isActiveWindow ? "Active (30d)" : "Aged out"}
                      </span>
                    </div>
                    <p className="text-[15px] text-board/80">{s.reason}</p>
                    {s.clearedAt ? (
                      <p className="text-[13px] text-board/65">
                        Cleared by {s.clearedByName ?? "Admin"}: {s.clearReason}
                      </p>
                    ) : (
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={clearReasons[s.id] ?? ""}
                          onChange={(e) =>
                            setClearReasons((prev) => ({ ...prev, [s.id]: e.target.value }))
                          }
                          placeholder="Reason for clearing strike"
                          className="flex-1 min-h-[44px] px-3 rounded border border-line bg-paper text-[15px]"
                        />
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleClearStrike(s.id)}
                          className="min-h-[44px] px-4 rounded border border-board bg-sheet text-board text-[15px] font-semibold cursor-pointer shrink-0"
                        >
                          Clear strike
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Maintenance block */}
          <section className="space-y-2">
            <h2 className="text-[22px] font-bold text-board">Block a room</h2>
            <form onSubmit={handleMaintenance} className="border border-line bg-sheet p-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-[13px] text-board/80">Room</span>
                  <select
                    value={roomId}
                    onChange={(e) => setRoomId(e.target.value)}
                    className="mt-1 w-full min-h-[44px] px-3 rounded border border-line bg-paper text-[17px]"
                  >
                    {rooms.map((r) => (
                      <option key={r.id} value={r.id}>{r.name}</option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="text-[13px] text-board/80">Date</span>
                  <input
                    type="date"
                    value={dateIst}
                    onChange={(e) => setDateIst(e.target.value)}
                    className="mt-1 w-full min-h-[44px] px-3 rounded border border-line bg-paper text-[17px] tabular"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-[13px] text-board/80">Start</span>
                  <input
                    type="time"
                    value={startHHMM}
                    onChange={(e) => setStartHHMM(e.target.value)}
                    className="mt-1 w-full min-h-[44px] px-3 rounded border border-line bg-paper text-[17px] tabular"
                  />
                </label>
                <label className="block">
                  <span className="text-[13px] text-board/80">End</span>
                  <input
                    type="time"
                    value={endHHMM}
                    onChange={(e) => setEndHHMM(e.target.value)}
                    className="mt-1 w-full min-h-[44px] px-3 rounded border border-line bg-paper text-[17px] tabular"
                  />
                </label>
              </div>
              <input
                type="text"
                required
                value={maintReason}
                onChange={(e) => setMaintReason(e.target.value)}
                placeholder="Reason for blocking room"
                className="w-full min-h-[44px] px-3 rounded border border-line bg-paper text-[17px]"
              />
              <label className="min-h-[44px] flex items-center gap-2 text-[15px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={displace}
                  onChange={(e) => setDisplace(e.target.checked)}
                  className="w-5 h-5 accent-board"
                />
                Displace overlapping bookings (logged as displaced)
              </label>
              {maintError && (
                <p className="border border-alert text-alert p-3 text-[15px]">{maintError}</p>
              )}
              <button
                type="submit"
                disabled={busy}
                className="min-h-[44px] px-5 rounded bg-board text-sheet text-[15px] font-semibold cursor-pointer"
              >
                Block room
              </button>
            </form>
          </section>
        </>
      )}

      {/* Audit log */}
      <section className="space-y-2">
        <h2 className="text-[22px] font-bold text-board">Audit log</h2>
        <div className="border border-line bg-sheet divide-y divide-line">
          {logs.length === 0 ? (
            <p className="p-4 text-[15px] text-board/75">No entries yet.</p>
          ) : (
            logs.map((l) => (
              <div key={l.id} className="p-3.5 text-[15px] space-y-0.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-semibold text-board">{l.action}</span>
                  <span className="text-[13px] text-board/65 tabular">
                    {formatIstDateLabel(todayIstDate(new Date(l.createdAt)))} · {l.actorName}
                  </span>
                </div>
                <p className="text-[13px] text-board/80">
                  {l.detail}
                  {l.sqlstate ? ` (SQLSTATE ${l.sqlstate})` : ""}
                </p>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
