"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Calendar,
  Database,
  FlaskConical,
  ListChecks,
  Lock,
  Shield,
} from "lucide-react";
import { istToIso } from "@/lib/time";
import type {
  AllocationView,
  AuditLogEntry,
  BookingView,
  FreeSlot,
  Resource,
  ResourceCategory,
  SessionUser,
  UserRole,
} from "@/lib/types";
import { AdminPanel } from "./AdminPanel";
import { BookingModal } from "./BookingModal";
import { BookingsList } from "./BookingsList";
import { DayGrid } from "./DayGrid";
import { EdgeCaseLab } from "./EdgeCaseLab";
import { ResourceSidebar } from "./ResourceSidebar";

type TabId = "schedule" | "bookings" | "lab" | "admin";

interface SlotLockAppProps {
  initialDateIst: string;
}

export function SlotLockApp({ initialDateIst }: SlotLockAppProps) {
  const [tab, setTab] = useState<TabId>("schedule");
  const [user, setUser] = useState<SessionUser | null>(null);
  const [availableRoles, setAvailableRoles] = useState<SessionUser[]>([]);
  const [dbHealth, setDbHealth] = useState<{ ok: boolean; gist: boolean; error?: string } | null>(null);

  const [resources, setResources] = useState<Resource[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<ResourceCategory | "all">("all");
  const [selectedResourceId, setSelectedResourceId] = useState<string | null>(null);
  const [dateIst, setDateIst] = useState(initialDateIst);

  const [allocations, setAllocations] = useState<AllocationView[]>([]);
  const [freeSlots, setFreeSlots] = useState<FreeSlot[]>([]);
  const [loadingAvail, setLoadingAvail] = useState(false);

  const [bookings, setBookings] = useState<BookingView[]>([]);
  const [loadingBookings, setLoadingBookings] = useState(false);
  const [includeInactive, setIncludeInactive] = useState(false);
  const [onlyMine, setOnlyMine] = useState(false);

  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [sweeping, setSweeping] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [modalState, setModalState] = useState<{
    open: boolean;
    startsAtIso: string;
    endsAtIso: string;
  }>({
    open: false,
    startsAtIso: istToIso(initialDateIst, "18:00"),
    endsAtIso: istToIso(initialDateIst, "19:00"),
  });

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 4000);
  };

  const loadHealthAndAuth = useCallback(async () => {
    const [hRes, meRes] = await Promise.all([fetch("/api/health"), fetch("/api/auth/me")]);
    if (hRes.ok) {
      const h = await hRes.json();
      setDbHealth({ ok: true, gist: Boolean(h.btreeGistEnabled) });
    } else {
      const h = await hRes.json().catch(() => ({ error: "Database unreachable" }));
      setDbHealth({ ok: false, gist: false, error: h.error });
    }

    if (meRes.ok) {
      const me = await meRes.json();
      setUser(me.user);
      setAvailableRoles(me.availableRoles ?? []);
    }
  }, []);

  const loadResources = useCallback(async () => {
    const res = await fetch("/api/resources");
    if (!res.ok) return;
    const data = await res.json();
    const list: Resource[] = data.resources ?? [];
    setResources(list);
    setSelectedResourceId((curr) => curr ?? list.find((r) => r.slug === "squash-1")?.id ?? list[0]?.id ?? null);
  }, []);

  const loadAvailability = useCallback(async () => {
    if (!selectedResourceId) return;
    setLoadingAvail(true);
    try {
      const res = await fetch(`/api/resources/${selectedResourceId}/availability?date=${dateIst}`);
      if (!res.ok) return;
      const data = await res.json();
      setAllocations(data.allocations ?? []);
      setFreeSlots(data.freeSlots ?? []);
    } finally {
      setLoadingAvail(false);
    }
  }, [selectedResourceId, dateIst]);

  const loadBookings = useCallback(async () => {
    setLoadingBookings(true);
    try {
      const qs = new URLSearchParams();
      if (includeInactive) qs.set("includeInactive", "true");
      if (onlyMine) qs.set("mine", "true");
      const res = await fetch(`/api/bookings?${qs.toString()}`);
      if (!res.ok) return;
      const data = await res.json();
      setBookings(data.bookings ?? []);
    } finally {
      setLoadingBookings(false);
    }
  }, [includeInactive, onlyMine]);

  const loadAuditLogs = useCallback(async () => {
    const res = await fetch("/api/admin/audit-logs?limit=30");
    if (!res.ok) return;
    const data = await res.json();
    setAuditLogs(data.logs ?? []);
  }, []);

  useEffect(() => {
    void loadHealthAndAuth();
    void loadResources();
  }, [loadHealthAndAuth, loadResources]);

  useEffect(() => {
    if (selectedResourceId) {
      void loadAvailability();
    }
  }, [selectedResourceId, dateIst, loadAvailability]);

  useEffect(() => {
    if (tab === "bookings") {
      void loadBookings();
    } else if (tab === "admin") {
      void loadAuditLogs();
    }
  }, [tab, loadBookings, loadAuditLogs]);

  const refreshAll = useCallback(() => {
    void loadAvailability();
    void loadBookings();
    void loadAuditLogs();
  }, [loadAvailability, loadBookings, loadAuditLogs]);

  async function switchRole(role: UserRole) {
    const res = await fetch("/api/auth/demo-login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role }),
    });
    if (!res.ok) return;
    const data = await res.json();
    setUser(data.user);
    showToast(`Switched demo persona to ${data.user.fullName} (${role.replace("_", " ")})`);
    if (onlyMine) void loadBookings();
  }

  async function handleSweepHolds() {
    setSweeping(true);
    try {
      const res = await fetch("/api/admin/sweep-holds", { method: "POST" });
      const data = await res.json();
      showToast(`Hold sweeper released ${data.sweptCount ?? 0} expired tentative hold(s).`);
      refreshAll();
    } finally {
      setSweeping(false);
    }
  }

  const selectedResource = resources.find((r) => r.id === selectedResourceId) ?? null;
  const addOnResources = resources.filter((r) => r.isAddOn && r.isOperational);

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-teal-700 text-white flex items-center justify-center shadow-sm shrink-0">
              <Lock className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-base font-extrabold tracking-tight text-slate-900">
                  SlotLock
                </h1>
                <span className="hidden sm:inline text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-200">
                  IITH Campus Ledger
                </span>
              </div>
              <p className="text-[11px] text-slate-500 truncate">
                Beyond the Group Chat · Concurrency-safe facility booking
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {dbHealth && (
              <span
                className={`hidden md:inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full border ${
                  dbHealth.ok && dbHealth.gist
                    ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                    : "bg-rose-50 text-rose-800 border-rose-200"
                }`}
                title={dbHealth.error ?? "PostgreSQL btree_gist exclusion constraint active"}
              >
                <Database className="w-3 h-3" />
                {dbHealth.ok && dbHealth.gist ? "PostgreSQL GiST Live" : "DB Setup Needed"}
              </span>
            )}

            {user && availableRoles.length > 0 && (
              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
                {availableRoles.map((r) => (
                  <button
                    key={r.role}
                    type="button"
                    onClick={() => switchRole(r.role)}
                    className={`px-2 sm:px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                      user.role === r.role
                        ? "bg-white text-slate-900 shadow-sm"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    {r.role === "club_rep" ? "Club" : r.role === "admin" ? "Admin" : "Student"}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex items-center gap-1 overflow-x-auto">
          {[
            { id: "schedule" as const, label: "Schedule", icon: Calendar },
            { id: "bookings" as const, label: "Bookings", icon: ListChecks },
            { id: "lab" as const, label: "Edge-Case Lab", icon: FlaskConical },
            { id: "admin" as const, label: "Admin & Audit", icon: Shield },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold border-b-2 transition shrink-0 cursor-pointer ${
                  active
                    ? "border-teal-700 text-teal-800"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-5 space-y-4">
        {dbHealth && !dbHealth.ok && (
          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex items-start gap-3 text-sm text-rose-950">
            <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs">
              <p className="font-bold text-sm">PostgreSQL database not connected yet</p>
              <p>{dbHealth.error}</p>
              <p className="text-rose-800">
                Set <code className="font-mono bg-rose-100 px-1 rounded">DATABASE_URL</code> in{" "}
                <code className="font-mono bg-rose-100 px-1 rounded">.env.local</code> (Neon /
                Supabase / <code className="font-mono bg-rose-100 px-1 rounded">docker compose up -d</code>)
                and run <code className="font-mono bg-rose-100 px-1 rounded">npm run db:setup</code>.
              </p>
            </div>
          </div>
        )}

        {toast && (
          <div className="fixed bottom-4 right-4 z-50 bg-slate-900 text-white text-xs font-semibold px-4 py-2.5 rounded-xl shadow-lg">
            {toast}
          </div>
        )}

        {tab === "schedule" && (
          <div className="grid grid-cols-1 lg:grid-cols-[310px_1fr] gap-5 items-start">
            <ResourceSidebar
              resources={resources}
              selectedResourceId={selectedResourceId}
              categoryFilter={categoryFilter}
              onCategoryChange={setCategoryFilter}
              onSelect={setSelectedResourceId}
            />

            {selectedResource ? (
              <DayGrid
                resource={selectedResource}
                dateIst={dateIst}
                allocations={allocations}
                freeSlots={freeSlots}
                loading={loadingAvail}
                onDateChange={setDateIst}
                onBookSlot={(startsAtIso, endsAtIso) =>
                  setModalState({ open: true, startsAtIso, endsAtIso })
                }
                onSweepHolds={handleSweepHolds}
                sweeping={sweeping}
              />
            ) : (
              <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
                {dbHealth && !dbHealth.ok
                  ? "Connect PostgreSQL to load campus facilities and live availability."
                  : "Loading campus facilities..."}
              </div>
            )}
          </div>
        )}

        {tab === "bookings" && user && (
          <BookingsList
            bookings={bookings}
            user={user}
            loading={loadingBookings}
            onRefresh={refreshAll}
            showAllToggle
            includeInactive={includeInactive}
            onToggleInactive={() => setIncludeInactive((v) => !v)}
            onlyMine={onlyMine}
            onToggleMine={() => setOnlyMine((v) => !v)}
          />
        )}

        {tab === "lab" && (
          <EdgeCaseLab
            resources={resources}
            dateIst={dateIst}
            onDataMutated={refreshAll}
          />
        )}

        {tab === "admin" && user && (
          <AdminPanel
            user={user}
            resources={resources}
            dateIst={dateIst}
            auditLogs={auditLogs}
            onSwitchToAdmin={() => void switchRole("admin")}
            onDataMutated={refreshAll}
          />
        )}
      </main>

      {selectedResource && (
        <BookingModal
          open={modalState.open}
          onClose={() => setModalState((s) => ({ ...s, open: false }))}
          resource={selectedResource}
          addOnResources={addOnResources}
          dateIst={dateIst}
          initialStartsAtIso={modalState.startsAtIso}
          initialEndsAtIso={modalState.endsAtIso}
          onSuccess={() => refreshAll()}
        />
      )}

      <footer className="border-t border-slate-200 bg-white mt-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <span>
            SlotLock · Built for Lambda Hackathon (Elan &amp; nVision, IIT Hyderabad) · Synthetic
            sample data only
          </span>
          <span className="font-mono">
            EXCLUDE USING gist · tstzrange(&apos;[)&apos;) · 23P01 → 409 Conflict
          </span>
        </div>
      </footer>
    </div>
  );
}
