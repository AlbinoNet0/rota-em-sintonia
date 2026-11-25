import { describe, expect, it } from "vitest";
import {
  formatPhone,
  formatPlate,
  formatRegistration,
  isValidPhone,
  isValidPlate,
  normalizePlate,
} from "@/lib/registration-rules";

describe("Demonstration registration validation", () => {
  it("accepts old and Mercosul plates and canonicalizes duplicates", () => {
    expect(isValidPlate("ABC-1234")).toBe(true);
    expect(isValidPlate("abc1d23")).toBe(true);
    expect(isValidPlate("AB1-1D23")).toBe(false);
    expect(isValidPlate("ABC-AD23")).toBe(false);
    expect(normalizePlate("ABC-1D23")).toBe(normalizePlate("abc1d23"));
    expect(formatPlate("abc1d23")).toBe("ABC-1D23");
  });
  it("validates optional phone length and formats both contact lengths", () => {
    expect(isValidPhone("")).toBe(true);
    expect(isValidPhone("11987654321")).toBe(true);
    expect(isValidPhone("1134567890")).toBe(true);
    expect(isValidPhone("11987")).toBe(false);
    expect(formatPhone("11987654321")).toBe("(11) 98765-4321");
    expect(formatPhone("1134567890")).toBe("(11) 3456-7890");
  });
  it("formats existing employee registration without collecting identity documents", () => {
    expect(formatRegistration("op1042")).toBe("OP-1042");
    expect(formatRegistration("OP-1042")).toBe("OP-1042");
  });
});
