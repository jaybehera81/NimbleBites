"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Spinner } from "@/components/ui";
import { useApp } from "@/lib/app-context";
import { defaultHrefForRole } from "@/lib/nav";

export default function Home() {
  const { ready, persona } = useApp();
  const router = useRouter();
  useEffect(() => {
    if (ready) router.replace(defaultHrefForRole(persona.role));
  }, [ready, persona.role, router]);
  return <Spinner label="Opening your workspace…" />;
}
