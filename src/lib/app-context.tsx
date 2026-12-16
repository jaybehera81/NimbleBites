"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { fetchAppRoles } from "./data";
import { getIST, isPastCutoff, type ISTInfo } from "./ist";
import { isSupabaseConfigured } from "./supabase";
import type { Role } from "./types";

// ------------------------------------------------------------------ personas
export interface Persona {
  email: string;
  name: string;
  role: Role;
}

/** Demo personas — always available even before app_roles is seeded. */
export const DEFAULT_PERSONAS: Persona[] = [
  { email: "admin@nimblebite.com", name: "Admin", role: "Admin" },
  { email: "sup.rcm@nimblebite.com", name: "Supervisor RCM", role: "Supervisor" },
  { email: "sup.ops@nimblebite.com", name: "Supervisor Ops", role: "Supervisor" },
  { email: "cafe@nimblebite.com", name: "Cafeteria", role: "Cafeteria" },
];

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
  persona: Persona;
  personas: Persona[];
  setPersonaEmail: (email: string) => void;
  refreshPersonas: () => Promise<void>;
  cutoffMode: CutoffMode;
  setCutoffMode: (m: CutoffMode) => void;
  /** Live IST clock (null until mounted on the client). */
  ist: ISTInfo | null;
  /** booking_date_key for today in IST. */
  dateKey: string;
  /** Effective cutoff state (respects the demo simulator). */
  isAfterCutoff: boolean;
  /** Can the current persona book/cancel right now? */
  canEditBookings: boolean;
  toasts: Toast[];
  toast: (tone: ToastTone, title: string, description?: string) => void;
  dismissToast: (id: number) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

const LS_PERSONA = "nimblebites.persona";
const LS_CUTOFF = "nimblebites.cutoffMode";

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [personas, setPersonas] = useState<Persona[]>(DEFAULT_PERSONAS);
  const [personaEmail, setPersonaEmailState] = useState(DEFAULT_PERSONAS[0].email);
  const [cutoffMode, setCutoffModeState] = useState<CutoffMode>("auto");
  const [ist, setIst] = useState<ISTInfo | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);

  // Restore demo settings + start the IST clock on the client only.
  useEffect(() => {
    const savedPersona = localStorage.getItem(LS_PERSONA);
    if (savedPersona) setPersonaEmailState(savedPersona);
    const savedMode = localStorage.getItem(LS_CUTOFF) as CutoffMode | null;
    if (savedMode === "auto" || savedMode === "before" || savedMode === "after") setCutoffModeState(savedMode);
    setIst(getIST());
    setReady(true);
    const t = setInterval(() => setIst(getIST()), 1000);
    return () => clearInterval(t);
  }, []);

  // Pull extra personas (e.g. imported supervisors) from app_roles.
  const refreshPersonas = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    try {
      const rows = await fetchAppRoles();
      const byEmail = new Map(DEFAULT_PERSONAS.map((p) => [p.email.toLowerCase(), p]));
      for (const r of rows) {
        const key = r.user_email.toLowerCase();
        if (!byEmail.has(key)) byEmail.set(key, { email: r.user_email, name: r.full_name, role: r.role });
      }
      setPersonas(Array.from(byEmail.values()));
    } catch {
      /* fall back silently to defaults */
    }
  }, []);

  useEffect(() => {
    refreshPersonas();
  }, [refreshPersonas]);

  const persona = useMemo(
    () => personas.find((p) => p.email.toLowerCase() === personaEmail.toLowerCase()) ?? personas[0],
    [personas, personaEmail]
  );

  const setPersonaEmail = useCallback((email: string) => {
    setPersonaEmailState(email);
    localStorage.setItem(LS_PERSONA, email);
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

  const isAfterCutoff =
    cutoffMode === "after" ? true : cutoffMode === "before" ? false : ist ? isPastCutoff(ist) : false;

  const canEditBookings = persona.role === "Admin" || (persona.role === "Supervisor" && !isAfterCutoff);

  const value: AppContextValue = {
    ready,
    persona,
    personas,
    setPersonaEmail,
    refreshPersonas,
    cutoffMode,
    setCutoffMode,
    ist,
    dateKey: ist?.dateKey ?? "",
    isAfterCutoff,
    canEditBookings,
    toasts,
    toast,
    dismissToast,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside <AppProvider>");
  return ctx;
}
