"use client";

import {
  CalendarCheck,
  ChefHat,
  CircleAlert,
  CircleCheck,
  CircleX,
  Clock,
  Info,
  LayoutDashboard,
  Lock,
  Menu,
  ScanLine,
  ShieldCheck,
  Unlock,
  Users,
  UtensilsCrossed,
  X,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useApp, type CutoffMode, type ToastTone } from "@/lib/app-context";
import { defaultHrefForRole, tabForPath, tabsForRole, type TabId } from "@/lib/nav";
import { isSupabaseConfigured } from "@/lib/supabase";
import type { Role } from "@/lib/types";
import { cn } from "./ui";

const TAB_ICONS: Record<TabId, LucideIcon> = {
  roster: Users,
  booking: CalendarCheck,
  dashboard: LayoutDashboard,
  counter: ScanLine,
};

const ROLE_ICONS: Record<Role, LucideIcon> = {
  Admin: ShieldCheck,
  Supervisor: Users,
  Cafeteria: ChefHat,
};

// ====================================================================== Shell
export function AppShell({ children }: { children: React.ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();
  useEffect(() => setMobileOpen(false), [pathname]);

  return (
    <div className="flex min-h-screen bg-canvas">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 lg:block">
        <Sidebar />
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-zinc-900/60" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64">
            <Sidebar onClose={() => setMobileOpen(false)} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar onMenu={() => setMobileOpen(true)} />
        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {isSupabaseConfigured ? <RoleGate>{children}</RoleGate> : <SetupNotice />}
        </main>
      </div>
      <Toaster />
    </div>
  );
}

// ==================================================================== Sidebar
function Sidebar({ onClose }: { onClose?: () => void }) {
  const { persona, personas, setPersonaEmail } = useApp();
  const pathname = usePathname();
  const router = useRouter();
  const tabs = tabsForRole(persona.role);

  const switchPersona = (email: string) => {
    const next = personas.find((p) => p.email === email);
    setPersonaEmail(email);
    if (next) {
      const allowed = tabsForRole(next.role).some((t) => pathname.startsWith(t.href));
      if (!allowed) router.push(defaultHrefForRole(next.role));
    }
  };

  return (
    <div className="flex h-full flex-col bg-sidebar text-white">
      {/* Brand */}
      <div className="flex items-center justify-between px-5 pb-6 pt-6">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary">
            <UtensilsCrossed className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[17px] font-bold tracking-tight">NimbleBites</p>
            <p className="text-[10px] uppercase tracking-[0.14em] text-zinc-400">Night &amp; Mid-Shift Meals</p>
          </div>
        </div>
        {onClose && (
          <button onClick={onClose} className="rounded p-1 text-zinc-400 hover:text-white" aria-label="Close menu">
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Nav */}
      <nav className="flex-1 space-y-1 px-3">
        <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-500">Workspace</p>
        {tabs.map((t) => {
          const Icon = TAB_ICONS[t.id];
          const active = pathname === t.href || pathname.startsWith(t.href + "/");
          return (
            <Link
              key={t.id}
              href={t.href}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                active ? "bg-white text-zinc-900 shadow-sm" : "text-white/80 hover:bg-white/10 hover:text-white"
              )}
            >
              <Icon className={cn("h-[18px] w-[18px]", active ? "text-primary" : "text-white/70")} />
              {t.label}
            </Link>
          );
        })}
      </nav>

      {/* Demo persona switcher */}
      <div className="m-3 rounded-xl border border-white/10 bg-white/[0.04] p-3">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-400">Demo Persona</p>
          <span className="rounded bg-warning/20 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-amber-300">
            No password
          </span>
        </div>
        <div className="space-y-1">
          {personas.map((p) => {
            const Icon = ROLE_ICONS[p.role];
            const active = p.email === persona.email;
            return (
              <button
                key={p.email}
                onClick={() => switchPersona(p.email)}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors",
                  active ? "bg-primary text-white" : "text-white/80 hover:bg-white/10"
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium">{p.name}</span>
                  <span className={cn("block truncate text-[10px]", active ? "text-violet-200" : "text-zinc-500")}>
                    {p.email}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ===================================================================== TopBar
const MODES: { id: CutoffMode; label: string }[] = [
  { id: "auto", label: "Auto IST" },
  { id: "before", label: "Before 3 PM" },
  { id: "after", label: "After 3 PM" },
];

function TopBar({ onMenu }: { onMenu: () => void }) {
  const { ist, isAfterCutoff, cutoffMode, setCutoffMode, persona } = useApp();
  const pathname = usePathname();
  const tab = tabForPath(pathname);
  const RoleIcon = ROLE_ICONS[persona.role];

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-white/90 backdrop-blur">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-6 lg:px-8">
        <button onClick={onMenu} className="rounded-md p-1.5 text-zinc-600 hover:bg-slate-100 lg:hidden" aria-label="Open menu">
          <Menu className="h-5 w-5" />
        </button>

        <div className="min-w-0 flex-1">
          <h1 className="truncate text-lg font-semibold text-zinc-900">{tab?.label ?? "NimbleBites"}</h1>
          <p className="hidden truncate text-xs text-slate-500 sm:block">{tab?.description}</p>
        </div>

        {/* IST clock + cutoff status */}
        <div className="flex items-center gap-2 rounded-lg border border-line bg-canvas px-3 py-1.5">
          <Clock className="h-4 w-4 text-info" />
          <span className="font-mono text-sm tabular-nums text-zinc-800">{ist ? ist.timeLabel : "--:--:--"}</span>
          <span className="text-[10px] font-semibold text-slate-400">IST</span>
          <span
            className={cn(
              "ml-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold",
              isAfterCutoff ? "bg-danger-soft text-rose-700" : "bg-success-soft text-emerald-700"
            )}
          >
            {isAfterCutoff ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
            {isAfterCutoff ? "Locked" : "Open"}
          </span>
        </div>

        {/* Demo cutoff simulator */}
        <div className="flex items-center gap-2">
          <span className="hidden text-[10px] font-semibold uppercase tracking-wider text-slate-400 xl:inline">
            Cutoff Simulator
          </span>
          <div className="flex rounded-lg border border-line bg-canvas p-0.5" role="radiogroup" aria-label="Demo cutoff simulator">
            {MODES.map((m) => (
              <button
                key={m.id}
                role="radio"
                aria-checked={cutoffMode === m.id}
                onClick={() => setCutoffMode(m.id)}
                className={cn(
                  "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                  cutoffMode === m.id ? "bg-white text-primary shadow-sm ring-1 ring-line" : "text-slate-500 hover:text-zinc-800"
                )}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <div className="hidden items-center gap-2 rounded-lg bg-primary-soft px-2.5 py-1.5 text-xs font-semibold text-violet-700 md:flex">
          <RoleIcon className="h-3.5 w-3.5" />
          {persona.role}
        </div>
      </div>
    </header>
  );
}

// =================================================================== RoleGate
/** Blocks rendering of a tab the current persona may not see, and redirects. */
function RoleGate({ children }: { children: React.ReactNode }) {
  const { persona, ready } = useApp();
  const pathname = usePathname();
  const router = useRouter();
  const tab = tabForPath(pathname);
  const allowed = !tab || tab.roles.includes(persona.role);

  useEffect(() => {
    if (ready && tab && !allowed) router.replace(defaultHrefForRole(persona.role));
  }, [ready, tab, allowed, persona.role, router]);

  if (!ready) return null;
  if (!allowed) {
    return (
      <div className="mx-auto mt-16 max-w-md rounded-xl border border-line bg-white p-8 text-center">
        <Lock className="mx-auto h-8 w-8 text-slate-400" />
        <p className="mt-3 text-sm font-medium text-zinc-800">This area isn&apos;t available for the {persona.role} role.</p>
        <p className="mt-1 text-xs text-slate-500">Redirecting…</p>
      </div>
    );
  }
  return <>{children}</>;
}

// =================================================================== Toaster
const TOAST_STYLE: Record<ToastTone, { icon: LucideIcon; ring: string; iconColor: string; bar: string }> = {
  success: { icon: CircleCheck, ring: "border-emerald-200", iconColor: "text-success", bar: "bg-success" },
  warning: { icon: CircleAlert, ring: "border-amber-200", iconColor: "text-warning", bar: "bg-warning" },
  danger: { icon: CircleX, ring: "border-rose-200", iconColor: "text-danger", bar: "bg-danger" },
  info: { icon: Info, ring: "border-blue-200", iconColor: "text-info", bar: "bg-info" },
};

function Toaster() {
  const { toasts, dismissToast } = useApp();
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2" aria-live="polite">
      {toasts.map((t) => {
        const s = TOAST_STYLE[t.tone];
        const Icon = s.icon;
        return (
          <div
            key={t.id}
            className={cn("toast-in pointer-events-auto relative overflow-hidden rounded-xl border bg-white shadow-lg", s.ring)}
          >
            <span className={cn("absolute inset-y-0 left-0 w-1", s.bar)} />
            <div className="flex items-start gap-3 py-3 pl-4 pr-3">
              <Icon className={cn("mt-0.5 h-5 w-5 shrink-0", s.iconColor)} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-zinc-900">{t.title}</p>
                {t.description && <p className="mt-0.5 text-xs text-slate-500">{t.description}</p>}
              </div>
              <button onClick={() => dismissToast(t.id)} className="rounded p-0.5 text-slate-400 hover:text-slate-600" aria-label="Dismiss">
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ================================================================ SetupNotice
function SetupNotice() {
  return (
    <div className="mx-auto mt-10 max-w-2xl rounded-xl border border-line bg-white p-8">
      <h2 className="text-lg font-semibold text-zinc-900">Connect Supabase to get started</h2>
      <ol className="mt-4 list-decimal space-y-2 pl-5 text-sm text-zinc-700">
        <li>
          In Supabase, open <b>SQL Editor</b> and run <code className="rounded bg-slate-100 px-1">supabase/schema.sql</code>, then{" "}
          <code className="rounded bg-slate-100 px-1">supabase/seed.sql</code>.
        </li>
        <li>
          Copy <code className="rounded bg-slate-100 px-1">.env.local.example</code> to{" "}
          <code className="rounded bg-slate-100 px-1">.env.local</code> and fill in your project URL and anon key (Project Settings → API).
        </li>
        <li>
          Restart <code className="rounded bg-slate-100 px-1">npm run dev</code>.
        </li>
      </ol>
    </div>
  );
}
