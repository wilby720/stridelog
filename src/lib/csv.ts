const FORMULA_TRIGGER_RE = /^[=+\-@\t\r]/;
const PLAIN_NUMBER_RE = /^-?\d+(\.\d+)?$/;

/**
 * RFC-4180 CSV escaping with spreadsheet formula-injection neutralization.
 * Numeric values (including negative numbers like -5.2) are left untouched.
 */
export function csvEscape(val: unknown): string {
  if (val == null) return "";
  let str = String(val);
  if (
    typeof val === "string" &&
    FORMULA_TRIGGER_RE.test(str) &&
    !PLAIN_NUMBER_RE.test(str.trim())
  ) {
    str = `'${str}`;
  }
  if (
    str.includes(",") ||
    str.includes('"') ||
    str.includes("\n") ||
    str.includes("\r")
  ) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}
