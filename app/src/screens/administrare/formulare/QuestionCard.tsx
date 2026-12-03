import { useId, type ComponentProps, type DragEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  GripVertical,
  History,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { cn } from 'cn';
import { Button } from '../../../components/ui/button';
import { Disclosure } from '../../../components/ui/disclosure';
import { FieldError } from '../../../components/ui/field';
import { Input, Textarea } from '../../../components/ui/input';
import { Select } from '../../../components/ui/select';
import { SwitchRow } from '../../../components/ui/switch';
import type { useFormValidation } from '../../../lib/use-form-validation';
import {
  FORM_LIMITS,
  isChoice,
  QUESTION_TYPES,
  type QuestionType,
} from '../../../lib/schemas/form';
import type { WordingChange } from '../../../queries/forms';
import {
  newOption,
  withType,
  type OptionDraft,
  type QuestionDraft,
} from './form-draft';
import {
  QUESTION_TYPE_ICON,
  QUESTION_TYPE_LABEL,
  wordingChangeText,
} from './form-text';

type Validation = ReturnType<typeof useFormValidation>;

const TYPE_OPTIONS = QUESTION_TYPES.map((type) => {
  const Icon = QUESTION_TYPE_ICON[type];
  return {
    value: type,
    label: (
      <span className="inline-flex items-center gap-2">
        <Icon aria-hidden="true" className="size-4 text-muted-foreground" />
        {QUESTION_TYPE_LABEL[type]}
      </span>
    ),
  };
});

/** The card a Form is drawn on (Direction 1): Google Forms' sheet. */
export function SheetCard({
  accent = false,
  className,
  ...props
}: ComponentProps<'div'> & { accent?: boolean }) {
  return (
    <div
      data-slot="sheet-card"
      className={cn(
        'relative min-w-0 rounded-md border border-border bg-card p-4 text-card-foreground shadow-(--sh-sm) sm:p-6',
        accent && 'border-t-8 border-t-primary',
        className,
      )}
      {...props}
    />
  );
}

/** The mark before an option: a circle for one choice, a square for many. */
function OptionMark({ type }: { type: QuestionType }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'size-4.5 shrink-0 border-2 border-ink-400',
        type === 'multiple_choice' ? 'rounded-[4px]' : 'rounded-full',
      )}
    />
  );
}

/** What the Member will see under the question, drawn faint. */
function AnswerPreview({ type }: { type: 'short_text' | 'long_text' }) {
  return (
    <p
      className={cn(
        'm-0 border-b border-dotted border-ink-400 pb-1 text-sm text-muted-foreground',
        type === 'short_text' ? 'w-2/3 sm:w-1/2' : 'w-full',
      )}
    >
      {type === 'short_text' ? 'Răspuns scurt' : 'Răspuns lung'}
    </p>
  );
}

/**
 * The earlier wordings of a question and its options (decision 10): a mark
 * that opens what it said before and until when. Only a Form reworded after
 * its first Response has any.
 */
function WordingHistory({ changes }: { changes: readonly WordingChange[] }) {
  if (changes.length === 0) return null;
  return (
    <Disclosure
      data-slot="wording-history"
      className="rounded-md bg-muted/60 px-3"
      summaryClassName="font-medium text-muted-foreground"
      summary={
        <>
          <History aria-hidden="true" className="size-4 shrink-0" />
          Reformulată după primele răspunsuri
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

export type DragHandlers = {
  /** Fine pointers drag; a finger uses Mai sus and Mai jos. */
  enabled: boolean;
  /** This card is the one being carried. */
  carried: boolean;
  /** A carried card would land here. */
  target: boolean;
  onStart: (event: DragEvent<HTMLElement>) => void;
  onEnd: () => void;
  onOver: (event: DragEvent<HTMLElement>) => void;
  onDrop: (event: DragEvent<HTMLElement>) => void;
};

/**
 * One question of the Form being written: its text, type, what the type asks
 * for (options, scale labels), Obligatoriu, and the ways to move, copy and
 * remove it. Locked (the Form has a Response), only the words can change:
 * the type, Obligatoriu, the order and the number of options are fixed.
 */
export function QuestionCard({
  question,
  index,
  count,
  locked,
  coarse,
  history,
  validation,
  drag,
  onChange,
  onMove,
  onCopy,
  onRemove,
}: {
  question: QuestionDraft;
  index: number;
  count: number;
  locked: boolean;
  /** The device's main pointer is a finger. */
  coarse: boolean;
  /** Its earlier wordings and its options', newest first. */
  history: readonly WordingChange[];
  validation: Validation;
  drag: DragHandlers;
  onChange: (question: QuestionDraft) => void;
  onMove: (to: number) => void;
  onCopy: () => void;
  onRemove: () => void;
}) {
  const baseId = useId();
  const number = index + 1;
  const name = `Întrebarea ${number}`;
  const field = (key: string) => `questions.${index}.${key}`;
  const choice = isChoice(question.type);

  function setOption(position: number, option: OptionDraft) {
    onChange({
      ...question,
      options: question.options.map((current, at) =>
        at === position ? option : current,
      ),
    });
  }

  return (
    <SheetCard
      role="group"
      aria-label={name}
      data-slot="question-card"
      data-drop-target={drag.target || undefined}
      onDragOver={drag.onOver}
      onDrop={drag.onDrop}
      className={cn(
        'flex flex-col gap-4 transition-[opacity,box-shadow] motion-reduce:transition-none',
        drag.carried && 'opacity-50',
        drag.target && 'ring-2 ring-primary',
      )}
    >
      <div className="flex min-h-6 items-center gap-2 text-xs font-bold tracking-[0.06em] text-muted-foreground uppercase">
        {drag.enabled && !locked && (
          <span
            draggable
            data-slot="drag-handle"
            title="Trage ca să muți întrebarea"
            aria-hidden="true"
            onDragStart={drag.onStart}
            onDragEnd={drag.onEnd}
            className="-ml-1 flex size-6 cursor-grab items-center justify-center rounded-sm text-ink-400 hover:bg-muted hover:text-foreground active:cursor-grabbing"
          >
            <GripVertical className="size-4" />
          </span>
        )}
        <span>{name}</span>
      </div>

      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_14rem]">
        <div className="grid min-w-0 gap-1.5">
          <Textarea
            {...validation.field(field('text'))}
            aria-label={`Textul întrebării ${number}`}
            placeholder="Întrebare"
            rows={1}
            value={question.text}
            onChange={(event) =>
              onChange({ ...question, text: event.target.value })
            }
            className="min-h-11 resize-none text-base font-medium [field-sizing:content]"
          />
          <FieldError {...validation.errorProps(field('text'))} />
        </div>
        <Select
          aria-label={`Tipul întrebării ${number}`}
          value={question.type}
          options={TYPE_OPTIONS}
          disabled={locked}
          onValueChange={(type) => onChange(withType(question, type))}
        />
      </div>

      {choice && (
        <div {...validation.slot(field('options'))} className="grid gap-1">
          <ul
            aria-label={`Variantele întrebării ${number}`}
            className="m-0 grid list-none gap-1 p-0"
          >
            {question.options.map((option, position) => (
              <li key={option.key} className="grid gap-1">
                <div className="flex items-center gap-3">
                  <OptionMark type={question.type} />
                  <Input
                    {...validation.field(field(`options.${position}.label`))}
                    aria-label={`Varianta ${position + 1} a întrebării ${number}`}
                    placeholder={`Varianta ${position + 1}`}
                    value={option.label}
                    onChange={(event) =>
                      setOption(position, {
                        ...option,
                        label: event.target.value,
                      })
                    }
                    className="h-11 min-w-0 flex-1"
                  />
                  {!locked &&
                    question.options.length > FORM_LIMITS.optionsMin && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Șterge varianta ${position + 1}`}
                        onClick={() =>
                          onChange({
                            ...question,
                            options: question.options.filter(
                              (_, at) => at !== position,
                            ),
                          })
                        }
                      >
                        <X aria-hidden="true" />
                      </Button>
                    )}
                </div>
                <FieldError
                  className="pl-7"
                  {...validation.errorProps(field(`options.${position}.label`))}
                />
              </li>
            ))}
          </ul>
          {!locked && question.options.length < FORM_LIMITS.options && (
            <Button
              type="button"
              variant="ghost"
              className="justify-self-start text-muted-foreground"
              onClick={() =>
                onChange({
                  ...question,
                  options: [...question.options, newOption()],
                })
              }
            >
              <Plus aria-hidden="true" />
              Adaugă o variantă
            </Button>
          )}
          <FieldError {...validation.errorProps(field('options'))} />
        </div>
      )}

      {question.type === 'scale' && (
        <div className="grid gap-3">
          <div
            aria-hidden="true"
            className="flex items-end justify-between gap-2 text-sm text-muted-foreground sm:max-w-sm"
          >
            {[1, 2, 3, 4, 5].map((step) => (
              <span key={step} className="flex flex-col items-center gap-1">
                {step}
                <span className="size-4.5 rounded-full border-2 border-ink-400" />
              </span>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {(
              [
                ['scaleMinLabel', '1 înseamnă'],
                ['scaleMaxLabel', '5 înseamnă'],
              ] as const
            ).map(([key, label]) => (
              <div key={key} className="grid gap-1.5">
                <label
                  htmlFor={`${baseId}-${key}`}
                  className="text-sm text-muted-foreground"
                >
                  {label}{' '}
                  <span className="sr-only">la întrebarea {number}</span>
                </label>
                <Input
                  {...validation.field(field(key))}
                  id={`${baseId}-${key}`}
                  placeholder="Etichetă (opțional)"
                  value={question[key]}
                  onChange={(event) =>
                    onChange({ ...question, [key]: event.target.value })
                  }
                />
                <FieldError {...validation.errorProps(field(key))} />
              </div>
            ))}
          </div>
        </div>
      )}

      {(question.type === 'short_text' || question.type === 'long_text') && (
        <AnswerPreview type={question.type} />
      )}

      <WordingHistory changes={history} />

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
        {!locked && (
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant={coarse ? 'outline' : 'ghost'}
              size={coarse ? 'sm' : 'icon'}
              aria-label={coarse ? undefined : 'Mai sus'}
              title={coarse ? undefined : 'Mai sus'}
              disabled={index === 0}
              onClick={() => onMove(index - 1)}
            >
              <ArrowUp aria-hidden="true" />
              {coarse && 'Mai sus'}
            </Button>
            <Button
              type="button"
              variant={coarse ? 'outline' : 'ghost'}
              size={coarse ? 'sm' : 'icon'}
              aria-label={coarse ? undefined : 'Mai jos'}
              title={coarse ? undefined : 'Mai jos'}
              disabled={index === count - 1}
              onClick={() => onMove(index + 1)}
            >
              <ArrowDown aria-hidden="true" />
              {coarse && 'Mai jos'}
            </Button>
          </div>
        )}
        <div className="ml-auto flex items-center gap-1">
          {!locked && (
            <>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Copiază întrebarea ${number}`}
                title="Copiază întrebarea"
                disabled={count >= FORM_LIMITS.questions}
                onClick={onCopy}
              >
                <Copy aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Șterge întrebarea ${number}`}
                title="Șterge întrebarea"
                disabled={count <= 1}
                onClick={onRemove}
              >
                <Trash2 aria-hidden="true" />
              </Button>
              <span aria-hidden="true" className="mx-2 h-6 w-px bg-border" />
            </>
          )}
          <SwitchRow
            label="Obligatoriu"
            rowClassName="gap-3"
            checked={question.required}
            disabled={locked}
            onCheckedChange={(required) => onChange({ ...question, required })}
          />
        </div>
      </div>
    </SheetCard>
  );
}
