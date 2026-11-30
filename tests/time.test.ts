import { describe, expect, it } from "vitest";
import { formatTime, wallTime, wallTimeToUnix } from "../src/time";
describe("investor-selected IANA time zones", () => {
  const unlock = BigInt(Date.parse("2026-11-29T00:00:00Z") / 1000);
  it("shows the same unlock instant in Korea, UTC, and both US coasts", () => {
    expect(wallTime(Number(unlock) * 1000, "Asia/Seoul")).toBe(
      "2026-11-29T09:00:00",
    );
    expect(wallTime(Number(unlock) * 1000, "UTC")).toBe("2026-11-29T00:00:00");
    expect(wallTime(Number(unlock) * 1000, "America/New_York")).toBe(
      "2026-11-28T19:00:00",
    );
    expect(wallTime(Number(unlock) * 1000, "America/Los_Angeles")).toBe(
      "2026-11-28T16:00:00",
    );
  });
  it("converts selected Korean time to the precise UTC timestamp", () =>
    expect(wallTimeToUnix("2026-11-29T09:00:00", "Asia/Seoul")).toBe(unlock));
  it("converts US standard and daylight time correctly", () => {
    expect(wallTimeToUnix("2026-11-28T19:00", "America/New_York")).toBe(unlock);
    expect(wallTimeToUnix("2027-07-01T08:15:30", "America/New_York")).toBe(
      BigInt(Date.parse("2027-07-01T12:15:30Z") / 1000),
    );
  });
  it("rejects nonexistent spring-forward time", () =>
    expect(() =>
      wallTimeToUnix("2027-03-14T02:30", "America/New_York"),
    ).toThrow("nonexistent"));
  it("rejects duplicated fall-back time", () =>
    expect(() =>
      wallTimeToUnix("2027-11-07T01:30", "America/New_York"),
    ).toThrow("ambiguous"));
  it("rejects invalid calendar dates", () =>
    expect(() => wallTimeToUnix("2027-02-30T12:00", "UTC")).toThrow("invalid"));
  it("explicitly shows UTC offsets down to seconds", () => {
    expect(formatTime(unlock, "Asia/Seoul", "en")).toContain("09:00:00");
    expect(formatTime(unlock, "Asia/Seoul", "en")).toContain("GMT+9");
  });
});
