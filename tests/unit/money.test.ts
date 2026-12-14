import { describe, expect, it } from "vitest";
import { formatPaise, rupeesToPaise } from "@/lib/money";

describe("rupeesToPaise", () => {
  it("converts rupees with up to two decimals to integer paise", () => {
    expect(rupeesToPaise("0")).toBe(0n);
    expect(rupeesToPaise("1234.5")).toBe(123450n);
    expect(rupeesToPaise("1234.56")).toBe(123456n);
  });

  it("stays exact where floating point would not", () => {
    expect(rupeesToPaise("4.35")).toBe(435n);
    expect(rupeesToPaise("90071992547409.93")).toBe(9007199254740993n);
  });

  it.each(["", "-1", "1.234", "abc", "1e3", "1,000"])("refuses %j", (value) => {
    expect(() => rupeesToPaise(value)).toThrow(RangeError);
  });
});

describe("formatPaise", () => {
  it("uses Indian digit grouping", () => {
    expect(formatPaise(12345678n)).toBe("₹1,23,456.78");
    expect(formatPaise(5n)).toBe("₹0.05");
    expect(formatPaise(-100n)).toBe("-₹1.00");
  });
});
