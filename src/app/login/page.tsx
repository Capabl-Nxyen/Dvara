"use client";

import Link from "next/link";
import { useState } from "react";
import { useSession } from "@/components/AppShell";
import type { DemoPersonaKey } from "@/lib/types";

type RoleTab = "student" | "faculty" | "security";

const DEMO_ROLES: Record<
  RoleTab,
  {
    label: string;
    personaKey: DemoPersonaKey;
    name: string;
    email: string;
    idCode: string;
    scope: string;
    routeLabel: string;
  }
> = {
  student: {
    label: "Student",
    personaKey: "student",
    name: "Aarav Kulkarni",
    email: "student@example.org",
    idCode: "CS23BTECH1101",
    scope: "Request classrooms, track faculty approval SLA, view 6-digit key codes & strikes.",
    routeLabel: "Room Register (/rooms)",
  },
  faculty: {
    label: "Faculty",
    personaKey: "faculty",
    name: "Dr. Kavita Rao",
    email: "faculty@example.org",
    idCode: "FAC-CSE-04",
    scope: "Review pending room requests naming you, approve or reject with reason.",
    routeLabel: "Faculty Inbox (/requests)",
  },
  security: {
    label: "Security Guard",
    personaKey: "security",
    name: "Security Desk",
    email: "security@example.org",
    idCode: "KEY-DESK-01",
    scope: "Verify 6-digit key code on keypad, hand over brass keys, and log room return condition.",
    routeLabel: "Security Key Desk (/desk)",
  },
};

export default function LoginPage() {
  const { switchPersona, user, loggedOut, logout } = useSession();
  const [selectedTab, setSelectedTab] = useState<RoleTab>("student");
  const [email, setEmail] = useState("");
  const [personaName, setPersonaName] = useState("");
  const [idCode, setIdCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const active = DEMO_ROLES[selectedTab];

  const handleSelectTab = (tab: RoleTab) => {
    setSelectedTab(tab);
    setEmail("");
    setPersonaName("");
    setIdCode("");
    setError(null);
  };

  const handleFillDemo = () => {
    setEmail(active.email);
    setPersonaName(active.name);
    setIdCode(active.idCode);
    setError(null);
  };

  const handleSignIn = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmedEmail = email.trim().toLowerCase();
    const trimmedName = personaName.trim().toLowerCase();
    const trimmedId = idCode.trim().toLowerCase();

    if (!trimmedEmail || !trimmedName || !trimmedId) {
      setError(
        `Please enter the ${active.label} demo credentials or click "Fill Demo Credentials" before signing in.`
      );
      return;
    }

    if (
      trimmedEmail !== active.email.toLowerCase() ||
      trimmedName !== active.name.toLowerCase() ||
      trimmedId !== active.idCode.toLowerCase()
    ) {
      setError(
        `Those credentials don't match the ${active.label} demo account. Click "Fill Demo Credentials" to auto-fill.`
      );
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const result = await switchPersona(active.personaKey);
      if (!result.ok) {
        setError(result.error ?? "Sign in failed. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-96px)] bg-[#FAFAFA] flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-4xl grid grid-cols-1 md:grid-cols-12 border-2 border-[#0B132B] shadow-[6px_6px_0px_#0B132B] rounded-xl overflow-hidden bg-white">
        {/* Left Side — Institutional Notice */}
        <div className="md:col-span-5 bg-[#0B132B] text-white p-7 sm:p-8 flex flex-col justify-between gap-8">
          <div>
            <img
              src="/dvara-logo-light.png"
              alt="Dvara"
              className="h-9 w-auto object-contain"
            />
            <p className="font-mono text-[11px] uppercase tracking-widest text-[#CCFBF1] mt-6">
              IITH Kandi Campus · Estate &amp; Security
            </p>
            <h1 className="mt-2 text-2xl font-bold leading-snug">
              Room &amp; Physical Key Custody Portal
            </h1>
            <p className="mt-3 text-[13.5px] text-white/75 leading-relaxed">
              Every classroom booking enforces faculty approval SLAs, PostgreSQL overlap locks, and a 6-digit security desk key handshake.
            </p>
          </div>

          <div className="border border-white/20 bg-white/5 rounded-lg p-4">
            <p className="font-mono text-[11px] uppercase tracking-wider text-[#FEF3C7] font-bold">
              Demo Environment — Sample Data Active
            </p>
            <p className="mt-1.5 text-[12.5px] text-white/80 leading-relaxed">
              Use the role tabs on the right to switch between Student, Faculty, and Security Guard perspectives in one click.
            </p>
            {!loggedOut && user && (
              <div className="mt-3 pt-3 border-t border-white/15 flex items-center justify-between gap-2 text-[12px]">
                <span className="text-white/90">
                  Signed in: <strong>{user.fullName}</strong>
                </span>
                <button
                  type="button"
                  onClick={logout}
                  className="text-[#FEF3C7] underline underline-offset-4 font-semibold cursor-pointer"
                >
                  Log out
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right Side — Crisp Role Selector Tabs */}
        <form
          onSubmit={(e) => void handleSignIn(e)}
          noValidate
          className="md:col-span-7 p-7 sm:p-8 flex flex-col justify-between gap-6"
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-[#14213D]">Portal Sign In</h2>
              <Link
                href="/"
                className="text-[12.5px] font-bold text-[#525D73] hover:text-[#14213D]"
              >
                &larr; Back to Home
              </Link>
            </div>

            {/* Role Selector Tabs */}
            <div
              role="tablist"
              aria-label="Select portal role"
              className="mt-4 grid grid-cols-3 border-2 border-[#14213D] rounded-lg overflow-hidden"
            >
              {(["student", "faculty", "security"] as RoleTab[]).map((tab) => {
                const isSelected = selectedTab === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => handleSelectTab(tab)}
                    className={`py-2.5 px-2 text-[12.5px] font-bold transition-colors cursor-pointer ${
                      isSelected
                        ? "bg-[#14213D] text-white"
                        : "bg-white text-[#14213D] hover:bg-[#F4EFE6]"
                    }`}
                  >
                    {DEMO_ROLES[tab].label}
                  </button>
                );
              })}
            </div>

            {/* Credentials Form */}
            <div className="mt-5 space-y-3.5">
              <div>
                <label
                  htmlFor="login-email"
                  className="block text-[11.5px] font-bold uppercase tracking-wider text-[#525D73] mb-1"
                >
                  Institutional Email
                </label>
                <input
                  id="login-email"
                  type="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder={active.email}
                  autoComplete="off"
                  className={`w-full px-3.5 py-2.5 rounded-md border text-[14px] font-mono text-[#14213D] bg-white focus:outline-none focus:ring-2 focus:ring-[#14213D]/20 transition-colors ${
                    error && !email.trim()
                      ? "border-[#B42318] bg-[#FEF3F2]"
                      : "border-[#DDD5C7] focus:border-[#14213D]"
                  }`}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="login-persona"
                    className="block text-[11.5px] font-bold uppercase tracking-wider text-[#525D73] mb-1"
                  >
                    Persona
                  </label>
                  <input
                    id="login-persona"
                    type="text"
                    value={personaName}
                    onChange={(e) => {
                      setPersonaName(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder={active.name}
                    autoComplete="off"
                    className={`w-full px-3.5 py-2 rounded-md border text-[13.5px] text-[#14213D] bg-white focus:outline-none focus:ring-2 focus:ring-[#14213D]/20 transition-colors ${
                      error && !personaName.trim()
                        ? "border-[#B42318] bg-[#FEF3F2]"
                        : "border-[#DDD5C7] focus:border-[#14213D]"
                    }`}
                  />
                </div>
                <div>
                  <label
                    htmlFor="login-id-code"
                    className="block text-[11.5px] font-bold uppercase tracking-wider text-[#525D73] mb-1"
                  >
                    ID Code
                  </label>
                  <input
                    id="login-id-code"
                    type="text"
                    value={idCode}
                    onChange={(e) => {
                      setIdCode(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder={active.idCode}
                    autoComplete="off"
                    className={`w-full px-3.5 py-2 rounded-md border text-[13.5px] font-mono text-[#14213D] bg-white focus:outline-none focus:ring-2 focus:ring-[#14213D]/20 transition-colors ${
                      error && !idCode.trim()
                        ? "border-[#B42318] bg-[#FEF3F2]"
                        : "border-[#DDD5C7] focus:border-[#14213D]"
                    }`}
                  />
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="p-3 rounded-md border border-[#B42318]/40 bg-[#FEF3F2] text-[12.5px] font-medium text-[#B42318] flex items-center justify-between gap-3"
                >
                  <span>{error}</span>
                  {email.trim() && personaName.trim() && idCode.trim() && (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleSignIn()}
                      className="shrink-0 px-2.5 py-1 rounded border border-[#B42318] bg-white hover:bg-[#FEE4E2] text-[12px] font-bold text-[#B42318] cursor-pointer disabled:opacity-60"
                    >
                      Retry
                    </button>
                  )}
                </div>
              )}

              <div className="p-3 rounded-md border border-[#DDD5C7] bg-[#F4EFE6] text-[12.5px] text-[#14213D]">
                <span className="font-bold">Access scope:</span> {active.scope}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={handleFillDemo}
              className="min-h-[42px] px-4 py-2 rounded-md border-2 border-[#14213D] bg-white hover:bg-[#F4EFE6] text-[#14213D] text-[13.5px] font-bold cursor-pointer transition-colors"
            >
              Fill Demo Credentials
            </button>

            <button
              type="submit"
              disabled={submitting}
              className="min-h-[42px] flex-1 px-5 py-2 rounded-md bg-[#E84A27] hover:bg-[#CF3D1D] text-white text-[14px] font-bold border-2 border-[#0B132B] shadow-[3px_3px_0px_#0B132B] cursor-pointer transition-colors disabled:opacity-60"
            >
              {submitting ? "Signing in..." : `Sign in as ${active.label} →`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
