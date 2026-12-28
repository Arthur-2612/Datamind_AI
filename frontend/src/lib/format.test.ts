import { describe, expect, it } from "vitest";

import {
  describeUserAgent,
  formatBytes,
  formatDuration,
  formatNumber,
  formatPercent,
  formatRelativeTime,
} from "@/lib/format";

describe("formatRelativeTime", () => {
  const now = new Date("2026-12-19T12:00:00Z");
  it.each([
    ["2026-12-19T11:59:40Z", "just now"],
    ["2026-12-19T11:55:00Z", "5 minutes ago"],
    ["2026-12-18T12:00:00Z", "yesterday"],
    ["2027-01-18T12:00:00Z", "next month"],
  ])("%s -> %s", (iso, expected) => {
    expect(formatRelativeTime(iso, now)).toBe(expected);
  });
});

describe("formatBytes", () => {
  it.each([
    [512, "512 bytes"],
    [100 * 1024 * 1024, "100 MB"],
    [1536, "1.5 KB"],
  ])("%d -> %s", (bytes, expected) => {
    expect(formatBytes(bytes)).toBe(expected);
  });
});

describe("describeUserAgent", () => {
  it.each([
    [
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15",
      "Safari on macOS",
    ],
    [
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36 Edg/130.0",
      "Edge on Windows",
    ],
    ["Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0", "Firefox on Linux"],
    ["python-httpx/0.28", "Unknown device"],
    [null, "Unknown device"],
  ])("%s -> %s", (ua, expected) => {
    expect(describeUserAgent(ua)).toBe(expected);
  });
});

describe("formatNumber", () => {
  it.each([
    [1234.5678, "1,234.57"],
    [0.000123456, "0.000123"],
    [1.31e-58, "1.31e-58"],
    [-0.5, "-0.5"],
    [0, "0"],
    [42, "42"],
  ])("%d -> %s", (value, expected) => {
    expect(formatNumber(value)).toBe(expected);
  });

  it("uses the decimal comma in Portuguese, also in tiny numbers", () => {
    expect(formatNumber(6.65e-162, "pt")).toBe("6,65e-162");
    expect(formatNumber(1234.5678, "pt")).toBe("1.234,57");
  });
});

describe("formatPercent", () => {
  it("keeps one decimal", () => {
    expect(formatPercent(12.345)).toBe("12.3%");
    expect(formatPercent(100)).toBe("100%");
  });
});

describe("formatDuration", () => {
  it.each([
    [0, "0 ms"],
    [850.4, "850 ms"],
    [4200, "4.2 s"],
    [12_400, "12 s"],
    [125_000, "2 min 5 s"],
    [120_000, "2 min"],
  ])("%s ms -> %s", (ms, expected) => {
    expect(formatDuration(ms)).toBe(expected);
  });
});
