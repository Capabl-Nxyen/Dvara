"use client";

import { useCallback, useEffect, useState } from "react";
import { useSession } from "@/components/AppShell";
import { formatIstDateLabel, formatIstRange12, istToIso, todayIstDate } from "@/lib/time";
import type {
  AuditLogEntry,
  BookingStatus,
  BookingView,
  ConflictAlternative,
  Room,
  StrikeRecord,
} from "@/lib/types";

interface MaintenanceConflictItem {
  id: string;
  purpose: string;
  userName: string;
  roomId?: string;
  roomName?: string;
  status?: BookingStatus;
  avNeeded?: boolean;
  startsAt: string;
  endsAt: string;
}

function OverrideControls({
  bookingId,
  currentRoomId,
  avNeeded,
  status,
  rooms,
  disabled,
  onResolved,
}: {
  bookingId: string;
  currentRoomId?: string;
  avNeeded?: boolean;
  status?: BookingStatus;
  rooms: Room[];
  disabled: boolean;
  onResolved: (action: "released" | "moved", updated?: BookingView) => void;
}) {
  const { notify } = useSession();
  const [reason, setReason] = useState("");
  const [targetRoomId, setTargetRoomId] = useState(
    () => rooms.find((r) => r.id !== currentRoomId && r.isOperational && (!avNeeded || r.hasProjector))?.id ??
      rooms.find((r) => r.id !== currentRoomId)?.id ??
      ""
  );
  const [error, setError] = useState<string | null>(null);
  const [alternatives, setAlternatives] = useState<ConflictAlternative[]>([]);
  const [localBusy, setLocalBusy] = useState(false);

  const canOverride = !status || status === "held" || status === "confirmed";
  if (!canOverride) {
    return (
      <p className="text-[13px] text-board/70">
        Cannot release or move while status is {status.replace("_", " ")}.
      </p>
    );
  }

  async function doRelease() {
    if (reason.trim().length < 3) {
      setError("Enter a reason (at least 3 characters) before releasing.");
      return;
    }
    setLocalBusy(true);
    setError(null);
    setAlternatives([]);
    try {
      const res = await fetch(`/api/admin/bookings/${bookingId}/release`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: reason.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not release booking.");
        return;
      }
      notify("Booking released");
      setReason("");
      onResolved("released", data.booking);
    } finally {
      setLocalBusy(false);
    }
  }

  async function doMove(overrideRoomId?: string) {
    const dest = overrideRoomId ?? targetRoomId;
    if (!dest) {
      setError("Choose a destination room.");
      return;
    }
    if (reason.trim().length < 3) {
      setError("Enter a reason (at least 3 characters) before moving.");
      return;
    }
    setLocalBusy(true);
    setError(null);
    setAlternatives([]);
    try {
      const res = await fetch(`/api/admin/bookings/${bookingId}/move`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetRoomId: dest, reason: reason.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not move booking.");
        setAlternatives(data.alternatives ?? []);
        return;
      }
      notify(`Moved to ${data.booking?.roomName ?? "new room"}`);
      setReason("");
      onResolved("moved", data.booking);
    } finally {
      setLocalBusy(false);
    }
  }

  const candidateRooms = rooms.filter((r) => r.id !== currentRoomId && r.isOperational);

  return (
    <div className="space-y-2 pt-2">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <input
          type="text"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Mandatory reason for override"
          className="min-h-[44px] px-3 radius border border-line bg-paper text-[15px]"
        />
        <select
          value={targetRoomId}
          onChange={(e) => setTargetRoomId(e.target.value)}
          aria-label="Destination room"
          className="min-h-[44px] px-3 radius border border-line bg-paper text-[15px]"
        >
          {candidateRooms.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name} ({r.capacity} seats{r.hasProjector ? ", projector" : ", no projector"})
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={disabled || localBusy}
          onClick={() => void doMove()}
          className="min-h-[44px] px-4 radius bg-board text-sheet text-[15px] font-semibold cursor-pointer active:opacity-80 disabled:opacity-50"
        >
          Move to another room
        </button>
        <button
          type="button"
          disabled={disabled || localBusy}
          onClick={() => void doRelease()}
          className="min-h-[44px] px-4 radius border border-alert bg-sheet text-alert text-[15px] font-semibold cursor-pointer active:bg-paper disabled:opacity-50"
        >
          Release booking
        </button>
      </div>

      {error && (
        <div className="border border-alert text-alert p-2.5 text-[14px] space-y-2">
          <p>{error}</p>
          {alternatives.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {alternatives.map((a) => (
                <button
                  key={a.roomId}
                  type="button"
                  onClick={() => {
                    setTargetRoomId(a.roomId);
                    void doMove(a.roomId);
                  }}
                  className="min-h-[36px] px-3 radius border border-board bg-paper text-board text-[13px] font-semibold cursor-pointer"
                >
                  Move to {a.roomName}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function AdminPage() {
  const { user, switchRole, notify, refreshKey, bumpRefresh } = useSession();
  const [rooms, setRooms] = useState<Room[]>([]);
  const [strikes, setStrikes] = useState<StrikeRecord[]>([]);
  const [lockedBookings, setLockedBookings] = useState<BookingView[]>([]);
  const [activeBookings, setActiveBookings] = useState<BookingView[]>([]);
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);

  const [clearReasons, setClearReasons] = useState<Record<string, string>>({});
  const [roomId, setRoomId] = useState("");
  const [dateIst, setDateIst] = useState(todayIstDate());
  const [startHHMM, setStartHHMM] = useState("18:00");
  const [endHHMM, setEndHHMM] = useState("20:00");
  const [maintReason, setMaintReason] = useState("Projector servicing");
  const [displace, setDisplace] = useState(false);
  const [maintError, setMaintError] = useState<string | null>(null);
  const [maintConflicts, setMaintConflicts] = useState<MaintenanceConflictItem[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const isAdmin = user?.role === "admin";

  const loadAll = useCallback(async () => {
    setLoadError(null);
    try {
      const [rRes, aRes] = await Promise.all([
        fetch(`/api/rooms?date=${todayIstDate()}`),
        fetch("/api/admin/audit-logs?limit=30"),
      ]);
      if (!rRes.ok) {
        const d = await rRes.json().catch(() => ({}));
        setLoadError(d.error ?? `Could not load rooms (HTTP ${rRes.status}).`);
      } else {
        const r = await rRes.json();
        const list: Room[] = Array.isArray(r.rooms) ? r.rooms.map((x: { room: Room }) => x.room) : [];
        setRooms(list);
        setRoomId((prev) => prev || list[0]?.id || "");
      }
      if (aRes.ok) {
        const a = await aRes.json();
        setLogs(Array.isArray(a.logs) ? a.logs : []);
      }
      if (isAdmin) {
        const [sRes, bRes] = await Promise.all([
          fetch("/api/strikes"),
          fetch("/api/bookings"),
        ]);
        if (sRes.ok) {
          const s = await sRes.json();
          setStrikes(Array.isArray(s.strikes) ? s.strikes : []);
        }
        if (bRes.ok) {
          const b = await bRes.json();
          const all: BookingView[] = Array.isArray(b.bookings) ? b.bookings : [];
          setLockedBookings(all.filter((x) => x.status === "confirmed" && x.keyLocked));
          setActiveBookings(all.filter((x) => x.status === "held" || x.status === "confirmed"));
        } else {
          const d = await bRes.json().catch(() => ({}));
          setLoadError(d.error ?? `Could not load bookings (HTTP ${bRes.status}).`);
        }
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Could not load admin register.");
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
    setMaintConflicts([]);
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
        setMaintConflicts(data.displacedBookings ?? []);
        return;
      }
      notify(`Room blocked (${data.displacedBookings?.length ?? 0} displaced)`);
      setMaintConflicts([]);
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
      setMaintConflicts([]);
      setMaintError(null);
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
          <p className="text-[15px] text-board/75">Overrides, strikes, locked keys, room blocks, and log.</p>
        </div>
        {isAdmin && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleResetDemo()}
            className="min-h-[44px] px-4 radius border border-board bg-sheet text-board text-[15px] font-semibold cursor-pointer"
          >
            Reset demo data
          </button>
        )}
      </div>

      {loadError && (
        <div className="border border-alert text-alert bg-sheet radius p-4 text-[15px] flex flex-wrap items-center justify-between gap-3">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="min-h-[44px] px-4 radius border border-alert bg-sheet text-alert font-semibold cursor-pointer"
          >
            Try again
          </button>
        </div>
      )}

      {!isAdmin && (
        <div className="bg-sheet border border-line p-5 space-y-3">
          <p className="text-[17px] font-semibold">Admin login required</p>
          <p className="text-[15px] text-board/75">
            Switch to Admin to move or release bookings, clear strikes, reissue key codes, block rooms, or reset demo data.
          </p>
          <button
            type="button"
            onClick={() => void switchRole("admin")}
            className="min-h-[44px] px-4 radius bg-board text-sheet text-[15px] font-semibold cursor-pointer"
          >
            Switch to Admin
          </button>
        </div>
      )}

      {isAdmin && (
        <>
          {/* Active bookings — Release or Move */}
          <section className="space-y-2">
            <h2 className="text-[22px] font-bold text-board">Active bookings</h2>
            <p className="text-[15px] text-board/75 max-w-[70ch]">
              Release a pending or approved booking, or move it to another free room (same date and time, key code stays unchanged).
            </p>
            <div className="border border-line bg-sheet divide-y divide-line">
              {activeBookings.length === 0 ? (
                <p className="p-4 text-[15px] text-board/75">No pending or approved bookings right now.</p>
              ) : (
                activeBookings.map((b) => (
                  <div key={b.id} className="p-4 space-y-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-[17px] font-semibold">
                        {b.roomName} · {b.purpose}
                      </p>
                      <span className="text-[13px] font-semibold text-brass">
                        {b.status === "held" ? "Pending" : "Approved"}
                        {b.avNeeded ? " · AV" : ""}
                      </span>
                    </div>
                    <p className="text-[15px] text-board/75 tabular">
                      {formatIstDateLabel(todayIstDate(new Date(b.startsAt)))} · {formatIstRange12(b.startsAt, b.endsAt)} · {b.userName}
                    </p>
                    <OverrideControls
                      bookingId={b.id}
                      currentRoomId={b.roomId}
                      avNeeded={b.avNeeded}
                      status={b.status}
                      rooms={rooms}
                      disabled={busy}
                      onResolved={() => {
                        bumpRefresh();
                        void loadAll();
                      }}
                    />
                  </div>
                ))
              )}
            </div>
          </section>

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
                      className="min-h-[44px] px-4 radius bg-board text-sheet text-[15px] font-semibold cursor-pointer"
                    >
                      Reissue code
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Strikes */}
          <section id="strikes" className="space-y-2">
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
                      <p className="text-[13px] text-board/75">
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
                          className="flex-1 min-h-[44px] px-3 radius border border-line bg-paper text-[15px]"
                        />
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleClearStrike(s.id)}
                          className="min-h-[44px] px-4 radius border border-board bg-sheet text-board text-[15px] font-semibold cursor-pointer shrink-0"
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
                    className="mt-1 w-full min-h-[44px] px-3 radius border border-line bg-paper text-[17px]"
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
                    className="mt-1 w-full min-h-[44px] px-3 radius border border-line bg-paper text-[17px] tabular"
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
                    className="mt-1 w-full min-h-[44px] px-3 radius border border-line bg-paper text-[17px] tabular"
                  />
                </label>
                <label className="block">
                  <span className="text-[13px] text-board/80">End</span>
                  <input
                    type="time"
                    value={endHHMM}
                    onChange={(e) => setEndHHMM(e.target.value)}
                    className="mt-1 w-full min-h-[44px] px-3 radius border border-line bg-paper text-[17px] tabular"
                  />
                </label>
              </div>
              <input
                type="text"
                required
                value={maintReason}
                onChange={(e) => setMaintReason(e.target.value)}
                placeholder="Reason for blocking room"
                className="w-full min-h-[44px] px-3 radius border border-line bg-paper text-[17px]"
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
                <div className="border border-alert text-alert p-3 text-[15px] space-y-3">
                  <p>{maintError}</p>
                  {maintConflicts.length > 0 && (
                    <div className="divide-y divide-line border-t border-line pt-2 space-y-3">
                      {maintConflicts.map((c) => (
                        <div key={c.id} className="pt-2 text-board">
                          <p className="text-[15px] font-semibold">
                            {c.roomName ? `${c.roomName} · ` : ""}{c.purpose} ({c.userName})
                          </p>
                          <p className="text-[13px] text-board/75 tabular">
                            {formatIstRange12(c.startsAt, c.endsAt)}
                            {c.status ? ` · ${c.status}` : ""}
                            {c.avNeeded ? " · AV" : ""}
                          </p>
                          <OverrideControls
                            bookingId={c.id}
                            currentRoomId={c.roomId ?? roomId}
                            avNeeded={c.avNeeded}
                            status={c.status}
                            rooms={rooms}
                            disabled={busy}
                            onResolved={() => {
                              setMaintConflicts((prev) => prev.filter((item) => item.id !== c.id));
                              bumpRefresh();
                              void loadAll();
                            }}
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
              <button
                type="submit"
                disabled={busy}
                className="min-h-[44px] px-5 radius bg-board text-sheet text-[15px] font-semibold cursor-pointer"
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
                  <span className="text-[13px] text-board/75 tabular">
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
