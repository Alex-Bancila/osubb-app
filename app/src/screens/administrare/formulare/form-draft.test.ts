import { describe, expect, it } from 'vitest';
import type { FormDetail } from '../../../queries/forms';
import {
  copyQuestion,
  draftFromForm,
  emptyDraft,
  fingerprint,
  moveItem,
  newQuestion,
  withType,
} from './form-draft';

const SAVED: FormDetail = {
  id: 4,
  groupId: 1,
  groupName: 'Organizația',
  organization: true,
  title: 'Feedback',
  description: null,
  instanceMode: 'single',
  minLevel: 2,
  archivedAt: null,
  updatedAt: '2026-12-01T10:00:00Z',
  questions: [
    {
      id: 11,
      position: 1,
      type: 'single_choice',
      text: 'Revii?',
      required: true,
      scaleMinLabel: null,
      scaleMaxLabel: null,
      wordingChanges: [],
      options: [
        { id: 21, position: 1, label: 'Da', wordingChanges: [] },
        { id: 22, position: 2, label: 'Nu', wordingChanges: [] },
      ],
    },
  ],
};

describe('the Form draft', () => {
  it('moves an item to another place and leaves the rest in order', () => {
    expect(moveItem(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(moveItem(['a', 'b', 'c', 'd'], 3, 1)).toEqual(['a', 'd', 'b', 'c']);
    expect(moveItem(['a', 'b'], 0, 5)).toEqual(['a', 'b']);
  });

  it('gives a choice question two empty options and keeps them through a switch', () => {
    const choice = withType(newQuestion(), 'single_choice');
    expect(choice.options.map((option) => option.label)).toEqual(['', '']);
    const filled = {
      ...choice,
      options: choice.options.map((option, at) => ({
        ...option,
        label: `V${at}`,
      })),
    };
    const back = withType(withType(filled, 'scale'), 'multiple_choice');
    expect(back.options.map((option) => option.label)).toEqual(['V0', 'V1']);
  });

  it('copies a question as a new one', () => {
    const [saved] = draftFromForm(SAVED).questions;
    if (!saved) throw new Error('no question');
    const copy = copyQuestion(saved);
    expect(copy.id).toBeNull();
    expect(copy.key).not.toBe(saved.key);
    expect(copy.options.map((option) => [option.id, option.label])).toEqual([
      [null, 'Da'],
      [null, 'Nu'],
    ]);
  });

  it('reads a saved Form with its ids, and a blank one asks for the kind', () => {
    const draft = draftFromForm(SAVED);
    expect(draft.instanceMode).toBe('single');
    expect(draft.questions[0]?.options.map((option) => option.id)).toEqual([
      21, 22,
    ]);
    expect(emptyDraft().instanceMode).toBe('');
    expect(emptyDraft().questions).toHaveLength(1);
  });

  it('moves the fingerprint only for a change that would be saved', () => {
    const draft = draftFromForm(SAVED);
    const base = fingerprint(draft);
    expect(fingerprint({ ...draft, title: ' Feedback ' })).toBe(base);
    // A scale label on a choice question is not sent.
    const [first] = draft.questions;
    if (!first) throw new Error('no question');
    expect(
      fingerprint({
        ...draft,
        questions: [{ ...first, scaleMinLabel: 'x' }],
      }),
    ).toBe(base);
    expect(fingerprint({ ...draft, title: 'Altul' })).not.toBe(base);
    expect(
      fingerprint({ ...draft, questions: [{ ...first, required: false }] }),
    ).not.toBe(base);
    expect(
      fingerprint({
        ...draft,
        questions: [{ ...first, options: [...first.options].reverse() }],
      }),
    ).not.toBe(base);
  });
});
