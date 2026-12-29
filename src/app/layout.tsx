import type { Metadata, Viewport } from "next";
import { Atkinson_Hyperlegible_Next } from "next/font/google";
import { AppShell } from "@/components/AppShell";
import "./globals.css";

const atkinson = Atkinson_Hyperlegible_Next({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-atkinson",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Rooms — SlotLock",
    template: "%s — SlotLock",
  },
  description:
    "Lecture-hall classroom register with faculty approval, 6-digit key custody, and conflict-free scheduling.",
  openGraph: {
    title: "SlotLock — Campus room register",
    description:
      "Book a lecture-hall classroom from request through faculty approval and Security Desk key return.",
    type: "website",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#17352E",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={atkinson.variable}>
      <body className="font-sans bg-paper text-board min-h-screen flex flex-col">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
