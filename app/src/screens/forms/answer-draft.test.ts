import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { InstanceQuestion } from '../../queries/form-answers';
import {
  answerErrors,
  answersPayload,
  draftFromAnswers,
  draftStorageKey,
  dropDraft,
  fitDraft,
  loadDraft,
  REQUIRED_MESSAGE,
  saveDraft,
  textLength,
} from './answer-draft';

function question(
  id: number,
  type: InstanceQuestion['type'],
  extra: Partial<InstanceQuestion> = {},
): InstanceQuestion {
  return {
    id,
    position: id,
    type,
    text: `Întrebarea ${id}`,
    required: false,
    scaleMinLabel: null,
    scaleMaxLabel: null,
    reworded: [],
    options: [],
    ...extra,
  };
}

const option = (id: number) => ({
  id,
  position: id,
  label: `Varianta ${id}`,
  reworded: [],
});

const SHORT = question(1, 'short_text', { required: true });
const LONG = question(2, 'long_text');
const ONE = question(3, 'single_choice', {
  required: true,
  options: [option(31), option(32)],
});
const MANY = question(4, 'multiple_choice', {
  options: [option(41), option(42), option(43)],
});
const SCALE = question(5, 'scale', { required: true });
const ALL = [SHORT, LONG, ONE, MANY, SCALE];

beforeEach(() => localStorage.clear());

describe('the device draft (R67, decided 2026-12-02)', () => {
  it('keeps a draft per Member and per loc, and reads it back', () => {
    saveDraft('member-1', 31, { 2: { text: 'idei' } });
    expect(localStorage.getItem(draftStorageKey('member-1', 31))).toBe(
      JSON.stringify({ 2: { text: 'idei' } }),
    );
    expect(loadDraft('member-1', 31)).toEqual({ 2: { text: 'idei' } });
    expect(loadDraft('member-2', 31)).toEqual({});
    expect(loadDraft('member-1', 32)).toEqual({});
  });

  it('keeps nothing for an empty draft, and drops one emptied', () => {
    saveDraft('member-1', 31, { 2: { text: 'x' } });
    saveDraft('member-1', 31, { 2: { text: '  ' }, 3: { optionIds: [] } });
    expect(localStorage.getItem(draftStorageKey('member-1', 31))).toBeNull();
  });

  it('drops a draft', () => {
    saveDraft('member-1', 31, { 2: { text: 'x' } });
    dropDraft('member-1', 31);
    expect(loadDraft('member-1', 31)).toEqual({});
  });

  it('reads past a stored value that is not a draft', () => {
    localStorage.setItem(draftStorageKey('member-1', 31), '{not json');
    expect(loadDraft('member-1', 31)).toEqual({});
    localStorage.setItem(
      draftStorageKey('member-1', 31),
      JSON.stringify({
        2: { text: 'bun' },
        3: { optionIds: ['x'] },
        x: { text: 'cheie greșită' },
        5: { scale: 0 },
      }),
    );
    expect(loadDraft('member-1', 31)).toEqual({ 2: { text: 'bun' } });
  });

  it('works without storage: nothing is kept and nothing throws', () => {
    const blocked = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new Error('QuotaExceededError');
      });
    expect(() => saveDraft('member-1', 31, { 2: { text: 'x' } })).not.toThrow();
    blocked.mockRestore();
  });

  it('fits a draft to the Form now: an option gone is dropped, a single choice keeps one', () => {
    expect(
      fitDraft(ALL, {
        1: { text: 'ana' },
        3: { optionIds: [99, 32, 31] },
        4: { optionIds: [99] },
        5: { scale: 9 },
        6: { text: 'o întrebare ștearsă' },
      }),
    ).toEqual({ 1: { text: 'ana' }, 3: { optionIds: [32] } });
  });
});

describe('the page’s own checks', () => {
  it('asks for each required question unanswered', () => {
    expect([...answerErrors(ALL, {}).entries()]).toEqual([
      [1, REQUIRED_MESSAGE],
      [3, REQUIRED_MESSAGE],
      [5, REQUIRED_MESSAGE],
    ]);
    expect(answerErrors(ALL, { 1: { text: '   ' } }).get(1)).toBe(
      REQUIRED_MESSAGE,
    );
  });

  it('measures a text trimmed, in characters as Postgres counts them', () => {
    expect(textLength('  ăâ😀  ')).toBe(3);
    const draft = {
      1: { text: 'a'.repeat(400) },
      2: { text: `${'b'.repeat(4001)}` },
      3: { optionIds: [31] },
      5: { scale: 3 },
    };
    const errors = answerErrors(ALL, draft);
    expect(errors.has(1)).toBe(false);
    expect(errors.get(2)).toBe('Cel mult 4000 de caractere.');
    expect(
      answerErrors(ALL, { ...draft, 1: { text: 'a'.repeat(401) } }).get(1),
    ).toBe('Cel mult 400 de caractere.');
  });
});

describe('the command’s answers', () => {
  it('sends one entry per answered question, trimmed, in the Form’s order', () => {
    expect(
      answersPayload(ALL, {
        5: { scale: 2 },
        4: { optionIds: [43, 41] },
        3: { optionIds: [31] },
        2: { text: '  ' },
        1: { text: '  ana  ' },
      }),
    ).toEqual([
      { question_id: 1, text: 'ana' },
      { question_id: 3, option_ids: [31] },
      { question_id: 4, option_ids: [43, 41] },
      { question_id: 5, scale: 2 },
    ]);
  });

  it('reads a sent Response back as the form shows it', () => {
    expect(
      draftFromAnswers([
        { questionId: 1, text: 'ana', scale: null, optionIds: [] },
        { questionId: 4, text: null, scale: null, optionIds: [41, 43] },
        { questionId: 5, text: null, scale: 4, optionIds: [] },
      ]),
    ).toEqual({
      1: { text: 'ana' },
      4: { optionIds: [41, 43] },
      5: { scale: 4 },
    });
  });
});
