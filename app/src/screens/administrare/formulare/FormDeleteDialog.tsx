import { useState } from 'react';
import {
  DeleteForGoodDialog,
  type DeleteDialogControls,
} from '../../../components/delete-for-good/DeleteForGoodDialog';
import { NO_UNDO } from '../../../components/delete-for-good/delete-text';
import { Button } from '../../../components/ui/button';
import { DialogDescription, DialogFooter } from '../../../components/ui/dialog';
import { describeFailure, reasonCopy } from '../../../lib/command-reasons';
import {
  useFormAction,
  type FormState,
  type FormSummary,
} from '../../../queries/forms';

const FAILED = 'Nu am putut șterge formularul. Reîncearcă.';

/**
 * **Șterge** on a Form (decision 11), from its row's menu: for good, and only
 * a Form nobody has answered and no item carries. BC's state of the Form
 * (`form_states`) says beforehand which of the two holds it, so the dialog
 * explains and offers Arhivează instead of a delete the server would refuse;
 * the server decides again inside its transaction.
 */
export function FormDeleteDialog({
  form,
  state,
  onOpenChange,
  returnFocus,
  onDeleted,
  onArchive,
}: {
  /** The Form asked about; `null` keeps the dialog closed. */
  form: FormSummary | null;
  state: FormState | undefined;
  onOpenChange: (open: boolean) => void;
  returnFocus: () => HTMLElement | null;
  onDeleted: (form: FormSummary) => void;
  /** Archiving instead; absent for a Form already archived. */
  onArchive?: (form: FormSummary) => void;
}) {
  return (
    <DeleteForGoodDialog
      title={form ? `Ștergi definitiv formularul „${form.title}”?` : ''}
      open={form !== null}
      onOpenChange={onOpenChange}
      returnFocus={returnFocus}
    >
      {(controls) =>
        form && (
          <FormDeleteBody
            form={form}
            state={state}
            controls={controls}
            onDeleted={onDeleted}
            onArchive={form.archivedAt ? undefined : onArchive}
          />
        )
      }
    </DeleteForGoodDialog>
  );
}

function FormDeleteBody({
  form,
  state,
  controls,
  onDeleted,
  onArchive,
}: {
  form: FormSummary;
  state: FormState | undefined;
  controls: DeleteDialogControls;
  onDeleted: (form: FormSummary) => void;
  onArchive?: (form: FormSummary) => void;
}) {
  const remove = useFormAction();
  const [error, setError] = useState<string | null>(null);
  // What holds the Form: its Responses first, as the command checks them.
  const held = state?.locked
    ? 'form_has_responses'
    : state?.inUse
      ? 'form_in_use'
      : null;

  async function deleteForm() {
    setError(null);
    controls.setBusy(true);
    try {
      await remove.mutateAsync({ action: 'delete', formId: form.id });
      controls.close(true);
      onDeleted(form);
    } catch (failure) {
      controls.setBusy(false);
      setError(describeFailure(failure, FAILED).message);
    }
  }

  const keep = (
    <Button
      type="button"
      variant="outline"
      disabled={remove.isPending}
      onClick={() => controls.close()}
    >
      Păstrează
    </Button>
  );
  const archive = onArchive && (
    <Button
      type="button"
      variant="outline"
      disabled={remove.isPending}
      onClick={() => {
        controls.close();
        onArchive(form);
      }}
    >
      Arhivează
    </Button>
  );

  if (held)
    return (
      <>
        <DialogDescription>{reasonCopy(held)}</DialogDescription>
        <DialogFooter>
          {keep}
          {archive}
        </DialogFooter>
      </>
    );

  return (
    <>
      <DialogDescription>
        {state
          ? 'Se șterg formularul și întrebările lui. Nimeni nu i-a răspuns și nu este pus nicăieri.'
          : // Its state could not be read (or it is newer than the read): the
            // server decides, and says so if the Form is held.
            'Se șterg formularul și întrebările lui, dacă nimeni nu i-a răspuns și nu este pus nicăieri.'}{' '}
        {NO_UNDO}
      </DialogDescription>
      {error && (
        <p role="alert" className="m-0 text-sm text-destructive">
          {error}
        </p>
      )}
      <DialogFooter>
        {keep}
        <Button
          type="button"
          variant="destructive"
          disabled={remove.isPending}
          onClick={() => void deleteForm()}
        >
          {remove.isPending ? 'Se șterge…' : 'Șterge definitiv'}
        </Button>
      </DialogFooter>
    </>
  );
}
