"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { DemoPersonaKey, NavCounts, SessionUser, UserRole } from "@/lib/types";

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

function roleLabel(role: UserRole): string {
  switch (role) {
    case "student":
      return "Student";
    case "faculty":
      return "Faculty";
    case "security":
      return "Security desk";
    case "admin":
      return "Admin";
  }
}

function defaultHomeForRole(role: UserRole): string {
  switch (role) {
    case "faculty":
      return "/requests";
    case "security":
      return "/desk";
    case "admin":
      return "/admin";
    default:
      return "/";
  }
}

const GUIDE_STORAGE_KEY = "slotlock_guide_booking_id";

/** Plays a short, pleasant two-tone chime via Web Audio API (zero external audio files). */
function playNotificationBeep() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.setValueAtTime(880, now + 0.11);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.14, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.32);
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 500);
  } catch {
    // Browser blocked autoplay before user interaction
  }
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const isStandalone = pathname.startsWith("/room/") || pathname.startsWith("/approve/");

  const [user, setUser] = useState<SessionUser | null>(null);
  const [availableRoles, setAvailableRoles] = useState<SessionUser[]>([]);
  const [demoMode, setDemoMode] = useState(false);
  const [navCounts, setNavCounts] = useState<NavCounts>({
    requests: 0,
    bookings: 0,
    desk: 0,
    notices: 0,
  });
  const [menuOpen, setMenuOpen] = useState(false);
  const [otherTabUser, setOtherTabUser] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; tone: "board" | "alert" } | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const tabUserIdRef = useRef<string | null>(null);
  const prevCountsRef = useRef<NavCounts | null>(null);

  const notify = useCallback((message: string, tone: "board" | "alert" = "board") => {
    setToast({ message, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4200);
  }, []);

  const loadMe = useCallback(async (isPoll = false) => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      const incomingUser: SessionUser | undefined = data.user;
      const incomingCounts: NavCounts | undefined = data.navCounts;

      if (incomingUser) {
        if (isPoll && tabUserIdRef.current && incomingUser.id !== tabUserIdRef.current) {
          // Another browser tab changed the shared cookie — do NOT hijack this tab!
          setOtherTabUser(incomingUser.fullName);
          return;
        }
        setOtherTabUser(null);
        tabUserIdRef.current = incomingUser.id;
        setUser(incomingUser);
      }
      setDemoMode(Boolean(data.demoMode));
      setAvailableRoles(data.availableRoles ?? []);

      if (incomingCounts) {
        const prev = prevCountsRef.current;
        if (isPoll && prev) {
          if (incomingCounts.notices > prev.notices) {
            playNotificationBeep();
            notify("New update — check Notices");
          } else if (
            incomingUser &&
            (incomingUser.role === "faculty" || incomingUser.role === "admin") &&
            incomingCounts.requests > prev.requests
          ) {
            playNotificationBeep();
            notify("New room request received");
          }
        }
        prevCountsRef.current = incomingCounts;
        setNavCounts(incomingCounts);
      }
    } catch {
      // ignore transient offline ticks
    }
  }, [notify]);

  useEffect(() => {
    if (isStandalone) return;
    void loadMe(false);
  }, [loadMe, refreshKey, isStandalone]);

  // Fast 3-second poll for unread notices / pending requests count (pauses when tab is hidden)
  useEffect(() => {
    if (isStandalone) return;
    const id = window.setInterval(() => {
      if (!document.hidden) void loadMe(true);
    }, 3_000);
    return () => window.clearInterval(id);
  }, [loadMe, isStandalone]);

  // Close account dropdown on Escape or outside click
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    const onClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onClick);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onClick);
    };
  }, [menuOpen]);

  const bumpRefresh = useCallback(() => setRefreshKey((k) => k + 1), []);

  const registerGuideBooking = useCallback((id: string) => {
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
        notify("Could not switch account.", "alert");
        return;
      }
      const data = await res.json();
      tabUserIdRef.current = data.user.id;
      prevCountsRef.current = null;
      setOtherTabUser(null);
      setUser(data.user);
      setMenuOpen(false);
      setRefreshKey((k) => k + 1);
      notify(`Signed in as ${data.user.fullName}`);
      const target = defaultHomeForRole(data.user.role);
      router.push(target);
      router.refresh();
    },
    [notify, router]
  );

  const switchRole = useCallback(
    async (role: UserRole) => switchPersona(role as DemoPersonaKey),
    [switchPersona]
  );

  // Public door signs and signed faculty approval pages render without app chrome
  if (isStandalone) {
    return (
      <SessionContext.Provider
        value={{
          user,
          availableRoles,
          demoMode,
          navCounts,
          switchPersona,
          switchRole,
          notify,
          refreshKey,
          bumpRefresh,
          registerGuideBooking,
        }}
      >
        <div className="min-h-screen bg-paper text-board">{children}</div>
      </SessionContext.Provider>
    );
  }

  const activeRole: UserRole = user?.role ?? "student";

  // Role-specific navigation: only show what belongs to the signed-in role
  const navItems: Array<{ href: string; label: string; count: number }> =
    activeRole === "student"
      ? [
          { href: "/", label: "Rooms", count: 0 },
          { href: "/bookings", label: "My bookings", count: navCounts.bookings },
          { href: "/notices", label: "Notices", count: navCounts.notices },
        ]
      : activeRole === "faculty"
        ? [
            { href: "/requests", label: "Requests", count: navCounts.requests },
            { href: "/", label: "Rooms", count: 0 },
            { href: "/notices", label: "Notices", count: navCounts.notices },
          ]
        : activeRole === "security"
          ? [
              { href: "/desk", label: "Key desk", count: navCounts.desk },
              { href: "/notices", label: "Notices", count: navCounts.notices },
            ]
          : [
              { href: "/admin", label: "Admin", count: 0 },
              { href: "/", label: "Rooms", count: 0 },
              { href: "/requests", label: "Requests", count: navCounts.requests },
              { href: "/desk", label: "Key desk", count: navCounts.desk },
              { href: "/notices", label: "Notices", count: navCounts.notices },
            ];

  const initials = (user?.fullName ?? "A")
    .split(" ")
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <SessionContext.Provider
      value={{
        user,
        availableRoles,
        demoMode,
        navCounts,
        switchPersona,
        switchRole,
        notify,
        refreshKey,
        bumpRefresh,
        registerGuideBooking,
      }}
    >
      {/* Clean production-style single header */}
      <header className="sticky top-0 z-30 border-b border-line bg-sheet">
        <div className="max-w-[1120px] mx-auto px-4 h-[60px] flex items-center justify-between gap-4">
          <div className="flex items-center gap-6 min-w-0">
            <Link
              href={defaultHomeForRole(activeRole)}
              className="flex items-center gap-2 shrink-0 font-bold text-[19px] tracking-tight text-board"
            >
              <span
                aria-hidden="true"
                className="w-7 h-7 rounded bg-board text-sheet inline-flex items-center justify-center text-[13px] font-bold"
              >
                D
              </span>
              <span>Dvara</span>
            </Link>

            <nav aria-label="Primary" className="hidden sm:flex items-center gap-1">
              {navItems.map((item) => {
                const active =
                  item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`min-h-[40px] px-3 rounded inline-flex items-center gap-1.5 text-[15px] transition-colors ${
                      active
                        ? "bg-paper text-board font-semibold"
                        : "text-board/70 hover:text-board hover:bg-paper/60"
                    }`}
                  >
                    <span>{item.label}</span>
                    {item.count > 0 && (
                      <span
                        className={`tabular text-[12px] font-semibold px-1.5 py-0.5 rounded-full leading-none ${
                          item.href === "/requests" || item.href === "/notices"
                            ? "bg-brass text-sheet"
                            : "bg-line text-board"
                        }`}
                      >
                        {item.count}
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>
          </div>

          {/* Account menu */}
          <div className="relative shrink-0" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              className="min-h-[40px] pl-1.5 pr-3 rounded-full border border-line bg-paper hover:border-board inline-flex items-center gap-2 text-left cursor-pointer"
            >
              <span className="w-7 h-7 rounded-full bg-board text-sheet inline-flex items-center justify-center text-[12px] font-semibold shrink-0">
                {initials}
              </span>
              <span className="hidden md:flex flex-col leading-tight">
                <span className="text-[13px] font-semibold text-board">
                  {user?.fullName ?? "Aarav Kulkarni"}
                </span>
                <span className="text-[11px] text-board/70">{roleLabel(activeRole)}</span>
              </span>
              <span className="md:hidden text-[13px] font-semibold text-board">
                {roleLabel(activeRole)}
              </span>
            </button>

            {menuOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-2 w-64 rounded border border-line bg-sheet shadow-lg py-1.5 z-50"
              >
                <div className="px-3.5 py-2 border-b border-line">
                  <p className="text-[14px] font-semibold text-board truncate">
                    {user?.fullName ?? "Aarav Kulkarni"}
                  </p>
                  <p className="text-[12px] text-board/70 truncate">
                    {user?.email ?? "student@example.org"}
                  </p>
                </div>

                {availableRoles.length > 0 && (
                  <div className="py-1">
                    <p className="px-3.5 py-1 text-[11px] font-semibold text-board/60">
                      Switch account
                    </p>
                    {availableRoles.map((r) => {
                      const key = r.personaKey ?? (r.role as DemoPersonaKey);
                      const isCurrent = user?.id === r.id;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          role="menuitem"
                          onClick={() => void switchPersona(key)}
                          className={`w-full px-3.5 py-2 text-left flex items-center justify-between gap-2 text-[14px] cursor-pointer ${
                            isCurrent
                              ? "bg-paper font-semibold text-board"
                              : "text-board/85 hover:bg-paper/70"
                          }`}
                        >
                          <span className="truncate">{r.fullName}</span>
                          <span className="text-[12px] text-board/65 shrink-0">
                            {roleLabel(r.role)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Mobile role-specific nav strip */}
        <nav
          aria-label="Mobile navigation"
          className="sm:hidden border-t border-line px-2 flex items-center gap-1 overflow-x-auto"
        >
          {navItems.map((item) => {
            const active =
              item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`min-h-[44px] px-3 inline-flex items-center gap-1.5 shrink-0 text-[14px] border-b-2 ${
                  active
                    ? "border-board text-board font-semibold"
                    : "border-transparent text-board/70"
                }`}
              >
                <span>{item.label}</span>
                {item.count > 0 && (
                  <span
                    className={`tabular text-[11px] font-semibold px-1.5 py-0.5 rounded-full leading-none ${
                      item.href === "/requests" || item.href === "/notices"
                        ? "bg-brass text-sheet"
                        : "bg-line text-board"
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </header>

      <main className="flex-1 w-full max-w-[1120px] mx-auto px-4 py-6">
        {otherTabUser && (
          <div className="mb-4 border border-brass bg-paper px-4 py-2.5 radius flex flex-wrap items-center justify-between gap-2 text-[14px] text-board">
            <span>
              Another tab signed in as <strong>{otherTabUser}</strong>. Use an Incognito window to keep two accounts open side by side.
            </span>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="font-semibold underline underline-offset-4 text-brass cursor-pointer shrink-0"
            >
              Sync this tab
            </button>
          </div>
        )}
        {children}
      </main>

      <footer className="border-t border-line mt-12">
        <div className="max-w-[1120px] mx-auto px-4 py-4 flex flex-wrap items-center justify-between gap-3 text-[13px] text-board/75">
          <span>Dvara — Lecture-hall room register</span>
          {activeRole === "admin" && (
            <Link
              href="/lab"
              className="min-h-[40px] inline-flex items-center underline underline-offset-4 hover:text-board"
            >
              Edge-case lab
            </Link>
          )}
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
