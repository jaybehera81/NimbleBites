"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { fetchAppRoles, findAppUser } from "./data";
import { getIST, isPastCutoff, type ISTInfo } from "./ist";
import { isSupabaseConfigured } from "./supabase";
import type { AppRole, Role } from "./types";

// ------------------------------------------------------------------ users
export interface Persona {
  email: string;
  name: string;
  role: Role;
}

/** Placeholder used only while signed out (views never render then). */
const SIGNED_OUT: Persona = { email: "", name: "", role: "Cafeteria" };

// ------------------------------------------------------------------ cutoff
export type CutoffMode = "auto" | "before" | "after";

// ------------------------------------------------------------------ toasts
export type ToastTone = "success" | "warning" | "danger" | "info";
export interface Toast {
  id: number;
  tone: ToastTone;
  title: string;
  description?: string;
}

interface AppContextValue {
  ready: boolean;
  /** The signed-in user, or null when signed out. */
  user: Persona | null;
  /** Same as user, never null (safe inside signed-in views). */
  persona: Persona;
  signIn: (email: string) => Promise<void>;
  signOut: () => void;
  /** All rows of app_roles (used by Admin screens). */
  personas: Persona[];
  refreshPersonas: () => Promise<void>;
  cutoffMode: CutoffMode;
  setCutoffMode: (m: CutoffMode) => void;
  /** Live IST clock (null until mounted on the client). */
  ist: ISTInfo | null;
  /** booking_date_key for today in IST. */
  dateKey: string;
  /** Effective cutoff state for TODAY (respects the demo simulator). */
  isAfterCutoff: boolean;
  /** Can the current user book/cancel meals for the given date? */
  canEditDate: (key: string) => boolean;
  toasts: Toast[];
  toast: (tone: ToastTone, title: string, description?: string) => void;
  dismissToast: (id: number) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

const LS_SESSION = "nimblebites.session";
const LS_CUTOFF = "nimblebites.cutoffMode";

const toPersona = (r: AppRole): Persona => ({ email: r.user_email.toLowerCase(), name: r.full_name, role: r.role });

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<Persona | null>(null);
  const [personas, setPersonas] = useState<Persona[]>([]);
  const [cutoffMode, setCutoffModeState] = useState<CutoffMode>("auto");
  const [ist, setIst] = useState<ISTInfo | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);

  // Restore session + settings, start the IST clock (client only).
  useEffect(() => {
    try {
      const saved = localStorage.getItem(LS_SESSION);
      if (saved) setUser(JSON.parse(saved) as Persona);
    } catch {
      localStorage.removeItem(LS_SESSION);
    }
    const savedMode = localStorage.getItem(LS_CUTOFF) as CutoffMode | null;
    if (savedMode === "auto" || savedMode === "before" || savedMode === "after") setCutoffModeState(savedMode);
    setIst(getIST());
    setReady(true);
    const t = setInterval(() => setIst(getIST()), 1000);
    return () => clearInterval(t);
  }, []);

  // Re-validate a restored session so role changes / removals take effect.
  useEffect(() => {
    if (!ready || !user || !isSupabaseConfigured) return;
    findAppUser(user.email)
      .then((row) => {
        if (!row) {
          localStorage.removeItem(LS_SESSION);
          setUser(null);
          return;
        }
        const fresh = toPersona(row);
        if (fresh.role !== user.role || fresh.name !== user.name) {
          localStorage.setItem(LS_SESSION, JSON.stringify(fresh));
          setUser(fresh);
        }
      })
      .catch(() => {
        /* offline: keep the cached session */
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, user?.email]);

  const refreshPersonas = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    try {
      setPersonas((await fetchAppRoles()).map(toPersona));
    } catch {
      /* non-critical */
    }
  }, []);

  useEffect(() => {
    if (user?.role === "Admin") refreshPersonas();
  }, [user?.role, refreshPersonas]);

  const signIn = useCallback(async (email: string) => {
    const row = await findAppUser(email);
    if (!row) throw new Error("This email is not registered in NimbleBites. Ask your Admin to add you.");
    const p = toPersona(row);
    localStorage.setItem(LS_SESSION, JSON.stringify(p));
    setUser(p);
  }, []);

  const signOut = useCallback(() => {
    localStorage.removeItem(LS_SESSION);
    setUser(null);
    setPersonas([]);
  }, []);

  const setCutoffMode = useCallback((m: CutoffMode) => {
    setCutoffModeState(m);
    localStorage.setItem(LS_CUTOFF, m);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((ts) => ts.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback(
    (tone: ToastTone, title: string, description?: string) => {
      const id = ++toastId.current;
      setToasts((ts) => [...ts.slice(-3), { id, tone, title, description }]);
      setTimeout(() => dismissToast(id), tone === "success" ? 3500 : 5500);
    },
    [dismissToast]
  );

  const dateKey = ist?.dateKey ?? "";
  const isAfterCutoff =
    cutoffMode === "after" ? true : cutoffMode === "before" ? false : ist ? isPastCutoff(ist) : false;

  const canEditDate = useCallback(
    (key: string) => {
      if (!user || !dateKey || !key) return false;
      if (key < dateKey) return false; // past days are read-only for everyone
      if (user.role === "Admin") return true; // Admin override, any time
      if (user.role !== "Supervisor") return false;
      return key > dateKey || !isAfterCutoff; // future days open; today until 15:00 IST
    },
    [user, dateKey, isAfterCutoff]
  );

  const value: AppContextValue = useMemo(
    () => ({
      ready,
      user,
      persona: user ?? SIGNED_OUT,
      signIn,
      signOut,
      personas,
      refreshPersonas,
      cutoffMode,
      setCutoffMode,
      ist,
      dateKey,
      isAfterCutoff,
      canEditDate,
      toasts,
      toast,
      dismissToast,
    }),
    [ready, user, signIn, signOut, personas, refreshPersonas, cutoffMode, setCutoffMode, ist, dateKey, isAfterCutoff, canEditDate, toasts, toast, dismissToast]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside <AppProvider>");
  return ctx;
}
