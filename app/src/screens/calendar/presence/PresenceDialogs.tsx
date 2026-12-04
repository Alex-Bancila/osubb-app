import { useId, useMemo, useState, type ReactNode } from 'react';

import { MemberName } from '../../../components/member/MemberName';
import type { MemberIdentity } from '../../../components/member/member-identity';
import { DifficultyPicker } from '../../../components/tasks/DifficultyPicker';
import { RatingPicker } from '../../../components/tasks/RatingPicker';
import { Button } from '../../../components/ui/button';
import { Checkbox } from '../../../components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../../components/ui/dialog';
import { FieldError } from '../../../components/ui/field';
import { Textarea } from '../../../components/ui/input';
import { ChoiceRow } from '../../../components/ui/radio-group';
import { describeFailure } from '../../../lib/command-reasons';
import { previewPoints } from '../../../lib/difficulty-levels';
import { formatMemberCount, formatPointCount } from '../../../lib/format';
import { PRESENCE_SETTER_NOTICE } from '../../../lib/presence-reasons';
import {
  fieldForPresencePointsReason,
  presencePointsSchema,
} from '../../../lib/schemas/presence-points';
import { useFormValidation } from '../../../lib/use-form-validation';
import {
  usePresencePointsPreview,
  useRemoveEventPresence,
  useReopenPresenceForm,
  useSetEventPresencePoints,
  useStopEventPresence,
  type PresencePoints,
  type PresencePointsPreview,
} from '../../../queries/event-presence';
import { useEvent } from '../../../queries/events';
import { useEvaluationScale } from '../../../queries/reference';
import { RatingGuideDialog } from '../../tracker/RatingGuideDialog';
import {
  formLastMinute,
  pointsChangeLines,
  reopenLabel,
} from './presence-text';
import { difficultyHint, ratingHint } from '../../tracker/rating-guide/general';

const NO_UNDO = 'Nu se poate anula.';

/** What the page says once an action went through. */
type OnDone = (receipt: string) => void;

/**
 * One confirmation: a trigger, a question, what it does, and the command.
 * A refusal stays in the dialog, in Romanian; success closes it.
 */
function ConfirmDialog({
  trigger,
  triggerLabel,
  triggerVariant = 'outline',
  open: controlledOpen,
  onOpenChange,
  returnFocus,
  title,
  body,
  confirmLabel,
  destructive = false,
  failure,
  pending,
  onConfirm,
}: {
  /** The trigger's accessible name when it differs from its words. */
  triggerLabel?: string;
  /** Absent when a menu item opens the dialog (`open`, `onOpenChange`). */
  trigger?: ReactNode;
  triggerVariant?: 'outline' | 'default';
  /** Controlled: the caller opens and closes it. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Where focus goes when it closes, for a dialog opened from a menu. */
  returnFocus?: () => HTMLElement | null;
  title: string;
  body: ReactNode;
  confirmLabel: string;
  destructive?: boolean;
  failure: string;
  pending: boolean;
  /** Runs the command; throws its refusal. */
  onConfirm: () => Promise<void>;
}) {
  const [ownOpen, setOwnOpen] = useState(false);
  const open = controlledOpen ?? ownOpen;
  const setOpen = (next: boolean) => {
    setOwnOpen(next);
    onOpenChange?.(next);
  };
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return;
        setOpen(next);
        setError(null);
      }}
    >
      {trigger !== undefined && (
        <Button
          type="button"
          variant={triggerVariant}
          size="sm"
          className="min-h-11"
          aria-label={triggerLabel}
          onClick={() => {
            setError(null);
            setOpen(true);
          }}
        >
          {trigger}
        </Button>
      )}
      <DialogContent
        finalFocus={returnFocus ? () => returnFocus() ?? true : undefined}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        {body}
        {error && (
          <p role="alert" className="m-0 text-sm text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => setOpen(false)}
          >
            Renunță
          </Button>
          <Button
            type="button"
            variant={destructive ? 'destructive' : 'default'}
            disabled={pending}
            onClick={async () => {
              setError(null);
              try {
                await onConfirm();
                setOpen(false);
              } catch (cause) {
                setError(describeFailure(cause, failure).message);
              }
            }}
          >
            {pending ? 'Se trimite…' : confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * **Scoate din prezență** on one row (decision 21): whatever the Member's
 * state, with a confirmation naming them and the points they lose.
 */
export function RemovePresenceDialog({
  eventId,
  member,
  points,
  open,
  onOpenChange,
  returnFocus,
  onDone,
}: {
  eventId: number;
  member: MemberIdentity;
  /** The points their Presence Task carries; null when they have none. */
  points: number | null;
  /** Opened from the row's "⋯" menu, which owns the state. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The row's "⋯" button, where focus returns. */
  returnFocus: () => HTMLElement | null;
  onDone: OnDone;
}) {
  const remove = useRemoveEventPresence();
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      returnFocus={returnFocus}
      title="Scoți membrul din prezență?"
      destructive
      confirmLabel="Scoate din prezență"
      failure="Nu am putut scoate membrul din prezență. Încearcă din nou."
      pending={remove.isPending}
      body={
        <div className="grid justify-items-start gap-2">
          <MemberName {...member} size="sm" />
          <DialogDescription>
            {points === null
              ? 'Nu are puncte pentru această prezență.'
              : `Pierde taskul de prezență și cele ${formatPointCount(points)}.`}{' '}
            Nu mai poate da codul la acest eveniment; răspunsul trimis rămâne.{' '}
            {NO_UNDO}
          </DialogDescription>
        </div>
      }
      onConfirm={async () => {
        await remove.mutateAsync({ eventId, memberId: member.memberId });
        onDone('Membrul a fost scos din prezență.');
      }}
    />
  );
}

/** **Oprește prezența**: no code is shown or given afterwards. */
export function StopPresenceDialog({
  eventId,
  formOpenUntil,
  onDone,
}: {
  eventId: number;
  formOpenUntil: string;
  onDone: OnDone;
}) {
  const stop = useStopEventPresence();
  return (
    <ConfirmDialog
      trigger="Oprește prezența"
      title="Oprești prezența?"
      destructive
      confirmLabel="Oprește prezența"
      failure="Nu am putut opri prezența. Încearcă din nou."
      pending={stop.isPending}
      body={
        <DialogDescription>
          Codul nu se mai arată și nimeni nu îl mai poate da. Cei prezenți rămân
          pe listă și pot trimite formularul până la{' '}
          {formLastMinute(formOpenUntil)}. {NO_UNDO}
        </DialogDescription>
      }
      onConfirm={async () => {
        await stop.mutateAsync(eventId);
        onDone('Prezența a fost oprită.');
      }}
    />
  );
}

/**
 * **Redeschide formularul** once its window has passed (decision 21): those
 * present who have not sent it get until the end of the next day and one
 * Notification. Never brings the code back.
 */
export function ReopenFormDialog({
  eventId,
  owed,
  onDone,
}: {
  eventId: number;
  owed: number;
  onDone: OnDone;
}) {
  const reopen = useReopenPresenceForm();
  return (
    <ConfirmDialog
      trigger={reopenLabel(owed)}
      triggerVariant="default"
      title="Redeschizi formularul?"
      confirmLabel="Redeschide formularul"
      failure="Nu am putut redeschide formularul. Încearcă din nou."
      pending={reopen.isPending}
      body={
        <DialogDescription>
          {owed === 1
            ? 'Membrul prezent care nu a trimis formularul îl poate trimite până la sfârșitul zilei de mâine și primește o notificare.'
            : `Cei ${formatMemberCount(owed)} prezenți care nu au trimis formularul îl pot trimite până la sfârșitul zilei de mâine și primesc o notificare.`}{' '}
          Codul nu se mai dă.
        </DialogDescription>
      }
      onConfirm={async () => {
        await reopen.mutateAsync(eventId);
        onDone('Formularul a fost redeschis.');
      }}
    />
  );
}

/** "Dificultate 3, Nota 4 · 12 puncte", or "fără puncte". */
function pointsLabel(
  points: { difficulty: number | null; rating: number | null } | null,
  scale: ReturnType<typeof useEvaluationScale>['data'],
): string {
  if (!points || points.difficulty === null || points.rating === null)
    return 'fără puncte';
  const total = previewPoints(scale, points.difficulty, points.rating);
  return `Dificultate ${points.difficulty}, Nota ${points.rating}${total === null ? '' : ` · ${formatPointCount(total)}`}`;
}

/**
 * **Schimbă punctele** (decision 18): new points for everyone, or none, with
 * a reason, then a confirmation from `preview_event_presence_points` that
 * names how many Members move. Once the Form has closed and some still owe
 * it, the confirmation offers **Redeschide formularul pentru cei N**,
 * unticked.
 */
export function ChangePointsDialog({
  eventId,
  current,
  onDone,
}: {
  eventId: number;
  current: { difficulty: number | null; rating: number | null };
  onDone: OnDone;
}) {
  const id = useId();
  const scale = useEvaluationScale().data;
  const groupId = useEvent(eventId).data?.groupId ?? null;
  const change = useSetEventPresencePoints();
  const hadPoints = current.difficulty !== null && current.rating !== null;
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<'edit' | 'confirm'>('edit');
  const [withPoints, setWithPoints] = useState(hadPoints);
  const [difficulty, setDifficulty] = useState(
    hadPoints ? String(current.difficulty) : '',
  );
  const [rating, setRating] = useState(hadPoints ? String(current.rating) : '');
  const [reason, setReason] = useState('');
  const [reopen, setReopen] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const schema = useMemo(
    () =>
      presencePointsSchema({
        difficulty: current.difficulty,
        rating: current.rating,
      }),
    [current.difficulty, current.rating],
  );
  const form = useFormValidation(
    schema,
    { withPoints, difficulty, rating, reason },
    fieldForPresencePointsReason,
  );

  const points: PresencePoints =
    withPoints && difficulty !== '' && rating !== ''
      ? { difficulty: Number(difficulty), rating: Number(rating) }
      : null;
  const preview = usePresencePointsPreview(
    eventId,
    points,
    open && step === 'confirm',
  );
  const each = previewPoints(scale, difficulty, rating);

  function start() {
    setStep('edit');
    setWithPoints(hadPoints);
    setDifficulty(hadPoints ? String(current.difficulty) : '');
    setRating(hadPoints ? String(current.rating) : '');
    setReason('');
    setReopen(false);
    form.reset();
    setFailure(null);
    setOpen(true);
  }

  function next() {
    if (!form.validate()) return;
    setFailure(null);
    setReopen(false);
    setStep('confirm');
  }

  async function confirm() {
    setFailure(null);
    try {
      const result = await change.mutateAsync({
        eventId,
        points,
        reason: reason.trim(),
        reopenForm: reopen,
      });
      setOpen(false);
      onDone(
        result.reopened > 0
          ? `Punctele au fost schimbate, iar formularul a fost redeschis pentru ${formatMemberCount(result.reopened)}.`
          : 'Punctele au fost schimbate.',
      );
    } catch (cause) {
      setFailure(
        describeFailure(
          cause,
          'Nu am putut schimba punctele. Încearcă din nou.',
        ).message,
      );
    }
  }

  const busy = change.isPending;
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (busy) return;
        setOpen(value);
      }}
    >
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="min-h-11"
        onClick={start}
      >
        Schimbă punctele
      </Button>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {step === 'edit'
              ? 'Schimbă punctele prezenței'
              : 'Schimbi punctele prezenței?'}
          </DialogTitle>
        </DialogHeader>
        {step === 'edit' ? (
          <div className="grid gap-3" data-slot="presence-points-edit">
            <DialogDescription>
              Aceleași pentru toți cei prezenți. Taskurile date deja se
              corectează.
            </DialogDescription>
            <div className="grid gap-1" {...form.slot('withPoints')}>
              <ChoiceRow className="font-medium">
                <Checkbox
                  checked={withPoints}
                  aria-describedby={
                    form.error('withPoints') === undefined
                      ? undefined
                      : form.errorId('withPoints')
                  }
                  onCheckedChange={(value) => setWithPoints(value === true)}
                />
                Puncte pentru prezență
              </ChoiceRow>
              <FieldError {...form.errorProps('withPoints')} />
            </div>
            {withPoints && (
              <>
                <RatingGuideDialog
                  groupId={groupId}
                  selection={{
                    difficulty: difficulty === '' ? null : Number(difficulty),
                    rating: rating === '' ? null : Number(rating),
                  }}
                  onSet={(patch) => {
                    if (patch.difficulty !== undefined)
                      setDifficulty(String(patch.difficulty));
                    if (patch.rating !== undefined)
                      setRating(String(patch.rating));
                  }}
                />
                <DifficultyPicker
                  label="Dificultate"
                  prompt="Aceeași pentru toți cei care trimit formularul."
                  value={difficulty === '' ? null : Number(difficulty)}
                  onChange={(value) => setDifficulty(String(value))}
                  hint={difficultyHint}
                  invalid={form.error('difficulty') !== undefined}
                  errorId={form.errorId('difficulty')}
                  groupRef={form.slot('difficulty').ref}
                />
                <FieldError {...form.errorProps('difficulty')} />
                <RatingPicker
                  label="Nota"
                  prompt="Alege o notă între 1 și 5."
                  value={rating === '' ? null : Number(rating)}
                  onChange={(value) => setRating(String(value))}
                  hint={ratingHint}
                  invalid={form.error('rating') !== undefined}
                  errorId={form.errorId('rating')}
                  groupRef={form.slot('rating').ref}
                />
                <FieldError {...form.errorProps('rating')} />
                {each !== null && (
                  <p
                    role="status"
                    className="m-0 rounded-md bg-muted p-3 text-sm"
                  >
                    Fiecare primește {formatPointCount(each)}.
                  </p>
                )}
                <p className="m-0 text-sm font-medium">
                  {PRESENCE_SETTER_NOTICE}
                </p>
              </>
            )}
            <label htmlFor={`${id}-reason`} className="text-sm font-medium">
              Motivul
            </label>
            <Textarea
              id={`${id}-reason`}
              value={reason}
              rows={3}
              aria-required="true"
              onChange={(event) => setReason(event.target.value)}
              {...form.field('reason', `${id}-reason-hint`)}
            />
            <p
              id={`${id}-reason-hint`}
              className="m-0 text-sm text-muted-foreground"
            >
              Îl primesc în notificare membrii ale căror puncte se schimbă.
            </p>
            <FieldError {...form.errorProps('reason')} />
            <FieldError>{form.formError}</FieldError>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setOpen(false)}
              >
                Renunță
              </Button>
              <Button type="button" onClick={next}>
                Continuă
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <div className="grid gap-3" data-slot="presence-points-confirm">
            <DialogDescription>
              Acum: {pointsLabel(current, scale)}. După:{' '}
              {pointsLabel(points, scale)}.
            </DialogDescription>
            {preview.isPending ? (
              <p role="status" className="m-0 text-sm">
                Se numără cine se schimbă…
              </p>
            ) : preview.isError ? (
              <p role="alert" className="m-0 text-sm text-destructive">
                {
                  describeFailure(
                    preview.error,
                    'Nu am putut număra cine se schimbă.',
                  ).message
                }
              </p>
            ) : (
              <>
                <PointsChangeSummary
                  preview={preview.data}
                  withPoints={points !== null}
                />
                {preview.data.formClosed && preview.data.owed > 0 && (
                  <div className="grid gap-1">
                    <ChoiceRow className="font-medium">
                      <Checkbox
                        checked={reopen}
                        aria-describedby={`${id}-reopen-hint`}
                        onCheckedChange={(value) => setReopen(value === true)}
                      />
                      {reopenLabel(preview.data.owed)}
                    </ChoiceRow>
                    <p
                      id={`${id}-reopen-hint`}
                      className="m-0 text-sm text-muted-foreground"
                    >
                      Formularul s-a închis. Cei care nu l-au trimis îl pot
                      trimite până la sfârșitul zilei de mâine și primesc o
                      notificare.
                    </p>
                  </div>
                )}
              </>
            )}
            {failure && (
              <p role="alert" className="m-0 text-sm text-destructive">
                {failure}
              </p>
            )}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => setStep('edit')}
              >
                Înapoi
              </Button>
              <Button
                type="button"
                // A refresh that failed leaves numbers that may no longer hold.
                disabled={busy || preview.data === undefined || preview.isError}
                onClick={() => void confirm()}
              >
                {busy ? 'Se trimite…' : 'Schimbă punctele'}
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function PointsChangeSummary({
  preview,
  withPoints,
}: {
  preview: PresencePointsPreview;
  withPoints: boolean;
}) {
  const [head, ...rest] = pointsChangeLines(preview, withPoints);
  return (
    <div className="grid gap-1 text-sm" data-slot="presence-points-summary">
      <p className="m-0">{head}</p>
      {rest.length > 0 && (
        <ul className="m-0 ps-5">
          {rest.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
