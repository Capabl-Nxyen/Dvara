"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { SessionUser, UserRole } from "@/lib/types";

interface SessionContextValue {
  user: SessionUser | null;
  availableRoles: SessionUser[];
  switchRole: (role: UserRole) => Promise<void>;
  notify: (message: string, tone?: "board" | "alert") => void;
  refreshKey: number;
  bumpRefresh: () => void;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used inside AppShell");
  return ctx;
}

function roleLabel(role: UserRole): string {
  if (role === "faculty") return "Faculty in charge";
  if (role === "security") return "Security desk";
  if (role === "admin") return "Admin";
  return "Student";
}

const NAV_ITEMS = [
  { href: "/", label: "Rooms" },
  { href: "/bookings", label: "My bookings" },
  { href: "/requests", label: "Requests" },
  { href: "/desk", label: "Desk" },
  { href: "/admin", label: "Admin" },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [availableRoles, setAvailableRoles] = useState<SessionUser[]>([]);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone: "board" | "alert" } | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const loadMe = useCallback(async () => {
    const res = await fetch("/api/auth/me");
    if (!res.ok) return;
    const data = await res.json();
    setUser(data.user);
    setAvailableRoles(data.availableRoles ?? []);
  }, []);

  useEffect(() => {
    void loadMe();
  }, [loadMe]);

  const notify = useCallback((message: string, tone: "board" | "alert" = "board") => {
    setToast({ message, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 3600);
  }, []);

  const bumpRefresh = useCallback(() => setRefreshKey((k) => k + 1), []);

  const switchRole = useCallback(
    async (role: UserRole) => {
      const res = await fetch("/api/auth/demo-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role }),
      });
      if (!res.ok) {
        notify("Could not switch role.", "alert");
        return;
      }
      const data = await res.json();
      setUser(data.user);
      setSwitcherOpen(false);
      setRefreshKey((k) => k + 1);
      notify(`Viewing as ${roleLabel(role)}`);
      router.refresh();
    },
    [notify, router]
  );

  return (
    <SessionContext.Provider
      value={{ user, availableRoles, switchRole, notify, refreshKey, bumpRefresh }}
    >
      {/* Thin demo role bar */}
      <div className="border-b border-line bg-sheet">
        <div className="max-w-3xl mx-auto px-4 min-h-[44px] flex items-center justify-between gap-2 text-[13px]">
          <span className="text-board truncate">
            Demo: viewing as{" "}
            <strong className="font-semibold">
              {user ? roleLabel(user.role) : "Student"}
            </strong>
          </span>
          {availableRoles.length > 0 && (
            <button
              type="button"
              onClick={() => setSwitcherOpen((o) => !o)}
              className="min-h-[44px] px-2 -mr-2 text-[13px] font-semibold text-brass underline underline-offset-4 cursor-pointer shrink-0"
            >
              {switcherOpen ? "Close" : "Switch"}
            </button>
          )}
        </div>

        {switcherOpen && availableRoles.length > 0 && (
          <div className="border-t border-line bg-paper">
            <div className="max-w-3xl mx-auto px-4 py-2 grid grid-cols-2 sm:grid-cols-4 gap-2">
              {availableRoles.map((r) => {
                const active = user?.role === r.role;
                return (
                  <button
                    key={r.role}
                    type="button"
                    onClick={() => void switchRole(r.role)}
                    className={`min-h-[44px] px-3 rounded border text-left text-[15px] cursor-pointer ${
                      active
                        ? "bg-board text-sheet border-board font-semibold"
                        : "bg-sheet text-board border-line hover:border-board"
                    }`}
                  >
                    {roleLabel(r.role)}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Primary quiet navigation */}
      <header className="border-b border-line bg-paper">
        <div className="max-w-3xl mx-auto px-2 sm:px-4 flex items-center justify-between sm:justify-start sm:gap-2 overflow-x-auto">
          {NAV_ITEMS.map((item) => {
            const active =
              item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`min-h-[48px] px-2 sm:px-3 flex items-center shrink-0 text-[13px] sm:text-[15px] border-b-2 transition-colors ${
                  active
                    ? "border-board text-board font-semibold"
                    : "border-transparent text-board/70 hover:text-board"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </div>
      </header>

      <main className="flex-1 w-full max-w-3xl mx-auto px-4 py-5">{children}</main>

      <footer className="border-t border-line mt-8">
        <div className="max-w-3xl mx-auto px-4 py-4 flex flex-wrap items-center justify-between gap-2 text-[13px] text-board/75">
          <span>SlotLock room register · Sample data only</span>
          <Link
            href="/lab"
            className="min-h-[44px] inline-flex items-center underline underline-offset-4 hover:text-board"
          >
            Edge-case lab
          </Link>
        </div>
      </footer>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-4 left-4 right-4 sm:left-auto sm:right-5 sm:max-w-sm z-50 px-4 py-3 rounded border text-[15px] font-medium ${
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
