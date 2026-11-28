/**
 * prefers-reduced-motion hook (UX spec §3 + §11). When reduced:
 *   - springs become 120ms fades (components swap transition props)
 *   - the orb renders as a 4-state static glyph (VoiceOrb fallback)
 *   - the odometer cross-fades instead of rolling
 *   - the particle background is replaced by a static gradient
 * Content and state stay fully readable in both modes.
 */

'use client';

import { useEffect, useState } from 'react';

const QUERY = '(prefers-reduced-motion: reduce)';

function readReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia(QUERY).matches;
}

export function useReducedMotionRepRoar(): boolean {
  const [reduced, setReduced] = useState<boolean>(readReducedMotion);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia(QUERY);
    const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);

  return reduced;
}
