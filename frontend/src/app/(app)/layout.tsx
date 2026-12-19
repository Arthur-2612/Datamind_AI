import { SessionGate } from "@/features/auth/components/session-gate";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <SessionGate>{children}</SessionGate>;
}
