// Canonical IDR price contract:
// - Raw backend Product.price is a Prisma Decimal string (for example
//   "289000.00"). Raw numeric API prices are never accepted.
// - Frontend values are non-negative safe integer IDR amounts.
// - No rounding or truncation is ever performed.

const WHOLE_IDR_DECIMAL_PATTERN = /^(0|[1-9][0-9]*)(?:\.(0+))?$/;

/** Parse a raw backend Decimal IDR string. Numbers are rejected outright. */
export const normalizeBackendIdrPrice = (value: unknown): number | null => {
  if (typeof value !== "string") return null;
  if (!WHOLE_IDR_DECIMAL_PATTERN.test(value)) return null;

  const integerPart = value.split(".")[0];
  try {
    const bigIntValue = BigInt(integerPart);
    if (bigIntValue > BigInt(Number.MAX_SAFE_INTEGER)) return null;
    return Number(bigIntValue);
  } catch {
    return null;
  }
};

/** Returns true if value is a valid normalized IDR price: a safe integer >= 0. */
export const isValidIdrPrice = (value: unknown): value is number => {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    !Object.is(value, -0)
  );
};

/** Normalize persisted/snapshot prices while keeping raw numbers out of APIs. */
export const normalizeStoredIdrPrice = (value: unknown): number | null => {
  if (typeof value === "number") {
    return isValidIdrPrice(value) ? value : null;
  }
  return normalizeBackendIdrPrice(value);
};

/** Returns true if stock is a non-negative safe integer. */
export const isValidStock = (value: unknown): value is number => {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
};

/** Returns true if quantity is a valid positive safe integer.
 * Used across all cart mutation paths for uniform validation.
 * Rejects: zero, negative, fractional, NaN, Infinity, outside MAX_SAFE_INTEGER. */
export const isValidQuantity = (qty: unknown): qty is number => {
  return typeof qty === "number" && Number.isSafeInteger(qty) && qty > 0;
};

/** Safe multiplication that guards against invalid inputs and integer overflow. */
export const safeMultiply = (a: number, b: number): number => {
  if (!isValidIdrPrice(a) || !isValidQuantity(b)) return 0;
  const result = a * b;
  if (!Number.isSafeInteger(result)) {
    return 0;
  }
  return result;
};

/** Safe addition that guards against invalid inputs and integer overflow. */
export const safeAdd = (a: number, b: number): number => {
  if (!isValidIdrPrice(a) || !isValidIdrPrice(b)) return 0;
  const result = a + b;
  if (!Number.isSafeInteger(result)) {
    return 0;
  }
  return result;
};
