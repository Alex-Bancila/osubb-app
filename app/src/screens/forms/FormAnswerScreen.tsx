import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { CheckCircle2, Lock } from 'lucide-react';
import { BackLink, Page, PageHeader } from '../../components/layout';
import { MemberName } from '../../components/member/MemberName';
import { usePageTitleId } from '../../components/layout/page-context';
import { ErrorState, Loading } from '../../components/states';
import { Alert, AlertDescription, AlertTitle } from '../../components/ui/alert';
import { Button } from '../../components/ui/button';
import { useAuth } from '../../lib/auth';
import {
  formatBucharestShortDay,
  formatBucharestTime,
} from '../../lib/calendar-time';
import { describeFailure } from '../../lib/command-reasons';
import {
  FormAnswerError,
  SEND_FAILED,
  useFormInstanceView,
  useSendFormResponse,
  type FormInstanceView,
  type FormVia,
  type InstanceQuestion,
  type OwnResponse,
} from '../../queries/form-answers';
import { useMyProfile } from '../../queries/profile';
import { useGroups, useRoles } from '../../queries/reference';
import { SheetCard } from '../administrare/formulare/QuestionCard';
import {
  answerErrors,
  answersPayload,
  dropDraft,
  fitDraft,
  loadDraft,
  questionReasonMessage,
  saveDraft,
  type AnswerDraft,
  type AnswerValue,
} from './answer-draft';
import {
  ITEM_PAGE,
  itemTakesAnswers,
  pickVia,
  routeId,
  viaFromSearch,
} from './form-paths';
import { ITEM_WORDS } from './forms-text';
import { FilledForm, QuestionField } from './QuestionField';
import { PresenceOnForm } from '../presence/PresenceOnForm';

/** Where the back link goes when the page was opened without one. */
function defaultBack(via: FormVia | null) {
  return via
    ? { to: ITEM_PAGE[via.kind].to(via.id), label: ITEM_PAGE[via.kind].label }
    : { to: '/anunturi', label: 'Anunțuri' };
}

/** Answering ... as whom: the Member the Response will carry, and the Role. */
function useAnsweringAs(memberId: string | null, roleId: string | null) {
  const profile = useMyProfile();
  const roles = useRoles();
  const role = roleId ?? profile.data?.role ?? null;
  return {
    identity:
      memberId && profile.data
        ? {
            memberId,
            fullName: profile.data.full_name,
            nickname: profile.data.nickname ?? null,
            avatarColor: profile.data.avatar_color ?? null,
          }
        : null,
    role: role ? (roles.data?.get(role)?.name ?? null) : null,
  };
}

/** The Form's own sheet: where it sits, its title, and who answers. */
function FormHeader({
  view,
  via,
  memberId,
  roleId,
  answering,
}: {
  view: FormInstanceView;
  via: FormVia | null;
  memberId: string;
  /** The Role a sent Response recorded; the Member's own Role otherwise. */
  roleId: string | null;
  answering: boolean;
}) {
  const titleId = usePageTitleId();
  const groups = useGroups();
  const { identity, role } = useAnsweringAs(memberId, roleId);
  const item = via
    ? view.items.find((each) => each.kind === via.kind && each.id === via.id)
    : undefined;
  const groupName = item ? groups.data?.get(item.groupId)?.name : undefined;
  const eyebrow = item
    ? [ITEM_PAGE[item.kind].noun, groupName].filter(Boolean).join(' · ')
    : 'Formular';
  const required = view.questions.some((question) => question.required);
  return (
    <SheetCard accent className="grid gap-0 p-0 sm:p-0">
      <div className="grid gap-2 p-4 sm:p-6">
        <p className="m-0 text-sm font-semibold text-(--red-600)">{eyebrow}</p>
        <h1
          id={titleId}
          className="m-0 text-[length:var(--fs-xl)] leading-tight font-extrabold tracking-[-0.02em] text-balance wrap-anywhere md:text-[length:var(--fs-2xl)]"
        >
          {view.form.title}
        </h1>
        {view.form.description && (
          <p className="m-0 leading-relaxed whitespace-pre-wrap text-muted-foreground [overflow-wrap:anywhere]">
            {view.form.description}
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-border px-4 py-3 text-sm sm:px-6">
        <p
          data-slot="answering-as"
          className="m-0 inline-flex flex-wrap items-center gap-x-1.5"
        >
          <Lock
            aria-hidden="true"
            className="size-3.5 shrink-0 text-muted-foreground"
          />
          {answering ? 'Răspunzi ca' : 'Ai răspuns ca'}{' '}
          {identity ? (
            // The full name too: it is what the Response records.
            <MemberName {...identity} size="sm" showFullName wrap />
          ) : (
            <span>…</span>
          )}
          {role && (
            <>
              {' '}
              <span className="text-muted-foreground">· {role}</span>
            </>
          )}
        </p>
        {answering && required && (
          <p className="m-0 text-(--red-600)">* Obligatoriu</p>
        )}
      </div>
    </SheetCard>
  );
}

/** The server's word on one question, in the page's own words. */
function questionMessage(
  question: InstanceQuestion | undefined,
  reason: string | undefined,
  message: string,
): string {
  return questionReasonMessage(question, reason) ?? message;
}

type Failure = {
  questionId: number | null;
  reason: string | undefined;
  message: string;
};

/** Moves to a question the page or the server found wrong. */
function focusQuestion(form: HTMLFormElement | null, questionId: number) {
  const card = form?.querySelector<HTMLElement>(
    `[data-question-id="${questionId}"]`,
  );
  if (!card) return;
  card.scrollIntoView?.({ block: 'center' });
  card
    .querySelector<HTMLElement>(
      'input:not([type=hidden]), textarea, [role=radio], [role=checkbox]',
    )
    ?.focus({ preventScroll: true });
}

/**
 * The questions on one page, with the draft kept on this device (decided
 * 2026-12-02) and the checks shown per question: the page's own before
 * anything is sent, then the server's.
 */
function AnswerForm({
  view,
  memberId,
  via,
}: {
  view: FormInstanceView;
  memberId: string;
  via: FormVia;
}) {
  const instanceId = view.instance.id;
  const questions = view.questions;
  const formRef = useRef<HTMLFormElement>(null);
  const [draft, setDraft] = useState<AnswerDraft>(() =>
    loadDraft(memberId, instanceId),
  );
  // Fitted to the Form as it is now, on every read of it: an option BC
  // removed since (allowed before the first Response) is never checked or
  // sent, even if the draft was made before.
  const fitted = useMemo(() => fitDraft(questions, draft), [questions, draft]);
  const [checked, setChecked] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const send = useSendFormResponse();

  // Every change is kept on this device until the Form is sent or closes.
  const touched = useRef(false);
  useEffect(() => {
    if (touched.current) saveDraft(memberId, instanceId, draft);
  }, [draft, memberId, instanceId]);

  const errors = checked ? answerErrors(questions, fitted) : new Map();
  const failedQuestion =
    failure?.questionId != null
      ? questions.find((question) => question.id === failure.questionId)
      : undefined;
  if (failure && failedQuestion && !errors.has(failedQuestion.id))
    errors.set(
      failedQuestion.id,
      questionMessage(failedQuestion, failure.reason, failure.message),
    );

  const update = (questionId: number, value: AnswerValue) => {
    touched.current = true;
    setDraft((previous) => ({ ...previous, [questionId]: value }));
    if (failure?.questionId === questionId) setFailure(null);
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (send.isPending) return;
    const found = answerErrors(questions, fitted);
    setChecked(true);
    setFailure(null);
    const first = questions.find((question) => found.has(question.id));
    if (first) {
      focusQuestion(formRef.current, first.id);
      return;
    }
    send.mutate(
      { instanceId, answers: answersPayload(questions, fitted), via },
      {
        onSuccess: () => dropDraft(memberId, instanceId),
        onError: (error) => {
          const { reason, message } = describeFailure(error, SEND_FAILED);
          const questionId =
            error instanceof FormAnswerError ? error.questionId : null;
          setFailure({ questionId, reason, message });
          if (questionId !== null) focusQuestion(formRef.current, questionId);
        },
      },
    );
  };

  const general = failure && !failedQuestion ? failure.message : null;

  return (
    <form
      ref={formRef}
      noValidate
      onSubmit={onSubmit}
      aria-label={view.form.title}
      className="grid gap-3"
    >
      {questions.map((question) => (
        <QuestionField
          key={question.id}
          question={question}
          value={fitted[question.id]}
          onChange={(value) => update(question.id, value)}
          error={errors.get(question.id) ?? null}
        />
      ))}
      {general && (
        <p role="alert" className="m-0 text-sm text-destructive">
          {general}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <p className="m-0 text-sm text-muted-foreground">
          Odată trimis, răspunsul nu se mai schimbă.
        </p>
        <Button type="submit" disabled={send.isPending}>
          {send.isPending ? 'Se trimite…' : 'Trimite'}
        </Button>
      </div>
    </form>
  );
}

/** Why this loc takes no answer from this Member now. */
function closedText(view: FormInstanceView): { title: string; text: string } {
  if (view.instance.closedAt)
    return {
      title: 'Formularul nu mai primește răspunsuri',
      text: 'A fost scos de pe locul unde era pus, sau locul a fost șters.',
    };
  if (view.instance.answersStoppedAt)
    return {
      title: 'Răspunsurile sunt oprite deocamdată',
      text: 'Cine gestionează locul le poate relua. Ce ai completat rămâne pe acest dispozitiv până atunci.',
    };
  // Waiting for BC only while no item carrying it is approved yet: on an
  // approved one, `canAnswer` false means this Member does not answer here.
  const first = view.items[0];
  if (first && view.items.every((item) => !itemTakesAnswers(item)))
    return {
      title: 'Formularul se completează după aprobare',
      text: 'Anunțul așteaptă aprobarea BC. Ce ai completat rămâne pe acest dispozitiv.',
    };
  if (first)
    return {
      title: 'Nu răspunzi la acest formular',
      text: `Îl completează ${ITEM_WORDS[first.kind].readers}.`,
    };
  return {
    title: 'Formularul nu se poate completa de aici',
    text: 'Deschide-l din anunțul sau resursa pe care e pus.',
  };
}

/** The sent state: the Member rereads exactly what they sent. */
function SentResponse({
  view,
  response,
}: {
  view: FormInstanceView;
  response: OwnResponse;
}) {
  return (
    <>
      <div
        role="status"
        data-slot="form-sent"
        className="grid gap-1 rounded-md border border-(--success) bg-(--success-050) p-4"
      >
        <p className="m-0 flex items-start gap-2 font-semibold text-(--success)">
          <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          Răspunsul tău a fost trimis pe{' '}
          {formatBucharestShortDay(response.sentAt)}, la{' '}
          {formatBucharestTime(response.sentAt)}
        </p>
        <p className="m-0 text-sm">
          Mai jos e exact ce ai trimis. Nu se mai poate schimba.
        </p>
      </div>
      <FilledForm questions={view.questions} answers={response.answers} />
    </>
  );
}

/**
 * The Member's page for one loc (R67 §D page 4, #1235): `/formular/<loc>`,
 * opened from the item it sits on (`?anunt=<id>`). "Răspunzi ca …" names
 * them as the app already knows them; the questions sit on one page; a
 * half-answered Form stays on this device until it is sent or closes; a
 * sent Response is final and reads back here.
 */
export default function FormAnswerScreen() {
  const { instanceId: rawId } = useParams();
  const instanceId = routeId(rawId);
  const [params] = useSearchParams();
  const wanted = viaFromSearch(params);
  const memberId = useAuth().session?.user.id ?? null;
  const view = useFormInstanceView(instanceId);
  const data = view.data;
  // Without an item in the address, back to the item it is answered through.
  const back = (
    <BackLink {...defaultBack(wanted ?? (data ? pickVia(data, null) : null))} />
  );

  // Sent or closed: nothing more is written, so the device keeps nothing.
  const finished = Boolean(data?.ownResponse || data?.instance.closedAt);
  useEffect(() => {
    if (memberId && data && finished) dropDraft(memberId, data.instance.id);
  }, [memberId, data, finished]);

  if (instanceId === null || data === null)
    return (
      <Page>
        {back}
        <PageHeader title="Formular" />
        <p role="alert" className="m-0">
          Formularul nu există sau nu îl poți deschide.
        </p>
      </Page>
    );

  if (view.isError && data === undefined)
    return (
      <Page>
        {back}
        <PageHeader title="Formular" />
        <ErrorState
          error={view.error}
          text="Nu am putut încărca formularul."
          onRetry={() => void view.refetch()}
          retrying={view.isFetching}
        />
      </Page>
    );

  if (data === undefined || memberId === null)
    return (
      <Page aria-label="Formular">
        <Loading variant="page" label="Se încarcă formularul…" />
      </Page>
    );

  const via = pickVia(data, wanted);
  const own = data.ownResponse;
  const state = own ? 'sent' : data.canAnswer && via ? 'open' : 'closed';
  // #1242: an Event's Form answers to Presence, which says why itself,
  // unless the loc itself is closed or its answers are stopped.
  const event = data.items.find((item) => item.kind === 'event');
  const why =
    state === 'closed' &&
    (!event || data.instance.closedAt || data.instance.answersStoppedAt)
      ? closedText(data)
      : null;

  return (
    <Page width="reading" data-form-state={state}>
      {back}
      <FormHeader
        view={data}
        via={via ?? wanted}
        memberId={memberId}
        roleId={own?.roleAt ?? null}
        answering={state === 'open'}
      />
      {event && <PresenceOnForm eventId={event.id} />}
      {own && <SentResponse view={data} response={own} />}
      {state === 'open' && via && (
        <AnswerForm
          // A new loc is a new draft.
          key={data.instance.id}
          view={data}
          memberId={memberId}
          via={via}
        />
      )}
      {why && (
        <Alert data-slot="form-closed">
          <AlertTitle>{why.title}</AlertTitle>
          <AlertDescription>{why.text}</AlertDescription>
        </Alert>
      )}
    </Page>
  );
}
