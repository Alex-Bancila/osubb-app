import { useId } from 'react';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router';
import { useCapabilities } from '../../lib/capabilities';
import { formatDateWithYear } from '../../lib/format';
import { cn } from '../../lib/utils';
import type { ReleaseGroup } from '../../release-notes/select';
import type { ReleaseNote } from '../../release-notes/types';
import { SubHeading } from '../layout';
import { buttonVariants } from '../ui/button';

/**
 * A group's heading: its Release's date with the year, since Profil's
 * Noutăți spans years, or **În curând** before any Release.
 */
function releaseHeading(release: string | null): string {
  return release === null ? 'În curând' : formatDateWithYear(release);
}

/**
 * **Vezi** (decision 9): only for a note with a link, and only to a Member
 * whose route would admit them. While the capabilities are unknown a link
 * that needs one stays hidden. Kindness, not security: the route decides.
 */
function NoteLink({
  note,
  onFollow,
}: {
  note: ReleaseNote;
  onFollow?: () => void;
}) {
  const capability = note.linkCapability;
  const allowed = useCapabilities((row) =>
    capability === undefined ? true : row[capability] === true,
  );
  const admitted = capability === undefined || allowed.data === true;
  if (!note.link || !admitted) return null;
  return (
    <Link
      to={note.link}
      onClick={onFollow}
      className={cn(
        buttonVariants({ variant: 'outline', size: 'sm' }),
        'self-start',
      )}
    >
      Vezi
      <span className="sr-only">: {note.title}</span>
      <ArrowRight aria-hidden="true" data-icon="inline-end" />
    </Link>
  );
}

function ReleaseNoteItem({
  note,
  onFollow,
}: {
  note: ReleaseNote;
  onFollow?: () => void;
}) {
  return (
    <li className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0">
      <SubHeading as="h4" variant="label" className="wrap-anywhere">
        {note.title}
      </SubHeading>
      {/* Plain sentences (decision 9): never Formatted Text. */}
      <p className="m-0 text-sm text-muted-foreground wrap-anywhere">
        {note.body}
      </p>
      <NoteLink note={note} onFollow={onFollow} />
    </li>
  );
}

function ReleaseGroupSection({
  group,
  onFollow,
}: {
  group: ReleaseGroup;
  onFollow?: () => void;
}) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <SubHeading id={headingId}>{releaseHeading(group.release)}</SubHeading>
      <ul className="m-0 list-none divide-y divide-border p-0">
        {group.notes.map((note) => (
          <ReleaseNoteItem key={note.id} note={note} onFollow={onFollow} />
        ))}
      </ul>
    </section>
  );
}

/**
 * Release Notes (ruling R73) grouped by Release date, as `groupByRelease`
 * orders them: each note's title, its sentences and **Vezi**. The **Ce e nou**
 * window and Profil's **Noutăți** both draw it. `onFollow` runs when a **Vezi**
 * is followed, before the navigation.
 */
export function ReleaseNotesList({
  groups,
  onFollow,
  className,
}: {
  groups: readonly ReleaseGroup[];
  onFollow?: () => void;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col gap-5', className)}>
      {groups.map((group) => (
        <ReleaseGroupSection
          key={group.release ?? 'unreleased'}
          group={group}
          onFollow={onFollow}
        />
      ))}
    </div>
  );
}
