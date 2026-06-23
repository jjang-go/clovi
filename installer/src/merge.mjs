// Pure deep-merge used when layering settings into user/project scope files.
// Extracted from cli.mjs so it is unit-testable in isolation.

/** True for plain objects (not arrays, not null). */
export function isObj(v) {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

/**
 * Deep-merge `b` onto `a` without mutating either.
 * - objects: merged key-by-key (b wins on scalar conflicts)
 * - arrays: unioned and de-duplicated
 * - scalars: b replaces a
 */
export function deepMerge(a, b) {
  if (Array.isArray(a) && Array.isArray(b)) return [...new Set([...a, ...b])];
  if (isObj(a) && isObj(b)) {
    const out = { ...a };
    for (const k of Object.keys(b)) out[k] = k in a ? deepMerge(a[k], b[k]) : b[k];
    return out;
  }
  return b;
}
