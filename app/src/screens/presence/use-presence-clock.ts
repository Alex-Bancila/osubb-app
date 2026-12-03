import { useEffect, useState } from 'react';

/** The code changes every 30 seconds; nothing here needs a finer step. */
const TICK = 30 * 1000;

/**
 * The wall clock for a Presence block (#1242), kept only while `needed`
 * says it can change what the block shows (`presenceClockNeeded`): the
 * code's window opening and closing, the Form's last day ending.
 */
export function usePresenceClock(needed: (now: number) => boolean): number {
  const [now, setNow] = useState(() => Date.now());
  const active = needed(now);
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => setNow(Date.now()), TICK);
    return () => window.clearInterval(timer);
  }, [active]);
  return now;
}
