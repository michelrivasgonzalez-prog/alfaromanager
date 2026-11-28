import { describe, expect, it } from "vitest";
import { sessionIsValid } from "./sessionClock";

const minute = 60_000;
const start = 1_000_000;
describe("sessionIsValid", () => {
  it("rejects legacy sessions and invalid roles", () => {
    expect(sessionIsValid(null, "admin", start)).toBe(false);
    expect(sessionIsValid({ start, last: start }, undefined, start)).toBe(false);
  });
  it.each(["admin", "duena"])("expires %s after 30 minutes idle or 12 hours total", role => {
    expect(sessionIsValid({ start, last: start }, role, start + 30 * minute - 1)).toBe(true);
    expect(sessionIsValid({ start, last: start }, role, start + 30 * minute)).toBe(false);
    const end = start + 12 * 60 * minute;
    expect(sessionIsValid({ start, last: end - minute }, role, end)).toBe(false);
  });
  it("expires a dependiente after 60 minutes idle or 24 hours total", () => {
    expect(sessionIsValid({ start, last: start }, "dependiente", start + 60 * minute - 1)).toBe(true);
    expect(sessionIsValid({ start, last: start }, "dependiente", start + 60 * minute)).toBe(false);
    const end = start + 24 * 60 * minute;
    expect(sessionIsValid({ start, last: end - minute }, "dependiente", end)).toBe(false);
  });
  it("rejects malformed timestamps and clocks moved backwards", () => {
    expect(sessionIsValid({ start, last: NaN }, "admin", start)).toBe(false);
    expect(sessionIsValid({ start, last: start - 1 }, "admin", start)).toBe(false);
    expect(sessionIsValid({ start, last: start + 1 }, "admin", start)).toBe(false);
  });
});
