'use client';

import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { ThemeWipe } from '@/components/ThemeWipe';
import { useRepRoarStore } from '@/lib/store';

// WorkoutSession.tsx imports agora-rtc-react / agora-agent-client-toolkit at
// module level (they touch `window` on import) — keep the whole module out of SSR.
const WorkoutAgoraProvider = dynamic(
  () => import('@/components/WorkoutSession').then((m) => m.WorkoutAgoraProvider),
  { ssr: false },
);
const WorkoutSession = dynamic(
  () => import('@/components/WorkoutSession').then((m) => m.WorkoutSession),
  { ssr: false },
);

/**
 * S3 — Live workout (the hero screen, UX spec §5). Mounts the browser-only
 * Agora provider + session wiring once the setup screen has stored a session
 * bootstrap; a direct navigation without one bounces back to S1.
 */
export default function WorkoutPage() {
  const router = useRouter();
  const bootstrap = useRepRoarStore((s) => s.bootstrap);

  useEffect(() => {
    if (!bootstrap) router.replace('/');
  }, [bootstrap, router]);

  if (!bootstrap) {
    return (
      <main className="flex min-h-screen items-center justify-center">
        <ThemeWipe />
        <p className="text-sm text-ink-muted">No live session — pick a coach first.</p>
      </main>
    );
  }

  return (
    <WorkoutAgoraProvider>
      <WorkoutSession
        bootstrap={bootstrap}
        onSessionEnded={() => router.push('/results')}
      />
    </WorkoutAgoraProvider>
  );
}
