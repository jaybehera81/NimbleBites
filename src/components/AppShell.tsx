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
  LogIn,
  LogOut,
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
import { errMsg, isSupabaseConfigured } from "@/lib/supabase";
import type { Role } from "@/lib/types";
import { Button, cn, inputClass } from "./ui";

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
  const { ready, user } = useApp();
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();
  useEffect(() => setMobileOpen(false), [pathname]);

  if (!isSupabaseConfigured) {
    return (
      <div className="min-h-screen bg-canvas px-4 py-10">
        <SetupNotice />
      </div>
    );
  }
  if (!ready) return <div className="min-h-screen bg-canvas" />;
  if (!user) {
    return (
      <>
        <SignInScreen />
        <Toaster />
      </>
    );
  }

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
          <RoleGate>{children}</RoleGate>
        </main>
      </div>
      <Toaster />
    </div>
  );
}

// ================================================================== Sign in
function SignInScreen() {
  const { signIn } = useApp();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setLoading(true);
    setError(null);
    try {
      await signIn(email);
      router.replace("/");
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen">
      <div className="hidden w-[420px] shrink-0 flex-col justify-between bg-sidebar p-10 text-white lg:flex">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary">
            <UtensilsCrossed className="h-5 w-5" />
          </div>
          <div>
            <p className="text-lg font-bold tracking-tight">NimbleBites</p>
            <p className="text-[10px] uppercase tracking-[0.14em] text-zinc-400">Night &amp; Mid-Shift Meals</p>
          </div>
        </div>
        <div>
          <p className="text-2xl font-semibold leading-snug">Book the plates you need. Serve every plate you book.</p>
          <ul className="mt-6 space-y-3 text-sm text-zinc-300">
            <li className="flex gap-2"><CalendarCheck className="h-4 w-4 text-violet-300" /> Supervisors book before 11:00 PM IST</li>
            <li className="flex gap-2"><ScanLine className="h-4 w-4 text-violet-300" /> Cafeteria verifies by Employee ID</li>
            <li className="flex gap-2"><LayoutDashboard className="h-4 w-4 text-violet-300" /> Admin tracks food waste daily</li>
          </ul>
        </div>
        <p className="text-xs text-zinc-500">Office cafeteria meal automation</p>
      </div>

      <div className="flex flex-1 items-center justify-center bg-canvas px-4">
        <form onSubmit={submit} className="w-full max-w-sm rounded-2xl border border-line bg-white p-8">
          <div className="mb-6 flex items-center gap-2 lg:hidden">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-white">
              <UtensilsCrossed className="h-5 w-5" />
            </div>
            <p className="text-lg font-bold">NimbleBites</p>
          </div>
          <h1 className="text-xl font-semibold text-zinc-900">Sign in</h1>
          <p className="mt-1 text-sm text-slate-500">Use your work email. You&apos;ll see the screens for your role.</p>
          <label className="mt-6 block">
            <span className="mb-1 block text-xs font-medium text-slate-600">Work email</span>
            <input
              type="email"
              autoFocus
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@company.com"
              className={inputClass}
            />
          </label>
          {error && <p className="mt-2 text-xs text-danger">{error}</p>}
          <Button type="submit" className="mt-5 w-full" size="lg" loading={loading} disabled={!email.trim()} icon={LogIn}>
            Sign in
          </Button>
        </form>
      </div>
    </div>
  );
}

// ==================================================================== Sidebar
function Sidebar({ onClose }: { onClose?: () => void }) {
  const { persona, signOut } = useApp();
  const pathname = usePathname();
  const router = useRouter();
  const tabs = tabsForRole(persona.role);
  const RoleIcon = ROLE_ICONS[persona.role];

  const doSignOut = () => {
    signOut();
    router.replace("/");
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

      {/* Nav — only the tabs this role may use */}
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

      {/* Signed-in user */}
      <div className="m-3 rounded-xl border border-white/10 bg-white/[0.04] p-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold">
            {(persona.name || persona.email).charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-medium">{persona.name}</p>
            <p className="truncate text-[10px] text-zinc-400">{persona.email}</p>
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between">
          <span className="inline-flex items-center gap-1 rounded bg-white/10 px-2 py-0.5 text-[11px] font-medium text-violet-200">
            <RoleIcon className="h-3 w-3" /> {persona.role}
          </span>
          <button onClick={doSignOut} className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-white">
            <LogOut className="h-3.5 w-3.5" /> Sign out
          </button>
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

        {/* Demo cutoff simulator — Admin only */}
        {persona.role === "Admin" && (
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
        )}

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
