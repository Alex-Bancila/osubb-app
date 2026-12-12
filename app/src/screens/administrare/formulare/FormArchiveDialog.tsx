import { useState } from 'react';
import { Button } from '../../../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../../components/ui/dialog';
import { describeFailure } from '../../../lib/command-reasons';
import {
  useFormAction,
  type FormState,
  type FormSummary,
} from '../../../queries/forms';
import { ITEM_PAGE } from '../../forms/form-paths';
import { formReaders } from './form-text';

const FAILED = 'Nu am putut arhiva formularul. Reîncearcă.';

/**
 * **Arhivează** on a Form (decision 11, amended 2026-12-04): the Form goes
 * into the archive with its Responses. Nothing can place it, none of its
 * locuri takes an answer, and only its writers read its Responses (its
 * Group's leadership, BC and the Moderator, R69 decision 5), until **Scoate
 * din arhivă** brings it all back as it was. The writer's state of the Form
 * (`form_states`) names the items still carrying it, since their readers
 * stop answering there.
 */
export function FormArchiveDialog({
  form,
  state,
  onOpenChange,
  returnFocus,
  onArchived,
}: {
  /** The Form asked about; `null` keeps the dialog closed. */
  form: FormSummary | null;
  state: FormState | undefined;
  onOpenChange: (open: boolean) => void;
  returnFocus: () => HTMLElement | null;
  onArchived: (form: FormSummary) => void;
}) {
  const archive = useFormAction();
  const [error, setError] = useState<string | null>(null);
  const places = state?.places ?? [];
  const atEvent = places.some((place) => place.kind === 'event');

  async function confirm(target: FormSummary) {
    setError(null);
    try {
      await archive.mutateAsync({ action: 'archive', formId: target.id });
      onOpenChange(false);
      onArchived(target);
    } catch (failure) {
      setError(describeFailure(failure, FAILED).message);
    }
  }

  return (
    <Dialog
      open={form !== null}
      onOpenChange={(next) => {
        if (archive.isPending) return;
        if (!next) setError(null);
        onOpenChange(next);
      }}
    >
      <DialogContent finalFocus={() => returnFocus() ?? true}>
        <DialogHeader>
          <DialogTitle>
            {form ? `Arhivezi formularul „${form.title}”?` : ''}
          </DialogTitle>
        </DialogHeader>
        <DialogDescription>
          {`Intră în arhivă cu răspunsurile lui: nu mai poate fi pus nicăieri, nimeni nu-i mai răspunde și răspunsurile le citesc doar ${formReaders(form?.organization)}. Îl scoți oricând din arhivă, cu tot ce avea.`}
        </DialogDescription>
        {places.length > 0 && (
          <div className="grid gap-1.5 text-sm" data-slot="archive-places">
            <p className="m-0 font-semibold">Încă e pus pe:</p>
            <ul className="m-0 grid list-disc gap-0.5 pl-5">
              {places.map((place) => (
                <li
                  key={`${place.kind}-${place.id}`}
                  className="wrap-break-word"
                >
                  {ITEM_PAGE[place.kind].noun} · {place.title}
                </li>
              ))}
            </ul>
            {atEvent && (
              <p className="m-0 text-muted-foreground">
                La un eveniment, codul de prezență merge în continuare, dar
                formularul nu se mai trimite, deci nici punctele lui nu vin.
              </p>
            )}
          </div>
        )}
        {error && (
          <p role="alert" className="m-0 text-sm text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={archive.isPending}
            onClick={() => onOpenChange(false)}
          >
            Renunță
          </Button>
          <Button
            type="button"
            disabled={archive.isPending || form === null}
            onClick={() => {
              if (form) void confirm(form);
            }}
          >
            {archive.isPending ? 'Se arhivează…' : 'Arhivează'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
