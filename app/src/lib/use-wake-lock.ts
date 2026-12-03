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
    let sentinel: WakeLockSentinel | null = null;
    let stopped = false;

    async function acquire() {
      if (document.visibilityState !== 'visible') return;
      if (sentinel !== null && !sentinel.released) return;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (stopped) void next.release().catch(() => undefined);
        else sentinel = next;
      } catch {
        // Quietly: the screen may dim, and nothing else changes.
      }
    }

    const onVisibility = () => void acquire();
    void acquire();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', onVisibility);
      void sentinel?.release().catch(() => undefined);
      sentinel = null;
    };
  }, [active]);
}
