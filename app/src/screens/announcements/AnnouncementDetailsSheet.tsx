import { useState } from 'react';
import { Pencil, Pin, PinOff, Trash2 } from 'lucide-react';
import { AttachedLinksList } from '../../components/attached-link/AttachedLinksList';
import { FormattedText } from '../../components/formatted-text/FormattedText';
import { EmptyState } from '../../components/layout';
import { ErrorState } from '../../components/states';
import { MemberName } from '../../components/member/MemberName';
import { Button } from '../../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';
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
import { useCapability } from '../../lib/capabilities';
import {
  isAnnouncementRefusal,
  useDeleteAnnouncement,
  useSetAnnouncementPinned,
} from '../../queries/announcements';
import { useAnnouncementForm } from '../../queries/form-answers';
import { useMyGroupRoles } from '../../queries/my-groups';
import {
  NO_SUBJECTS,
  useReadNotificationsAbout,
} from '../../queries/notifications';
import { ItemFormBlock } from '../forms/ItemFormBlock';
import AnnouncementEditSheet from './AnnouncementEditSheet';
import { AnnouncementMeta } from './AnnouncementMeta';
import { AnnouncementTermen } from './AnnouncementTermen';
import {
  mayDeleteAnnouncement,
  mayManageAnnouncement,
  mayPinAnnouncement,
  type AnnouncementPresentation,
} from './announcements-presentation';
import AnnouncementReaders from './AnnouncementReaders';

type AnnouncementDetailsSheetProps = {
  announcement: AnnouncementPresentation | null;
  /**
   * A `?anunt=` link to an Announcement the member cannot read (deleted, or
   * outside their Audience): the sheet opens and says so.
   */
  unavailable?: boolean;
  /**
   * A `?anunt=` link whose Announcement could not be read (the read failed,
   * not refused): the sheet opens, says so and offers the retry. A retry
   * that answers opens the Announcement in it.
   */
  failed?: { onRetry: () => void; retrying: boolean } | null;
  onClose: () => void;
  /**
   * The Announcement was deleted from this sheet (#930); the screen closes it
   * and says so. Closing is the default.
   */
  onDeleted?: () => void;
};

export default function AnnouncementDetailsSheet({
  announcement,
  unavailable = false,
  failed = null,
  onClose,
  onDeleted = onClose,
}: AnnouncementDetailsSheetProps) {
  // The sheet stays mounted so it slides in and out; while it closes it
  // keeps showing what it held.
  const open = Boolean(announcement) || unavailable || failed !== null;
  // R53: opening reads its Notifications, an "Anunț actualizat" included --
  // the read row may already exist, so its trigger alone cannot.
  useReadNotificationsAbout(
    announcement ? [`announcement:${announcement.id}`] : NO_SUBJECTS,
  );
  const [held, setHeld] = useState({
    announcement,
    unavailable,
    failed: failed !== null,
  });
  if (
    open &&
    (held.announcement !== announcement ||
      held.unavailable !== unavailable ||
      held.failed !== (failed !== null))
  )
    setHeld({ announcement, unavailable, failed: failed !== null });
  const shown = open ? announcement : held.announcement;
  const showFailed = open ? failed !== null : held.failed;

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <SheetPortal>
        <SheetBackdrop />
        <SheetPopup side="bottom" className="gap-5 p-4 sm:max-w-2xl sm:p-6">
          {shown ? (
            <AnnouncementDetails announcement={shown} onDeleted={onDeleted} />
          ) : showFailed ? (
            <>
              <SheetHeader>
                <SheetTitle>Anunț</SheetTitle>
                <SheetDescription className="sr-only">
                  Anunțul din link nu a putut fi încărcat.
                </SheetDescription>
              </SheetHeader>
              <ErrorState
                text="Nu am putut încărca anunțul."
                retryLabel="Reîncearcă"
                onRetry={failed?.onRetry}
                retrying={failed?.retrying ?? false}
              />
            </>
          ) : (
            <>
              <SheetHeader>
                <SheetTitle>Anunț indisponibil</SheetTitle>
                <SheetDescription className="sr-only">
                  Anunțul din link nu poate fi deschis.
                </SheetDescription>
              </SheetHeader>
              <EmptyState bare>
                Acest anunț nu mai există sau nu îți este adresat.
              </EmptyState>
            </>
          )}
        </SheetPopup>
      </SheetPortal>
    </Sheet>
  );
}

function AnnouncementDetails({
  announcement,
  onDeleted,
}: {
  announcement: AnnouncementPresentation;
  onDeleted: () => void;
}) {
  return (
    <>
      <SheetHeader>
        <AnnouncementMeta
          announcement={announcement}
          className="flex-wrap"
          // No read state here: opening the sheet is what marks it read.
        />
        <SheetTitle className="mt-1.5">{announcement.title}</SheetTitle>
        {/* As on the card: the date under the title, then the author. */}
        <SheetDescription className="-mt-1 text-xs">
          <time dateTime={announcement.publishedAt}>
            {announcement.publishedLabel}
          </time>
        </SheetDescription>
        <AnnouncementTermen
          deadline={announcement.deadline}
          className="self-start"
        />
        <div className="flex min-w-0 items-center text-xs pointer-coarse:-my-1.5">
          {announcement.authorMember && (
            <MemberName
              {...announcement.authorMember}
              size="sm"
              className="text-xs"
            />
          )}
        </div>
      </SheetHeader>

      {/* Spec 2026-10-11: a rejected request tells its author why, as a
          cancelled Event does; Editează stays, and an edit asks again. */}
      {announcement.approvalStatus === 'rejected' && (
        <p className="m-0 grid gap-1 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm wrap-anywhere">
          <span className="text-xs font-bold tracking-wide text-destructive uppercase">
            Motivul respingerii
          </span>
          <span>{announcement.rejectionReason}</span>
        </p>
      )}

      <FormattedText
        view="full"
        text={announcement.body}
        className="text-sm leading-relaxed text-foreground/90"
      />

      {/* R46: each link reads "Deschide: <etichetă>" here; the list drops
          any address that is not http(s) (`safeHttpUrl`). */}
      <AttachedLinksList
        links={announcement.links}
        variant="details"
        buttonClassName="max-w-full text-left wrap-anywhere"
      />

      <AnnouncementFormSection announcementId={announcement.id} />

      <AnnouncementReaders announcement={announcement} />

      <AnnouncementManageActions
        key={announcement.id}
        announcement={announcement}
        onDeleted={onDeleted}
      />
    </>
  );
}

/**
 * The Form the Announcement carries, if any (R67, #1235): read on its own,
 * as the feed does not return it, and drawn by `ItemFormBlock`.
 */
function AnnouncementFormSection({
  announcementId,
}: {
  announcementId: number;
}) {
  const placed = useAnnouncementForm(announcementId);
  // A failed first read is not "no Form": the reader may still answer it.
  if (placed.isError && placed.data === undefined)
    return (
      <ErrorState
        error={placed.error}
        text="Nu am putut încărca formularul anunțului."
        onRetry={() => void placed.refetch()}
        retrying={placed.isFetching}
      />
    );
  if (!placed.data) return null;
  return (
    <ItemFormBlock
      instanceId={placed.data.instanceId}
      via={{ kind: 'announcement', id: announcementId }}
    />
  );
}

type Outcome = { tone: 'status' | 'alert'; text: string };

/**
 * Editează, "Fixează anunțul" / "Anulează fixarea" and Șterge (#857, #930),
 * only for a viewer `announcements_update` and `announcements_delete` let
 * through (`mayManageAnnouncement`). The feed's refetch carries every change:
 * an edit re-renders this sheet, a pin moves the card into or out of the
 * pinned band (R15), a delete removes the card and closes the sheet.
 */
function AnnouncementManageActions({
  announcement,
  onDeleted,
}: {
  announcement: AnnouncementPresentation;
  onDeleted: () => void;
}) {
  const bcOrModerator = useCapability('manageRoles').data === true;
  const bceRank = useCapability('seeLeadership').data === true;
  const memberId = useAuth().session?.user.id ?? null;
  const myGroups = useMyGroupRoles();
  const setPinned = useSetAnnouncementPinned();
  const remove = useDeleteAnnouncement();
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [editing, setEditing] = useState(false);
  // Each opening of Editează starts from the stored row.
  const [editOpenings, setEditOpenings] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const viewer = { bcOrModerator, bceRank, memberId, groups: myGroups.data };
  if (!mayManageAnnouncement(announcement, viewer)) return null;
  // R50: the pin is BC's on an organisation-wide Announcement.
  const mayPin = mayPinAnnouncement(announcement, viewer);
  // R68 point 13: BCE edits another author's Organization Announcement but
  // does not delete it.
  const mayDelete = mayDeleteAnnouncement(announcement, viewer);

  const pinned = announcement.pinned;
  const busy = setPinned.isPending || remove.isPending;

  function toggle() {
    setOutcome(null);
    setPinned.mutate(
      { id: announcement.id, pinned: !pinned },
      {
        onSuccess: () =>
          setOutcome({
            tone: 'status',
            text: pinned
              ? 'Anunțul nu mai este fixat.'
              : 'Anunțul a fost fixat.',
          }),
        onError: (cause) =>
          setOutcome({
            tone: 'alert',
            text: isAnnouncementRefusal(cause)
              ? 'Nu poți modifica acest anunț.'
              : 'Nu am putut schimba fixarea. Încearcă din nou.',
          }),
      },
    );
  }

  function confirmDelete() {
    setDeleteError(null);
    remove.mutate(announcement.id, {
      onSuccess: () => {
        setConfirming(false);
        onDeleted();
      },
      onError: (cause) =>
        setDeleteError(
          isAnnouncementRefusal(cause)
            ? 'Nu poți șterge acest anunț.'
            : 'Nu am putut șterge anunțul. Încearcă din nou.',
        ),
    });
  }

  return (
    <div className="space-y-2 border-t pt-4">
      {/* One row at every width: under `sm` Șterge is its icon alone (it
          keeps its name), and the pin button's label gives way first. */}
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          className="shrink-0 gap-2"
          disabled={busy}
          onClick={() => {
            setOutcome(null);
            setEditOpenings((count) => count + 1);
            setEditing(true);
          }}
        >
          <Pencil className="size-4" aria-hidden="true" />
          Editează
        </Button>
        {mayPin && (
          <Button
            type="button"
            variant="outline"
            className="min-w-0 gap-2"
            disabled={busy}
            onClick={toggle}
          >
            {pinned ? (
              <PinOff className="size-4" aria-hidden="true" />
            ) : (
              <Pin className="size-4" aria-hidden="true" />
            )}
            <span className="min-w-0 truncate">
              {pinned ? 'Anulează fixarea' : 'Fixează anunțul'}
            </span>
          </Button>
        )}
        {mayDelete && (
          <Button
            type="button"
            variant="destructive"
            className="ml-auto shrink-0 gap-2 max-sm:px-0"
            disabled={busy}
            onClick={() => {
              setOutcome(null);
              setDeleteError(null);
              setConfirming(true);
            }}
          >
            <Trash2 className="size-4" aria-hidden="true" />
            <span className="max-sm:sr-only">Șterge</span>
          </Button>
        )}
      </div>
      {outcome && (
        <p
          role={outcome.tone}
          className={
            outcome.tone === 'alert'
              ? 'm-0 text-sm text-destructive'
              : 'm-0 text-sm text-muted-foreground'
          }
        >
          {outcome.text}
        </p>
      )}

      <AnnouncementEditSheet
        key={editOpenings}
        announcement={announcement}
        open={editing}
        onOpenChange={setEditing}
        onSaved={() => {
          setEditing(false);
          setOutcome({ tone: 'status', text: 'Anunțul a fost actualizat.' });
        }}
      />

      <Dialog
        open={confirming}
        onOpenChange={(next) => {
          if (remove.isPending) return;
          setConfirming(next);
        }}
      >
        <DialogContent showCloseButton={!remove.isPending}>
          <DialogHeader>
            <DialogTitle>Ștergi anunțul?</DialogTitle>
            <DialogDescription>Membrii nu îl vor mai vedea.</DialogDescription>
          </DialogHeader>
          {deleteError && (
            <p role="alert" className="m-0 text-sm text-destructive">
              {deleteError}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={remove.isPending}
              onClick={() => setConfirming(false)}
            >
              Renunță
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={remove.isPending}
              onClick={confirmDelete}
            >
              {remove.isPending ? 'Se șterge…' : 'Șterge anunțul'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
