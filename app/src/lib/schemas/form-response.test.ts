import { describe, expect, it } from 'vitest';
import { knownReasons } from '../command-reasons';
import {
  ANSWER_LIMITS,
  formResponseIssues,
  formResponseSchema,
  type AnswerQuestion,
} from './form-response';

const QUESTIONS: AnswerQuestion[] = [
  { id: 1, type: 'short_text', required: true },
  { id: 2, type: 'long_text', required: false },
  { id: 3, type: 'single_choice', required: true },
  { id: 4, type: 'multiple_choice', required: false },
  { id: 5, type: 'scale', required: true },
];

describe('a Response as send_form_response accepts it (R67, #1235)', () => {
  it('passes every required question answered and every text within its limit', () => {
    expect(
      formResponseSchema(QUESTIONS).safeParse({
        1: { text: 'ana.pop' },
        3: { optionIds: [11] },
        5: { scale: 4 },
      }).success,
    ).toBe(true);
    expect(
      formResponseIssues(QUESTIONS, {
        1: { text: 'ana.pop' },
        3: { optionIds: [11] },
        5: { scale: 4 },
      }).size,
    ).toBe(0);
  });

  it("names each question the server would refuse with the server's reason, in the Form's order", () => {
    const issues = formResponseIssues(QUESTIONS, {
      // Blank once trimmed: not an answer.
      1: { text: '   ' },
      2: { text: 'x'.repeat(ANSWER_LIMITS.long_text + 1) },
      5: {},
    });
    expect([...issues]).toEqual([
      [1, 'answer_required'],
      [2, 'answer_too_long'],
      [3, 'answer_required'],
      [5, 'answer_required'],
    ]);
  });

  it('counts characters as Postgres does, trimmed, by code point', () => {
    const emoji = '🙂'.repeat(ANSWER_LIMITS.short_text);
    expect(
      formResponseIssues(QUESTIONS.slice(0, 1), { 1: { text: ` ${emoji} ` } })
        .size,
    ).toBe(0);
    expect(
      formResponseIssues(QUESTIONS.slice(0, 1), {
        1: { text: `${emoji}a` },
      }).get(1),
    ).toBe('answer_too_long');
  });

  it('uses only reasons the shared table already words', () => {
    for (const reason of ['answer_required', 'answer_too_long'])
      expect(knownReasons().has(reason)).toBe(true);
  });
});
