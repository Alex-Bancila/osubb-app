import type {
  AnswerPayload,
  GivenAnswer,
  InstanceQuestion,
} from '../../queries/form-answers';

/**
 * The Member's answers while they write them (R67 §D page 4): one value per
 * question, kept on this device only until the Form is sent or its loc
 * closes (decided 2026-12-02) — never on the server, never carried to
 * another device.
 */
export type AnswerValue = {
  text?: string;
  optionIds?: number[];
  scale?: number;
};

/** By question id. */
export type AnswerDraft = Record<number, AnswerValue>;

/** The server's limits on a text answer, measured trimmed (#1233). */
export const ANSWER_LIMITS = { short_text: 400, long_text: 4000 } as const;

/** Characters as Postgres counts them (`char_length`): code points. */
export function textLength(text: string): number {
  return [...text.trim()].length;
}

/**
 * Where a draft lives: per Member and loc, so another account on the same
 * device never finds it.
 */
export function draftStorageKey(memberId: string, instanceId: number): string {
  return `osubb:form-draft:v1:${memberId}:${instanceId}`;
}

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    // A private window, blocked site data: the page works without it.
    return null;
  }
}

function isAnswerValue(value: unknown): value is AnswerValue {
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    return false;
  const { text, optionIds, scale } = value as Record<string, unknown>;
  return (
    (text === undefined || typeof text === 'string') &&
    (optionIds === undefined ||
      (Array.isArray(optionIds) &&
        optionIds.every((id) => Number.isSafeInteger(id)))) &&
    (scale === undefined || (Number.isInteger(scale) && Number(scale) >= 1))
  );
}

/** The draft kept for this loc; empty when there is none or it is unreadable. */
export function loadDraft(memberId: string, instanceId: number): AnswerDraft {
  try {
    const raw = storage()?.getItem(draftStorageKey(memberId, instanceId));
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (parsed === null || typeof parsed !== 'object') return {};
    const draft: AnswerDraft = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (/^\d+$/.test(key) && isAnswerValue(value)) draft[Number(key)] = value;
    }
    return draft;
  } catch {
    return {};
  }
}

/** Whether a value holds anything worth keeping or sending. */
export function hasAnswer(value: AnswerValue | undefined): boolean {
  if (!value) return false;
  return (
    (value.text !== undefined && value.text.trim() !== '') ||
    (value.optionIds?.length ?? 0) > 0 ||
    value.scale !== undefined
  );
}

export function saveDraft(
  memberId: string,
  instanceId: number,
  draft: AnswerDraft,
): void {
  try {
    const store = storage();
    if (!store) return;
    const key = draftStorageKey(memberId, instanceId);
    if (Object.values(draft).some(hasAnswer))
      store.setItem(key, JSON.stringify(draft));
    else store.removeItem(key);
  } catch {
    // Full or blocked: the answers stay on the page until it closes.
  }
}

export function dropDraft(memberId: string, instanceId: number): void {
  try {
    storage()?.removeItem(draftStorageKey(memberId, instanceId));
  } catch {
    // Nothing to do.
  }
}

/** The draft's answers that still fit the Form: an option gone is dropped. */
export function fitDraft(
  questions: readonly InstanceQuestion[],
  draft: AnswerDraft,
): AnswerDraft {
  const fitted: AnswerDraft = {};
  for (const question of questions) {
    const value = draft[question.id];
    if (!value) continue;
    if (question.type === 'short_text' || question.type === 'long_text') {
      if (value.text !== undefined) fitted[question.id] = { text: value.text };
    } else if (question.type === 'scale') {
      if (value.scale !== undefined && value.scale >= 1 && value.scale <= 5)
        fitted[question.id] = { scale: value.scale };
    } else {
      const known = new Set(question.options.map((option) => option.id));
      const kept = (value.optionIds ?? []).filter((id) => known.has(id));
      const chosen =
        question.type === 'single_choice' ? kept.slice(0, 1) : kept;
      if (chosen.length > 0) fitted[question.id] = { optionIds: chosen };
    }
  }
  return fitted;
}

export const REQUIRED_MESSAGE = 'Răspunde la această întrebare.';

export function tooLongMessage(type: 'short_text' | 'long_text'): string {
  return `Cel mult ${ANSWER_LIMITS[type]} de caractere.`;
}

/**
 * What the server would refuse, per question, before anything is sent: a
 * required question unanswered, a text above its limit.
 */
export function answerErrors(
  questions: readonly InstanceQuestion[],
  draft: AnswerDraft,
): Map<number, string> {
  const errors = new Map<number, string>();
  for (const question of questions) {
    const value = draft[question.id];
    if (question.type === 'short_text' || question.type === 'long_text') {
      const text = value?.text ?? '';
      if (textLength(text) > ANSWER_LIMITS[question.type]) {
        errors.set(question.id, tooLongMessage(question.type));
        continue;
      }
    }
    if (question.required && !hasAnswer(value))
      errors.set(question.id, REQUIRED_MESSAGE);
  }
  return errors;
}

/** The command's list: one entry per answered question, in the Form's order. */
export function answersPayload(
  questions: readonly InstanceQuestion[],
  draft: AnswerDraft,
): AnswerPayload[] {
  const payload: AnswerPayload[] = [];
  for (const question of questions) {
    const value = draft[question.id];
    if (!value || !hasAnswer(value)) continue;
    if (question.type === 'short_text' || question.type === 'long_text') {
      if (value.text !== undefined)
        payload.push({ question_id: question.id, text: value.text.trim() });
    } else if (question.type === 'scale') {
      if (value.scale !== undefined)
        payload.push({ question_id: question.id, scale: value.scale });
    } else if ((value.optionIds?.length ?? 0) > 0) {
      payload.push({
        question_id: question.id,
        option_ids: [...(value.optionIds ?? [])],
      });
    }
  }
  return payload;
}

/** A sent Response as the read-only Form shows it. */
export function draftFromAnswers(answers: readonly GivenAnswer[]): AnswerDraft {
  const draft: AnswerDraft = {};
  for (const answer of answers) {
    if (answer.text !== null) draft[answer.questionId] = { text: answer.text };
    else if (answer.scale !== null)
      draft[answer.questionId] = { scale: answer.scale };
    else if (answer.optionIds.length > 0)
      draft[answer.questionId] = { optionIds: answer.optionIds };
  }
  return draft;
}
