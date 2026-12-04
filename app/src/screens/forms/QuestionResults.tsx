import { useEffect, useId, useState } from 'react';
import { Search } from 'lucide-react';
import { countLabel } from '../../components/delete-for-good/delete-text';
import { MemberName } from '../../components/member/MemberName';
import { ErrorState, Loading } from '../../components/states';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { useMemberIdentities } from '../../queries/member-identities';
import {
  OPEN_ANSWERS_PAGE,
  useOpenAnswers,
  type InstanceQuestion,
  type QuestionResult,
} from '../../queries/form-answers';
import { SheetCard } from '../administrare/formulare/QuestionCard';
import { QUESTION_TYPE_LABEL } from '../administrare/formulare/form-text';
import { WordingHistory } from '../administrare/formulare/WordingHistory';
import { answersLabel, percent } from './forms-text';

const averageFormat = new Intl.NumberFormat('ro-RO', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * One count and its share, with a bar read by its numbers: an option's, and
 * a single set's per place and per Group (2026-12-04).
 */
export function OptionBar({
  label,
  count,
  answered,
  reworded = [],
}: {
  label: string;
  count: number;
  answered: number;
  reworded?: InstanceQuestion['options'][number]['reworded'];
}) {
  const share = percent(count, answered);
  return (
    <li data-slot="option-result" className="grid gap-1.5">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="min-w-0 [overflow-wrap:anywhere]">{label}</span>
        <span className="shrink-0 text-muted-foreground tabular-nums">
          {count} · {share}%
        </span>
      </div>
      <div
        aria-hidden="true"
        className="h-2 overflow-hidden rounded-full bg-muted"
      >
        <div
          className="h-full rounded-full bg-muted-foreground"
          style={{ width: `${share}%` }}
        />
      </div>
      <WordingHistory
        changes={reworded}
        summary="Variantă reformulată"
        className="text-xs"
      />
    </li>
  );
}

/** The five numbers of a scale: how many chose each, and the average. */
function ScaleResult({
  question,
  counts,
  average,
}: {
  question: InstanceQuestion;
  counts: number[];
  average: number | null;
}) {
  const highest = Math.max(1, ...counts);
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-end gap-x-8 gap-y-4">
        <p className="m-0 grid">
          <span
            data-slot="scale-average"
            className="text-[length:var(--fs-2xl)] leading-none font-extrabold tabular-nums"
          >
            {average === null ? '—' : averageFormat.format(average)}
          </span>
          <span className="text-sm text-muted-foreground">media, din 5</span>
        </p>
        <ul
          aria-label="Câți au ales fiecare număr"
          className="m-0 grid min-w-0 flex-1 list-none grid-cols-5 items-end gap-2 p-0"
        >
          {counts.map((count, index) => (
            <li key={index} className="grid justify-items-center gap-1">
              <span className="sr-only">
                {index + 1}: {answersLabel(count)}
              </span>
              <span
                aria-hidden="true"
                className="text-xs text-muted-foreground tabular-nums"
              >
                {count}
              </span>
              <span
                aria-hidden="true"
                className="flex h-20 w-full max-w-14 items-end border-b border-border"
              >
                <span
                  className="block w-full rounded-t-[4px] bg-muted-foreground"
                  style={{
                    height: count > 0 ? `${(count / highest) * 100}%` : 0,
                  }}
                />
              </span>
              <span aria-hidden="true" className="text-sm font-semibold">
                {index + 1}
              </span>
            </li>
          ))}
        </ul>
      </div>
      {(question.scaleMinLabel || question.scaleMaxLabel) && (
        <p className="m-0 flex justify-between gap-4 text-xs text-muted-foreground">
          <span>
            {question.scaleMinLabel ? `1 = ${question.scaleMinLabel}` : ''}
          </span>
          <span className="text-right">
            {question.scaleMaxLabel ? `5 = ${question.scaleMaxLabel}` : ''}
          </span>
        </p>
      )}
    </div>
  );
}

/** Waits for the typing to stop before the server is asked again. */
function useSettled(value: string, delay = 300): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}

/**
 * The texts of an open question, 20 at a time with a search the server runs
 * (decided 2026-12-02), newest first, each with the Member who wrote it.
 */
export function OpenAnswers({
  instanceId,
  questionId,
  answered,
}: {
  instanceId: number;
  questionId: number;
  answered: number;
}) {
  const searchId = useId();
  const [typed, setTyped] = useState('');
  const search = useSettled(typed).trim();
  const answers = useOpenAnswers(instanceId, questionId, search);
  const texts = answers.data?.pages.flatMap((page) => page.texts) ?? [];
  const total = answers.data?.pages[0]?.total ?? 0;
  const names = useMemberIdentities(texts.map((answer) => answer.memberId));

  let list;
  if (answers.isPending) list = <Loading label="Se încarcă răspunsurile…" />;
  else if (answers.isError && texts.length === 0)
    list = (
      <ErrorState
        error={answers.error}
        text="Nu am putut încărca răspunsurile."
        onRetry={() => void answers.refetch()}
        retrying={answers.isFetching}
      />
    );
  else if (texts.length === 0)
    list = (
      <p className="m-0 text-sm text-muted-foreground">
        {search
          ? `Niciun răspuns nu conține „${search}”.`
          : 'Niciun răspuns încă.'}
      </p>
    );
  else
    list = (
      <ul
        data-slot="open-answers"
        aria-label="Răspunsuri"
        className="m-0 grid list-none gap-2 p-0"
      >
        {texts.map((answer) => (
          <li
            key={answer.id}
            className="rounded-md bg-muted/70 px-3 py-2 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]"
          >
            <span className="grid gap-1">
              <span data-slot="open-answer-author">
                <MemberName
                  size="sm"
                  memberId={answer.memberId}
                  fullName={
                    names.data?.get(answer.memberId)?.fullName ?? 'Membru'
                  }
                  nickname={names.data?.get(answer.memberId)?.nickname}
                  avatarColor={names.data?.get(answer.memberId)?.avatarColor}
                />
              </span>
              <span data-slot="open-answer-text">{answer.text}</span>
            </span>
          </li>
        ))}
      </ul>
    );

  return (
    <div className="grid gap-3">
      {answered > OPEN_ANSWERS_PAGE || typed !== '' ? (
        <div className="relative">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <label htmlFor={searchId} className="sr-only">
            Caută în răspunsuri
          </label>
          <Input
            id={searchId}
            type="search"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            placeholder="Caută în răspunsuri"
            className="pl-9"
          />
        </div>
      ) : null}
      {search && !answers.isPending && (
        <p role="status" className="m-0 text-sm text-muted-foreground">
          {countLabel(total, 'răspuns găsit', 'răspunsuri găsite')}
        </p>
      )}
      {list}
      {/* The answers already read stay; the next read failed, and the
          button below tries it again. */}
      {answers.isFetchNextPageError && texts.length > 0 && (
        <p role="alert" className="m-0 text-sm text-destructive">
          Nu am putut încărca restul răspunsurilor. Reîncearcă.
        </p>
      )}
      {answers.hasNextPage && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="m-0 text-sm text-muted-foreground">
            {texts.length} din {total}
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={answers.isFetchingNextPage}
            onClick={() => void answers.fetchNextPage()}
          >
            {answers.isFetchingNextPage
              ? 'Se încarcă…'
              : `Arată încă ${Math.min(OPEN_ANSWERS_PAGE, total - texts.length)}`}
          </Button>
        </div>
      )}
    </div>
  );
}

/**
 * One question's answers on one loc (R67 §D page 3, by question): a count
 * and share per option, a count per number and the average for a scale, the
 * texts of an open question, each with its author; the reworded mark on the
 * question and on each option (decision 10). Options and numbers show only
 * their counts, never who picked them: a list of names under each would grow
 * with every answer (Alex, 2026-12-04). Who chose what is read by person.
 */
export function QuestionResultCard({
  instanceId,
  question,
  result,
}: {
  instanceId: number;
  question: InstanceQuestion;
  result: QuestionResult | undefined;
}) {
  const answered = result?.answered ?? 0;
  const counts = new Map(
    (result?.options ?? []).map((option) => [option.optionId, option.count]),
  );
  return (
    <SheetCard
      data-slot="question-result"
      data-question-id={question.id}
      className="grid gap-4"
    >
      <header className="grid gap-1">
        <h3 className="m-0 text-base font-bold [overflow-wrap:anywhere]">
          {question.text}
        </h3>
        <p className="m-0 text-sm text-muted-foreground">
          {answersLabel(answered)} · {QUESTION_TYPE_LABEL[question.type]}
        </p>
      </header>
      <WordingHistory changes={question.reworded} />
      {question.type === 'single_choice' ||
      question.type === 'multiple_choice' ? (
        <>
          <ul className="m-0 grid list-none gap-3 p-0">
            {question.options.map((option) => (
              <OptionBar
                key={option.id}
                label={option.label}
                count={counts.get(option.id) ?? 0}
                answered={answered}
                reworded={option.reworded}
              />
            ))}
          </ul>
          {question.type === 'multiple_choice' && (
            <p className="m-0 text-xs text-muted-foreground">
              Se puteau alege mai multe: procentele nu adună 100%.
            </p>
          )}
        </>
      ) : question.type === 'scale' ? (
        <ScaleResult
          question={question}
          counts={result?.scale?.counts ?? [0, 0, 0, 0, 0]}
          average={result?.scale?.average ?? null}
        />
      ) : (
        <OpenAnswers
          instanceId={instanceId}
          questionId={question.id}
          answered={answered}
        />
      )}
    </SheetCard>
  );
}
