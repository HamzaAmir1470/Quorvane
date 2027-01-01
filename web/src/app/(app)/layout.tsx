import type { Metadata } from "next";
import type { ReactNode } from "react";

// The signed-in app is private: never in search results.
export const metadata: Metadata = { robots: { index: false, follow: false, nocache: true } };
import { Providers } from "@/components/providers";
import { Shell } from "@/components/shell";

export default function AppLayout({ children }: { children: ReactNode }) {
  return <Providers><Shell>{children}</Shell></Providers>;
}
