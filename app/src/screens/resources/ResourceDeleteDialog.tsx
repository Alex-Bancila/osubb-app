import { useState } from 'react';
import {
  Consequences,
  DeleteForGoodDialog,
  type DeleteDialogControls,
} from '../../components/delete-for-good/DeleteForGoodDialog';
import { Button } from '../../components/ui/button';
import { DialogDescription, DialogFooter } from '../../components/ui/dialog';
import { describeFailure } from '../../lib/command-reasons';
import { useDeleteResource, type Resource } from '../../queries/resources';

const FAILED = 'Nu am putut șterge resursa. Reîncearcă.';

/** What deleting the Resource does to the Form it opens (decision 11). */
function formConsequence(resource: Resource): string | null {
  if (!resource.form) return null;
  return resource.form.mode === 'single'
    ? 'Formularul rămâne pus oriunde altundeva. Răspunsurile date prin această resursă rămân în setul lui, la BC și Moderator.'
    : 'Formularul se închide: nimeni nu mai răspunde, iar răspunsurile primite rămân doar pentru BC și Moderator.';
}

/**
 * **Șterge** on a Resource, behind its ⋯ menu: one confirmation naming the
 * Resource and, when it opens a Form, what happens to the answers. Nobody
 * is told (decision 14 has no Notification either way).
 */
export function ResourceDeleteDialog({
  resource,
  onOpenChange,
  returnFocus,
  onDeleted,
}: {
  /** The Resource to delete; `null` while the dialog is closed. */
  resource: Resource | null;
  onOpenChange: (open: boolean) => void;
  returnFocus: () => HTMLElement | null;
  onDeleted: (receipt: string) => void;
}) {
  return (
    <DeleteForGoodDialog
      title="Ștergi resursa?"
      open={resource !== null}
      onOpenChange={onOpenChange}
      returnFocus={returnFocus}
    >
      {(controls) =>
        resource && (
          <DeleteBody
            resource={resource}
            controls={controls}
            onDeleted={onDeleted}
          />
        )
      }
    </DeleteForGoodDialog>
  );
}

function DeleteBody({
  resource,
  controls,
  onDeleted,
}: {
  resource: Resource;
  controls: DeleteDialogControls;
  onDeleted: (receipt: string) => void;
}) {
  const remove = useDeleteResource();
  const [error, setError] = useState<string | null>(null);
  const consequence = formConsequence(resource);

  async function confirm() {
    setError(null);
    controls.setBusy(true);
    try {
      await remove.mutateAsync(resource.id);
      controls.close(true);
      onDeleted(`Resursa „${resource.title}” a fost ștearsă.`);
    } catch (failure) {
      controls.setBusy(false);
      setError(describeFailure(failure, FAILED).message);
    }
  }

  return (
    <>
      <DialogDescription className="[overflow-wrap:anywhere]">
        „{resource.title}” dispare din Resurse pentru toți. Nu poate fi
        recuperată.
      </DialogDescription>
      {consequence && (
        <Consequences
          label="Ce se întâmplă cu formularul"
          items={[consequence]}
        />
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
          disabled={remove.isPending}
          onClick={() => controls.close()}
        >
          Renunță
        </Button>
        <Button
          type="button"
          variant="destructive"
          disabled={remove.isPending}
          onClick={() => void confirm()}
        >
          {remove.isPending ? 'Se șterge…' : 'Șterge resursa'}
        </Button>
      </DialogFooter>
    </>
  );
}
