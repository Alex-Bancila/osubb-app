import { useId, useState } from 'react';
import { Button } from '../../../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../../components/ui/dialog';
import { FieldError } from '../../../components/ui/field';
import { Select } from '../../../components/ui/select';
import { describeFailure } from '../../../lib/command-reasons';
import type { Group } from '../../../queries/reference';
import { useFormAction, type FormSummary } from '../../../queries/forms';
import { duplicateGroupId, formGroupName } from './form-groups';

const FAILED = 'Nu am putut duplica formularul. Reîncearcă.';

type Original = Pick<FormSummary, 'id' | 'title' | 'groupId'>;

/**
 * **Duplică** on a Form (R69, #1270): the copy goes into a Group the copier
 * writes in, the original's when they write there. The copy has the same
 * questions and settings and is placed nowhere, so its kind and its Group
 * still change in the editor. A Minimum Level above the copier's own is
 * lowered by the server to theirs (#1269). Asked only of someone who writes
 * in more than one Group: anyone else's copy goes where the original is.
 */
export function FormDuplicateDialog({
  form,
  groups,
  onOpenChange,
  returnFocus,
  onDuplicated,
}: {
  /** The Form to copy; `null` keeps the dialog closed. */
  form: Original | null;
  /** The Groups the copier writes Forms in. */
  groups: readonly Group[];
  onOpenChange: (open: boolean) => void;
  returnFocus: () => HTMLElement | null;
  onDuplicated: (copyId: number) => void;
}) {
  const duplicate = useFormAction();
  return (
    <Dialog
      open={form !== null}
      onOpenChange={(next) => {
        // A copy on its way: the dialog stays to show its outcome.
        if (!next && !duplicate.isPending) onOpenChange(false);
      }}
    >
      <DialogContent finalFocus={() => returnFocus() ?? true}>
        {form && (
          // Keyed by the Form: each opening starts from its own Group.
          <DuplicateBody
            key={form.id}
            form={form}
            groups={groups}
            duplicate={duplicate}
            onCancel={() => onOpenChange(false)}
            onDuplicated={(copyId) => {
              onOpenChange(false);
              onDuplicated(copyId);
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function DuplicateBody({
  form,
  groups,
  duplicate,
  onCancel,
  onDuplicated,
}: {
  form: Original;
  groups: readonly Group[];
  duplicate: ReturnType<typeof useFormAction>;
  onCancel: () => void;
  onDuplicated: (copyId: number) => void;
}) {
  const id = useId();
  // Until a Group is picked the default follows the Groups as they load.
  const [picked, setPicked] = useState<number | null>(null);
  const groupId = picked ?? duplicateGroupId(form, groups);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    if (groupId === null) {
      setError('Alege grupul copiei.');
      return;
    }
    setError(null);
    try {
      const copyId = await duplicate.mutateAsync({
        action: 'duplicate',
        formId: form.id,
        groupId,
      });
      onDuplicated(copyId);
    } catch (failure) {
      setError(describeFailure(failure, FAILED).message);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{`Duplici formularul „${form.title}”?`}</DialogTitle>
      </DialogHeader>
      <DialogDescription>
        Copia are aceleași întrebări și setări, fără răspunsuri, și nu e pusă
        nicăieri. Alege grupul căruia îi aparține.
      </DialogDescription>
      <div className="grid gap-1.5">
        <label htmlFor={`${id}-group`} className="text-sm font-semibold">
          Grupul copiei
        </label>
        <Select
          id={`${id}-group`}
          name="group_id"
          placeholder="Alege grupul"
          value={groupId === null ? '' : String(groupId)}
          options={groups.map((group) => ({
            value: String(group.id),
            label: formGroupName(group),
          }))}
          disabled={duplicate.isPending}
          aria-invalid={error !== null && groupId === null ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onValueChange={(next) => {
            setError(null);
            setPicked(next === '' ? null : Number(next));
          }}
        />
        <FieldError id={`${id}-error`}>{error ?? undefined}</FieldError>
      </div>
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          disabled={duplicate.isPending}
          onClick={onCancel}
        >
          Renunță
        </Button>
        <Button
          type="button"
          disabled={duplicate.isPending}
          onClick={() => void confirm()}
        >
          {duplicate.isPending ? 'Se duplică…' : 'Duplică'}
        </Button>
      </DialogFooter>
    </>
  );
}
