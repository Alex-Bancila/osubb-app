import { useEffect, useRef, useState } from 'react';
import { releaseNotes } from 'virtual:release-notes';
import { useAuth } from '../../lib/auth';
import { useMyAdherenceMessage } from '../../queries/adherence-message';
import {
  useMarkReleaseNotesSeen,
  useSeenThrough,
} from '../../queries/release-notes';
import { decide, type GateDecision } from '../../release-notes/select';
import { ReleaseNotesDialog } from '../release-notes/ReleaseNotesDialog';

/**
 * **Ce e nou** over every page of the app (ruling R73, spec §C).
 *
 * A Member new to the app is marked silently at the newest note (decision 4);
 * one whose Role reaches none of their unseen notes is marked past them
 * silently too (decision 6). Otherwise the window shows the unseen notes their
 * Role reaches, and any way of closing it marks through the newest unseen
 * note, the hidden ones included.
 *
 * It comes last (decision 7): the shell already waited for the Privacy
 * Acknowledgement, and the window waits while the Adherence Message is being
 * read or is up. An Adherence read that failed shows nothing, so it does not
 * hold this window either.
 *
 * Kindness, not security: a failed mark still closes the window for this
 * load, and since the record did not move it comes back at the next one.
 */
export function ReleaseNotesGate() {
  const { claims } = useAuth();
  // Not an active Member: nothing to read, nothing to mark.
  if (!claims) return null;
  return <MemberReleaseNotes memberLevel={claims.member_level} />;
}

type ShowDecision = Extract<GateDecision, { kind: 'show' }>;

function MemberReleaseNotes({ memberLevel }: { memberLevel: number }) {
  const adherence = useMyAdherenceMessage();
  const seen = useSeenThrough();
  const { mutate: mark } = useMarkReleaseNotesSeen();
  const [closed, setClosed] = useState(false);
  // The last window shown. It stays mounted, closed, after a mark moves the
  // record and the decision turns to `none`, so Base UI runs its exit
  // transition and hands focus back instead of vanishing mid-close. It keeps
  // the Role it was chosen for: a Role change while it is open (a token
  // refresh after a promotion) shows what the new Role reaches, since closing
  // marks those notes seen too.
  const [shown, setShown] = useState<
    (ShowDecision & { memberLevel: number }) | null
  >(null);
  // The `through` a silent mark was last sent for: once per decision, and a
  // failure is not retried in this load.
  const silentlyMarked = useRef<string | null>(null);

  const decision = decide(releaseNotes, seen.data, memberLevel);
  const silentThrough = decision.kind === 'silent' ? decision.through : null;

  useEffect(() => {
    if (silentThrough === null || silentlyMarked.current === silentThrough)
      return;
    silentlyMarked.current = silentThrough;
    mark(silentThrough);
  }, [silentThrough, mark]);

  const adherenceWaits =
    adherence.isPending || (adherence.data != null && !adherence.data.answered);
  const opens = decision.kind === 'show' && !adherenceWaits;
  if (
    opens &&
    (shown?.through !== decision.through || shown.memberLevel !== memberLevel)
  )
    setShown({ ...decision, memberLevel });
  if (shown === null) return null;

  return (
    <ReleaseNotesDialog
      groups={shown.groups}
      open={opens && !closed}
      onClose={() => {
        if (closed) return;
        // Closed at once, whatever the mark's outcome.
        setClosed(true);
        mark(shown.through);
      }}
    />
  );
}
