"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { DemoPersonaKey, NavCounts, SessionUser, UserRole } from "@/lib/types";

interface GuideBookingState {
  id: string;
  status: string;
  facultyId: string | null;
  roomName: string;
  keyValidFrom: string | null;
  keyValidUntil: string | null;
}

interface SessionContextValue {
  user: SessionUser | null;
  availableRoles: SessionUser[];
  demoMode: boolean;
  navCounts: NavCounts;
  switchPersona: (key: DemoPersonaKey) => Promise<void>;
  switchRole: (role: UserRole) => Promise<void>;
  notify: (message: string, tone?: "board" | "alert") => void;
  refreshKey: number;
  bumpRefresh: () => void;
  registerGuideBooking: (id: string) => void;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used inside AppShell");
  return ctx;
}

function personaLabel(u: SessionUser): string {
  if (u.role === "faculty") return u.fullName;
  if (u.role === "security") return "Security desk";
  if (u.role === "admin") return "Admin";
  return "Student";
}

function barLabel(u: SessionUser): string {
  if (u.role === "faculty") return `Faculty (${u.fullName})`;
  if (u.role === "security") return "Security desk";
  if (u.role === "admin") return "Admin";
  return "Student";
}

const GUIDE_STORAGE_KEY = "slotlock_guide_booking_id";
const GUIDE_HIDDEN_KEY = "slotlock_guide_hidden";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const isDoorSign = pathname.startsWith("/room/") || pathname.startsWith("/approve/");

  const [user, setUser] = useState<SessionUser | null>(null);
  const [availableRoles, setAvailableRoles] = useState<SessionUser[]>([]);
  const [demoMode, setDemoMode] = useState(false);
  const [navCounts, setNavCounts] = useState<NavCounts>({ requests: 0, bookings: 0, desk: 0, notices: 0 });
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone: "board" | "alert" } | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const [guideHidden, setGuideHidden] = useState(false);
  const [guideBookingId, setGuideBookingId] = useState<string | null>(null);
  const [guideBooking, setGuideBooking] = useState<GuideBookingState | null>(null);
  const [guideNote, setGuideNote] = useState<string | null>(null);
  const [guideResetNotice, setGuideResetNotice] = useState(false);

  useEffect(() => {
    try {
      setGuideHidden(localStorage.getItem(GUIDE_HIDDEN_KEY) === "1");
      setGuideBookingId(localStorage.getItem(GUIDE_STORAGE_KEY));
    } catch {
      // ignore storage restrictions
    }
  }, []);

  const loadMe = useCallback(async () => {
    const res = await fetch("/api/auth/me");
    if (!res.ok) return;
    const data = await res.json();
    setUser(data.user);
    setDemoMode(Boolean(data.demoMode));
    setAvailableRoles(data.availableRoles ?? []);
    if (data.navCounts) setNavCounts(data.navCounts);
  }, []);

  const loadGuideBooking = useCallback(async (id: string | null) => {
    if (!id) {
      setGuideBooking(null);
      return;
    }
    const res = await fetch(`/api/bookings/${id}`);
    if (res.status === 404) {
      // Demo data refreshed (60-min idle or daily reset) — explain instead of silently vanishing
      setGuideBooking(null);
      setGuideBookingId(null);
      setGuideResetNotice(true);
      try {
        localStorage.removeItem(GUIDE_STORAGE_KEY);
      } catch {}
      return;
    }
    if (!res.ok) return;
    const data = await res.json();
    if (data.booking) {
      setGuideResetNotice(false);
      setGuideBooking({
        id: data.booking.id,
        status: data.booking.status,
        facultyId: data.booking.facultyId,
        roomName: data.booking.roomName,
        keyValidFrom: data.booking.keyValidFrom,
        keyValidUntil: data.booking.keyValidUntil,
      });
    }
  }, []);

  useEffect(() => {
    if (isDoorSign) return;
    void loadMe();
  }, [loadMe, refreshKey, isDoorSign]);

  useEffect(() => {
    if (isDoorSign || !demoMode || !guideBookingId) return;
    void loadGuideBooking(guideBookingId);
    const id = window.setInterval(() => {
      if (!document.hidden) void loadGuideBooking(guideBookingId);
    }, 30_000);
    return () => window.clearInterval(id);
  }, [isDoorSign, demoMode, guideBookingId, loadGuideBooking, refreshKey]);

  const notify = useCallback((message: string, tone: "board" | "alert" = "board") => {
    setToast({ message, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 3600);
  }, []);

  const bumpRefresh = useCallback(() => setRefreshKey((k) => k + 1), []);

  const registerGuideBooking = useCallback((id: string) => {
    setGuideBookingId(id);
    setGuideNote(null);
    setGuideResetNotice(false);
    try {
      localStorage.setItem(GUIDE_STORAGE_KEY, id);
    } catch {
      // ignore
    }
  }, []);

  const switchPersona = useCallback(
    async (personaKey: DemoPersonaKey) => {
      const res = await fetch("/api/auth/demo-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ personaKey }),
      });
      if (!res.ok) {
        notify("Could not switch role.", "alert");
        return;
      }
      const data = await res.json();
      setUser(data.user);
      setSwitcherOpen(false);
      setRefreshKey((k) => k + 1);
      notify(`Viewing as ${barLabel(data.user)}`);
      router.refresh();
    },
    [notify, router]
  );

  const switchRole = useCallback(
    async (role: UserRole) => switchPersona(role as DemoPersonaKey),
    [switchPersona]
  );

  // Close demo switcher on Escape
  useEffect(() => {
    if (!switcherOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSwitcherOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [switcherOpen]);

  // Door sign view renders without chrome or role switcher
  if (isDoorSign) {
    return (
      <SessionContext.Provider
        value={{ user, availableRoles, demoMode, navCounts, switchPersona, switchRole, notify, refreshKey, bumpRefresh, registerGuideBooking }}
      >
        <div className="min-h-screen bg-paper text-board">{children}</div>
      </SessionContext.Provider>
    );
  }

  const step1Done = Boolean(guideBooking);
  const step2Done = Boolean(guideBooking && ["confirmed", "key_out", "returned"].includes(guideBooking.status));
  const step3Done = Boolean(guideBooking && ["key_out", "returned"].includes(guideBooking.status));
  const step4Done = Boolean(guideBooking && guideBooking.status === "returned");

  async function goGuideStep(step: 1 | 2 | 3 | 4) {
    setGuideNote(null);
    if (step === 1) {
      await switchPersona("student");
      router.push("/");
      return;
    }
    if (step === 2) {
      const targetFac: DemoPersonaKey =
        guideBooking?.facultyId === "11111111-1111-4111-8111-111111111105"
          ? "faculty2"
          : "faculty";
      await switchPersona(targetFac);
      router.push(guideBooking ? `/requests?focus=${guideBooking.id}` : "/requests");
      return;
    }
    // Step 3 / 4: check if visitor's booking key window is open right now
    await switchPersona("security");
    const nowMs = Date.now();
    const visitorWindowOpen = Boolean(
      guideBooking &&
        (guideBooking.status === "key_out" ||
          (guideBooking.status === "confirmed" &&
            guideBooking.keyValidFrom &&
            guideBooking.keyValidUntil &&
            nowMs >= new Date(guideBooking.keyValidFrom).getTime() &&
            nowMs <= new Date(guideBooking.keyValidUntil).getTime()))
    );
    if (step === 3) {
      if (visitorWindowOpen && guideBooking) {
        setGuideNote(`Step 3 uses your booking (${guideBooking.roomName}).`);
        router.push(`/desk?focus=${guideBooking.id}`);
      } else {
        setGuideNote("Step 3 uses the sample booking (LH-5) because your pickup window is not open yet.");
        router.push("/desk");
      }
      return;
    }
    router.push(visitorWindowOpen && guideBooking ? `/desk?focus=${guideBooking.id}` : "/desk");
  }

  function hideGuide() {
    setGuideHidden(true);
    try {
      localStorage.setItem(GUIDE_HIDDEN_KEY, "1");
    } catch {}
  }

  function showGuide() {
    setGuideHidden(false);
    try {
      localStorage.removeItem(GUIDE_HIDDEN_KEY);
    } catch {}
  }

  const navItems = [
    { href: "/", label: "Rooms", count: 0 },
    { href: "/bookings", label: "My bookings", count: navCounts.bookings },
    { href: "/requests", label: "Requests", count: navCounts.requests },
    { href: "/desk", label: "Desk", count: navCounts.desk },
    { href: "/notices", label: "Notices", count: navCounts.notices },
    { href: "/admin", label: "Admin", count: 0 },
  ];

  return (
    <SessionContext.Provider
      value={{ user, availableRoles, demoMode, navCounts, switchPersona, switchRole, notify, refreshKey, bumpRefresh, registerGuideBooking }}
    >
      {/* Thin demo role bar */}
      <div className="border-b border-line bg-sheet">
        <div className="max-w-[1120px] mx-auto px-4 min-h-[44px] flex items-center justify-between gap-2 text-[13px]">
          <span className="text-board truncate">
            Demo: viewing as{" "}
            <strong className="font-semibold">{user ? barLabel(user) : "Student"}</strong>
          </span>
          {availableRoles.length > 0 && (
            <button
              type="button"
              onClick={() => setSwitcherOpen((o) => !o)}
              className="min-h-[44px] px-2 -mr-2 text-[13px] font-semibold text-brass underline underline-offset-4 cursor-pointer shrink-0 active:opacity-70"
            >
              {switcherOpen ? "Close" : "Switch"}
            </button>
          )}
        </div>

        {switcherOpen && availableRoles.length > 0 && (
          <div className="border-t border-line bg-paper">
            <div className="max-w-[1120px] mx-auto px-4 py-3 grid grid-cols-1 sm:grid-cols-3 md:grid-cols-5 gap-2">
              {availableRoles.map((r) => {
                const key = r.personaKey ?? (r.role as DemoPersonaKey);
                const active = user?.id === r.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => void switchPersona(key)}
                    className={`min-h-[44px] px-3 radius border text-left text-[15px] cursor-pointer active:opacity-80 ${
                      active
                        ? "bg-board text-sheet border-board font-semibold"
                        : "bg-sheet text-board border-line hover:border-board"
                    }`}
                  >
                    <span className="block leading-tight">{personaLabel(r)}</span>
                    <span className={`block text-[13px] ${active ? "text-sheet/80" : "text-board/65"}`}>
                      {r.role === "faculty" ? "Faculty" : r.department}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Slim guided path strip (DEMO_MODE only) — collapsed to 1 line on mobile */}
      {demoMode && !guideHidden && (
        <div className="border-b border-line bg-paper">
          <div className="max-w-[1120px] mx-auto px-4 py-1.5 sm:py-2 flex items-center justify-between gap-2 text-[13px]">
            <div className="flex items-center gap-x-2.5 sm:gap-x-3 overflow-x-auto whitespace-nowrap min-w-0">
              <span className="hidden sm:inline text-board/75">Try the whole flow:</span>
              <span className="sm:hidden text-board/75">Guide:</span>
              {[
                { step: 1 as const, label: "1 Request a room", shortLabel: "1 Request", done: step1Done },
                { step: 2 as const, label: "2 Approve it", shortLabel: "2 Approve", done: step2Done },
                { step: 3 as const, label: "3 Give the key", shortLabel: "3 Key", done: step3Done },
                { step: 4 as const, label: "4 Take it back", shortLabel: "4 Return", done: step4Done },
              ].map((s) => (
                <button
                  key={s.step}
                  type="button"
                  onClick={() => void goGuideStep(s.step)}
                  className={`min-h-[32px] px-1 underline-offset-4 hover:underline cursor-pointer active:opacity-70 shrink-0 ${
                    s.done ? "text-board font-semibold line-through" : "text-board"
                  }`}
                >
                  {s.done ? "✓ " : ""}
                  <span className="hidden sm:inline">{s.label}</span>
                  <span className="sm:hidden">{s.shortLabel}</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={hideGuide}
              className="text-board/80 hover:text-board underline underline-offset-4 cursor-pointer shrink-0"
            >
              Close
            </button>
          </div>
          {guideResetNotice && (
            <div className="max-w-[1120px] mx-auto px-4 pb-2 text-[13px] text-brass font-medium">
              Demo data was refreshed — your earlier sample booking was cleared. Pick a room to start a fresh request.
            </div>
          )}
          {guideNote && (
            <div className="max-w-[1120px] mx-auto px-4 pb-2 text-[13px] text-brass">
              {guideNote}
            </div>
          )}
        </div>
      )}

      {/* Primary quiet navigation with counts */}
      <header className="border-b border-line bg-paper">
        <div className="max-w-[1120px] mx-auto px-2 sm:px-4 flex items-center justify-between sm:justify-start sm:gap-2 overflow-x-auto">
          {navItems.map((item) => {
            const active =
              item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`min-h-[48px] px-2 sm:px-3 flex items-center gap-1 shrink-0 text-[13px] sm:text-[15px] border-b-2 ${
                  active
                    ? "border-board text-board font-semibold"
                    : "border-transparent text-board/70 hover:text-board"
                }`}
              >
                <span>{item.label}</span>
                {item.count > 0 && (
                  <span className="tabular text-[13px] text-brass">{item.count}</span>
                )}
              </Link>
            );
          })}
        </div>
      </header>

      <main className="flex-1 w-full max-w-[1120px] mx-auto px-4 py-6">{children}</main>

      <footer className="border-t border-line mt-12">
        <div className="max-w-[1120px] mx-auto px-4 py-4 flex flex-wrap items-center justify-between gap-3 text-[13px] text-board/75">
          <span>Sample data refreshes after an hour without visitors.</span>
          <div className="flex items-center gap-4">
            {demoMode && guideHidden && (
              <button
                type="button"
                onClick={showGuide}
                className="min-h-[44px] inline-flex items-center underline underline-offset-4 hover:text-board cursor-pointer"
              >
                Show guide
              </button>
            )}
            <Link
              href="/lab"
              className="min-h-[44px] inline-flex items-center underline underline-offset-4 hover:text-board"
            >
              Edge-case lab
            </Link>
          </div>
        </div>
      </footer>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-4 left-4 right-4 sm:left-auto sm:right-6 sm:max-w-sm z-50 px-4 py-3 radius border text-[15px] font-medium ${
            toast.tone === "alert"
              ? "bg-alert text-sheet border-alert"
              : "bg-board text-sheet border-board"
          }`}
        >
          {toast.message}
        </div>
      )}
    </SessionContext.Provider>
  );
}
