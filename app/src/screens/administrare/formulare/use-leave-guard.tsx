import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { Button } from '../../../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../../components/ui/dialog';

/** Marks the history entry the guard adds over the editor's own. */
const GUARD = 'osubbLeaveGuard';

function onGuard(): boolean {
  const state: unknown = window.history.state;
  return (
    state !== null &&
    typeof state === 'object' &&
    (state as Record<string, unknown>)[GUARD] === true
  );
}

function pushGuard() {
  const state: unknown = window.history.state;
  window.history.pushState(
    {
      ...(state !== null && typeof state === 'object' ? state : {}),
      [GUARD]: true,
    },
    '',
    window.location.href,
  );
}

/**
 * The router's place of this entry in the tab's history (`idx`, which the
 * guard entry copies from the page's own); `null` where it is not known.
 */
function historyIndex(): number | null {
  const state: unknown = window.history.state;
  if (state === null || typeof state !== 'object') return null;
  const idx = (state as Record<string, unknown>).idx;
  return typeof idx === 'number' ? idx : null;
}

/** Where the Member asked to go when the page asked first. */
type Attempt =
  | { kind: 'link'; to: string }
  | { kind: 'back' }
  | { kind: 'run'; run: () => void };

type Leave = { to: string; replace: boolean; state?: unknown };

/**
 * Asks before a page with unsaved changes is left (R67, decided 2026-12-02
 * for the Form editor), whichever way the Member leaves:
 *
 * - **a link in the app** (the back link, the menu, the bar): a click on any
 *   same-site link is held while `dirty`, and the page asks;
 * - **the browser's or the phone's back**: the app's router has no blocker
 *   (it is not a data router), so while `dirty` the guard adds one history
 *   entry over the page's own, at the same address. Back lands on the page's
 *   own entry and the page asks, putting the guard back; once nothing is
 *   unsaved, the same back goes on by itself, so the extra entry costs no
 *   second press. A page that opened first in its tab has nothing before it:
 *   leaving by back goes to `home`;
 * - **closing or reloading the tab**: the browser's own question
 *   (`beforeunload`).
 *
 * `leave` is the page's own way out (after a save): it steps off the guard
 * entry first, so the history holds the page once. `confirm` runs a step of
 * the page's own that drops the draft (Duplică), asking first while `dirty`.
 *
 * A held link is followed by its address alone: a `Link`'s own `state` or
 * `replace` does not carry over (no link on the editor has either).
 */
export function useLeaveGuard(
  dirty: boolean,
  home: string,
): {
  dialog: ReactNode;
  leave: (to: string, options?: { replace?: boolean; state?: unknown }) => void;
  confirm: (run: () => void) => void;
} {
  const navigate = useNavigate();
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const dirtyRef = useRef(dirty);
  const guarded = useRef(false);
  const leaving = useRef(false);
  const pending = useRef<Leave | null>(null);

  // A page reached again by back onto the guard entry it left behind (it was
  // saved, then left by a link) owns that entry: the next back moves on.
  useEffect(() => {
    if (onGuard()) guarded.current = true;
  }, []);

  useEffect(() => {
    dirtyRef.current = dirty;
    if (dirty && !leaving.current && !onGuard()) {
      pushGuard();
      guarded.current = true;
    }
  }, [dirty]);

  // The browser's own question, for a tab closed or reloaded.
  useEffect(() => {
    if (!dirty) return;
    const ask = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // Older browsers ask only when a return value is set.
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [dirty]);

  // A link: held in the capture phase, before the router's own handler.
  useEffect(() => {
    if (!dirty) return;
    const hold = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const target = event.target;
      const anchor =
        target instanceof Element
          ? target.closest<HTMLAnchorElement>('a[href]')
          : null;
      if (
        !anchor ||
        anchor.hasAttribute('download') ||
        (anchor.target !== '' && anchor.target !== '_self')
      )
        return;
      const url = new URL(anchor.href, window.location.href);
      // Another site opens apart and leaves the page as it is.
      if (url.origin !== window.location.origin) return;
      event.preventDefault();
      event.stopPropagation();
      setAttempt({ kind: 'link', to: url.pathname + url.search + url.hash });
    };
    document.addEventListener('click', hold, true);
    return () => document.removeEventListener('click', hold, true);
  }, [dirty]);

  // Back: from the guard entry onto the page's own.
  useEffect(() => {
    const popped = () => {
      const next = pending.current;
      if (next) {
        pending.current = null;
        void navigate(next.to, { replace: next.replace, state: next.state });
        return;
      }
      if (leaving.current || !guarded.current || onGuard()) return;
      if (dirtyRef.current) {
        pushGuard();
        setAttempt({ kind: 'back' });
        return;
      }
      // Nothing unsaved any more: the press was meant for the page before.
      guarded.current = false;
      window.history.back();
    };
    window.addEventListener('popstate', popped);
    return () => window.removeEventListener('popstate', popped);
  }, [navigate]);

  function leave(
    to: string,
    { replace = false, state }: { replace?: boolean; state?: unknown } = {},
  ) {
    leaving.current = true;
    setAttempt(null);
    if (guarded.current && onGuard()) {
      // Off the guard first; the router moves once its entry is gone.
      guarded.current = false;
      pending.current = { to, replace, state };
      window.history.back();
      return;
    }
    void navigate(to, { replace, state });
  }

  function confirm(run: () => void) {
    if (dirtyRef.current) setAttempt({ kind: 'run', run });
    else run();
  }

  function discard() {
    const current = attempt;
    if (!current) return;
    if (current.kind === 'link') {
      leave(current.to);
      return;
    }
    if (current.kind === 'run') {
      setAttempt(null);
      current.run();
      return;
    }
    // The page opened first in its tab (a link from elsewhere): there is no
    // entry before it to go back to, so back leads to the page's home, in
    // the page's place: the page left behind is not one back away.
    if (historyIndex() === 0) {
      leave(home, { replace: true });
      return;
    }
    // Back, past the guard just put back and the page's own entry.
    leaving.current = true;
    guarded.current = false;
    setAttempt(null);
    window.history.go(-2);
  }

  const dialog = (
    <Dialog
      open={attempt !== null}
      onOpenChange={(open) => {
        if (!open) setAttempt(null);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Pleci fără să salvezi?</DialogTitle>
        </DialogHeader>
        <DialogDescription>
          Ai modificări nesalvate în formular. Dacă pleci acum, se pierd.
        </DialogDescription>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => setAttempt(null)}
          >
            Rămâi
          </Button>
          <Button type="button" variant="destructive" onClick={discard}>
            Pleacă fără să salvezi
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );

  return { dialog, leave, confirm };
}
