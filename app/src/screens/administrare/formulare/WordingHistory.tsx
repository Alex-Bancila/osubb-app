import { History } from 'lucide-react';
import { cn } from 'cn';
import { Disclosure } from '../../../components/ui/disclosure';
import type { WordingChange } from '../../../queries/forms';
import { wordingChangeText } from './form-text';

/**
 * The mark on a question or option reworded after the Form's first Response
 * (decision 10): a row that opens what it said before and until when. Only a
 * Form reworded after its first Response has any. The editor shows it under
 * a question; Răspunsuri shows it on the question and on each option.
 */
export function WordingHistory({
  changes,
  summary = 'Reformulată după primele răspunsuri',
  className,
}: {
  changes: readonly WordingChange[];
  summary?: string;
  className?: string;
}) {
  if (changes.length === 0) return null;
  return (
    <Disclosure
      data-slot="wording-history"
      className={cn('rounded-md bg-muted/60 px-3', className)}
      summaryClassName="font-medium text-muted-foreground"
      summary={
        <>
          <History aria-hidden="true" className="size-4 shrink-0" />
          {summary}
        </>
      }
    >
      <ul className="m-0 grid list-none gap-1.5 p-0 pb-3 text-sm text-muted-foreground">
        {changes.map((change) => (
          <li key={`${change.field}-${change.id}`}>
            {wordingChangeText(change)}
          </li>
        ))}
      </ul>
    </Disclosure>
  );
}
