import { describe, expect, it } from "vitest";

import { projectSchema } from "./project-form-dialog";

describe("projectSchema", () => {
  it("trims the name and accepts an empty description", () => {
    expect(projectSchema().parse({ name: "  Vendas ", description: "" })).toEqual({
      name: "Vendas",
      description: "",
    });
  });

  it("rejects a blank or too long name", () => {
    expect(projectSchema().safeParse({ name: "   ", description: "" }).success).toBe(false);
    expect(projectSchema().safeParse({ name: "x".repeat(121), description: "" }).success).toBe(
      false,
    );
  });
});
