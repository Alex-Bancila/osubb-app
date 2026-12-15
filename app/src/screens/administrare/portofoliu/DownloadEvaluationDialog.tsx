import { useState } from 'react';
import { Download } from 'lucide-react';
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
import { ChoiceRow } from '../../../components/ui/radio-group';
import { useCapability } from '../../../lib/capabilities';
import { describeFailure } from '../../../lib/command-reasons';
import type { RoleEvaluation } from '../../../queries/role-evaluations';

const FAILED = 'Nu am putut descărca evaluarea. Reîncearcă.';

/** What the file holds, said before it is made. */
function contentsText(run: RoleEvaluation): string {
  return run.kind === 'adunarea_generala'
    ? 'Un fișier Excel cu rezumatul evaluării, clasamentul Voluntarilor cu Drept de Vot, semnalele de retenție și graficul punctelor.'
    : 'Un fișier Excel cu rezumatul evaluării, clasamentul, candidații la promovare, semnalele de retenție și graficul punctelor.';
}

/**
 * **Descarcă** on a run of Istoricul evaluărilor (R72, #1286): the run as an
 * Excel file, built in the browser. Portofoliu Interne is BC's and the
 * Moderator's, so whoever sees the button downloads; email and phone only on
 * the tick, off by default (decision 8). The download and the writer load
 * with the first one, in their own chunks.
 */
export function DownloadEvaluationDialog({
  run,
  className,
}: {
  run: RoleEvaluation;
  className?: string;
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
        size="sm"
        className={className}
        aria-label={`Descarcă evaluarea „${run.name}”`}
        onClick={() => setOpen(true)}
      >
        <Download aria-hidden="true" />
        Descarcă
      </Button>
      <DialogContent>
        {open && (
          <DownloadBody
            run={run}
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
  run,
  busy,
  setBusy,
  onDone,
}: {
  run: RoleEvaluation;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  onDone: () => void;
}) {
  const seesContacts = useCapability('seeDirectory').data === true;
  const [withContacts, setWithContacts] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function download() {
    setError(null);
    setBusy(true);
    try {
      const { downloadEvaluation } =
        await import('./download/EvaluationDownload');
      await downloadEvaluation({
        run,
        withContacts: seesContacts && withContacts,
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
        <DialogTitle>Descarcă evaluarea</DialogTitle>
      </DialogHeader>
      <DialogDescription>
        {`${contentsText(run)} E o copie: ce se schimbă în aplicație după aceea nu ajunge în el.`}
      </DialogDescription>
      <p className="m-0 text-sm font-medium [overflow-wrap:anywhere]">
        {run.name}
      </p>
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
