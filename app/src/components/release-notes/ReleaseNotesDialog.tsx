import { useRef } from 'react';
import type { ReleaseGroup } from '../../release-notes/select';
import { Button } from '../ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';
import { ReleaseNotesList } from './ReleaseNotesList';

/**
 * **Ce e nou** (ruling R73, decision 7): the Release Notes a Member has not
 * seen, in the app's dialog. Unlike the Adherence Message it closes any way:
 * **Am înțeles**, the ×, Escape, a tap outside, or following a **Vezi**, and
 * each calls `onClose` once. The notes scroll between a fixed title and
 * footer, so **Am înțeles** stays in reach.
 */
export function ReleaseNotesDialog({
  groups,
  open,
  onClose,
}: {
  groups: readonly ReleaseGroup[];
  open: boolean;
  onClose: () => void;
}) {
  // Focus starts on Am înțeles rather than the scroller, so Enter closes the
  // window at once; Tab still reaches the scroller.
  const understood = useRef<HTMLButtonElement>(null);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent
        data-release-notes=""
        initialFocus={understood}
        className="grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden"
      >
        <DialogHeader>
          <DialogTitle>Ce e nou</DialogTitle>
        </DialogHeader>
        {/* Focusable, so a keyboard scrolls it too. */}
        <div
          role="region"
          aria-label="Noutăți"
          tabIndex={0}
          className="-mx-4 min-h-0 overflow-y-auto px-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <ReleaseNotesList groups={groups} onFollow={onClose} />
        </div>
        <DialogFooter>
          <Button ref={understood} onClick={onClose}>
            Am înțeles
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
