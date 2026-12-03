import { useId, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { useGivePresenceCode } from '../../queries/my-presence';
import { presenceFormPath } from './presence-paths';
import {
  PRESENCE_CODE_SHAPE,
  PRESENCE_CODE_SHAPE_MESSAGE,
  presenceFailure,
} from './presence-text';

/**
 * Typing the six digits shown under the QR (R67 decision 16, #1242): on the
 * Event inside the app, and on `/prezenta/<event>` when the number in the
 * address can no longer be used. Once taken, the Member goes on to the
 * Event's Form. The app opens no camera: the phone's own reads the QR.
 */
export function PresenceCodeForm({
  eventId,
  initialMessage = null,
  autoFocus = false,
  replace = false,
}: {
  eventId: number;
  /** A refusal of the number the address carried. */
  initialMessage?: string | null;
  autoFocus?: boolean;
  /** Replace this page in the history (the QR's page) rather than push. */
  replace?: boolean;
}) {
  const inputId = useId();
  const hintId = useId();
  const messageId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState('');
  const [message, setMessage] = useState<string | null>(initialMessage);
  const give = useGivePresenceCode();
  const navigate = useNavigate();

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (give.isPending) return;
    if (!PRESENCE_CODE_SHAPE.test(code)) {
      setMessage(PRESENCE_CODE_SHAPE_MESSAGE);
      input.current?.focus();
      return;
    }
    setMessage(null);
    give.mutate(
      { eventId, code },
      {
        onSuccess: (given) =>
          void navigate(presenceFormPath(given.formInstanceId, eventId), {
            replace,
          }),
        onError: (error) => {
          // A wrong or old number is typed again from the screen.
          setCode('');
          setMessage(presenceFailure(error).message);
          input.current?.focus();
        },
      },
    );
  };

  return (
    <form
      noValidate
      onSubmit={onSubmit}
      data-slot="presence-code-form"
      className="grid gap-2"
    >
      <label htmlFor={inputId} className="text-sm font-semibold">
        Codul de prezență
      </label>
      <p id={hintId} className="m-0 text-sm text-muted-foreground">
        Cele 6 cifre afișate acum sub codul QR.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          ref={input}
          id={inputId}
          name="cod"
          // The phone offers its number pad and, where it can, the code.
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]*"
          maxLength={6}
          // Checked here, not by the browser (`noValidate`): said to readers.
          required
          // Only on the QR's page, which exists to take this number.
          autoFocus={autoFocus}
          value={code}
          onChange={(event) =>
            setCode(event.target.value.replace(/\D/g, '').slice(0, 6))
          }
          aria-invalid={message ? true : undefined}
          aria-describedby={message ? `${hintId} ${messageId}` : hintId}
          className="w-40 text-center text-lg font-semibold tracking-[0.3em] tabular-nums pointer-coarse:text-lg"
        />
        <Button type="submit" disabled={give.isPending}>
          {give.isPending ? 'Se trimite…' : 'Trimite codul'}
        </Button>
      </div>
      {message && (
        <p id={messageId} role="alert" className="m-0 text-sm text-destructive">
          {message}
        </p>
      )}
    </form>
  );
}
