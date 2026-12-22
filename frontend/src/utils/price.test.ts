import { describe, expect, it } from "vitest";
import {
  isValidIdrPrice,
  isValidQuantity,
  isValidStock,
  normalizeBackendIdrPrice,
  safeAdd,
  safeMultiply,
} from "./price";

describe("normalizeBackendIdrPrice", () => {
  it("rejects raw numeric backend prices including negative zero", () => {
    expect(normalizeBackendIdrPrice(0)).toBeNull();
    expect(normalizeBackendIdrPrice(289000)).toBeNull();
    expect(normalizeBackendIdrPrice(Number.MAX_SAFE_INTEGER)).toBeNull();
    expect(normalizeBackendIdrPrice(-0)).toBeNull();
  });

  it("accepts strict whole-IDR Decimal strings", () => {
    expect(normalizeBackendIdrPrice("0")).toBe(0);
    expect(normalizeBackendIdrPrice("0.0")).toBe(0);
    expect(normalizeBackendIdrPrice("0.00")).toBe(0);
    expect(normalizeBackendIdrPrice("289000")).toBe(289000);
    expect(normalizeBackendIdrPrice("289000.00")).toBe(289000);
    expect(normalizeBackendIdrPrice("150000.0")).toBe(150000);
    expect(normalizeBackendIdrPrice("289000.000000000000000000")).toBe(
      289000,
    );
    expect(
      normalizeBackendIdrPrice(`${Number.MAX_SAFE_INTEGER}.00`),
    ).toBe(Number.MAX_SAFE_INTEGER);
  });

  it.each([
    ["negative number", -1],
    ["fractional number", 1.5],
    ["NaN", Number.NaN],
    ["Infinity", Number.POSITIVE_INFINITY],
    ["negative Infinity", Number.NEGATIVE_INFINITY],
    ["unsafe integer", Number.MAX_SAFE_INTEGER + 1],
    ["negative zero string", "-0"],
    ["negative decimal string", "-0.00"],
    ["negative integer string", "-289000"],
    ["explicit plus sign", "+289000"],
    ["leading zero", "0289000"],
    ["leading zero decimal", "0289000.00"],
    ["double zero", "00.00"],
    ["non-zero fraction", "289000.50"],
    ["small non-zero fraction", "289000.01"],
    ["trailing dot", "289000."],
    ["leading dot", ".00"],
    ["leading whitespace", " 289000"],
    ["trailing whitespace", "289000 "],
    ["comma grouping", "1,000"],
    ["exponent notation", "1e5"],
    ["hex notation", "0x10"],
    ["underscore notation", "1_000"],
    ["double decimal", "1.00.00"],
    ["text", "abc"],
    ["NaN string", "NaN"],
    ["Infinity string", "Infinity"],
    ["unsafe decimal string", "9007199254740992.00"],
    ["empty string", ""],
    ["null", null],
    ["undefined", undefined],
    ["boolean", true],
    ["object", {}],
    ["array", []],
  ])("rejects %s", (_label, value) => {
    expect(normalizeBackendIdrPrice(value)).toBeNull();
  });
});

describe("price, stock and quantity predicates", () => {
  it("validates IDR prices as non-negative safe integers", () => {
    expect(isValidIdrPrice(0)).toBe(true);
    expect(isValidIdrPrice(289000)).toBe(true);
    expect(isValidIdrPrice(Number.MAX_SAFE_INTEGER)).toBe(true);
    expect(isValidIdrPrice(-1)).toBe(false);
    expect(isValidIdrPrice(1.5)).toBe(false);
    expect(isValidIdrPrice(Number.NaN)).toBe(false);
    expect(isValidIdrPrice(Number.POSITIVE_INFINITY)).toBe(false);
    expect(isValidIdrPrice(Number.MAX_SAFE_INTEGER + 1)).toBe(false);
    expect(isValidIdrPrice(-0)).toBe(false);
    expect(isValidIdrPrice("1000")).toBe(false);
    expect(isValidIdrPrice("1000.00")).toBe(false);
  });

  it("validates stock as non-negative safe integers", () => {
    expect(isValidStock(0)).toBe(true);
    expect(isValidStock(5)).toBe(true);
    expect(isValidStock(-1)).toBe(false);
    expect(isValidStock(1.5)).toBe(false);
    expect(isValidStock(Number.NaN)).toBe(false);
    expect(isValidStock(Number.POSITIVE_INFINITY)).toBe(false);
    expect(isValidStock("5")).toBe(false);
  });

  it("validates quantities as positive safe integers", () => {
    expect(isValidQuantity(1)).toBe(true);
    expect(isValidQuantity(10)).toBe(true);
    expect(isValidQuantity(Number.MAX_SAFE_INTEGER)).toBe(true);
    expect(isValidQuantity(0)).toBe(false);
    expect(isValidQuantity(-1)).toBe(false);
    expect(isValidQuantity(1.5)).toBe(false);
    expect(isValidQuantity(Number.NaN)).toBe(false);
    expect(isValidQuantity(Number.POSITIVE_INFINITY)).toBe(false);
    expect(isValidQuantity(Number.MAX_SAFE_INTEGER + 1)).toBe(false);
    expect(isValidQuantity("1")).toBe(false);
  });
});

describe("safe arithmetic", () => {
  it("guards against invalid inputs and integer overflow", () => {
    expect(safeMultiply(100000, 2)).toBe(200000);
    expect(safeMultiply(100000, 0)).toBe(0);
    expect(safeMultiply(-1, 2)).toBe(0);
    expect(safeMultiply(100000, 1.5)).toBe(0);
    expect(safeMultiply(Number.MAX_SAFE_INTEGER, 2)).toBe(0);
    expect(safeAdd(100000, 25000)).toBe(125000);
    expect(safeAdd(Number.MAX_SAFE_INTEGER, 1)).toBe(0);
    expect(safeAdd(-1, 1)).toBe(0);
  });
});
