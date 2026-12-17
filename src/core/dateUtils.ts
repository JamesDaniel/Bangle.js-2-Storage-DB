/**
 * Returns the current UTC epoch timestamp in whole milliseconds.
 *
 * Espruino notes:
 * - `Date.now()` is already UTC epoch time (unaffected by `E.setTimeZone` / `E.setDST`
 *   transitions, which only shift local getters like `getHours()`).
 * - Unlike desktop JS engines, Espruino returns a float with fractional milliseconds from
 *   `Date.now()`, so we floor it here to guarantee an integer timestamp everywhere.
 */
export function nowUtcMs(): number {
  return Math.floor(Date.now());
}
