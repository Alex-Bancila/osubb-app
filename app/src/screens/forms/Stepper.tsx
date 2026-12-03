import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { Select } from '../../components/ui/select';
import { SheetCard } from '../administrare/formulare/QuestionCard';

/**
 * One of a list at a time — a question, a person — with the arrows to move
 * and a picker to jump, and "3 din 12" under them (Răspunsuri, R67 §D
 * page 3). `index` is clamped by the caller; `onPick` gets the id.
 */
export function Stepper<T extends { id: number }>({
  items,
  index,
  onPick,
  label,
  previousLabel,
  nextLabel,
  optionLabel,
}: {
  items: readonly T[];
  index: number;
  onPick: (id: number) => void;
  /** The picker's name ("Persoana"). */
  label: string;
  previousLabel: string;
  nextLabel: string;
  optionLabel: (item: T, position: number) => string;
}) {
  const current = items[index];
  const previous = items[index - 1];
  const next = items[index + 1];
  return (
    <SheetCard data-slot="stepper" className="grid grid-cols-1 gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={previousLabel}
          disabled={!previous}
          onClick={() => previous && onPick(previous.id)}
        >
          <ChevronLeft aria-hidden="true" />
        </Button>
        <Select
          aria-label={label}
          className="min-w-0 flex-1"
          value={current ? String(current.id) : ''}
          onValueChange={(value) => onPick(Number(value))}
          options={items.map((item, position) => ({
            value: String(item.id),
            label: optionLabel(item, position),
          }))}
        />
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={nextLabel}
          disabled={!next}
          onClick={() => next && onPick(next.id)}
        >
          <ChevronRight aria-hidden="true" />
        </Button>
      </div>
      <p
        aria-live="polite"
        className="m-0 text-center text-sm text-muted-foreground"
      >
        {index + 1} din {items.length}
      </p>
    </SheetCard>
  );
}
