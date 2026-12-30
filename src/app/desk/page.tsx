"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useSession } from "@/components/AppShell";
import { formatIstRange12, formatIstTime12 } from "@/lib/time";
import type { BookingView, RoomCondition } from "@/lib/types";

const DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "Clear", "0", "Back"] as const;

type DeskLang = "en" | "hi" | "te";

const DESK_TEXT: Record<
  DeskLang,
  {
    title: string;
    subtitle: string;
    giveKey: string;
    takeBack: string;
    codeLabel: string;
    handoverConfirm: string;
    keyGiven: string;
    keyReturned: string;
    fine: string;
    notCleaned: string;
    damaged: string;
    condition: string;
  }
> = {
  en: {
    title: "Key desk",
    subtitle: "Check ID card, verify room & student, enter 6-digit code.",
    giveKey: "Give key",
    takeBack: "Take key back",
    codeLabel: "6-digit code",
    handoverConfirm: "Hand over key to",
    keyGiven: "Key given",
    keyReturned: "Key taken back",
    fine: "Fine",
    notCleaned: "Not cleaned",
    damaged: "Damaged",
    condition: "Room condition",
  },
  hi: {
    title: "चाबी डेस्क",
    subtitle: "आईडी कार्ड देखें, कमरा और छात्र का नाम जांचें, 6-अंक का कोड डालें।",
    giveKey: "चाबी दें",
    takeBack: "चाबी वापस लें",
    codeLabel: "6-अंक का कोड",
    handoverConfirm: "चाबी किसे दें:",
    keyGiven: "चाबी दे दी गई",
    keyReturned: "चाबी वापस ली गई",
    fine: "ठीक है",
    notCleaned: "साफ़ नहीं",
    damaged: "क्षतिग्रस्त",
    condition: "कमरे की स्थिति",
  },
  te: {
    title: "తాళం డెస్క్",
    subtitle: "ఐడీ కార్డ్ చూడండి, గది మరియు విద్యార్థి పేరు తనిఖీ చేసి 6-అంకెల కోడ్ నమోదు చేయండి.",
    giveKey: "తాళం ఇవ్వండి",
    takeBack: "తాళం తిరిగి తీసుకోండి",
    codeLabel: "6-అంకెల కోడ్",
    handoverConfirm: "తాళం ఎవరికి ఇవ్వాలి:",
    keyGiven: "తాళం ఇవ్వబడింది",
    keyReturned: "తాళం తిరిగి తీసుకోబడింది",
    fine: "బాగుంది",
    notCleaned: "శుభ్రం లేదు",
    damaged: "దెబ్బతింది",
    condition: "గది పరిస్థితి",
  },
};

function SecurityDeskInner() {
  const searchParams = useSearchParams();
  const focusId = searchParams.get("focus");
  const { user, switchRole, notify, refreshKey, bumpRefresh } = useSession();

  const [bookings, setBookings] = useState<BookingView[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [returnMode, setReturnMode] = useState(false);
  const [condition, setCondition] = useState<RoomCondition>("fine");
  const [note, setNote] = useState("");
  const [errorText, setErrorText] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [lang, setLang] = useState<DeskLang>("en");
  const [flash, setFlash] = useState<{ tone: "ok" | "err"; title: string; detail?: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const t = DESK_TEXT[lang];

  const canOperate = user?.role === "security" || user?.role === "admin";

  const loadDesk = useCallback(async () => {
    if (!canOperate) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch("/api/bookings?desk=true");
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setLoadError(d.error ?? `Could not load handovers (HTTP ${res.status}).`);
        return;
      }
      const data = await res.json();
      const list: BookingView[] = Array.isArray(data.bookings) ? data.bookings : [];
      setBookings(list);
      setSelectedId((curr) => {
        if (focusId && list.some((b) => b.id === focusId)) return focusId;
        if (curr && list.some((b) => b.id === curr)) return curr;
        return list[0]?.id ?? null;
      });
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Could not load handovers.");
    } finally {
      setLoading(false);
    }
  }, [canOperate, focusId]);

  useEffect(() => {
    void loadDesk();
  }, [loadDesk, refreshKey]);

  const selected = bookings.find((b) => b.id === selectedId) ?? null;

  const pressKey = useCallback((key: string) => {
    setErrorText(null);
    if (key === "Clear") {
      setCode("");
    } else if (key === "Back") {
      setCode((c) => c.slice(0, -1));
    } else {
      setCode((c) => (c.length < 6 ? c + key : c));
    }
  }, []);

  const handleGiveKey = useCallback(async () => {
    if (!selected || busy) return;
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
        const msg = data.error ?? "Could not give key.";
        setErrorText(msg);
        setFlash({
          tone: "err",
          title:
            typeof data.remainingAttempts === "number" && data.remainingAttempts > 0
              ? `Wrong code — ${data.remainingAttempts} ${data.remainingAttempts === 1 ? "try" : "tries"} left`
              : data.code === "KEY_CODE_LOCKED"
                ? "Code locked"
                : "Could not give key",
          detail: msg,
        });
        setCode("");
        void loadDesk();
        return;
      }
      setCode("");
      setFlash({
        tone: "ok",
        title: t.keyGiven,
        detail: `${selected.roomName} · ${selected.userName}`,
      });
      notify(t.keyGiven);
      bumpRefresh();
      void loadDesk();
    } finally {
      setBusy(false);
    }
  }, [selected, busy, code, loadDesk, notify, bumpRefresh]);

  const handleReturnKey = useCallback(async () => {
    if (!selected || busy) return;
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
      setFlash({
        tone: "ok",
        title: t.keyReturned,
        detail: `${selected.roomName} · ${selected.userName}${data.strikeIssued ? " (strike logged)" : ""}`,
      });
      notify(data.strikeIssued ? "Key taken back — strike logged" : t.keyReturned);
      bumpRefresh();
      void loadDesk();
    } finally {
      setBusy(false);
    }
  }, [selected, busy, condition, note, loadDesk, notify, bumpRefresh]);

  // Physical keyboard support: 0-9, Backspace, Enter
  useEffect(() => {
    if (!canOperate || !selected) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (returnMode) {
        if (e.key === "Enter") {
          e.preventDefault();
          void handleReturnKey();
        } else if (e.key === "Escape") {
          setReturnMode(false);
        }
        return;
      }
      if (/^[0-9]$/.test(e.key)) {
        pressKey(e.key);
      } else if (e.key === "Backspace") {
        e.preventDefault();
        pressKey("Back");
      } else if (e.key === "Enter" && selected.status === "confirmed" && !selected.keyLocked && code.length === 6) {
        e.preventDefault();
        void handleGiveKey();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [canOperate, selected, returnMode, pressKey, handleGiveKey, handleReturnKey, code.length]);

  if (!canOperate) {
    return (
      <div className="space-y-4 max-w-[70ch]">
        <h1 className="text-[34px] font-bold text-board">Key desk</h1>
        <div className="bg-sheet border border-line p-6 space-y-3">
          <p className="text-[17px] font-semibold">Security desk login required</p>
          <p className="text-[15px] text-board/75">
            Switch to Security desk to hand over and collect classroom keys.
          </p>
          <button
            type="button"
            onClick={() => void switchRole("security")}
            className="min-h-[48px] px-6 radius bg-board text-sheet text-[17px] font-semibold cursor-pointer active:opacity-80"
          >
            Switch to Security desk
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[34px] font-bold leading-tight text-board">{t.title}</h1>
          <p className="text-[15px] text-board/75">{t.subtitle}</p>
        </div>
        <div className="flex gap-1" role="group" aria-label="Desk language">
          {([
            { id: "en", label: "English" },
            { id: "hi", label: "हिन्दी" },
            { id: "te", label: "తెలుగు" },
          ] as const).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setLang(opt.id)}
              className={`min-h-[36px] px-3 radius border text-[13px] cursor-pointer ${
                lang === opt.id
                  ? "bg-board text-sheet border-board font-semibold"
                  : "bg-sheet text-board border-line"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {flash && (
        <div
          role="status"
          aria-live="assertive"
          className={`p-5 radius border-2 flex items-center justify-between gap-4 ${
            flash.tone === "ok"
              ? "bg-board text-sheet border-board"
              : "bg-alert text-sheet border-alert"
          }`}
        >
          <div>
            <p className="text-[22px] font-bold leading-tight">{flash.title}</p>
            {flash.detail && <p className="text-[15px] text-sheet/90 mt-0.5">{flash.detail}</p>}
          </div>
          <button
            type="button"
            onClick={() => setFlash(null)}
            className="min-h-[44px] px-3 radius border border-sheet/60 text-sheet text-[13px] font-semibold cursor-pointer shrink-0"
          >
            OK
          </button>
        </div>
      )}

      {loadError && (
        <div className="border border-alert text-alert bg-sheet radius p-4 text-[15px] flex flex-wrap items-center justify-between gap-3">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => void loadDesk()}
            className="min-h-[44px] px-4 radius border border-alert bg-sheet text-alert font-semibold cursor-pointer"
          >
            Try again
          </button>
        </div>
      )}

      {/* Laptop split: handovers left, keypad right */}
      <div className="grid grid-cols-1 md:grid-cols-[1fr_400px] gap-6 items-start">
        <div className="divide-y divide-line border-t border-b border-line bg-sheet">
          {loading ? (
            <div className="p-4 space-y-3" aria-hidden="true">
              {[0, 1, 2].map((i) => (
                <div key={i} className="space-y-2 py-2">
                  <div className="skeleton h-6 w-48" />
                  <div className="skeleton h-4 w-64" />
                </div>
              ))}
            </div>
          ) : bookings.length === 0 ? (
            <p className="p-6 text-[17px] text-board/75">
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
                  className={`w-full min-h-[60px] px-4 py-3 text-left flex items-center justify-between gap-3 cursor-pointer active:bg-line/40 ${
                    active ? "bg-paper border-l-4 border-l-board" : "hover:bg-paper/60"
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-[22px] font-bold text-board leading-tight">
                      {b.roomName}{" "}
                      <span className="text-[15px] font-normal text-board/75 tabular">
                        {formatIstRange12(b.startsAt, b.endsAt)}
                      </span>
                    </p>
                    <p className="text-[15px] text-board/75 truncate">
                      {b.userName} · {b.purpose}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 px-2 py-1 border text-[13px] font-semibold ${
                      b.isOverdue || b.keyLocked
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

        {/* Right station */}
        {selected && (
          <section className="bg-sheet border-2 border-board p-6 space-y-4">
            <div className="space-y-1">
              <p className="text-[13px] text-brass font-medium">{t.handoverConfirm}</p>
              <p className="text-[34px] font-bold leading-none text-board">{selected.roomName}</p>
              <p className="text-[17px] font-semibold text-board">
                {selected.userName}
                {selected.rollNo ? ` (${selected.rollNo})` : ""}
              </p>
              {selected.keyValidFrom && selected.keyValidUntil && selected.status === "confirmed" && (
                <p className="text-[15px] text-board/75 tabular">
                  Pickup: {formatIstTime12(selected.keyValidFrom)}–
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
                <div className="border-2 border-brass bg-paper py-4 text-center">
                  <p className="text-[13px] text-brass">{t.codeLabel}</p>
                  <p className="text-[34px] font-bold tracking-[0.25em] tabular text-brass min-h-[44px]">
                    {code.padEnd(6, "·")}
                  </p>
                  {selected.keyFailedAttempts > 0 && selected.status === "confirmed" && !selected.keyLocked && (
                    <p className="text-[13px] font-semibold text-alert">
                      {Math.max(0, 5 - selected.keyFailedAttempts)}{" "}
                      {5 - selected.keyFailedAttempts === 1 ? "try" : "tries"} left ({selected.keyFailedAttempts}/5 used)
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {DIGITS.map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => pressKey(k)}
                      className="min-h-[56px] radius border border-line bg-paper text-[22px] font-semibold text-board tabular active:bg-line cursor-pointer"
                    >
                      {k}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <div className="border border-line bg-paper p-4 space-y-3">
                <p className="text-[17px] font-bold">{t.condition}</p>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: "fine", label: t.fine },
                      { id: "not_cleaned", label: t.notCleaned },
                      { id: "damaged", label: t.damaged },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setCondition(opt.id)}
                      className={`min-h-[48px] px-2 radius border text-[15px] font-semibold cursor-pointer active:opacity-80 ${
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
                  className="w-full min-h-[44px] px-3 radius border border-line bg-sheet text-[17px]"
                />
              </div>
            )}

            {errorText && (
              <p className="border border-alert text-alert p-3 radius text-[15px] font-medium">
                {errorText}
              </p>
            )}

            <div className="space-y-2">
              {!returnMode ? (
                <>
                  <button
                    type="button"
                    disabled={busy || selected.status !== "confirmed" || selected.keyLocked}
                    onClick={() => void handleGiveKey()}
                    className="w-full min-h-[56px] radius bg-board text-sheet text-[22px] font-bold disabled:opacity-40 cursor-pointer active:opacity-80"
                  >
                    {busy ? "Checking..." : t.giveKey}
                  </button>
                  <button
                    type="button"
                    disabled={busy || selected.status !== "key_out"}
                    onClick={() => {
                      setReturnMode(true);
                      setErrorText(null);
                    }}
                    className="w-full min-h-[56px] radius border-2 border-board bg-sheet text-board text-[22px] font-bold disabled:opacity-40 cursor-pointer active:bg-paper"
                  >
                    {t.takeBack}
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleReturnKey()}
                    className="w-full min-h-[56px] radius bg-board text-sheet text-[22px] font-bold cursor-pointer active:opacity-80"
                  >
                    {busy ? "Saving..." : "Take key back"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setReturnMode(false)}
                    className="w-full min-h-[48px] radius border border-line bg-sheet text-board text-[17px] cursor-pointer active:bg-paper"
                  >
                    Back to keypad
                  </button>
                </>
              )}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

export default function SecurityDeskPage() {
  return (
    <Suspense fallback={<div className="skeleton h-64 w-full" />}>
      <SecurityDeskInner />
    </Suspense>
  );
}
