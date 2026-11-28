'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { useRouter } from 'next/navigation';
import { useCallback, useState } from 'react';
import { PersonaCard, type PersonaSelection } from '@/components/PersonaCard';
import { ThemeWipe } from '@/components/ThemeWipe';
import { EASE_OUT, EASE_SNAP, THEME_MORPH_MS } from '@/lib/motion';
import { usePersonaTheme } from '@/lib/theme';
import { useReducedMotionRepRoar } from '@/lib/use-reduced-motion';
import { useRepRoarStore } from '@/lib/store';
import { sound } from '@/lib/sound';

const LOGO = 'REPROAR'.split('');

/**
 * S1 — Persona select (UX spec §4). Full-bleed split: sergeant left, physio
 * right, kinetic logotype on the center seam. Selection fires a radial
 * shockwave from the touch point, starts the whole-screen theme morph, and
 * flies the portrait orb along a bezier-ish path into the top-left corner —
 * the shared-element signature transition — before routing to S2.
 */
export default function PersonaSelectPage() {
  const router = useRouter();
  const reduced = useReducedMotionRepRoar();
  const personaId = useRepRoarStore((s) => s.personaId);
  const [selection, setSelection] = useState<PersonaSelection | null>(null);
  usePersonaTheme(personaId);

  const handleSelect = useCallback(
    (sel: PersonaSelection) => {
      if (selection) return;
      setSelection(sel);
      const store = useRepRoarStore.getState();
      store.setPersona(sel.personaId);
      sound.play('switch');

      if (reduced) {
        router.push('/setup');
        return;
      }
      // The orb flight (~700ms) lands as the theme morph completes, then route.
      window.setTimeout(() => router.push('/setup'), THEME_MORPH_MS);
    },
    [selection, reduced, router],
  );

  const flightTarget = { x: 24, y: 24, size: 40 };

  return (
    <main className="relative flex h-dvh min-h-screen flex-col overflow-hidden">
      <ThemeWipe />

      {/* Split halves — both are real buttons (§11) */}
      <div className="flex min-h-0 flex-1 flex-row">
        <PersonaCard personaId="sergeant" onSelect={handleSelect} />
        <PersonaCard personaId="physio" onSelect={handleSelect} />

        {/* Center seam: kinetic logotype, letters idle at ±2° breathing rotation */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="flex flex-col items-center gap-1 rounded-panel border border-white/5 bg-base/85 px-6 py-4 shadow-2xl shadow-black/60 backdrop-blur">
            <div className="flex overflow-hidden" aria-hidden>
              {LOGO.map((ch, i) => (
                <motion.span
                  key={i}
                  className="font-display text-4xl font-bold text-ink-primary md:text-5xl"
                  animate={reduced ? {} : { rotate: [1.6, -1.6, 1.6] }}
                  transition={{
                    duration: 3.2 + i * 0.35,
                    repeat: Infinity,
                    ease: 'easeInOut',
                    delay: i * 0.2,
                  }}
                  style={{ transformOrigin: '50% 90%' }}
                >
                  {ch}
                </motion.span>
              ))}
            </div>
            <span className="text-[11px] font-semibold uppercase tracking-[0.3em] text-ink-muted">
              Motion in, motivation out
            </span>
          </div>
        </div>
      </div>

      {/* Selection shockwave: radial accent ring from the touch point (500ms) */}
      <AnimatePresence>
        {selection && !reduced && (
          <motion.div
            key="shockwave"
            aria-hidden
            className="pointer-events-none fixed z-40 rounded-full border-4 border-accent"
            style={{ left: selection.x, top: selection.y, x: '-50%', y: '-50%' }}
            initial={{ width: 0, height: 0, opacity: 0.9 }}
            animate={{ width: 420, height: 420, opacity: 0 }}
            transition={{ duration: 0.5, ease: EASE_OUT }}
          />
        )}
      </AnimatePresence>

      {/* Shared-element orb flight: card orb → top-left session orb (~700ms) */}
      <AnimatePresence>
        {selection && !reduced && (
          <motion.div
            key="orb-flight"
            aria-hidden
            className="pointer-events-none fixed z-50 rounded-full"
            style={{
              left: selection.orbRect.left + selection.orbRect.width / 2,
              top: selection.orbRect.top + selection.orbRect.height / 2,
              width: selection.orbRect.width,
              height: selection.orbRect.width,
              x: '-50%',
              y: '-50%',
              background:
                'radial-gradient(circle at 38% 34%, var(--accent-hot) 0%, var(--accent) 48%, transparent 78%)',
            }}
            initial={{ scale: 1, opacity: 1 }}
            animate={{
              x: ['-50%', '-50%'],
              y: ['-50%', '-50%'],
              left: [
                selection.orbRect.left + selection.orbRect.width / 2,
                flightTarget.x + flightTarget.size / 2 + 60,
                flightTarget.x + flightTarget.size / 2,
              ],
              top: [
                selection.orbRect.top + selection.orbRect.height / 2,
                flightTarget.y + flightTarget.size / 2 - 40,
                flightTarget.y + flightTarget.size / 2,
              ],
              scale: flightTarget.size / selection.orbRect.width,
              opacity: [1, 1, 0.9],
            }}
            transition={{ duration: THEME_MORPH_MS / 1000, ease: EASE_SNAP }}
          />
        )}
      </AnimatePresence>

      {/* Persistent session orb destination — present from the start so the
          flight lands on something (S2/S3 top bars mirror it). */}
      <div
        aria-hidden
        className="fixed left-6 top-6 z-30 h-10 w-10 rounded-full opacity-0"
        style={{
          background:
            'radial-gradient(circle at 38% 34%, var(--accent-hot) 0%, var(--accent) 48%, transparent 78%)',
        }}
      />
    </main>
  );
}
