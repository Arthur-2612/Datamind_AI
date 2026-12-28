import { QueryClientProvider } from "@tanstack/react-query";
import { act } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { expect, it, vi } from "vitest";

import { capabilitiesQueryKey, useCapabilities } from "@/features/system/capabilities";
import { createQueryClient } from "@/lib/query-client";

function Page() {
  const capabilities = useCapabilities();
  return <p>{capabilities.isPending ? "unknown" : String(capabilities.data?.demo)}</p>;
}

it("matches the server's HTML even when the answer arrives before the page is activated", async () => {
  const page = (queryClient: ReturnType<typeof createQueryClient>) => (
    <QueryClientProvider client={queryClient}>
      <Page />
    </QueryClientProvider>
  );
  const container = document.createElement("div");
  container.innerHTML = renderToString(page(createQueryClient()));
  expect(container).toHaveTextContent("unknown");

  const answered = createQueryClient();
  answered.setQueryData(capabilitiesQueryKey, { demo: true });
  const onRecoverableError = vi.fn();
  await act(async () => void hydrateRoot(container, page(answered), { onRecoverableError }));

  expect(onRecoverableError).not.toHaveBeenCalled();
  expect(container).toHaveTextContent("true");
});
