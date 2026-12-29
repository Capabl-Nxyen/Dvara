import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SlotLock — Campus Shared Resource Booking",
  description:
    "Concurrency-safe sports court, room, and lab equipment booking powered by PostgreSQL EXCLUDE USING gist.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="font-sans min-h-screen bg-[#f6f7f9] text-[#0f172a]">
        {children}
      </body>
    </html>
  );
}
