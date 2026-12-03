import { useId, type ReactNode } from 'react';
import { cn } from 'cn';
import { SubHeading, panelBoxClass } from '../../components/layout';
import { Button } from '../../components/ui/button';
import { Checkbox } from '../../components/ui/checkbox';
import { FieldError } from '../../components/ui/field';
import { Input, Textarea } from '../../components/ui/input';
import {
  ChoiceRow,
  RadioGroup,
  RadioGroupItem,
} from '../../components/ui/radio-group';
import type { GivenAnswer, InstanceQuestion } from '../../queries/form-answers';
import {
  ANSWER_LIMITS,
  draftFromAnswers,
  textLength,
  type AnswerValue,
} from './answer-draft';

const SCALE = [1, 2, 3, 4, 5] as const;

function nearLimit(type: 'short_text' | 'long_text', text: string): boolean {
  return textLength(text) >= ANSWER_LIMITS[type] * 0.8;
}

/** How many characters are used, said once the answer comes near its limit. */
function LengthHint({
  type,
  text,
  id,
}: {
  type: 'short_text' | 'long_text';
  text: string;
  id: string;
}) {
  const used = textLength(text);
  const limit = ANSWER_LIMITS[type];
  return (
    <p
      id={id}
      className={cn(
        'm-0 text-right text-xs tabular-nums',
        used > limit ? 'text-destructive' : 'text-muted-foreground',
      )}
    >
      {used} / {limit}
    </p>
  );
}

/** A sent text answer, read back as the Member wrote it. */
function TextAnswer({ text }: { text: string | undefined }) {
  if (!text?.trim())
    return <p className="m-0 text-sm text-muted-foreground">Fără răspuns</p>;
  return (
    <p className="m-0 border-b border-dotted border-ink-400 pb-1 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">
      {text}
    </p>
  );
}

/**
 * One question of a Form as the Member answers it (R67 §D page 4), or, with
 * `readOnly`, as their sent Response reads back: the sent state and
 * Răspunsuri's by-person view draw the same card. The server's refusal for
 * this question, or the page's own check, shows under it.
 */
export function QuestionField({
  question,
  value,
  onChange,
  error,
  readOnly = false,
  children,
}: {
  question: InstanceQuestion;
  value: AnswerValue | undefined;
  onChange?: (value: AnswerValue) => void;
  error?: string | null;
  readOnly?: boolean;
  /** Below the answer: Răspunsuri's reworded mark. */
  children?: ReactNode;
}) {
  const baseId = useId();
  const titleId = `${baseId}-title`;
  const errorId = `${baseId}-error`;
  const lengthId = `${baseId}-length`;
  const invalid = Boolean(error);
  const describedBy = invalid ? errorId : undefined;
  const change = (next: AnswerValue) => {
    if (!readOnly) onChange?.(next);
  };

  let answer: ReactNode;
  if (question.type === 'short_text' || question.type === 'long_text') {
    const text = value?.text ?? '';
    const hint =
      !readOnly && nearLimit(question.type, text) ? (
        <LengthHint type={question.type} text={text} id={lengthId} />
      ) : null;
    const fieldProps = {
      'aria-labelledby': titleId,
      'aria-describedby':
        [describedBy, hint ? lengthId : null].filter(Boolean).join(' ') ||
        undefined,
      'aria-invalid': invalid || undefined,
      'aria-required': question.required || undefined,
      placeholder: 'Răspunsul tău',
      value: text,
    };
    answer = readOnly ? (
      <TextAnswer text={value?.text} />
    ) : (
      <div className="grid gap-1">
        {question.type === 'short_text' ? (
          <Input
            {...fieldProps}
            onChange={(event) => change({ text: event.target.value })}
          />
        ) : (
          <Textarea
            {...fieldProps}
            rows={4}
            onChange={(event) => change({ text: event.target.value })}
          />
        )}
        {hint}
      </div>
    );
  } else if (question.type === 'single_choice') {
    const chosen = value?.optionIds?.[0];
    answer = (
      <div className="grid gap-1">
        <RadioGroup
          aria-labelledby={titleId}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          aria-required={question.required || undefined}
          readOnly={readOnly}
          value={chosen === undefined ? '' : String(chosen)}
          onValueChange={(next) =>
            change({ optionIds: next ? [Number(next)] : [] })
          }
          className="gap-0"
        >
          {question.options.map((option) => (
            <ChoiceRow key={option.id} className="[overflow-wrap:anywhere]">
              <RadioGroupItem value={String(option.id)} />
              {option.label}
            </ChoiceRow>
          ))}
        </RadioGroup>
        {!readOnly && !question.required && chosen !== undefined && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="justify-self-end"
            onClick={() => change({ optionIds: [] })}
          >
            Șterge alegerea
          </Button>
        )}
      </div>
    );
  } else if (question.type === 'multiple_choice') {
    const chosen = new Set(value?.optionIds ?? []);
    answer = (
      <div
        role="group"
        aria-labelledby={titleId}
        aria-describedby={describedBy}
        className="grid"
      >
        {question.options.map((option) => (
          <ChoiceRow key={option.id} className="[overflow-wrap:anywhere]">
            <Checkbox
              readOnly={readOnly}
              checked={chosen.has(option.id)}
              aria-invalid={invalid || undefined}
              onCheckedChange={(checked) => {
                const next = new Set(chosen);
                if (checked) next.add(option.id);
                else next.delete(option.id);
                // In the Form's order, whatever order they were ticked in.
                change({
                  optionIds: question.options
                    .map((item) => item.id)
                    .filter((id) => next.has(id)),
                });
              }}
            />
            {option.label}
          </ChoiceRow>
        ))}
      </div>
    );
  } else {
    const ends = [
      question.scaleMinLabel ? `1 = ${question.scaleMinLabel}` : null,
      question.scaleMaxLabel ? `5 = ${question.scaleMaxLabel}` : null,
    ];
    answer = (
      <div className="grid gap-1">
        <RadioGroup
          aria-labelledby={titleId}
          aria-describedby={
            [describedBy, ends.some(Boolean) ? `${baseId}-ends` : null]
              .filter(Boolean)
              .join(' ') || undefined
          }
          aria-invalid={invalid || undefined}
          aria-required={question.required || undefined}
          readOnly={readOnly}
          value={value?.scale === undefined ? '' : String(value.scale)}
          onValueChange={(next) => change(next ? { scale: Number(next) } : {})}
          className="grid max-w-sm grid-cols-5 gap-0"
        >
          {SCALE.map((number) => (
            <label
              key={number}
              className="flex min-h-11 cursor-pointer flex-col items-center justify-center gap-1 text-sm has-[[data-readonly]]:cursor-default"
            >
              <span aria-hidden="true">{number}</span>
              <RadioGroupItem
                value={String(number)}
                aria-label={String(number)}
              />
            </label>
          ))}
        </RadioGroup>
        {ends.some(Boolean) && (
          <p
            id={`${baseId}-ends`}
            className="m-0 flex max-w-sm justify-between gap-4 text-xs text-muted-foreground"
          >
            <span>{ends[0]}</span>
            <span className="text-right">{ends[1]}</span>
          </p>
        )}
        {!readOnly && !question.required && value?.scale !== undefined && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="justify-self-end"
            onClick={() => change({})}
          >
            Șterge alegerea
          </Button>
        )}
      </div>
    );
  }

  return (
    <div
      data-slot="question-field"
      data-question-id={question.id}
      className="grid gap-3"
    >
      <SubHeading
        as="p"
        variant="label"
        id={titleId}
        className="[overflow-wrap:anywhere]"
      >
        {question.text}
        {!question.required && !readOnly && (
          <span className="font-normal text-muted-foreground"> (opțional)</span>
        )}
      </SubHeading>
      {answer}
      {error && <FieldError id={errorId}>{error}</FieldError>}
      {children}
    </div>
  );
}

/**
 * The questions of a Form in one box, each a block separated by space and a
 * soft rule (DESIGN.md, Forms). `lead` is the box's first block.
 */
export function QuestionsBox({
  lead,
  slot = 'questions-box',
  children,
}: {
  lead?: ReactNode;
  slot?: string;
  children?: ReactNode;
}) {
  return (
    <div
      data-slot={slot}
      className={cn(
        panelBoxClass,
        'flex flex-col gap-6 [&>*+*]:border-t [&>*+*]:border-(--border-soft) [&>*+*]:pt-6',
      )}
    >
      {lead}
      {children}
    </div>
  );
}

/** A sent Response, read back question by question (nothing can change). */
export function FilledForm({
  questions,
  answers,
  lead,
}: {
  questions: readonly InstanceQuestion[];
  answers: readonly GivenAnswer[];
  /** The box's first block (the Form's description and who answered). */
  lead?: ReactNode;
}) {
  const draft = draftFromAnswers(answers);
  return (
    <QuestionsBox lead={lead} slot="filled-form">
      {questions.map((question) => (
        <QuestionField
          key={question.id}
          question={question}
          value={draft[question.id]}
          readOnly
        />
      ))}
    </QuestionsBox>
  );
}
