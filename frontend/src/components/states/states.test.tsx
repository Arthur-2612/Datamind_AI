import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ConfirmationDialog } from "@/components/states/confirmation-dialog";
import { EmptyState } from "@/components/states/empty-state";
import { ErrorState } from "@/components/states/error-state";
import { LoadingState } from "@/components/states/loading-state";
import { ApiError } from "@/services/api-client";

describe("ErrorState", () => {
  it("shows the API message and request id and offers a retry", async () => {
    const onRetry = vi.fn();
    const error = new ApiError(503, "service_unavailable", "Storage is unavailable.", {}, "req-42");
    render(<ErrorState error={error} onRetry={onRetry} />);

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Storage is unavailable.");
    expect(alert).toHaveTextContent("req-42");
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("explains network failures without leaking internals", () => {
    render(<ErrorState error={new TypeError("Failed to fetch")} />);
    expect(screen.getByRole("alert")).toHaveTextContent("The server could not be reached");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});

describe("EmptyState", () => {
  it("uses a section heading by default", () => {
    render(<EmptyState title="No datasets yet" />);
    expect(screen.getByRole("heading", { level: 2, name: "No datasets yet" })).toBeVisible();
  });

  it("can be the main heading of a page that has nothing else", () => {
    render(<EmptyState title="Project not found" headingLevel={1} />);
    expect(screen.getByRole("heading", { level: 1, name: "Project not found" })).toBeVisible();
  });
});

describe("LoadingState", () => {
  it("announces loading to assistive technology", () => {
    render(<LoadingState label="Loading projects" />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading projects");
  });
});

describe("ConfirmationDialog", () => {
  it("closes after the action succeeds", async () => {
    const onOpenChange = vi.fn();
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(
      <ConfirmationDialog
        open
        onOpenChange={onOpenChange}
        title="Delete dataset?"
        description="This removes every version."
        confirmLabel="Delete dataset"
        destructive
        onConfirm={onConfirm}
      />,
    );
    expect(screen.getByRole("alertdialog", { name: "Delete dataset?" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Delete dataset" }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it("stays open when the action fails so the user can retry", async () => {
    const onOpenChange = vi.fn();
    render(
      <ConfirmationDialog
        open
        onOpenChange={onOpenChange}
        title="Revoke session?"
        description="That device will be signed out."
        confirmLabel="Revoke session"
        onConfirm={() => Promise.reject(new Error("nope"))}
      />,
    );
    const confirm = screen.getByRole("button", { name: "Revoke session" });
    await userEvent.click(confirm);
    await waitFor(() => expect(confirm).not.toBeDisabled());
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});
