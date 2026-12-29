"use client";

import { useCallback, useEffect, useState } from "react";
import { useSession } from "@/components/AppShell";
import { formatIstRange12, formatIstTime12 } from "@/lib/time";
import type { BookingView, RoomCondition } from "@/lib/types";

const DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "Clear", "0", "Back"] as const;

export default function SecurityDeskPage() {
  const { user, switchRole, notify, refreshKey } = useSession();
  const [bookings, setBookings] = useState<BookingView[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [returnMode, setReturnMode] = useState(false);
  const [condition, setCondition] = useState<RoomCondition>("fine");
  const [note, setNote] = useState("");
  const [errorText, setErrorText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const canOperate = user?.role === "security" || user?.role === "admin";

  const loadDesk = useCallback(async () => {
    if (!canOperate) return;
    const res = await fetch("/api/bookings?desk=true");
    if (!res.ok) return;
    const data = await res.json();
    const list: BookingView[] = data.bookings ?? [];
    setBookings(list);
    setSelectedId((curr) =>
      curr && list.some((b) => b.id === curr) ? curr : (list[0]?.id ?? null)
    );
  }, [canOperate]);

  useEffect(() => {
    void loadDesk();
  }, [loadDesk, refreshKey]);

  const selected = bookings.find((b) => b.id === selectedId) ?? null;

  function pressKey(key: string) {
    setErrorText(null);
    if (key === "Clear") {
      setCode("");
    } else if (key === "Back") {
      setCode((c) => c.slice(0, -1));
    } else if (code.length < 6) {
      setCode((c) => c + key);
    }
  }

  async function handleGiveKey() {
    if (!selected) return;
    if (code.length !== 6) {
      setErrorText("Enter the 6-digit code shown on the student pass.");
      return;
    }
    setBusy(true);
    setErrorText(null);
    try {
      const res = await fetch("/api/desk/give-key", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId: selected.id, code }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorText(data.error ?? "Could not give key.");
        setCode("");
        void loadDesk();
        return;
      }
      setCode("");
      notify("Key given");
      void loadDesk();
    } finally {
      setBusy(false);
    }
  }

  async function handleReturnKey() {
    if (!selected) return;
    setBusy(true);
    setErrorText(null);
    try {
      const res = await fetch("/api/desk/return-key", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId: selected.id, condition, note }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorText(data.error ?? "Could not record return.");
        return;
      }
      setReturnMode(false);
      setNote("");
      setCondition("fine");
      notify(data.strikeIssued ? "Key taken back — strike logged" : "Key taken back");
      void loadDesk();
    } finally {
      setBusy(false);
    }
  }

  if (!canOperate) {
    return (
      <div className="space-y-4">
        <h1 className="text-[34px] font-bold text-board">Desk</h1>
        <div className="bg-sheet border border-line p-5 space-y-3">
          <p className="text-[17px] font-semibold">Security desk login required</p>
          <p className="text-[15px] text-board/75">
            Switch to Security desk to hand over and collect classroom keys.
          </p>
          <button
            type="button"
            onClick={() => void switchRole("security")}
            className="min-h-[48px] px-5 rounded bg-board text-sheet text-[17px] font-semibold cursor-pointer"
          >
            Switch to Security desk
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[34px] font-bold leading-tight text-board">Key desk</h1>
        <p className="text-[15px] text-board/75">Check ID card, enter 6-digit code.</p>
      </div>

      {/* Handover list */}
      <div className="divide-y divide-line border border-line bg-sheet">
        {bookings.length === 0 ? (
          <p className="p-5 text-[17px] text-board/75">
            No handovers right now. Switch to Admin and reset demo data for a live one.
          </p>
        ) : (
          bookings.map((b) => {
            const active = b.id === selectedId;
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => {
                  setSelectedId(b.id);
                  setCode("");
                  setReturnMode(false);
                  setErrorText(null);
                }}
                className={`w-full min-h-[60px] px-4 py-3 text-left flex items-center justify-between gap-3 cursor-pointer ${
                  active ? "bg-paper border-l-4 border-l-board" : "hover:bg-paper/60"
                }`}
              >
                <div className="min-w-0">
                  <p className="text-[22px] font-bold text-board leading-tight">
                    {b.roomName}{" "}
                    <span className="text-[15px] font-normal text-board/75">
                      {formatIstRange12(b.startsAt, b.endsAt)}
                    </span>
                  </p>
                  <p className="text-[15px] text-board/75 truncate">
                    {b.userName} · {b.purpose}
                  </p>
                </div>
                <span
                  className={`shrink-0 px-2.5 py-1 border text-[13px] font-semibold ${
                    b.isOverdue
                      ? "border-alert text-alert"
                      : b.keyLocked
                        ? "border-alert text-alert"
                        : b.status === "key_out"
                          ? "bg-board text-sheet border-board"
                          : b.status === "returned"
                            ? "border-line text-board/60"
                            : "border-brass text-brass pattern-pending"
                  }`}
                >
                  {b.isOverdue
                    ? "Overdue"
                    : b.keyLocked
                      ? "Locked"
                      : b.status === "key_out"
                        ? "Key out"
                        : b.status === "returned"
                          ? "Returned"
                          : "Ready"}
                </span>
              </button>
            );
          })
        )}
      </div>

      {/* Active desk station */}
      {selected && (
        <section className="bg-sheet border-2 border-board p-5 space-y-5">
          <div className="space-y-1">
            <p className="text-[34px] font-bold leading-none text-board">{selected.roomName}</p>
            <p className="text-[17px] text-board/80">
              {selected.userName}
              {selected.rollNo ? ` (${selected.rollNo})` : ""}
            </p>
            {selected.keyValidFrom && selected.keyValidUntil && selected.status === "confirmed" && (
              <p className="text-[15px] text-board/75 tabular">
                Pickup window: {formatIstTime12(selected.keyValidFrom)}–
                {formatIstTime12(selected.keyValidUntil)}
              </p>
            )}
            {selected.overdueWarning && (
              <p className="text-[15px] font-semibold text-alert pt-1">
                {selected.overdueWarning}
              </p>
            )}
            {selected.keyLocked && (
              <p className="text-[15px] font-semibold text-alert pt-1">
                Code locked after 5 wrong tries. Ask Admin to reissue.
              </p>
            )}
          </div>

          {!returnMode ? (
            <>
              {/* Numeric code display */}
              <div className="border-2 border-brass bg-paper py-4 text-center">
                <p className="text-[13px] text-brass">6-digit key code</p>
                <p className="text-[34px] font-bold tracking-[0.25em] tabular text-brass min-h-[44px]">
                  {code.padEnd(6, "·")}
                </p>
                {selected.keyFailedAttempts > 0 && selected.status === "confirmed" && (
                  <p className="text-[13px] text-alert">
                    Wrong attempts: {selected.keyFailedAttempts}/5
                  </p>
                )}
              </div>

              {/* Touch numeric keypad */}
              <div className="grid grid-cols-3 gap-2">
                {DIGITS.map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => pressKey(k)}
                    className="min-h-[56px] rounded border border-line bg-paper text-[22px] font-semibold text-board tabular active:bg-line cursor-pointer"
                  >
                    {k}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div className="border border-line bg-paper p-4 space-y-3">
              <p className="text-[17px] font-bold">Room condition</p>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: "fine", label: "Fine" },
                    { id: "not_cleaned", label: "Not cleaned" },
                    { id: "damaged", label: "Damaged" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setCondition(opt.id)}
                    className={`min-h-[48px] px-2 rounded border text-[15px] font-semibold cursor-pointer ${
                      condition === opt.id
                        ? "bg-board text-sheet border-board"
                        : "bg-sheet text-board border-line"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Optional note"
                className="w-full min-h-[44px] px-3 rounded border border-line bg-sheet text-[17px]"
              />
            </div>
          )}

          {errorText && (
            <p className="border border-alert text-alert p-3 text-[15px] font-medium">
              {errorText}
            </p>
          )}

          {/* Two full-width desk actions */}
          <div className="space-y-2.5">
            {!returnMode ? (
              <>
                <button
                  type="button"
                  disabled={busy || selected.status !== "confirmed" || selected.keyLocked}
                  onClick={() => void handleGiveKey()}
                  className="w-full min-h-[56px] rounded bg-board text-sheet text-[22px] font-bold disabled:opacity-40 cursor-pointer"
                >
                  Give key
                </button>
                <button
                  type="button"
                  disabled={busy || selected.status !== "key_out"}
                  onClick={() => {
                    setReturnMode(true);
                    setErrorText(null);
                  }}
                  className="w-full min-h-[56px] rounded border-2 border-board bg-sheet text-board text-[22px] font-bold disabled:opacity-40 cursor-pointer"
                >
                  Take key back
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleReturnKey()}
                  className="w-full min-h-[56px] rounded bg-board text-sheet text-[22px] font-bold cursor-pointer"
                >
                  Take key back
                </button>
                <button
                  type="button"
                  onClick={() => setReturnMode(false)}
                  className="w-full min-h-[48px] rounded border border-line bg-sheet text-board text-[17px] cursor-pointer"
                >
                  Back to keypad
                </button>
              </>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
