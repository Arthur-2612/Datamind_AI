import { describe, expect, it } from "vitest";

import { cn } from "@/lib/cn";

describe("cn", () => {
  it("joins conditional classes", () => {
    expect(cn("a", false && "b", undefined, "c")).toBe("a c");
  });

  it("lets later utilities win over earlier conflicting ones", () => {
    expect(cn("px-2 py-1", "px-4")).toBe("py-1 px-4");
  });

  it("keeps a custom font size and a text color together", () => {
    expect(cn("text-md text-fg-muted")).toBe("text-md text-fg-muted");
    expect(cn("text-sm", "text-md")).toBe("text-md");
  });
});
