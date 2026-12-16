import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(url && anonKey);

let client: SupabaseClient | null = null;

export function supabase(): SupabaseClient {
  if (!isSupabaseConfigured) {
    throw new Error(
      "Supabase is not configured. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to .env.local and restart the dev server."
    );
  }
  if (!client) {
    client = createClient(url as string, anonKey as string, {
      auth: { persistSession: false },
    });
  }
  return client;
}

/** Turn a Supabase/Postgrest error (or anything thrown) into a readable message. */
export function errMsg(e: unknown): string {
  if (!e) return "Unknown error";
  if (typeof e === "string") return e;
  const anyErr = e as { message?: string; code?: string; details?: string; hint?: string };
  if (anyErr.code === "42P01" || anyErr.code === "PGRST205") {
    return "Table not found. Run supabase/schema.sql in the Supabase SQL Editor.";
  }
  if (anyErr.code === "42P10") {
    return "Missing unique constraint on daily_meal_bookings (booking_date_key, emp_id). Run supabase/schema.sql.";
  }
  if (anyErr.code === "42501") {
    return "Permission denied by Row Level Security. Run the policies in supabase/schema.sql.";
  }
  if (anyErr.message === "Failed to fetch") {
    return "Cannot reach Supabase. Check your internet connection and NEXT_PUBLIC_SUPABASE_URL.";
  }
  return anyErr.message || anyErr.details || "Unexpected error";
}
