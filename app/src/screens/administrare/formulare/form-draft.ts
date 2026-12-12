import { trimText } from '../../../lib/normalize';
import {
  isChoice,
  type FormInput,
  type InstanceMode,
  type QuestionType,
} from '../../../lib/schemas/form';
import type { FormDetail } from '../../../queries/forms';

/**
 * The Form being written, as the editor holds it. Every question and option
 * carries a `key` that never changes while the page is open (React's key,
 * and the drag's handle), and the server's `id` once it has one: a question
 * or option sent without an id is new, one left out goes.
 */
export type OptionDraft = { key: string; id: number | null; label: string };

export type QuestionDraft = {
  key: string;
  id: number | null;
  type: QuestionType;
  text: string;
  required: boolean;
  scaleMinLabel: string;
  scaleMaxLabel: string;
  options: OptionDraft[];
};

export type FormDraft = {
  /** The Group the Form belongs to (R69); `null` until chosen. */
  groupId: number | null;
  title: string;
  description: string;
  /** `''` until the author chooses: the kind is never changed afterwards. */
  instanceMode: InstanceMode | '';
  minLevel: number;
  questions: QuestionDraft[];
};

let lastKey = 0;

function newKey(prefix: string): string {
  lastKey += 1;
  return `${prefix}-new-${lastKey}`;
}

export function newOption(): OptionDraft {
  return { key: newKey('option'), id: null, label: '' };
}

export function newQuestion(type: QuestionType = 'short_text'): QuestionDraft {
  return {
    key: newKey('question'),
    id: null,
    type,
    text: '',
    required: false,
    scaleMinLabel: '',
    scaleMaxLabel: '',
    options: isChoice(type) ? [newOption(), newOption()] : [],
  };
}

/**
 * A blank Form: one short-answer question, every reader from Recrut up, in
 * `groupId` when the writer writes in only one Group (R69).
 */
export function emptyDraft(groupId: number | null = null): FormDraft {
  return {
    groupId,
    title: '',
    description: '',
    instanceMode: '',
    minLevel: 0,
    questions: [newQuestion()],
  };
}

/** A saved Form, ready to be edited. */
export function draftFromForm(form: FormDetail): FormDraft {
  return {
    groupId: form.groupId,
    title: form.title,
    description: form.description ?? '',
    instanceMode: form.instanceMode,
    minLevel: form.minLevel,
    questions: form.questions.map((question) => ({
      key: `question-${question.id}`,
      id: question.id,
      type: question.type,
      text: question.text,
      required: question.required,
      scaleMinLabel: question.scaleMinLabel ?? '',
      scaleMaxLabel: question.scaleMaxLabel ?? '',
      options: question.options.map((option) => ({
        key: `option-${option.id}`,
        id: option.id,
        label: option.label,
      })),
    })),
  };
}

/**
 * A question given another type. What the old type used is kept in the
 * draft (switching back restores it) and is not sent; a choice question with
 * no options yet starts with two empty ones.
 */
export function withType(
  question: QuestionDraft,
  type: QuestionType,
): QuestionDraft {
  return {
    ...question,
    type,
    options:
      isChoice(type) && question.options.length === 0
        ? [newOption(), newOption()]
        : question.options,
  };
}

/** A copy of a question, placed right after it: new keys, no ids. */
export function copyQuestion(question: QuestionDraft): QuestionDraft {
  return {
    ...question,
    key: newKey('question'),
    id: null,
    options: question.options.map((option) => ({
      ...option,
      key: newKey('option'),
      id: null,
    })),
  };
}

/** The list with the item at `from` taken out and put back at `to`. */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  if (
    from === to ||
    from < 0 ||
    to < 0 ||
    from >= list.length ||
    to >= list.length
  )
    return [...list];
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item as T);
  return next;
}

/** The draft as the schema reads it. */
export function formInput(draft: FormDraft): FormInput {
  return {
    groupId: draft.groupId,
    title: draft.title,
    description: draft.description,
    // `''` is no kind: the schema refuses it with its reason.
    instanceMode: draft.instanceMode as InstanceMode,
    minLevel: draft.minLevel,
    questions: draft.questions.map((question) => ({
      id: question.id,
      type: question.type,
      text: question.text,
      required: question.required,
      scaleMinLabel: question.scaleMinLabel,
      scaleMaxLabel: question.scaleMaxLabel,
      options: question.options.map((option) => ({
        id: option.id,
        label: option.label,
      })),
    })),
  };
}

/**
 * What saving the draft would send, for comparison only: texts trimmed,
 * only what each type uses, keys left out. Two drafts with the same
 * fingerprint save the same Form, so the page asks before leaving only when
 * the fingerprint moved.
 */
export function fingerprint(draft: FormDraft): string {
  return JSON.stringify({
    groupId: draft.groupId,
    title: trimText(draft.title),
    description: trimText(draft.description),
    instanceMode: draft.instanceMode,
    minLevel: draft.minLevel,
    questions: draft.questions.map((question) => ({
      id: question.id,
      type: question.type,
      text: trimText(question.text),
      required: question.required,
      scale:
        question.type === 'scale'
          ? [trimText(question.scaleMinLabel), trimText(question.scaleMaxLabel)]
          : null,
      options: isChoice(question.type)
        ? question.options.map((option) => [option.id, trimText(option.label)])
        : null,
    })),
  });
}
