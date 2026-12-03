import { z } from 'zod';
import type { QuestionType } from './form';

/**
 * A Response as `send_form_response` accepts it (R67, #1233/#1235): every
 * required question answered, a short text of at most 400 characters and a
 * paragraph of at most 4000, measured trimmed. Each issue carries the
 * server's own reason (`answer_required`, `answer_too_long`) under the
 * question's id, so the page shows the same words before sending as after a
 * refusal.
 */

/** The server's limits on a text answer, measured trimmed (#1233). */
export const ANSWER_LIMITS = { short_text: 400, long_text: 4000 } as const;

/** One question's answer while the Member writes it. */
export type AnswerValue = {
  text?: string;
  optionIds?: number[];
  scale?: number;
};

/** What the schema needs of a question. */
export type AnswerQuestion = {
  id: number;
  type: QuestionType;
  required: boolean;
};

export type FormResponseReason = 'answer_required' | 'answer_too_long';

/** Characters as Postgres counts them (`char_length`): code points. */
export function textLength(text: string): number {
  return [...text.trim()].length;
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

/** What one question's answer would be refused for, if anything. */
function answerReason(
  question: AnswerQuestion,
  value: AnswerValue | undefined,
): FormResponseReason | null {
  if (
    (question.type === 'short_text' || question.type === 'long_text') &&
    textLength(value?.text ?? '') > ANSWER_LIMITS[question.type]
  )
    return 'answer_too_long';
  if (question.required && !hasAnswer(value)) return 'answer_required';
  return null;
}

const answerValue = z.custom<AnswerValue>(
  (value) => typeof value === 'object' && value !== null,
);

/**
 * The Member's answers by question id, checked as the server will: an
 * unanswered question is simply missing, so each is looked up in turn and
 * its issue filed under its id.
 */
export function formResponseSchema(questions: readonly AnswerQuestion[]) {
  return z.record(z.string(), answerValue).superRefine((answers, ctx) => {
    for (const question of questions) {
      const key = String(question.id);
      const reason = answerReason(question, answers[key]);
      if (reason)
        ctx.addIssue({ code: 'custom', path: [key], message: reason });
    }
  });
}

/** Each question's reason, in the Form's order; empty when it would pass. */
export function formResponseIssues(
  questions: readonly AnswerQuestion[],
  answers: Record<number, AnswerValue>,
): Map<number, FormResponseReason> {
  const reasons = new Map<number, FormResponseReason>();
  const result = formResponseSchema(questions).safeParse(answers);
  if (result.success) return reasons;
  for (const issue of result.error.issues) {
    const questionId = Number(issue.path[0]);
    if (Number.isSafeInteger(questionId) && !reasons.has(questionId))
      reasons.set(questionId, issue.message as FormResponseReason);
  }
  const ordered = new Map<number, FormResponseReason>();
  for (const question of questions) {
    const reason = reasons.get(question.id);
    if (reason) ordered.set(question.id, reason);
  }
  return ordered;
}
