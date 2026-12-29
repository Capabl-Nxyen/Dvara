import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Notices",
  description: "Booking approvals, rejections, room moves, admin releases, strikes, and overdue key notices.",
};

export default function NoticesLayout({ children }: { children: React.ReactNode }) {
  return children;
}
