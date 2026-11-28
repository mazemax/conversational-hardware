/**
 * Tiny className joiner — filters falsy values and joins with spaces.
 * Stands in for clsx/tailwind-merge (no new dependencies allowed).
 */
export type ClassValue = string | number | false | null | undefined;

export function cn(...values: ClassValue[]): string {
  return values.filter(Boolean).join(" ");
}
