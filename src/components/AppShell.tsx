"use client";

import {
  CalendarCheck,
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
  Unlock,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useApp, type ToastTone } from "@/lib/app-context";
import { defaultHrefForRole, tabForPath, tabsForRole, type TabId } from "@/lib/nav";
import { errMsg, isSupabaseConfigured } from "@/lib/supabase";
import { Button, cn, inputClass } from "./ui";

const TAB_ICONS: Record<TabId, LucideIcon> = {
  roster: Users,
  booking: CalendarCheck,
  dashboard: LayoutDashboard,
  counter: ScanLine,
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
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 lg:block">
        <Sidebar />
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-sidebar/70" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-60">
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
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4">
      <form onSubmit={submit} className="w-full max-w-sm rounded-2xl border border-line bg-white p-8">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/nimblebites.png" alt="NimbleBites" className="mb-8 h-10 w-auto" />
        <label className="block">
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
  );
}

// ==================================================================== Sidebar
function Sidebar({ onClose }: { onClose?: () => void }) {
  const { persona, signOut } = useApp();
  const pathname = usePathname();
  const router = useRouter();
  const tabs = tabsForRole(persona.role);

  const doSignOut = () => {
    signOut();
    router.replace("/");
  };

  return (
    <div className="flex h-full flex-col bg-sidebar text-white">
      <div className="flex items-center justify-between px-5 pb-8 pt-6">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/nimblebites-white.png" alt="NimbleBites" className="h-9 w-auto" />
        {onClose && (
          <button onClick={onClose} className="rounded p-1 text-white/60 hover:text-white" aria-label="Close menu">
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      <nav className="flex-1 space-y-1 px-3">
        {tabs.map((t) => {
          const Icon = TAB_ICONS[t.id];
          const active = pathname === t.href || pathname.startsWith(t.href + "/");
          return (
            <Link
              key={t.id}
              href={t.href}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                active ? "bg-white text-sidebar shadow-sm" : "text-white/80 hover:bg-sidebar-hover hover:text-white"
              )}
            >
              <Icon className={cn("h-[18px] w-[18px]", active ? "text-primary" : "text-white/70")} />
              {t.label}
            </Link>
          );
        })}
      </nav>

      <div className="m-3 rounded-xl border border-sidebar-line bg-sidebar-hover/60 p-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold">
            {(persona.name || persona.email).charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-medium">{persona.name}</p>
            <p className="truncate text-[11px] text-white/50">{persona.role}</p>
          </div>
          <button onClick={doSignOut} className="rounded-md p-1.5 text-white/60 hover:bg-sidebar-line hover:text-white" aria-label="Sign out" title="Sign out">
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

// ===================================================================== TopBar
function TopBar({ onMenu }: { onMenu: () => void }) {
  const { ist, isAfterCutoff } = useApp();
  const pathname = usePathname();
  const tab = tabForPath(pathname);

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-white/90 backdrop-blur">
      <div className="flex items-center gap-4 px-4 py-3 sm:px-6 lg:px-8">
        <button onClick={onMenu} className="rounded-md p-1.5 text-zinc-600 hover:bg-slate-100 lg:hidden" aria-label="Open menu">
          <Menu className="h-5 w-5" />
        </button>
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold text-zinc-900">{tab?.label ?? ""}</h1>
        <div className="flex items-center gap-2 rounded-lg border border-line bg-canvas px-3 py-1.5">
          <Clock className="h-4 w-4 text-primary" />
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
      </div>
    </header>
  );
}

// =================================================================== RoleGate
/** Blocks rendering of a tab the current user may not see, and redirects. */
function RoleGate({ children }: { children: React.ReactNode }) {
  const { persona, ready } = useApp();
  const pathname = usePathname();
  const router = useRouter();
  const tab = tabForPath(pathname);
  const allowed = !tab || tab.roles.includes(persona.role);

  useEffect(() => {
    if (ready && tab && !allowed) router.replace(defaultHrefForRole(persona.role));
  }, [ready, tab, allowed, persona.role, router]);

  if (!ready || !allowed) return null;
  return <>{children}</>;
}

// =================================================================== Toaster
const TOAST_STYLE: Record<ToastTone, { icon: LucideIcon; ring: string; iconColor: string; bar: string }> = {
  success: { icon: CircleCheck, ring: "border-emerald-200", iconColor: "text-success", bar: "bg-success" },
  warning: { icon: CircleAlert, ring: "border-amber-200", iconColor: "text-warning", bar: "bg-warning" },
  danger: { icon: CircleX, ring: "border-rose-200", iconColor: "text-danger", bar: "bg-danger" },
  info: { icon: Info, ring: "border-teal-200", iconColor: "text-info", bar: "bg-info" },
};

function Toaster() {
  const { toasts, dismissToast } = useApp();
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2" aria-live="polite">
      {toasts.map((t) => {
        const s = TOAST_STYLE[t.tone];
        const Icon = s.icon;
        return (
          <div key={t.id} className={cn("toast-in pointer-events-auto relative overflow-hidden rounded-xl border bg-white shadow-lg", s.ring)}>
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
      <h2 className="text-lg font-semibold text-zinc-900">Supabase is not configured</h2>
      <p className="mt-2 text-sm text-zinc-700">
        Set <code className="rounded bg-slate-100 px-1">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
        <code className="rounded bg-slate-100 px-1">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>, then restart or redeploy.
      </p>
    </div>
  );
}
