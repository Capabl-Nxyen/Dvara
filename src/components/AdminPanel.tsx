"use client";

import { useState } from "react";
import { AlertTriangle, RefreshCw, ScrollText, ShieldAlert, Wrench } from "lucide-react";
import { formatIstRange, istToIso } from "@/lib/time";
import type { AuditLogEntry, Resource, SessionUser } from "@/lib/types";

interface AdminPanelProps {
  user: SessionUser;
  resources: Resource[];
  dateIst: string;
  auditLogs: AuditLogEntry[];
  onSwitchToAdmin: () => void;
  onDataMutated: () => void;
}

export function AdminPanel({
  user,
  resources,
  dateIst,
  auditLogs,
  onSwitchToAdmin,
  onDataMutated,
}: AdminPanelProps) {
  const [resourceId, setResourceId] = useState(resources[0]?.id ?? "");
  const [startHHMM, setStartHHMM] = useState("18:00");
  const [endHHMM, setEndHHMM] = useState("20:00");
  const [reason, setReason] = useState("Emergency court lighting maintenance");
  const [displaceExisting, setDisplaceExisting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [sweeping, setSweeping] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "warn" | "err";
    text: string;
    displaced?: Array<{ id: string; purpose: string; userName: string; startsAt: string; endsAt: string }>;
  } | null>(null);

  async function handleResetDemo() {
    setResetting(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/reset-demo", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error ?? "Demo reset failed." });
        return;
      }
      setFeedback({
        type: "ok",
        text: `Reset demo data complete — ${data.bookings} bookings re-seeded relative to today (IST).`,
      });
      onDataMutated();
    } finally {
      setResetting(false);
    }
  }

  async function handleSweep() {
    setSweeping(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/sweep-holds", { method: "POST" });
      const data = await res.json();
      setFeedback({
        type: "ok",
        text: `Hold sweeper finished — released ${data.sweptCount ?? 0} expired tentative hold(s).`,
      });
      onDataMutated();
    } finally {
      setSweeping(false);
    }
  }

  async function handleMaintenanceSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/maintenance-block", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          resourceId,
          startsAt: istToIso(dateIst, startHHMM),
          endsAt: istToIso(dateIst, endHHMM),
          reason,
          displaceExisting,
        }),
      });
      const data = await res.json();

      if (res.status === 409 && data.displacedBookings) {
        setFeedback({
          type: "warn",
          text: data.error,
          displaced: data.displacedBookings,
        });
        return;
      }
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error ?? "Maintenance override failed." });
        return;
      }

      setFeedback({
        type: "ok",
        text: `Maintenance block active! Displaced ${data.displacedBookings?.length ?? 0} booking(s) and logged audit record.`,
        displaced: data.displacedBookings,
      });
      onDataMutated();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      {user.role !== "admin" && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-amber-950">
            <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>
              You are currently viewing as <strong>{user.role.replace("_", " ")}</strong>. Maintenance
              overrides require the <strong>Admin</strong> role (enforced server-side).
            </span>
          </div>
          <button
            type="button"
            onClick={onSwitchToAdmin}
            className="shrink-0 text-xs font-semibold px-3 py-1.5 rounded-lg bg-amber-600 text-white hover:bg-amber-700 cursor-pointer"
          >
            Switch to Admin Persona
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Maintenance Override Form */}
        <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-orange-50 border border-orange-200 text-orange-700">
              <Wrench className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Maintenance Block & Override</h3>
              <p className="text-xs text-slate-500">
                Flags displaced bookings cleanly instead of silently deleting them.
              </p>
            </div>
          </div>

          <form onSubmit={handleMaintenanceSubmit} className="space-y-3">
            <label className="block">
              <span className="text-xs font-semibold text-slate-700">Facility</span>
              <select
                value={resourceId}
                onChange={(e) => setResourceId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                {resources.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs font-semibold text-slate-700">Start ({dateIst} IST)</span>
                <input
                  type="time"
                  value={startHHMM}
                  onChange={(e) => setStartHHMM(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </label>
              <label className="block">
                <span className="text-xs font-semibold text-slate-700">End ({dateIst} IST)</span>
                <input
                  type="time"
                  value={endHHMM}
                  onChange={(e) => setEndHHMM(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </label>
            </div>

            <label className="block">
              <span className="text-xs font-semibold text-slate-700">Reason</span>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                required
              />
            </label>

            <label className="flex items-start gap-2 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-xl p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={displaceExisting}
                onChange={(e) => setDisplaceExisting(e.target.checked)}
                className="mt-0.5 rounded"
              />
              <span>
                <strong>Displace conflicting bookings</strong> — cancel overlapping bookings inside
                the same transaction and record the override reason for re-homing.
              </span>
            </label>

            <button
              type="submit"
              disabled={submitting || user.role !== "admin"}
              className="w-full py-2.5 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 disabled:opacity-45 cursor-pointer"
            >
              {submitting ? "Applying override..." : "Insert Maintenance Block"}
            </button>
          </form>

          {feedback && (
            <div
              className={`rounded-xl p-3 text-xs border space-y-2 ${
                feedback.type === "ok"
                  ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                  : feedback.type === "warn"
                    ? "bg-amber-50 border-amber-200 text-amber-950"
                    : "bg-rose-50 border-rose-200 text-rose-900"
              }`}
            >
              <p className="font-semibold flex items-start gap-1.5">
                {feedback.type === "warn" && <AlertTriangle className="w-4 h-4 shrink-0" />}
                {feedback.text}
              </p>
              {feedback.displaced && feedback.displaced.length > 0 && (
                <ul className="space-y-1 pl-4 list-disc text-[11px]">
                  {feedback.displaced.map((d) => (
                    <li key={d.id}>
                      <strong>{d.purpose}</strong> ({d.userName}) —{" "}
                      {formatIstRange(d.startsAt, d.endsAt)}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>

        {/* Hold Sweeper & Governance Notes */}
        <section className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-teal-50 border border-teal-200 text-teal-700">
                <RefreshCw className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">Tentative Hold Expiry Sweeper</h3>
                <p className="text-xs text-slate-500">
                  Manual trigger matching pg_cron / opportunistic pre-insert sweeping.
                </p>
              </div>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              PostgreSQL forbids non-immutable functions like{" "}
              <code className="font-mono bg-slate-100 px-1 rounded">now()</code> inside an exclusion
              constraint&apos;s partial predicate. SlotLock pairs an indexed sweeper with
              opportunistic clearing inside <code className="font-mono">POST /api/bookings</code>.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                disabled={sweeping}
                onClick={handleSweep}
                className="w-full py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                {sweeping ? "Sweeping expired holds..." : "Run Sweep Now"}
              </button>
              <button
                type="button"
                disabled={resetting}
                onClick={handleResetDemo}
                className="w-full py-2 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              >
                {resetting ? "Resetting..." : "Reset demo data"}
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
            <h3 className="text-sm font-bold text-slate-900 mb-2">
              Honest Limits & Governance Rule
            </h3>
            <ul className="space-y-1.5 text-xs text-slate-600 list-disc pl-4 leading-relaxed">
              <li>
                <strong>Split-brain risk:</strong> DB guarantees cannot stop an admin from promising
                a court in a WhatsApp DM. Policy: unlogged DMs never hold inventory.
              </li>
              <li>
                <strong>Physical squatting:</strong> GiST stops overlapping writes, not overstays —
                check-in + staff no-show release bridge reality.
              </li>
              <li>
                <strong>10× contention:</strong> Plain INSERTs raising 23P01 degrade under flash
                crowds; migrate to <code className="font-mono">ON CONFLICT DO NOTHING</code> +
                staggered slot-release windows.
              </li>
            </ul>
          </div>
        </section>
      </div>

      {/* Audit Log */}
      <section className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <span className="inline-flex items-center gap-2 text-sm font-bold text-slate-900">
            <ScrollText className="w-4 h-4 text-slate-500" />
            Immutable Audit Log
          </span>
          <span className="text-xs text-slate-400">{auditLogs.length} recent events</span>
        </div>

        <div className="divide-y divide-slate-100 max-h-[340px] overflow-y-auto">
          {auditLogs.length === 0 ? (
            <p className="p-5 text-xs text-slate-500">No audit events recorded yet.</p>
          ) : (
            auditLogs.map((log) => (
              <div key={log.id} className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono font-semibold text-slate-800">{log.action}</span>
                    {log.sqlstate && (
                      <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-100 text-rose-800">
                        SQLSTATE {log.sqlstate}
                      </span>
                    )}
                    <span className="text-slate-400">· {log.actorName}</span>
                  </div>
                  <p className="text-slate-600 mt-0.5">{log.detail}</p>
                </div>
                <span className="font-mono text-[11px] text-slate-400 shrink-0">
                  {new Date(log.createdAt).toLocaleTimeString("en-IN", { hour12: false })} IST
                </span>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
