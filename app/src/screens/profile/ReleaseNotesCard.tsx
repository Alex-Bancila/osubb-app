import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { releaseNotes } from 'virtual:release-notes';
import { ListRow, Panel, rowListClass } from '../../components/layout';
import { ReleaseNotesList } from '../../components/release-notes/ReleaseNotesList';
import {
  Sheet,
  SheetBackdrop,
  SheetDescription,
  SheetHeader,
  SheetPopup,
  SheetPortal,
  SheetTitle,
} from '../../components/ui/sheet';
import { useAuth } from '../../lib/auth';
import { groupByRelease, reaches } from '../../release-notes/select';

/**
 * **Noutăți** (ruling R73, decision 8), on Profil's Preferințe tab: every
 * Release Note the Member's Role reaches, seen or not, in a sheet. It reads
 * the build only and writes nothing — the Ce e nou window owns "seen".
 */
export function ReleaseNotesCard() {
  const { claims } = useAuth();
  const [open, setOpen] = useState(false);
  const level = claims?.member_level ?? 0;
  const groups = groupByRelease(releaseNotes.filter((n) => reaches(n, level)));

  return (
    <Panel title="Noutăți" flush>
      <ul className={rowListClass}>
        <ListRow
          className="relative has-[button:hover]:bg-muted"
          action={
            <ChevronRight
              aria-hidden="true"
              className="size-4 shrink-0 text-muted-foreground"
            />
          }
        >
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="block w-full cursor-pointer border-0 bg-transparent p-0 text-left text-sm font-semibold text-foreground underline-offset-4 outline-none after:absolute after:inset-0 hover:underline focus-visible:after:outline-2 focus-visible:after:outline-offset-[-2px] focus-visible:after:outline-solid focus-visible:after:outline-ring"
          >
            Ce e nou în aplicație
          </button>
          <p className="m-0 text-sm text-muted-foreground">
            Ce s-a schimbat de la o versiune la alta.
          </p>
        </ListRow>
      </ul>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetPortal>
          <SheetBackdrop />
          <SheetPopup
            side="bottom"
            className="max-h-[85dvh] gap-5 overflow-y-auto p-4 sm:max-w-2xl sm:p-6"
          >
            <SheetHeader>
              <SheetTitle>Ce e nou în aplicație</SheetTitle>
              <SheetDescription>
                Noutățile care se potrivesc rolului tău.
              </SheetDescription>
            </SheetHeader>
            {groups.length === 0 ? (
              <p className="m-0 text-sm text-muted-foreground">
                Nicio noutate încă.
              </p>
            ) : (
              <ReleaseNotesList
                groups={groups}
                onFollow={() => setOpen(false)}
              />
            )}
          </SheetPopup>
        </SheetPortal>
      </Sheet>
    </Panel>
  );
}
