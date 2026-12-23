"use client";

import { Monitor } from "lucide-react";
import { useState } from "react";

import { ConfirmationDialog } from "@/components/states/confirmation-dialog";
import { describeError, ErrorState } from "@/components/states/error-state";
import { LoadingState } from "@/components/states/loading-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toaster";
import { useRevokeSession, useSessions, type UserSession } from "@/features/auth/api";
import { describeUserAgent, formatRelativeTime } from "@/lib/format";

export function SessionsList() {
  const sessions = useSessions();
  const revoke = useRevokeSession();
  const [target, setTarget] = useState<UserSession | null>(null);

  if (sessions.isPending) return <LoadingState label="Loading sessions" rows={3} />;
  if (sessions.isError) {
    return (
      <ErrorState
        error={sessions.error}
        onRetry={() => sessions.refetch()}
        retrying={sessions.isFetching}
      />
    );
  }

  const ordered = [...sessions.data].sort((a, b) => Number(b.current) - Number(a.current));

  async function confirmRevoke() {
    if (!target) return;
    try {
      await revoke.mutateAsync(target.id);
      toast.success("Session signed out");
    } catch (error) {
      toast.error("The session could not be signed out", { description: describeError(error) });
      throw error;
    }
  }

  return (
    <>
      <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
        {ordered.map((session) => {
          const device = describeUserAgent(session.user_agent);
          const lastActive = session.last_used_at ?? session.created_at;
          return (
            <li key={session.id} className="flex items-center gap-4 px-4 py-3">
              <Monitor aria-hidden className="size-4 shrink-0 text-fg-muted" />
              <div className="grid min-w-0 flex-1 gap-0.5">
                <div className="flex items-center gap-2">
                  <span className="truncate font-medium text-fg">{device}</span>
                  {session.current ? <Badge tone="info">This device</Badge> : null}
                </div>
                <span className="text-sm text-fg-muted">
                  {session.ip_address ? `${session.ip_address}, ` : ""}
                  {session.current ? "active now" : `last active ${formatRelativeTime(lastActive)}`}
                </span>
              </div>
              {session.current ? null : (
                <Button variant="secondary" size="sm" onClick={() => setTarget(session)}>
                  Sign out
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      <ConfirmationDialog
        open={target !== null}
        onOpenChange={(open) => (open ? undefined : setTarget(null))}
        title="Sign out this session?"
        description={
          target ? `${describeUserAgent(target.user_agent)} will need to sign in again.` : undefined
        }
        confirmLabel="Sign out session"
        destructive
        onConfirm={confirmRevoke}
      />
    </>
  );
}
