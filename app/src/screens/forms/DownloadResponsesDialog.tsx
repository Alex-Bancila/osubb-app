import { useId, useState } from 'react';
import { Download } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { Checkbox } from '../../components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';
import {
  ChoiceRow,
  RadioCard,
  RadioGroup,
  RadioGroupItem,
} from '../../components/ui/radio-group';
import { useCapability } from '../../lib/capabilities';
import { describeFailure } from '../../lib/command-reasons';
import type { FormInstanceView } from '../../queries/form-answers';
import { useFormStates } from '../../queries/forms';
import { useRoles } from '../../queries/reference';

const FAILED = 'Nu am putut descărca răspunsurile. Reîncearcă.';

type Scope = 'loc' | 'form';

/** `3 locuri`, `1 loc`. */
function locsLabel(count: number): string {
  return count === 1 ? '1 loc' : `${count} locuri`;
}

/**
 * **Descarcă** on Răspunsuri (R70, #1279): the Responses as an Excel file,
 * built in the browser. Whoever reads a loc downloads it; the whole Form only
 * its writers, BC and the Moderator (decision 4), as `form_states()` names
 * them; email and phone only at BCE rank or above, off by default (decision
 * 5). The writer loads with the first download, in its own chunk.
 */
export function DownloadResponsesDialog({
  view,
  formLocCount,
}: {
  view: FormInstanceView;
  /** How many locuri of this Form the viewer reads. */
  formLocCount: number;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // A file on its way: the dialog stays until it is saved.
        if (!busy) setOpen(next);
      }}
    >
      <Button
        type="button"
        variant="outline"
        data-slot="download-responses"
        onClick={() => setOpen(true)}
      >
        <Download aria-hidden="true" />
        Descarcă
      </Button>
      <DialogContent>
        {open && (
          <DownloadBody
            view={view}
            formLocCount={formLocCount}
            busy={busy}
            setBusy={setBusy}
            onDone={() => setOpen(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function DownloadBody({
  view,
  formLocCount,
  busy,
  setBusy,
  onDone,
}: {
  view: FormInstanceView;
  formLocCount: number;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  onDone: () => void;
}) {
  const id = useId();
  const managesAnyGroup = useCapability('managesAnyGroup').data === true;
  const seesContacts = useCapability('seeDirectory').data === true;
  const states = useFormStates(managesAnyGroup);
  const roles = useRoles();
  // The whole Form: a row of form_states() is the sign the viewer writes it.
  const writesForm = states.data?.has(view.form.id) === true;
  const offersWholeForm = writesForm && formLocCount > 1;
  const [scope, setScope] = useState<Scope>('loc');
  const [withContacts, setWithContacts] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const locName = view.instance.label ?? view.form.title;

  async function download() {
    setError(null);
    setBusy(true);
    try {
      const { downloadResponses } =
        await import('./download/ResponsesDownload');
      await downloadResponses({
        formId: view.form.id,
        instanceId:
          scope === 'form' && offersWholeForm ? null : view.instance.id,
        locName: view.instance.label,
        withContacts: seesContacts && withContacts,
        roles: new Map(
          [...(roles.data ?? new Map<string, { name: string }>())].map(
            ([code, role]) => [code, role.name],
          ),
        ),
      });
      setBusy(false);
      onDone();
    } catch (failure) {
      setBusy(false);
      setError(describeFailure(failure, FAILED).message);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Descarci răspunsurile?</DialogTitle>
      </DialogHeader>
      <DialogDescription>
        Un fișier Excel cu trei foi: răspunsurile, câte unul pe rând, apoi
        întrebările și graficele. E o copie: ce se schimbă în aplicație după
        aceea nu ajunge în el.
      </DialogDescription>
      {offersWholeForm && (
        <div className="grid gap-2">
          <p id={`${id}-scope`} className="m-0 text-sm font-semibold">
            Ce descarci
          </p>
          <RadioGroup
            aria-labelledby={`${id}-scope`}
            value={scope}
            onValueChange={(value) => setScope(value as Scope)}
            disabled={busy}
          >
            <RadioCard>
              <RadioGroupItem value="loc" />
              <span className="grid gap-0.5 text-sm">
                <span className="font-medium">Acest loc</span>
                <span className="text-muted-foreground [overflow-wrap:anywhere]">
                  {locName}
                </span>
              </span>
            </RadioCard>
            <RadioCard>
              <RadioGroupItem value="form" />
              <span className="grid gap-0.5 text-sm">
                <span className="font-medium">Toate locurile formularului</span>
                <span className="text-muted-foreground">
                  {`${locsLabel(formLocCount)}, cu o coloană care spune locul fiecărui răspuns`}
                </span>
              </span>
            </RadioCard>
          </RadioGroup>
        </div>
      )}
      {seesContacts && (
        <ChoiceRow>
          <Checkbox
            checked={withContacts}
            disabled={busy}
            onCheckedChange={(checked) => setWithContacts(checked)}
          />
          <span>Include emailul și telefonul</span>
        </ChoiceRow>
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
          disabled={busy}
          onClick={onDone}
        >
          Renunță
        </Button>
        <Button type="button" disabled={busy} onClick={() => void download()}>
          {busy ? 'Se descarcă…' : 'Descarcă'}
        </Button>
      </DialogFooter>
    </>
  );
}
