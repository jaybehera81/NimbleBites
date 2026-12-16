import type { Role } from "./types";

export type TabId = "roster" | "booking" | "dashboard" | "counter";

export interface TabDef {
  id: TabId;
  href: string;
  label: string;
  description: string;
  roles: Role[];
}

/** Order here is the sidebar order. */
export const TABS: TabDef[] = [
  {
    id: "roster",
    href: "/roster",
    label: "Admin Roster",
    description: "Add, reassign, import and terminate employees",
    roles: ["Admin"],
  },
  {
    id: "booking",
    href: "/booking",
    label: "Supervisor Booking",
    description: "Book or cancel today's meals before the 11:00 PM IST cutoff",
    roles: ["Admin", "Supervisor"],
  },
  {
    id: "dashboard",
    href: "/dashboard",
    label: "Dashboard",
    description: "Today's bookings, service and availment",
    roles: ["Admin", "Supervisor", "Cafeteria"],
  },
  {
    id: "counter",
    href: "/counter",
    label: "Cafeteria Counter",
    description: "Verify Employee IDs and mark meals served",
    roles: ["Admin", "Cafeteria"],
  },
];

/** Cafeteria lands on the counter first; others follow sidebar order. */
export function tabsForRole(role: Role): TabDef[] {
  const tabs = TABS.filter((t) => t.roles.includes(role));
  if (role === "Cafeteria") {
    const rank = (id: TabId) => (id === "counter" ? 0 : 1);
    return [...tabs].sort((a, b) => rank(a.id) - rank(b.id));
  }
  return tabs;
}

export function defaultHrefForRole(role: Role): string {
  return tabsForRole(role)[0].href;
}

export function tabForPath(pathname: string): TabDef | undefined {
  return TABS.find((t) => pathname === t.href || pathname.startsWith(t.href + "/"));
}
