/**
 * Persona theme plumbing + canvas palette (UX spec §2, §5.8).
 * The CSS custom properties live in app/globals.css scoped by
 * [data-persona] on <html> — this file only *reads* them and applies the
 * attribute; it never redefines tokens.
 */

'use client';

import { useEffect } from 'react';
import type { PersonaId } from '@/lib/types';

/** Sergeant defaults — matches :root in app/globals.css. */
export interface AccentPalette {
  accent: string;
  accentHot: string;
  accentDim: string;
  user: string;
  ok: string;
  warn: string;
  bad: string;
  bgBase: string;
  panel: string;
}

const FALLBACK: AccentPalette = {
  accent: '#ffb000',
  accentHot: '#ff3b30',
  accentDim: '#5c4300',
  user: '#4da3ff',
  ok: '#34c759',
  warn: '#ffb000',
  bad: '#ff3b30',
  bgBase: '#0b0d10',
  panel: '#14181d',
};

const PHYSIO: AccentPalette = {
  ...FALLBACK,
  accent: '#3ddc97',
  accentHot: '#7cf3c4',
  accentDim: '#0e4d3a',
};

/**
 * Read the current persona palette from the resolved CSS custom properties.
 * SSR / jsdom safe: returns the sergeant fallback when `document` or the
 * custom properties are unavailable.
 */
export function getAccentPalette(persona?: PersonaId | null): AccentPalette {
  if (persona === 'physio') return PHYSIO;
  if (typeof document === 'undefined') return FALLBACK;
  const cs = getComputedStyle(document.documentElement);
  const read = (name: string, fallback: string): string => {
    const v = cs.getPropertyValue(name).trim();
    return v || fallback;
  };
  return {
    accent: read('--accent', FALLBACK.accent),
    accentHot: read('--accent-hot', FALLBACK.accentHot),
    accentDim: read('--accent-dim', FALLBACK.accentDim),
    user: read('--user', FALLBACK.user),
    ok: read('--ok', FALLBACK.ok),
    warn: read('--warn', FALLBACK.warn),
    bad: read('--bad', FALLBACK.bad),
    bgBase: read('--bg-base', FALLBACK.bgBase),
    panel: read('--panel', FALLBACK.panel),
  };
}

/**
 * Apply the persona to the whole app by setting data-persona on <html>.
 * All accent surfaces re-theme instantly; screens layer the 700ms wipe on top
 * (see ThemeWipe). Mirrors the attribute set in app/layout.tsx.
 */
export function applyPersonaToDocument(personaId: PersonaId | null | undefined): void {
  if (typeof document === 'undefined') return;
  if (personaId) {
    document.documentElement.dataset.persona = personaId;
  } else {
    delete document.documentElement.dataset.persona;
  }
}

/** Keep <html data-persona> in sync with the store for the lifetime of a screen. */
export function usePersonaTheme(personaId: PersonaId | null | undefined): void {
  useEffect(() => {
    applyPersonaToDocument(personaId);
  }, [personaId]);
}

/**
 * Shared keyboard focus ring (UX spec §11): 2px accent outline + 4px offset.
 * Applied next to Tailwind utilities on every interactive control.
 */
export const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--accent)] focus-visible:ring-offset-4 focus-visible:ring-offset-[color:var(--bg-base)]';

/** Tabular-numeral guard (§2.2) — numerals must not shift width as they tick. */
export const TABULAR = { fontVariantNumeric: 'tabular-nums' } as const;
