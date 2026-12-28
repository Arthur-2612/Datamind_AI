import { describe, expect, it } from "vitest";

import { apiAddress } from "@/lib/api-address";

const vercel = {
  VERCEL: "1",
  API_INTERNAL_URL: "https://datamind-api.onrender.com",
  ORIGIN_SECRET: "s".repeat(32),
};

describe("apiAddress", () => {
  it("keeps the Docker and local behaviour outside Vercel", () => {
    expect(apiAddress({})).toBe("http://localhost:8000");
    expect(apiAddress({ API_INTERNAL_URL: "http://api:8000" })).toBe("http://api:8000");
  });

  it("accepts a complete Vercel configuration", () => {
    expect(apiAddress(vercel)).toBe("https://datamind-api.onrender.com");
  });

  it.each([undefined, "", "datamind-api.onrender.com", "https://datamind-api.onrender.com/"])(
    "stops the Vercel build when the address is %j",
    (address) => {
      expect(() => apiAddress({ ...vercel, API_INTERNAL_URL: address })).toThrow(
        /API_INTERNAL_URL must be the Render address/,
      );
    },
  );

  it.each([undefined, "short"])("stops the Vercel build when the secret is %j", (secret) => {
    expect(() => apiAddress({ ...vercel, ORIGIN_SECRET: secret })).toThrow(/ORIGIN_SECRET/);
  });
});
