import { DifficultyPicker } from '../../../components/tasks/DifficultyPicker';
import { RatingPicker } from '../../../components/tasks/RatingPicker';
import { Checkbox } from '../../../components/ui/checkbox';
import { FieldError } from '../../../components/ui/field';
import { InfoHint } from '../../../components/ui/info-hint';
import { ChoiceRow } from '../../../components/ui/radio-group';
import { useAuth } from '../../../lib/auth';
import { useCapabilities } from '../../../lib/capabilities';
import { previewPoints } from '../../../lib/difficulty-levels';
import { formatPoints } from '../../../lib/format';
import { PRESENCE_SETTER_NOTICE } from '../../../lib/presence-reasons';
import type { useFormValidation } from '../../../lib/use-form-validation';
import { awardsPresencePoints } from '../../../queries/event-presence';
import { useEvaluationScale } from '../../../queries/reference';
import { FormPicker, type PlacedForm } from '../../forms/FormPicker';
import { RatingGuideDialog } from '../../tracker/RatingGuideDialog';
import { difficultyHint, ratingHint } from '../../tracker/rating-guide/general';
import type {
  EventFormGroup,
  EventFormOptions,
  EventFormValues,
} from '../event-form-model';

type Bound = Pick<
  ReturnType<typeof useFormValidation>,
  'error' | 'errorId' | 'errorProps' | 'field' | 'slot'
>;

/** What the Event carries now, when it is edited (absent for a new one). */
export type StoredPresence = {
  /** The Form on its loc, as the picker names it. */
  placed: PlacedForm;
  difficulty: number | null;
  rating: number | null;
  pointsSetBy: string | null;
  /** The first code was given: everything here is fixed (decision 18). */
  started: boolean;
};

/**
 * **Prezență cu cod** on the Event form (R67 §C, #1241): the Form, made for
 * separate answers, and optionally one Dificultate and one Nota for everyone
 * who sends it. Only those who may add a completed Task in the Event's Group
 * set the points (`awardsPresencePoints`); whoever sets them is told they
 * receive none. Once the first code is given the section is read-only: the
 * points change from the Prezență page, with its confirmation.
 */
export function PresenceFields({
  id,
  values,
  onChange,
  form,
  group,
  options,
  stored,
  approving,
  disabled,
}: {
  /** A `useId()` of the form. */
  id: string;
  values: Pick<
    EventFormValues,
    | 'presence'
    | 'presenceFormId'
    | 'presencePoints'
    | 'presenceDifficulty'
    | 'presenceRating'
  >;
  onChange: (patch: Partial<EventFormValues>) => void;
  form: Bound;
  group: EventFormGroup | null;
  options: EventFormOptions;
  stored: StoredPresence | null;
  /** BC's review: approving makes the approver the points' setter. */
  approving: boolean;
  disabled: boolean;
}) {
  const memberId = useAuth().session?.user.id;
  const capabilities = useCapabilities().data;
  const scale = useEvaluationScale().data;
  const started = stored?.started === true;
  const awards = awardsPresencePoints(group, {
    capabilities: {
      createTopLevelGroups: capabilities?.createTopLevelGroups === true,
      seeLeadership: capabilities?.seeLeadership === true,
    },
    options,
  });
  const storedPoints =
    stored?.difficulty != null && stored.rating != null
      ? { difficulty: stored.difficulty, rating: stored.rating }
      : null;
  // Points never set on this Event may be untoggled by anyone: a Group
  // changed after ticking them must not trap the box.
  const canTogglePoints =
    !started && (awards || (values.presencePoints && storedPoints === null));
  const difficulty =
    values.presenceDifficulty === '' ? null : Number(values.presenceDifficulty);
  const rating =
    values.presenceRating === '' ? null : Number(values.presenceRating);
  const points = previewPoints(
    scale,
    values.presenceDifficulty,
    values.presenceRating,
  );
  const pointsChanged =
    storedPoints === null ||
    storedPoints.difficulty !== difficulty ||
    storedPoints.rating !== rating;
  // The setter receives none (spec §C): whoever saves new points, whoever
  // set the ones standing, and BC approving a Cerere de aprobare.
  const setsPoints =
    values.presencePoints &&
    awards &&
    (approving || pointsChanged || stored?.pointsSetBy === memberId);

  return (
    <fieldset
      data-slot="presence-fields"
      // Each control locks itself once started; the fieldset would lock the
      // hint that explains the code too.
      disabled={disabled}
      className="m-0 grid min-w-0 gap-3 border-0 p-0"
    >
      <legend className="sr-only">Prezență</legend>
      <div className="flex items-center justify-between gap-2">
        <ChoiceRow className="font-medium">
          <Checkbox
            checked={values.presence}
            disabled={disabled || started}
            aria-describedby={`${id}-presence-hint`}
            onCheckedChange={(next) => onChange({ presence: next === true })}
          />
          Prezență cu cod
        </ChoiceRow>
        <InfoHint label="Despre prezență" id={`${id}-presence-hint`}>
          Cei care vin introduc codul arătat la eveniment, apoi trimit
          formularul. Codul se poate arăta de la o oră înainte de început până
          la două ore după sfârșit.
        </InfoHint>
      </div>

      {started && (
        <p className="m-0 text-sm text-muted-foreground">
          Codul a fost dat deja: formularul rămâne același. Punctele se schimbă
          din pagina Prezență.
        </p>
      )}

      {values.presence && (
        <>
          <FormPicker
            presence
            optional={false}
            itemKind="event"
            value={values.presenceFormId}
            onChange={(presenceFormId) => onChange({ presenceFormId })}
            initial={stored?.placed ?? null}
            disabled={disabled || started}
            // R69: only Forms within the Event's Group's reach.
            group={group}
            selectProps={{
              ...form.field('presenceFormId'),
              'aria-required': true,
            }}
            error={<FieldError {...form.errorProps('presenceFormId')} />}
          />

          <ChoiceRow className="font-medium">
            <Checkbox
              checked={values.presencePoints}
              disabled={!canTogglePoints}
              aria-describedby={awards ? undefined : `${id}-points-hint`}
              onCheckedChange={(next) =>
                onChange({ presencePoints: next === true })
              }
            />
            Puncte pentru prezență
          </ChoiceRow>
          {!awards && (
            <p
              id={`${id}-points-hint`}
              className="m-0 text-sm text-muted-foreground"
            >
              Punctele le stabilește cine poate adăuga un task încheiat în
              grupul evenimentului.
            </p>
          )}

          {values.presencePoints && (
            <div className="grid gap-3">
              {awards && !started && !disabled && (
                <RatingGuideDialog
                  groupId={group?.id ?? null}
                  selection={{ difficulty, rating }}
                  onSet={(patch) =>
                    onChange({
                      ...(patch.difficulty !== undefined
                        ? { presenceDifficulty: String(patch.difficulty) }
                        : {}),
                      ...(patch.rating !== undefined
                        ? { presenceRating: String(patch.rating) }
                        : {}),
                    })
                  }
                />
              )}
              <DifficultyPicker
                label="Dificultate"
                prompt="Aceeași pentru toți cei care trimit formularul."
                value={difficulty}
                onChange={(next) =>
                  onChange({ presenceDifficulty: String(next) })
                }
                hint={difficultyHint}
                disabled={disabled || started || !awards}
                invalid={form.error('presenceDifficulty') !== undefined}
                errorId={form.errorId('presenceDifficulty')}
                groupRef={form.slot('presenceDifficulty').ref}
              />
              <FieldError {...form.errorProps('presenceDifficulty')} />
              <RatingPicker
                label="Nota"
                prompt="Alege o notă între 1 și 5."
                value={rating}
                onChange={(next) => onChange({ presenceRating: String(next) })}
                hint={ratingHint}
                disabled={disabled || started || !awards}
                invalid={form.error('presenceRating') !== undefined}
                errorId={form.errorId('presenceRating')}
                groupRef={form.slot('presenceRating').ref}
              />
              <FieldError {...form.errorProps('presenceRating')} />
              <p role="status" className="m-0 rounded-md bg-muted p-3 text-sm">
                {points === null
                  ? 'Alege dificultatea și nota pentru previzualizare.'
                  : `Fiecare primește ${formatPoints(points)} puncte când trimite formularul.`}
              </p>
              {setsPoints && (
                <p
                  data-slot="presence-setter-notice"
                  className="m-0 text-sm font-medium"
                >
                  {PRESENCE_SETTER_NOTICE}
                </p>
              )}
            </div>
          )}
        </>
      )}
    </fieldset>
  );
}
