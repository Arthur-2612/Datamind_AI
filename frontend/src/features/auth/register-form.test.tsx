import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { RegisterForm } from "@/features/auth/components/register-form";
import { capabilitiesQueryKey } from "@/features/system/capabilities";
import { createQueryClient } from "@/lib/query-client";
import { ApiError } from "@/services/api-client";

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
const signUp = vi.fn();
vi.mock("@/features/auth/api", () => ({ useRegister: () => ({ mutateAsync: signUp }) }));

function show(inviteRequired: boolean) {
  const queryClient = createQueryClient();
  queryClient.setQueryData(capabilitiesQueryKey, {
    auth: { password_min_length: 10, invite_code_required: inviteRequired },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <RegisterForm />
    </QueryClientProvider>,
  );
  const type = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  type("Name", "Ana");
  type("Email", "ana@example.com");
  type("Password", "uma frase bem longa");
  return type;
}

const submit = () => fireEvent.click(screen.getByRole("button", { name: "Create account" }));
const account = { name: "Ana", email: "ana@example.com", password: "uma frase bem longa" };

beforeEach(() => {
  replace.mockClear();
  signUp.mockReset().mockResolvedValue({});
});

describe("RegisterForm", () => {
  it("does not mention an invite when the server does not ask for one", async () => {
    show(false);
    expect(screen.queryByLabelText("Invite code")).not.toBeInTheDocument();
    submit();
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/overview"));
    expect(signUp).toHaveBeenCalledWith({ ...account, invite_code: null });
  });

  it("asks for the invite code and sends it", async () => {
    const type = show(true);
    submit();
    expect(await screen.findByText("Enter your invite code.")).toBeInTheDocument();
    expect(signUp).not.toHaveBeenCalled();

    type("Invite code", " bem-vindo ");
    submit();
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/overview"));
    expect(signUp).toHaveBeenCalledWith({ ...account, invite_code: "bem-vindo" });
  });

  it("shows the field when only the server knew that the invite was needed", async () => {
    signUp.mockRejectedValue(
      new ApiError(403, "invalid_invite_code", "The invite code is incorrect."),
    );
    show(false);
    submit();
    expect(await screen.findByLabelText("Invite code")).toBeInTheDocument();
    expect(screen.getByText("The invite code is incorrect.")).toBeInTheDocument();
  });
});
