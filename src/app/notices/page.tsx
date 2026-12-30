"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "@/components/AppShell";
import { noticeTargetPath } from "@/lib/notice-templates";
import { formatIstDateLabel, formatIstTime12, todayIstDate } from "@/lib/time";
import type { NoticeKind, NoticeView } from "@/lib/types";

function kindLabel(kind: NoticeKind): string {
  switch (kind) {
    case "request_made":
      return "Request";
    case "approved":
      return "Approved";
    case "rejected":
      return "Rejected";
    case "expired":
      return "Expired";
    case "released":
      return "Released";
    case "moved":
      return "Moved";
    case "strike_added":
      return "Strike";
    case "key_overdue":
      return "Overdue";
  }
}

export default function NoticesPage() {
  const router = useRouter();
  const { user, notify, refreshKey, bumpRefresh } = useSession();
  const [notices, setNotices] = useState<NoticeView[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadNotices = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setError(null);
    }
    try {
      const res = await fetch("/api/notices", { cache: "no-store" });
      if (!res.ok) {
        if (!silent) {
          const d = await res.json().catch(() => ({}));
          setError(d.error ?? `Could not load notices (HTTP ${res.status}).`);
        }
        return;
      }
      const data = await res.json();
      setNotices(Array.isArray(data.notices) ? data.notices : []);
      setUnreadCount(typeof data.unreadCount === "number" ? data.unreadCount : 0);
    } catch (err) {
      if (!silent) {
        setError(err instanceof Error ? err.message : "Could not load notices.");
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadNotices(false);
  }, [loadNotices, refreshKey]);

  // Fast 3-second silent refresh while visible so notices arrive immediately
  useEffect(() => {
    const id = window.setInterval(() => {
      if (!document.hidden) void loadNotices(true);
    }, 3_000);
    return () => window.clearInterval(id);
  }, [loadNotices]);

  async function openNotice(n: NoticeView) {
    if (!n.readAt) {
      await fetch(`/api/notices/${n.id}/read`, { method: "POST" }).catch(() => {});
      bumpRefresh();
    }
    router.push(noticeTargetPath(n.kind, n.bookingId));
  }

  async function markAllRead() {
    setBusy(true);
    try {
      const res = await fetch("/api/notices", { method: "POST" });
      if (!res.ok) {
        notify("Could not update notices.", "alert");
        return;
      }
      notify("All notices marked read");
      bumpRefresh();
      void loadNotices();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[34px] font-bold leading-tight text-board">Notices</h1>
          <p className="text-[15px] text-board/75 mt-1">
            {user ? `Updates for ${user.fullName}.` : "Your booking updates."}
          </p>
        </div>

        {unreadCount > 0 && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void markAllRead()}
            className="min-h-[44px] px-4 radius border border-board bg-sheet text-board text-[15px] font-semibold cursor-pointer active:opacity-80 disabled:opacity-50"
          >
            Mark all read
          </button>
        )}
      </div>

      {error && (
        <div className="border border-alert text-alert bg-sheet radius p-4 text-[15px] flex flex-wrap items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadNotices()}
            className="min-h-[44px] px-4 radius border border-alert bg-sheet text-alert font-semibold cursor-pointer"
          >
            Try again
          </button>
        </div>
      )}

      {loading ? (
        <div className="border-t border-b border-line bg-sheet divide-y divide-line" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="p-4 space-y-2">
              <div className="skeleton h-4 w-32" />
              <div className="skeleton h-5 w-3/4 max-w-[460px]" />
            </div>
          ))}
        </div>
      ) : notices.length === 0 ? (
        <div className="border border-line bg-sheet p-6 space-y-2 max-w-[70ch]">
          <p className="text-[17px] font-semibold">No notices yet.</p>
          <p className="text-[15px] text-board/75">
            Requests, approvals, moves, releases, strikes, and overdue key alerts appear here as they happen.
          </p>
        </div>
      ) : (
        <div className="border-t border-b border-line bg-sheet divide-y divide-line">
          {notices.map((n) => {
            const unread = !n.readAt;
            const dateStr = formatIstDateLabel(todayIstDate(new Date(n.createdAt)));
            const timeStr = formatIstTime12(n.createdAt);
            return (
              <button
                key={n.id}
                type="button"
                onClick={() => void openNotice(n)}
                className={`w-full text-left p-4 space-y-1.5 cursor-pointer hover:bg-paper/70 active:bg-paper ${
                  unread ? "border-l-4 border-l-brass bg-paper/40" : ""
                }`}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-[13px]">
                  <span className="flex items-center gap-2">
                    <span
                      className={`px-2 py-0.5 border font-semibold ${
                        n.kind === "strike_added" || n.kind === "key_overdue" || n.kind === "rejected" || n.kind === "released"
                          ? "border-alert text-alert bg-sheet"
                          : n.kind === "moved" || n.kind === "request_made"
                            ? "border-brass text-brass bg-sheet"
                            : "border-board text-board bg-sheet"
                      }`}
                    >
                      {kindLabel(n.kind)}
                    </span>
                    <span className={unread ? "font-semibold text-brass" : "text-board/75"}>
                      {unread ? "Unread" : "Read"}
                    </span>
                  </span>
                  <span className="text-board/75 tabular">
                    {dateStr}, {timeStr}
                  </span>
                </div>
                <p className={`text-[15px] max-w-[70ch] ${unread ? "font-semibold text-board" : "text-board/80"}`}>
                  {n.text}
                </p>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
