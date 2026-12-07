export function getCurrencyExponent(currencyCode: string): number {
  try {
    const resolved = new Intl.NumberFormat("en", {
      style: "currency",
      currency: currencyCode.toUpperCase(),
    }).resolvedOptions();
    return resolved.maximumFractionDigits ?? 2;
  } catch {
    return 2;
  }
}

/**
 * Strictly parses a decimal money string (e.g., "1,234.50" or "500") into
 * integer minor units without using floating-point multiplication.
 */
export function parseMoneyToMinor(
  rawInput: string,
  currencyCode: string
): number {
  const cleaned = rawInput.trim().replace(/,/g, "");
  if (!cleaned) {
    throw new Error("Amount is required");
  }
  if (!/^\d+(\.\d+)?$/.test(cleaned)) {
    throw new Error("Amount must be a valid non-negative number");
  }

  const exponent = getCurrencyExponent(currencyCode);
  const [wholePart, fracPart = ""] = cleaned.split(".");

  if (exponent === 0 && fracPart.length > 0 && !/^0+$/.test(fracPart)) {
    throw new Error(`${currencyCode} does not support decimal minor units`);
  }

  if (fracPart.length > exponent) {
    throw new Error(
      `${currencyCode} supports at most ${exponent} decimal place${
        exponent === 1 ? "" : "s"
      }`
    );
  }

  const paddedFrac = fracPart.padEnd(exponent, "0");
  const combined = `${wholePart}${paddedFrac}`;
  const minor = Number(combined);

  if (!Number.isSafeInteger(minor)) {
    throw new Error("Amount is too large");
  }

  return minor;
}

export function formatMinor(
  amountMinor: number,
  currencyCode: string,
  locale = "en-IN"
): string {
  const exponent = getCurrencyExponent(currencyCode);
  const divisor = Math.pow(10, exponent);
  const value = amountMinor / divisor;

  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: currencyCode.toUpperCase(),
      minimumFractionDigits: exponent,
      maximumFractionDigits: exponent,
    }).format(value);
  } catch {
    return `${currencyCode} ${value.toFixed(exponent)}`;
  }
}

export function formatMinorPlain(
  amountMinor: number,
  currencyCode: string
): string {
  const exponent = getCurrencyExponent(currencyCode);
  const abs = Math.abs(amountMinor);
  const sign = amountMinor < 0 ? "-" : "";

  if (exponent === 0) {
    return `${sign}${abs}`;
  }

  const factor = Math.pow(10, exponent);
  const whole = Math.floor(abs / factor);
  const frac = String(abs % factor).padStart(exponent, "0");
  return `${sign}${whole}.${frac}`;
}
