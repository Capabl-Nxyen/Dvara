"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, ArrowRight, GraduationCap, KeyRound, Sparkles, UserCheck } from "lucide-react";
import { useSession } from "@/components/AppShell";
import type { DemoPersonaKey } from "@/lib/types";

type RoleTab = "student" | "faculty" | "security";

const DEMO_ROLES: Record<
  RoleTab,
  {
    label: string;
    shortLabel: string;
    personaKey: DemoPersonaKey;
    name: string;
    email: string;
    idCode: string;
    scope: string;
    routeLabel: string;
    icon: typeof GraduationCap;
  }
> = {
  student: {
    label: "Student",
    shortLabel: "Student",
    personaKey: "student",
    name: "Aarav Kulkarni",
    email: "student@example.org",
    idCode: "CS23BTECH1101",
    scope: "Book classrooms, track faculty approval, and view your 6-digit key code.",
    routeLabel: "Room Register",
    icon: GraduationCap,
  },
  faculty: {
    label: "Faculty",
    shortLabel: "Faculty",
    personaKey: "faculty",
    name: "Dr. Kavita Rao",
    email: "faculty@example.org",
    idCode: "FAC-CSE-04",
    scope: "Review room requests naming you and approve or reject with a reason.",
    routeLabel: "Faculty Inbox",
    icon: UserCheck,
  },
  security: {
    label: "Security Guard",
    shortLabel: "Security",
    personaKey: "security",
    name: "Security Desk",
    email: "security@example.org",
    idCode: "KEY-DESK-01",
    scope: "Verify 6-digit pickup codes, hand over keys, and log return condition.",
    routeLabel: "Key Desk",
    icon: KeyRound,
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
        `Enter the ${active.label} demo credentials or tap "Auto-fill" above to sign in.`
      );
      return;
    }

    if (
      trimmedEmail !== active.email.toLowerCase() ||
      trimmedName !== active.name.toLowerCase() ||
      trimmedId !== active.idCode.toLowerCase()
    ) {
      setError(
        `Those credentials don't match the ${active.label} demo account. Tap "Auto-fill" to populate them.`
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
    <div className="min-h-[calc(100vh-96px)] bg-gradient-to-b from-[#FAFAFA] via-[#F4F5F7] to-[#FAFAFA] flex flex-col items-center justify-center px-4 py-8 sm:py-12">
      <div className="w-full max-w-[460px] space-y-5">
        {/* Top back link */}
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#64748B] hover:text-[#0B132B] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to home</span>
        </Link>

        {/* Main clean card */}
        <div className="bg-white border border-[#E2E8F0] rounded-2xl shadow-xl shadow-slate-200/60 p-6 sm:p-8 space-y-6">
          {/* Header */}
          <div className="text-center space-y-2">
            <img
              src="/dvara-logo.png"
              alt="Dvara"
              className="h-8 w-auto object-contain mx-auto"
            />
            <h1 className="text-[24px] font-black tracking-tight text-[#0B132B] pt-1">
              Portal sign in
            </h1>
            <p className="text-[14px] text-[#64748B] leading-relaxed">
              Choose your role to open {active.routeLabel.toLowerCase()}.
            </p>
          </div>

          {/* Segmented role switcher */}
          <div
            role="tablist"
            aria-label="Select portal role"
            className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#F1F5F9] border border-[#E2E8F0]"
          >
            {(["student", "faculty", "security"] as RoleTab[]).map((tab) => {
              const isSelected = selectedTab === tab;
              const Icon = DEMO_ROLES[tab].icon;
              return (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => handleSelectTab(tab)}
                  className={`min-h-[42px] px-2 rounded-lg text-[12.5px] font-bold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    isSelected
                      ? "bg-white text-[#0B132B] shadow-sm border border-[#E2E8F0]"
                      : "text-[#64748B] hover:text-[#0B132B]"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{DEMO_ROLES[tab].shortLabel}</span>
                </button>
              );
            })}
          </div>

          {/* One-tap demo helper */}
          <div className="w-full min-w-0 flex items-center justify-between gap-3 rounded-xl bg-[#FFF7ED] border border-[#FED7AA] px-3.5 py-3">
            <div className="flex-1 min-w-0">
              <p className="text-[12px] font-bold text-[#9A3412] flex items-center gap-1.5 truncate">
                <Sparkles className="w-3.5 h-3.5 shrink-0 text-[#E84A27]" />
                <span className="truncate">Demo {active.label} account</span>
              </p>
              <p className="text-[11.5px] text-[#9A3412]/80 truncate mt-0.5">
                {active.scope}
              </p>
            </div>
            <button
              type="button"
              onClick={handleFillDemo}
              className="shrink-0 min-h-[34px] px-3 rounded-lg bg-[#E84A27] hover:bg-[#CF3D1D] text-white text-[12px] font-bold transition-colors cursor-pointer"
            >
              Auto-fill
            </button>
          </div>

          {/* Form */}
          <form onSubmit={(e) => void handleSignIn(e)} noValidate className="space-y-4">
            <div>
              <label
                htmlFor="login-email"
                className="block text-[12px] font-semibold text-[#334155] mb-1.5"
              >
                Institutional email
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
                className={`w-full min-h-[44px] px-3.5 rounded-xl border text-[15px] sm:text-[14px] font-mono text-[#0B132B] bg-white placeholder:text-[#94A3B8] focus:outline-none focus:ring-4 transition-all ${
                  error && !email.trim()
                    ? "border-[#B42318] bg-[#FEF3F2] focus:ring-[#B42318]/10"
                    : "border-[#CBD5E1] focus:border-[#E84A27] focus:ring-[#E84A27]/12"
                }`}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label
                  htmlFor="login-persona"
                  className="block text-[12px] font-semibold text-[#334155] mb-1.5"
                >
                  Full name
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
                  className={`w-full min-h-[44px] px-3.5 rounded-xl border text-[15px] sm:text-[14px] text-[#0B132B] bg-white placeholder:text-[#94A3B8] focus:outline-none focus:ring-4 transition-all ${
                    error && !personaName.trim()
                      ? "border-[#B42318] bg-[#FEF3F2] focus:ring-[#B42318]/10"
                      : "border-[#CBD5E1] focus:border-[#E84A27] focus:ring-[#E84A27]/12"
                  }`}
                />
              </div>
              <div>
                <label
                  htmlFor="login-id-code"
                  className="block text-[12px] font-semibold text-[#334155] mb-1.5"
                >
                  ID code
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
                  className={`w-full min-h-[44px] px-3.5 rounded-xl border text-[15px] sm:text-[14px] font-mono text-[#0B132B] bg-white placeholder:text-[#94A3B8] focus:outline-none focus:ring-4 transition-all ${
                    error && !idCode.trim()
                      ? "border-[#B42318] bg-[#FEF3F2] focus:ring-[#B42318]/10"
                      : "border-[#CBD5E1] focus:border-[#E84A27] focus:ring-[#E84A27]/12"
                  }`}
                />
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="p-3.5 rounded-xl border border-[#B42318]/30 bg-[#FEF3F2] text-[13px] font-medium text-[#B42318] flex items-center justify-between gap-3"
              >
                <span>{error}</span>
                {email.trim() && personaName.trim() && idCode.trim() && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleSignIn()}
                    className="shrink-0 px-2.5 py-1 rounded-lg border border-[#B42318] bg-white hover:bg-[#FEE4E2] text-[12px] font-bold text-[#B42318] cursor-pointer disabled:opacity-60"
                  >
                    Retry
                  </button>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[48px] px-5 rounded-xl bg-[#0B132B] hover:bg-[#1E293B] text-white text-[15px] font-bold inline-flex items-center justify-center gap-2 transition-colors shadow-sm cursor-pointer disabled:opacity-60"
            >
              <span>{submitting ? "Signing in…" : `Sign in as ${active.label}`}</span>
              {!submitting && <ArrowRight className="w-4 h-4" />}
            </button>
          </form>

          {/* Existing session indicator */}
          {!loggedOut && user && (
            <div className="pt-4 border-t border-[#E2E8F0] flex items-center justify-between gap-2 text-[12.5px] text-[#64748B]">
              <span>
                Currently signed in as <strong className="text-[#0B132B]">{user.fullName}</strong>
              </span>
              <button
                type="button"
                onClick={logout}
                className="font-semibold text-[#E84A27] hover:underline underline-offset-4 cursor-pointer"
              >
                Sign out
              </button>
            </div>
          )}
        </div>

        <p className="text-center text-[12px] text-[#94A3B8]">
          Demo environment · Synthetic <span className="font-mono">@example.org</span> accounts
        </p>
      </div>
    </div>
  );
}
