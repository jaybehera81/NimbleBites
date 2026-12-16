import type { Metadata } from "next";
import { AppShell } from "@/components/AppShell";
import { AppProvider } from "@/lib/app-context";
import "./globals.css";

export const metadata: Metadata = {
  title: "NimbleBites — Night & Mid-Shift Meal Automation",
  description: "Office night & mid-shift cafeteria meal automation and food-waste reduction.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="font-sans">
        <AppProvider>
          <AppShell>{children}</AppShell>
        </AppProvider>
      </body>
    </html>
  );
}
