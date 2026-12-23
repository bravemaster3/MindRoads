import type { Hash } from "./primitives.ts";

/**
 * Canonical JSON (RFC 8785): the same content always gives the same text, so the same hash.
 * JavaScript already writes numbers and strings the way the RFC asks. Only key order is added.
 */
export const canonicalJson = (value: unknown): string => {
  if (value === null || typeof value === "boolean") return JSON.stringify(value);
  if (typeof value === "string") {
    if (!value.isWellFormed()) throw new TypeError("text contains half a character");
    return JSON.stringify(value);
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new TypeError("numbers must be finite");
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (typeof value === "object") {
    const entries = Object.entries(value).filter(([, v]) => v !== undefined);
    // The RFC sorts by UTF-16 code units, which is what "<" compares.
    entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${canonicalJson(k)}:${canonicalJson(v)}`).join(",")}}`;
  }
  throw new TypeError(`${typeof value} is not JSON`);
};

export const sameContent = (a: unknown, b: unknown): boolean =>
  a === b || (a !== undefined && b !== undefined && canonicalJson(a) === canonicalJson(b));

export const hashBytes = async (bytes: Uint8Array<ArrayBuffer>): Promise<Hash> => {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return `sha256:${Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("")}`;
};

export const hashOf = (value: unknown): Promise<Hash> =>
  hashBytes(new TextEncoder().encode(canonicalJson(value)));
