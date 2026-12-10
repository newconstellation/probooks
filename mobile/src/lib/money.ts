/**
 * Parses what the person typed as an amount ("$1,234.50", "12") into a
 * positive number, or null when it is not a usable amount.
 */
export function parseAmount(input: string): number | null {
  const cleaned = (input || "").replace(/[^0-9.]/g, "");
  if (!cleaned || cleaned.split(".").length > 2) return null;
  const value = Math.round(parseFloat(cleaned) * 100) / 100;
  return Number.isFinite(value) && value > 0 ? value : null;
}

/**
 * Parses an optional number field: empty is null, anything that is not a
 * number of zero or more is NaN.
 */
export function parseOptionalNumber(input: string): number | null {
  const trimmed = (input || "").replace(/[$,\s]/g, "");
  if (!trimmed) return null;
  const value = Number(trimmed);
  return Number.isFinite(value) && value >= 0 ? value : NaN;
}

export function formatMoney(
  amount: number | null | undefined,
  currency = "USD",
): string {
  const value = Number(amount || 0);
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
    }).format(value);
  } catch {
    return `$${value.toFixed(2)}`;
  }
}
