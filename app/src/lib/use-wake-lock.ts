import { useEffect } from 'react';

/**
 * Keeps the screen on while `active` (Screen Wake Lock), for a page meant to
 * stay in view: the Presence Code (R67, #1241). The browser drops the lock
 * whenever the page is hidden, so it is asked for again each time the page
 * is shown. Everything fails quietly: an unsupported browser, a battery
 * saver or a refusal only means the screen may dim.
 */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return;
    // Every lock the browser grants, so cleanup releases them all.
    const held = new Set<WakeLockSentinel>();
    let requesting = false;
    let stopped = false;

    async function acquire() {
      if (stopped || requesting) return;
      if (document.visibilityState !== 'visible') return;
      if ([...held].some((sentinel) => !sentinel.released)) return;
      requesting = true;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (stopped) void next.release().catch(() => undefined);
        else held.add(next);
      } catch {
        // Quietly: the screen may dim, and nothing else changes.
      } finally {
        requesting = false;
      }
    }

    const onVisibility = () => void acquire();
    void acquire();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', onVisibility);
      for (const sentinel of held)
        void sentinel.release().catch(() => undefined);
      held.clear();
    };
  }, [active]);
}
