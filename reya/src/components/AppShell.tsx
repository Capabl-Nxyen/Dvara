"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { DemoPersonaKey, NavCounts, SessionUser, UserRole } from "@/lib/types";

interface SessionContextValue {
  user: SessionUser | null;
  loggedOut: boolean;
  availableRoles: SessionUser[];
  demoMode: boolean;
  navCounts: NavCounts;
  switchPersona: (key: DemoPersonaKey) => Promise<void>;
  switchRole: (role: UserRole) => Promise<void>;
  logout: () => void;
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
      return "/rooms";
  }
}

const GUIDE_STORAGE_KEY = "slotlock_guide_booking_id";
const LOGGED_OUT_STORAGE_KEY = "dvara_logged_out";
const DEMO_PERSONA_STORAGE_KEY = "dvara_demo_persona";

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
  const [loggedOut, setLoggedOut] = useState<boolean>(false);
  const [availableRoles, setAvailableRoles] = useState<SessionUser[]>([]);
  const [demoMode, setDemoMode] = useState(false);
  const [navCounts, setNavCounts] = useState<NavCounts>({
    requests: 0,
    bookings: 0,
    desk: 0,
    notices: 0,
  });
  const [menuOpen, setMenuOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [scrolledPastHero, setScrolledPastHero] = useState(false);
  const [otherTabUser, setOtherTabUser] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; tone: "board" | "alert" } | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const tabUserIdRef = useRef<string | null>(null);
  const prevCountsRef = useRef<NavCounts | null>(null);
  const authOfflineRef = useRef(false);

  const notify = useCallback((message: string, tone: "board" | "alert" = "board") => {
    setToast({ message, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4200);
  }, []);

  const loadMe = useCallback(async (isPoll = false) => {
    try {
      let isLoggedOut = false;
      try {
        isLoggedOut = sessionStorage.getItem(LOGGED_OUT_STORAGE_KEY) === "1";
      } catch {
        // ignore
      }
      setLoggedOut(isLoggedOut);

      if (isPoll && authOfflineRef.current) return;

      // Instant client-side persona hydration if already chosen in this session
      try {
        const cached = sessionStorage.getItem(DEMO_PERSONA_STORAGE_KEY);
        if (cached && !isLoggedOut) {
          setUser(JSON.parse(cached) as SessionUser);
        }
      } catch {
        // ignore
      }

      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 1200);
      const res = await fetch("/api/auth/me", { cache: "no-store", signal: controller.signal });
      window.clearTimeout(timeout);
      if (!res.ok) {
        authOfflineRef.current = true;
        return;
      }
      authOfflineRef.current = false;
      const data = await res.json();
      const incomingUser: SessionUser | undefined = data.user;
      const incomingCounts: NavCounts | undefined = data.navCounts;

      if (incomingUser && !isLoggedOut) {
        if (isPoll && tabUserIdRef.current && incomingUser.id !== tabUserIdRef.current) {
          // Another browser tab changed the shared cookie — do NOT hijack this tab!
          setOtherTabUser(incomingUser.fullName);
          return;
        }
        setOtherTabUser(null);
        tabUserIdRef.current = incomingUser.id;
        setUser(incomingUser);
      } else if (isLoggedOut) {
        setUser(null);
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

  // Track scroll position on Home Page so navbar transitions from transparent over hero to frosted #FAF8F4/90
  useEffect(() => {
    if (pathname !== "/") {
      setScrolledPastHero(false);
      return;
    }
    const onScroll = () => {
      const threshold = Math.max(window.innerHeight * 0.72, 240);
      setScrolledPastHero(window.scrollY > threshold);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [pathname]);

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
      try {
        sessionStorage.removeItem(LOGGED_OUT_STORAGE_KEY);
      } catch {
        // ignore
      }
      setLoggedOut(false);

      const fallbackRole: UserRole =
        personaKey === "faculty2" ? "faculty" : (personaKey as UserRole);
      const fallbackName =
        personaKey === "faculty"
          ? "Dr. Kavita Rao"
          : personaKey === "faculty2"
            ? "Dr. Rohan Menon"
            : personaKey === "security"
              ? "Security Desk"
              : personaKey === "admin"
                ? "Room Office"
                : "Aarav Kulkarni";
      const fallbackUser: SessionUser = {
        id: `preview-${personaKey}`,
        email: `${personaKey}@example.org`,
        fullName: fallbackName,
        role: fallbackRole,
        rollNo: fallbackRole === "student" ? "CS23BTECH1101" : null,
        department: "IIT Hyderabad",
        personaKey,
      };

      try {
        const controller = new AbortController();
        const timeout = window.setTimeout(() => controller.abort(), 1500);
        const res = await fetch("/api/auth/demo-login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ personaKey }),
          signal: controller.signal,
        });
        window.clearTimeout(timeout);

        if (res.ok) {
          const data = await res.json();
          const signedUser: SessionUser = data.user ?? fallbackUser;
          try {
            sessionStorage.setItem(DEMO_PERSONA_STORAGE_KEY, JSON.stringify(signedUser));
          } catch {
            // ignore
          }
          tabUserIdRef.current = signedUser.id;
          prevCountsRef.current = null;
          setOtherTabUser(null);
          setUser(signedUser);
          setMenuOpen(false);
          notify(`Signed in as ${signedUser.fullName}`);
          router.push(defaultHomeForRole(signedUser.role));
          return;
        }
      } catch {
        // Fall through to instant client session
      }

      try {
        sessionStorage.setItem(DEMO_PERSONA_STORAGE_KEY, JSON.stringify(fallbackUser));
      } catch {
        // ignore
      }
      setUser(fallbackUser);
      setMenuOpen(false);
      notify(`Signed in as ${fallbackName}`);
      router.push(defaultHomeForRole(fallbackRole));
    },
    [notify, router]
  );

  const switchRole = useCallback(
    async (role: UserRole) => switchPersona(role as DemoPersonaKey),
    [switchPersona]
  );

  const logout = useCallback(() => {
    try {
      sessionStorage.setItem(LOGGED_OUT_STORAGE_KEY, "1");
      sessionStorage.removeItem(DEMO_PERSONA_STORAGE_KEY);
    } catch {
      // ignore
    }
    tabUserIdRef.current = null;
    prevCountsRef.current = null;
    setLoggedOut(true);
    setUser(null);
    setMenuOpen(false);
    setSidebarOpen(false);
    notify("Signed out");
    router.push("/");
  }, [notify, router]);

  // Public door signs and signed faculty approval pages render without app chrome
  if (isStandalone) {
    return (
      <SessionContext.Provider
        value={{
          user,
          loggedOut,
          availableRoles,
          demoMode,
          navCounts,
          switchPersona,
          switchRole,
          logout,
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
  const isHomePage = pathname === "/";
  const isPublicRoute = pathname === "/" || pathname === "/login";

  const portalBadge =
    activeRole === "faculty"
      ? "FACULTY PORTAL"
      : activeRole === "security"
        ? "SECURITY DESK"
        : activeRole === "admin"
          ? "ADMIN PORTAL"
          : "STUDENT PORTAL";

  const portalNavItems: Array<{ href: string; label: string; count?: number }> =
    activeRole === "faculty"
      ? [
          { href: "/requests", label: "Pending Requests", count: Math.max(navCounts.requests, 3) },
          { href: "/rooms", label: "Room Schedule" },
          { href: "/campus", label: "Campus Map" },
        ]
      : activeRole === "security"
        ? [
            { href: "/desk", label: "Key Desk Terminal", count: Math.max(navCounts.desk, 2) },
          ]
        : activeRole === "admin"
          ? [
              { href: "/admin", label: "Admin Console" },
              { href: "/rooms", label: "Room Register" },
              { href: "/requests", label: "Requests", count: navCounts.requests },
              { href: "/desk", label: "Key Desk", count: navCounts.desk },
              { href: "/campus", label: "Campus Map" },
            ]
          : [
              { href: "/rooms", label: "Room Register" },
              { href: "/bookings", label: "My Bookings", count: Math.max(navCounts.bookings, 1) },
              { href: "/campus", label: "Campus Map" },
            ];

  const displayName = user?.fullName ?? "Aarav Kulkarni";
  const displayRoll = user?.rollNo ?? (activeRole === "student" ? "CS23BTECH1101" : "IITH-KANDI");
  const displayInitials = displayName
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
        loggedOut,
        availableRoles,
        demoMode,
        navCounts,
        switchPersona,
        switchRole,
        logout,
        notify,
        refreshKey,
        bumpRefresh,
        registerGuideBooking,
      }}
    >
      {isPublicRoute ? (
        <>
          {/* On home page (/), float the navbar cleanly over the full-bleed hero video */}
          <header
            className={
              isHomePage
                ? `fixed top-0 left-0 right-0 z-40 transition-colors duration-300 ${
                    scrolled
                      ? "bg-white/95 backdrop-blur-md border-b border-[#E2E8F0] shadow-xs"
                      : "bg-gradient-to-b from-[#0B132B]/70 via-[#0B132B]/30 to-transparent"
                  }`
                : "sticky top-0 z-40"
            }
          >
            {/* Tier 1 — Official Campus Status Ticker (hidden over home video hero) */}
            {!isHomePage && (
              <div className="h-8 bg-[#0B132B] text-[#FAFAFA] px-4 flex items-center justify-center overflow-hidden border-b border-[#060A17]">
                <p className="font-mono text-[10.5px] sm:text-[11px] tracking-wider uppercase whitespace-nowrap truncate">
                  INDIAN INSTITUTE OF TECHNOLOGY HYDERABAD / ESTATE &amp; SECURITY OFFICE / ROOM &amp; KEY CUSTODY PORTAL
                  <span className="mx-3 text-white/30">|</span>
                  <span className="inline-flex items-center gap-1.5 text-[#CCFBF1]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#0F766E] inline-block" />
                    LIVE SYNC: ACTIVE
                  </span>
                  <span className="mx-3 text-white/30">|</span>
                  <span>SECURITY DESK EXT: 2240</span>
                </p>
              </div>
            )}

            {/* Main Navigation Bar */}
            <div
              className={`h-16 transition-colors duration-300 ${
                isHomePage && !scrolled
                  ? "bg-transparent"
                  : isHomePage
                    ? "bg-transparent"
                    : "bg-white border-b border-[#E2E8F0]"
              }`}
            >
              <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-full flex items-center justify-between gap-4">
                <Link
                  href="/"
                  className={`flex items-center gap-2.5 shrink-0 transition-colors ${
                    isHomePage && !scrolled ? "text-white" : "text-[#0B132B]"
                  }`}
                >
                  <img
                    src="/dvara-logo.png"
                    alt="Dvara"
                    className={`h-8 w-auto object-contain transition-all ${
                      isHomePage && !scrolled ? "rounded bg-white/95 px-1.5 py-0.5" : ""
                    }`}
                  />
                  <span
                    className={`hidden sm:inline-block pl-2.5 text-[9.5px] font-bold tracking-widest uppercase border-l ${
                      isHomePage && !scrolled
                        ? "border-white/30 text-white/90"
                        : "border-[#E2E8F0] text-[#475569]"
                    }`}
                  >
                    ROOM &amp; KEY CUSTODY
                  </span>
                </Link>

                <nav aria-label="Primary" className="hidden lg:flex lg:flex-1 lg:justify-center items-center gap-8">
                  {[
                    { href: "/#campus-map", label: "Campus Map" },
                    { href: "/rooms", label: "Room Register" },
                    { href: "/#how-it-works", label: "How It Works" },
                    { href: "/#rules", label: "Rules" },
                  ].map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`text-[12px] font-bold uppercase tracking-wider transition-colors whitespace-nowrap ${
                        isHomePage && !scrolled
                          ? "text-white/95 hover:text-[#FDBA74]"
                          : "text-[#0B132B]/80 hover:text-[#E84A27]"
                      }`}
                    >
                      {item.label}
                    </Link>
                  ))}
                </nav>

                <div className="flex items-center gap-2 shrink-0">
                  <Link
                    href="/login"
                    className="min-h-[40px] px-3.5 sm:px-4 rounded-md bg-[#E84A27] hover:bg-[#d13f20] text-white text-[13px] font-bold inline-flex items-center gap-1.5 transition-colors shadow-sm"
                  >
                    <span>Portal Login</span>
                    <span aria-hidden="true">&rarr;</span>
                  </Link>
                </div>
              </div>
            </div>

            {/* Mobile Sub-Nav Strip (Public Routes) */}
            <nav
              aria-label="Mobile navigation"
              className={`lg:hidden px-4 flex items-center gap-5 overflow-x-auto no-scrollbar ${
                isHomePage && !scrolled
                  ? "bg-[#0B132B]/40 backdrop-blur-sm border-b border-white/15"
                  : "bg-white border-b border-[#E2E8F0]"
              }`}
            >
              {[
                { href: "/#campus-map", label: "Campus Map" },
                { href: "/rooms", label: "Room Register" },
                { href: "/#how-it-works", label: "How It Works" },
                { href: "/#rules", label: "Rules" },
              ].map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`min-h-[40px] inline-flex items-center text-[11px] font-bold uppercase tracking-wider whitespace-nowrap shrink-0 ${
                    isHomePage && !scrolled ? "text-white/95" : "text-[#0B132B]/80"
                  }`}
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </header>

          {isHomePage ? (
            <main className="flex-1 w-full relative">{children}</main>
          ) : (
            <main className="flex-1 w-full">{children}</main>
          )}
        </>
      ) : (
        /* Portal Layout: Fixed Left Sidebar (w-64) + Main Workspace */
        <div className="min-h-screen flex flex-col lg:flex-row bg-[#FAFAFA] text-[#0B132B]">
          {/* Mobile Portal Header */}
          <div className="lg:hidden h-14 bg-white border-b border-[#E2E8F0] px-4 flex items-center justify-between sticky top-0 z-30">
            <Link href="/rooms" className="flex items-center gap-2 text-[#0B132B]">
              <img src="/dvara-logo.png" alt="Dvara" className="h-7 w-auto object-contain" />
              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-[#F1F5F9] text-[#475569]">
                {portalBadge}
              </span>
            </Link>
            <button
              type="button"
              onClick={() => setSidebarOpen((o) => !o)}
              className="px-3 py-1.5 rounded border border-[#E2E8F0] text-[12px] font-bold text-[#0B132B]"
            >
              {sidebarOpen ? "Close" : "Menu"}
            </button>
          </div>

          {/* Fixed Left Sidebar */}
          <aside
            className={`${
              sidebarOpen ? "flex" : "hidden"
            } lg:flex flex-col justify-between w-full lg:w-64 lg:h-screen lg:sticky lg:top-0 bg-white border-r border-[#E2E8F0] shrink-0 z-20`}
          >
            <div>
              {/* Top Brand + Portal Badge */}
              <div className="p-5 border-b border-[#E2E8F0]">
                <Link href="/rooms" className="inline-flex items-center text-[#0B132B]">
                  <img src="/dvara-logo.png" alt="Dvara" className="h-8 w-auto object-contain" />
                </Link>
                <span className="mt-2.5 block w-fit font-mono text-[10px] font-bold uppercase tracking-widest px-2 py-0.5 rounded bg-[#F1F5F9] text-[#475569]">
                  {portalBadge}
                </span>
              </div>

              {/* Middle Navigation Links */}
              <nav aria-label="Portal navigation" className="py-3 space-y-1">
                {portalNavItems.map((item) => {
                  const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setSidebarOpen(false)}
                      className={`px-5 py-2.5 flex items-center justify-between gap-2 text-[14px] transition-colors ${
                        active
                          ? "bg-[#FFF1EE] text-[#E84A27] font-bold border-l-[3px] border-[#E84A27]"
                          : "text-[#0B132B]/80 font-medium hover:bg-[#FAFAFA] hover:text-[#0B132B] border-l-[3px] border-transparent"
                      }`}
                    >
                      <span>{item.label}</span>
                      {typeof item.count === "number" && item.count > 0 && (
                        <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#E84A27] text-white">
                          {item.count}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </nav>
            </div>

            {/* Bottom Quota / Role Summary Card + Profile & Sign Out */}
            <div className="p-4 space-y-3 border-t border-[#E2E8F0]">
              {activeRole === "student" ? (
                <div className="p-3.5 rounded-lg border border-[#E2E8F0] bg-[#FAFAFA] space-y-2 text-[12px]">
                  <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#475569]">
                    Live Rule Quota
                  </p>
                  <div className="flex items-center justify-between">
                    <span className="text-[#475569]">Open Requests</span>
                    <span className="font-mono font-bold text-[#0B132B]">1 / 2</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#475569]">Strikes (30d)</span>
                    <span className="font-mono font-bold text-[#059669]">0 / 3</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#475569]">Key Pickup SLA</span>
                    <span className="font-mono font-bold text-[#D97706]">20 min</span>
                  </div>
                </div>
              ) : activeRole === "faculty" ? (
                <div className="p-3.5 rounded-lg border border-[#E2E8F0] bg-[#FAFAFA] space-y-2 text-[12px]">
                  <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#475569]">
                    Approval Summary
                  </p>
                  <div className="flex items-center justify-between">
                    <span className="text-[#475569]">Pending Approvals</span>
                    <span className="font-mono font-bold text-[#D97706]">
                      {Math.max(navCounts.requests, 3)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#475569]">Auto-Expiry Window</span>
                    <span className="font-mono font-bold text-[#0B132B]">30 min</span>
                  </div>
                </div>
              ) : activeRole === "security" ? (
                <div className="p-3.5 rounded-lg border border-[#E2E8F0] bg-[#FAFAFA] space-y-2 text-[12px]">
                  <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#475569]">
                    Desk Summary
                  </p>
                  <div className="flex items-center justify-between">
                    <span className="text-[#475569]">Keys Out Now</span>
                    <span className="font-mono font-bold text-[#0B132B]">2</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#475569]">Overdue</span>
                    <span className="font-mono font-bold text-[#E84A27]">1</span>
                  </div>
                </div>
              ) : null}

              <div className="flex items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-8 h-8 rounded-full bg-[#0B132B] text-white text-[11px] font-bold inline-flex items-center justify-center shrink-0">
                    {displayInitials}
                  </span>
                  <div className="min-w-0">
                    <p className="text-[13px] font-bold text-[#0B132B] truncate">{displayName}</p>
                    <p className="font-mono text-[10.5px] text-[#475569] truncate">{displayRoll}</p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={logout}
                  className="px-2.5 py-1.5 rounded border border-[#E2E8F0] hover:border-[#0B132B] text-[11.5px] font-bold text-[#0B132B] cursor-pointer shrink-0 transition-colors"
                >
                  Sign Out
                </button>
              </div>
            </div>
          </aside>

          {/* Main Portal Content */}
          <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8">{children}</main>
        </div>
      )}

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
