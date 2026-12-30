"use client";

import { useCallback, useEffect, useState } from "react";
import { useSession } from "@/components/AppShell";
import { formatIstDateLabel, formatIstRange12, todayIstDate } from "@/lib/time";
import type { BookingView } from "@/lib/types";

type DeskLang = "en" | "hi" | "te";
type ReturnConditionChoice = "clean" | "messy";

interface ReadyHandover {
  id: string;
  code: string;
  studentName: string;
  rollNo: string;
  roomName: string;
  building: string;
  timeSlot: string;
}

interface ActiveKeyOut {
  id: string;
  roomLabel: string;
  holderName: string;
  statusText: string;
  isOverdue: boolean;
}

interface ReturnedLog {
  id: string;
  roomLabel: string;
  condition: ReturnConditionChoice;
  returnedAt: string;
}

const TRANSLATIONS: Record<
  DeskLang,
  {
    kicker: string;
    title: string;
    subtitle: string;
    leftTitle: string;
    rightTitle: string;
    clear: string;
    back: string;
    checkId: string;
    handOverBtn: string;
    invalidCode: string;
    returnKey: string;
    roomClean: string;
    leftMessy: string;
    confirmReturn: string;
    cancel: string;
    dueIn18: string;
    overdue4: string;
    justNow: string;
    returnedTitle: string;
  }
> = {
  en: {
    kicker: "Security Desk Terminal",
    title: "Key Handover & Return",
    subtitle: "Enter the student's 6-digit code to verify and hand over the physical key.",
    leftTitle: "6-Digit Code Handover",
    rightTitle: "Active Keys Out",
    clear: "Clear",
    back: "Back",
    checkId: "Check IITH ID Card before handover",
    handOverBtn: "Hand Over Physical Key",
    invalidCode: "No matching approved booking for this 6-digit code.",
    returnKey: "Return Key",
    roomClean: "Room Left Clean",
    leftMessy: "Left Messy / Damaged",
    confirmReturn: "Confirm Return",
    cancel: "Cancel",
    dueIn18: "Due in 18m",
    overdue4: "Overdue by 4m",
    justNow: "Due in 2h",
    returnedTitle: "Recently Returned",
  },
  hi: {
    kicker: "सुरक्षा डेस्क टर्मिनल",
    title: "चाबी हैंडओवर और वापसी",
    subtitle: "सत्यापित करने और चाबी देने के लिए छात्र का 6-अंकीय कोड दर्ज करें।",
    leftTitle: "6-अंकीय कोड हैंडओवर",
    rightTitle: "वर्तमान में बाहर चाबियाँ",
    clear: "साफ़ करें",
    back: "हटाएँ",
    checkId: "चाबी देने से पहले IITH आईडी कार्ड जांचें",
    handOverBtn: "चाबी सौंपें",
    invalidCode: "इस 6-अंकीय कोड के लिए कोई स्वीकृत बुकिंग नहीं मिली।",
    returnKey: "चाबी वापस लें",
    roomClean: "कमरा साफ़ है",
    leftMessy: "गंदा / क्षतिग्रस्त",
    confirmReturn: "वापसी की पुष्टि करें",
    cancel: "रद्द करें",
    dueIn18: "18 मिनट शेष",
    overdue4: "4 मिनट देरी से",
    justNow: "2 घंटे शेष",
    returnedTitle: "हाल ही में वापस की गई",
  },
  te: {
    kicker: "సెక్యూరిటీ డెస్క్ టెర్మినల్",
    title: "తాళం హ్యాండోవర్ & రిటర్న్",
    subtitle: "ధృవీకరించి తాళం ఇవ్వడానికి విద్యార్థి 6-అంకెల కోడ్ నమోదు చేయండి.",
    leftTitle: "6-అంకెల కోడ్ హ్యాండోవర్",
    rightTitle: "బయట ఉన్న తాళాలు",
    clear: "క్లియర్",
    back: "బ్యాక్",
    checkId: "తాళం ఇచ్చే ముందు IITH ఐడీ కార్డ్ తనిఖీ చేయండి",
    handOverBtn: "తాళం ఇవ్వండి",
    invalidCode: "ఈ 6-అంకెల కోడ్‌కు ఆమోదించిన బుకింగ్ లేదు.",
    returnKey: "తాళం తిరిగి తీసుకోండి",
    roomClean: "గది శుభ్రంగా ఉంది",
    leftMessy: "అపరిశుభ్రం / దెబ్బతింది",
    confirmReturn: "రిటర్న్ నిర్ధారించండి",
    cancel: "రద్దు చేయండి",
    dueIn18: "18 నిమిషాల్లో గడువు",
    overdue4: "4 నిమిషాలు ఆలస్యం",
    justNow: "2 గంటల గడువు",
    returnedTitle: "ఇటీవల తిరిగి ఇచ్చినవి",
  },
};

const KEYPAD_KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "Clear", "0", "Back"] as const;

export default function SecurityDeskPage() {
  const { notify, bumpRefresh, refreshKey } = useSession();
  const [lang, setLang] = useState<DeskLang>("en");
  const [code, setCode] = useState("");
  const [readyHandovers, setReadyHandovers] = useState<ReadyHandover[]>([]);
  const [handedIds, setHandedIds] = useState<string[]>([]);
  const [activeKeysOut, setActiveKeysOut] = useState<ActiveKeyOut[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadingDesk, setLoadingDesk] = useState(true);
  const [actionError, setActionError] = useState<string | null>(null);
  const [returningId, setReturningId] = useState<string | null>(null);
  const [returnChoice, setReturnChoice] = useState<ReturnConditionChoice>("clean");
  const [returnedLogs, setReturnedLogs] = useState<ReturnedLog[]>([]);

  const loadLiveDesk = useCallback(async (isPoll = false) => {
    if (!isPoll) {
      setLoadingDesk(true);
      setLoadError(null);
    }
    let timeout: number | undefined;
    try {
      const controller = new AbortController();
      timeout = window.setTimeout(() => controller.abort(), 6000);
      const res = await fetch("/api/bookings?desk=true", {
        cache: "no-store",
        signal: controller.signal,
      });
      window.clearTimeout(timeout);
      timeout = undefined;
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (!isPoll) {
          setReadyHandovers([]);
          setActiveKeysOut([]);
          setLoadError(data?.error ?? `Could not load desk queue (HTTP ${res.status}).`);
        }
        return;
      }
      const list: BookingView[] = Array.isArray(data.bookings) ? data.bookings : [];

      const confirmed = list
        .filter((b) => b.status === "confirmed" && b.keyCode)
        .map((b) => ({
          id: b.id,
          code: b.keyCode as string,
          studentName: b.userName,
          rollNo: b.rollNo ?? "—",
          roomName: b.roomName,
          building: b.roomLocation,
          timeSlot: `${formatIstDateLabel(todayIstDate(new Date(b.startsAt)))} · ${formatIstRange12(b.startsAt, b.endsAt)}`,
        }));
      const out = list
        .filter((b) => b.status === "key_out")
        .map((b) => ({
          id: b.id,
          roomLabel: `${b.roomLocation} · ${b.roomName}`,
          holderName: b.userName,
          statusText: b.isOverdue ? "overdue4" : "due18",
          isOverdue: b.isOverdue,
        }));
      setLoadError(null);
      setReadyHandovers(confirmed);
      setActiveKeysOut(out);
    } catch (err) {
      if (timeout !== undefined) window.clearTimeout(timeout);
      if (!isPoll) {
        const isAbort = err instanceof DOMException && err.name === "AbortError";
        setReadyHandovers([]);
        setActiveKeysOut([]);
        setLoadError(
          isAbort
            ? "Security Desk request timed out. Please try again."
            : "Could not reach the server to load key handovers."
        );
      }
    } finally {
      if (!isPoll) setLoadingDesk(false);
    }
  }, []);

  useEffect(() => {
    void loadLiveDesk(false);
  }, [loadLiveDesk, refreshKey]);

  // Live sync: poll every 4s while tab is visible so newly approved bookings appear right away
  useEffect(() => {
    const id = window.setInterval(() => {
      if (!document.hidden) void loadLiveDesk(true);
    }, 4_000);
    return () => window.clearInterval(id);
  }, [loadLiveDesk]);

  const t = TRANSLATIONS[lang];

  const matchedHandover =
    code.length === 6
      ? readyHandovers.find((h) => h.code === code && !handedIds.includes(h.id)) ?? null
      : null;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key >= "0" && e.key <= "9") {
        setCode((c) => (c.length < 6 ? c + e.key : c));
      } else if (e.key === "Backspace") {
        setCode((c) => c.slice(0, -1));
      } else if (e.key === "Escape") {
        setCode("");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handlePadPress = (k: (typeof KEYPAD_KEYS)[number]) => {
    if (k === "Clear") {
      setCode("");
    } else if (k === "Back") {
      setCode((c) => c.slice(0, -1));
    } else {
      setCode((c) => (c.length < 6 ? c + k : c));
    }
  };

  const handleHandOver = async () => {
    if (!matchedHandover) return;
    setActionError(null);
    try {
      const res = await fetch("/api/desk/give-key", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId: matchedHandover.id, code }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const message = data?.error ?? `Could not hand over key (HTTP ${res.status}).`;
        setActionError(message);
        notify(message, "alert");
        return;
      }
      setHandedIds((prev) => [...prev, matchedHandover.id]);
      setActiveKeysOut((prev) => [
        {
          id: matchedHandover.id,
          roomLabel: `${matchedHandover.building} · ${matchedHandover.roomName}`,
          holderName: matchedHandover.studentName,
          statusText: "justNow",
          isOverdue: false,
        },
        ...prev,
      ]);
      setCode("");
      bumpRefresh();
      notify(`Handed over key for ${matchedHandover.roomName} to ${matchedHandover.studentName}`);
    } catch {
      const message = "Could not reach the server to confirm key handover. Please try again.";
      setActionError(message);
      notify(message, "alert");
    }
  };

  const handleConfirmReturn = async (item: ActiveKeyOut) => {
    setActionError(null);
    try {
      const res = await fetch("/api/desk/return-key", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookingId: item.id,
          condition: returnChoice === "clean" ? "fine" : "not_cleaned",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const message = data?.error ?? `Could not record key return (HTTP ${res.status}).`;
        setActionError(message);
        notify(message, "alert");
        return;
      }
      setActiveKeysOut((prev) => prev.filter((k) => k.id !== item.id));
      setReturnedLogs((prev) => [
        {
          id: item.id,
          roomLabel: item.roomLabel,
          condition: returnChoice,
          returnedAt: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        },
        ...prev,
      ]);
      setReturningId(null);
      setReturnChoice("clean");
      bumpRefresh();
      notify(`Returned ${item.roomLabel} (${returnChoice === "clean" ? "Clean" : "Left Messy"})`);
    } catch {
      const message = "Could not reach the server to record key return. Please try again.";
      setActionError(message);
      notify(message, "alert");
    }
  };

  const renderStatusLabel = (statusText: string) => {
    if (statusText === "due18") return t.dueIn18;
    if (statusText === "overdue4") return t.overdue4;
    return t.justNow;
  };

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Header + Language Toggle */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#E84A27]">
            {t.kicker}
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0B132B] mt-0.5">
            {t.title}
          </h1>
          <p className="text-[14px] text-[#475569] mt-0.5">{t.subtitle}</p>
        </div>

        <div className="inline-flex rounded-lg border border-[#E2E8F0] bg-white p-1 gap-1">
          {(
            [
              { key: "en", label: "English" },
              { key: "hi", label: "हिन्दी" },
              { key: "te", label: "తెలుగు" },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setLang(item.key)}
              className={`px-3 py-1.5 rounded-md text-[12px] font-bold cursor-pointer transition-colors ${
                lang === item.key
                  ? "bg-[#0B132B] text-white"
                  : "text-[#475569] hover:text-[#0B132B]"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {(loadError || actionError) && (
        <div
          role="alert"
          className="p-4 rounded-xl border border-[#B42318]/40 bg-[#FEF3F2] flex flex-wrap items-center justify-between gap-3"
        >
          <p className="text-[13.5px] font-medium text-[#B42318]">{actionError ?? loadError}</p>
          <button
            type="button"
            onClick={() => {
              setActionError(null);
              void loadLiveDesk();
            }}
            className="px-3 py-1.5 rounded-md border border-[#B42318] bg-white hover:bg-[#FEE4E2] text-[12.5px] font-bold text-[#B42318] cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {loadingDesk && !loadError && (
        <p className="text-[13.5px] text-[#475569]">Loading live key desk queue…</p>
      )}

      {/* 2-Column Kiosk Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column — 6-Digit Code Handover Terminal */}
        <section className="lg:col-span-6 bg-white border border-[#E2E8F0] rounded-xl p-5 sm:p-6 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-[16px] font-bold text-[#0B132B]">{t.leftTitle}</h2>
            <span className="font-mono text-[11px] text-[#475569]">0–9 KEYPAD</span>
          </div>

          {/* 6-Digit PIN Boxes (_ _ _ · _ _ _) */}
          <div className="flex items-center justify-center gap-2 sm:gap-3 py-2">
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className={`w-11 h-14 sm:w-12 sm:h-16 rounded-lg border-2 flex items-center justify-center font-mono text-2xl font-black ${
                  code[idx]
                    ? "border-[#0B132B] bg-[#FAFAFA] text-[#0B132B]"
                    : "border-[#CBD5E1] bg-white text-[#94A3B8]"
                }`}
              >
                {code[idx] ?? "_"}
              </div>
            ))}
            <span className="text-2xl font-black text-[#475569] px-0.5">&middot;</span>
            {[3, 4, 5].map((idx) => (
              <div
                key={idx}
                className={`w-11 h-14 sm:w-12 sm:h-16 rounded-lg border-2 flex items-center justify-center font-mono text-2xl font-black ${
                  code[idx]
                    ? "border-[#0B132B] bg-[#FAFAFA] text-[#0B132B]"
                    : "border-[#CBD5E1] bg-white text-[#94A3B8]"
                }`}
              >
                {code[idx] ?? "_"}
              </div>
            ))}
          </div>

          {/* Tactile 0-9 Numeric Keypad */}
          <div className="grid grid-cols-3 gap-2.5">
            {KEYPAD_KEYS.map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => handlePadPress(k)}
                className={`min-h-[52px] rounded-lg border text-[17px] font-bold cursor-pointer transition-colors ${
                  k === "Clear" || k === "Back"
                    ? "border-[#E2E8F0] bg-[#FAFAFA] hover:bg-[#F1F5F9] text-[#475569] text-[13px]"
                    : "border-[#CBD5E1] bg-white hover:border-[#0B132B] hover:bg-[#FAFAFA] text-[#0B132B] font-mono"
                }`}
              >
                {k === "Clear" ? t.clear : k === "Back" ? t.back : k}
              </button>
            ))}
          </div>

          {/* Subtle Demo Codes */}
          <div className="pt-2 border-t border-[#E2E8F0] flex flex-wrap items-center gap-2 text-[11.5px] text-[#475569]">
            <span className="font-semibold">Demo Codes:</span>
            {readyHandovers.filter((h) => !handedIds.includes(h.id)).map((h) => (
              <button
                key={h.id}
                type="button"
                onClick={() => setCode(h.code)}
                className="px-2 py-1 rounded bg-[#FAFAFA] border border-[#E2E8F0] hover:border-[#0B132B] font-mono text-[11px] text-[#0B132B] cursor-pointer"
              >
                {h.code} — {h.roomName}
              </button>
            ))}
          </div>

          {/* Verification Card */}
          {code.length === 6 && !matchedHandover && (
            <div className="p-4 rounded-lg border border-[#E84A27]/30 bg-[#FFF1EE] text-[#E84A27] text-[13px] font-bold">
              {t.invalidCode}
            </div>
          )}

          {matchedHandover && (
            <div className="rounded-xl border-2 border-[#059669] bg-[#ECFDF5] p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-mono text-[10.5px] font-bold uppercase text-[#059669]">
                    {matchedHandover.building}
                  </p>
                  <h3 className="text-xl font-bold text-[#0B132B]">{matchedHandover.roomName}</h3>
                  <p className="text-[13px] font-semibold text-[#0B132B]">
                    {matchedHandover.studentName} ·{" "}
                    <span className="font-mono">{matchedHandover.rollNo}</span>
                  </p>
                  <p className="text-[12.5px] text-[#475569]">{matchedHandover.timeSlot}</p>
                </div>
              </div>

              <p className="text-[12px] font-bold text-[#0B132B] bg-white/80 px-3 py-1.5 rounded border border-[#059669]/25">
                {t.checkId}
              </p>

              <button
                type="button"
                onClick={() => void handleHandOver()}
                className="w-full min-h-[48px] px-4 py-3 rounded-lg bg-[#059669] hover:bg-[#047857] text-white text-[15px] font-bold cursor-pointer transition-colors"
              >
                {t.handOverBtn}
              </button>
            </div>
          )}
        </section>

        {/* Right Column — Approved Pickups + Active Keys Out & Return Check */}
        <section className="lg:col-span-6 space-y-4">
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-[16px] font-bold text-[#0B132B]">Approved — Waiting for Pickup</h2>
              <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-[#FEF3C7] text-[#92400E]">
                {readyHandovers.filter((h) => !handedIds.includes(h.id)).length} READY
              </span>
            </div>

            {readyHandovers.filter((h) => !handedIds.includes(h.id)).length === 0 ? (
              <p className="text-[13.5px] text-[#475569] py-3 text-center">
                No approved bookings waiting for key pickup right now.
              </p>
            ) : (
              <div className="space-y-2.5">
                {readyHandovers
                  .filter((h) => !handedIds.includes(h.id))
                  .map((h) => (
                    <div
                      key={h.id}
                      className="rounded-xl border border-[#E2E8F0] bg-[#FAFAFA] p-3.5 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div>
                        <h3 className="text-[15px] font-bold text-[#0B132B]">
                          {h.roomName} · {h.studentName}
                        </h3>
                        <p className="text-[12.5px] text-[#475569]">
                          <span className="font-mono">{h.rollNo}</span> · {h.timeSlot}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setCode(h.code)}
                        className="px-2.5 py-1.5 rounded-md border border-[#CBD5E1] bg-white hover:border-[#0B132B] text-[12px] font-bold text-[#0B132B] cursor-pointer"
                      >
                        Verify code
                      </button>
                    </div>
                  ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-[16px] font-bold text-[#0B132B]">{t.rightTitle}</h2>
              <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-[#F1F5F9] text-[#0B132B]">
                {activeKeysOut.length} OUT
              </span>
            </div>

            {activeKeysOut.length === 0 ? (
              <p className="text-[13.5px] text-[#475569] py-4 text-center">
                All keys have been returned to the desk.
              </p>
            ) : (
              <div className="space-y-3">
                {activeKeysOut.map((item) => {
                  const isReturning = returningId === item.id;
                  return (
                    <div
                      key={item.id}
                      className="rounded-xl border border-[#E2E8F0] bg-[#FAFAFA] p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-[16px] font-bold text-[#0B132B]">{item.roomLabel}</h3>
                          <p className="text-[13px] text-[#475569]">{item.holderName}</p>
                        </div>

                        <span
                          className={`px-2.5 py-1 rounded-full font-mono text-[11px] font-bold ${
                            item.isOverdue
                              ? "bg-[#FFF1EE] text-[#E84A27] border border-[#E84A27]/30"
                              : "bg-[#ECFDF5] text-[#059669] border border-[#059669]/25"
                          }`}
                        >
                          {renderStatusLabel(item.statusText)}
                        </span>
                      </div>

                      {!isReturning ? (
                        <button
                          type="button"
                          onClick={() => {
                            setReturningId(item.id);
                            setReturnChoice("clean");
                          }}
                          className="w-full min-h-[42px] px-4 rounded-lg border-2 border-[#0B132B] bg-white hover:bg-[#0B132B] hover:text-white text-[#0B132B] text-[13.5px] font-bold cursor-pointer transition-colors"
                        >
                          {t.returnKey}
                        </button>
                      ) : (
                        <div className="space-y-2.5 pt-2 border-t border-[#E2E8F0]">
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => setReturnChoice("clean")}
                              className={`min-h-[46px] px-3 py-2 rounded-lg text-[13px] font-bold border-2 cursor-pointer transition-colors ${
                                returnChoice === "clean"
                                  ? "bg-[#059669] text-white border-[#059669]"
                                  : "bg-white text-[#059669] border-[#059669]/40"
                              }`}
                            >
                              {t.roomClean}
                            </button>
                            <button
                              type="button"
                              onClick={() => setReturnChoice("messy")}
                              className={`min-h-[46px] px-3 py-2 rounded-lg text-[13px] font-bold border-2 cursor-pointer transition-colors ${
                                returnChoice === "messy"
                                  ? "bg-[#E84A27] text-white border-[#E84A27]"
                                  : "bg-white text-[#E84A27] border-[#E84A27]/40"
                              }`}
                            >
                              {t.leftMessy}
                            </button>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleConfirmReturn(item)}
                              className="flex-1 min-h-[42px] px-4 rounded-lg bg-[#0B132B] text-white text-[13.5px] font-bold cursor-pointer"
                            >
                              {t.confirmReturn}
                            </button>
                            <button
                              type="button"
                              onClick={() => setReturningId(null)}
                              className="min-h-[42px] px-4 rounded-lg border border-[#E2E8F0] bg-white text-[#475569] text-[13px] font-bold cursor-pointer"
                            >
                              {t.cancel}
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

          {/* Recently Returned Log */}
          {returnedLogs.length > 0 && (
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-2.5">
              <h3 className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#475569]">
                {t.returnedTitle}
              </h3>
              <ul className="divide-y divide-[#E2E8F0]">
                {returnedLogs.map((log) => (
                  <li key={log.id} className="py-2 flex items-center justify-between text-[13px]">
                    <span className="font-semibold text-[#0B132B]">{log.roomLabel}</span>
                    <span className="font-mono text-[11.5px] text-[#475569]">
                      {log.condition === "clean" ? t.roomClean : t.leftMessy} · {log.returnedAt}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
