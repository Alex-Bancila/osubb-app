import { describe, expect, it } from 'vitest';
import {
  expectMapComplete,
  expectRoutable,
  issues,
} from '../../test/schema-issues';
import { fieldForReason, formSchema, type FormInput } from './form';

type QuestionInput = FormInput['questions'][number];

function question(overrides: Partial<QuestionInput> = {}): QuestionInput {
  return {
    id: null,
    type: 'short_text',
    text: 'Cum a fost?',
    required: false,
    scaleMinLabel: '',
    scaleMaxLabel: '',
    options: [],
    ...overrides,
  };
}

function form(overrides: Partial<FormInput> = {}): FormInput {
  return {
    groupId: 1,
    title: 'Feedback după eveniment',
    description: '',
    instanceMode: 'separate',
    minLevel: 0,
    questions: [question()],
    ...overrides,
  };
}

const options = (...labels: string[]) =>
  labels.map((label) => ({ id: null, label }));

function parse(input: FormInput) {
  const result = formSchema.safeParse(input);
  expectRoutable(result, fieldForReason);
  return issues(result);
}

describe('formSchema (R67, #1232 limits)', () => {
  it('sends only what each type uses, trimmed, in the command’s shape', () => {
    const parsed = formSchema.parse(
      form({
        title: '  Sondaj  ',
        description: '   ',
        questions: [
          question({
            id: 7,
            type: 'scale',
            text: ' Cât de util? ',
            scaleMinLabel: ' Deloc ',
            scaleMaxLabel: '',
            // Kept in the draft from when it was a choice; not sent.
            options: options('A', 'B'),
          }),
          question({
            type: 'multiple_choice',
            required: true,
            scaleMinLabel: 'nefolosit',
            options: [
              { id: 3, label: ' Muzica ' },
              { id: null, label: 'Oamenii' },
            ],
          }),
        ],
      }),
    );
    expect(parsed).toEqual({
      groupId: 1,
      title: 'Sondaj',
      description: null,
      instanceMode: 'separate',
      minLevel: 0,
      questions: [
        {
          id: 7,
          type: 'scale',
          text: 'Cât de util?',
          required: false,
          scale_min_label: 'Deloc',
          scale_max_label: null,
          options: [],
        },
        {
          id: null,
          type: 'multiple_choice',
          text: 'Cum a fost?',
          required: true,
          scale_min_label: null,
          scale_max_label: null,
          options: [
            { id: 3, label: 'Muzica' },
            { id: null, label: 'Oamenii' },
          ],
        },
      ],
    });
  });

  it('judges the title, the description, the kind and the Minimum Level', () => {
    expect(parse(form({ title: '  ' }))).toEqual(['title: title_required']);
    expect(parse(form({ title: 'ab' }))).toEqual(['title: title_too_short']);
    expect(parse(form({ title: 'a'.repeat(241) }))).toEqual([
      'title: title_too_long',
    ]);
    expect(parse(form({ title: 'a'.repeat(240) }))).toEqual([]);
    expect(parse(form({ description: 'd'.repeat(2001) }))).toEqual([
      'description: form_description_too_long',
    ]);
    expect(parse(form({ description: 'd'.repeat(2000) }))).toEqual([]);
    expect(
      parse(form({ instanceMode: '' as FormInput['instanceMode'] })),
    ).toEqual(['instanceMode: invalid_form_instance_mode']);
    expect(parse(form({ minLevel: 4 }))).toEqual([
      'minLevel: invalid_form_min_level',
    ]);
    expect(parse(form({ minLevel: 6 }))).toEqual([]);
  });

  it('asks for 1 to 50 questions', () => {
    expect(parse(form({ questions: [] }))).toEqual([
      'questions: questions_required',
    ]);
    const fifty = Array.from({ length: 50 }, () => question());
    expect(parse(form({ questions: fifty }))).toEqual([]);
    expect(parse(form({ questions: [...fifty, question()] }))).toEqual([
      'questions: too_many_questions',
    ]);
  });

  it('judges each question’s text and a scale’s end labels', () => {
    expect(parse(form({ questions: [question({ text: ' ' })] }))).toEqual([
      'questions.0.text: question_text_required',
    ]);
    expect(
      parse(form({ questions: [question({ text: 'q'.repeat(601) })] })),
    ).toEqual(['questions.0.text: question_text_too_long']);
    expect(
      parse(form({ questions: [question({ text: 'q'.repeat(600) })] })),
    ).toEqual([]);
    expect(
      parse(
        form({
          questions: [
            question({ type: 'scale', scaleMaxLabel: 'e'.repeat(81) }),
          ],
        }),
      ),
    ).toEqual(['questions.0.scaleMaxLabel: scale_label_too_long']);
    // Only a scale's labels are judged: another type does not send them.
    expect(
      parse(form({ questions: [question({ scaleMaxLabel: 'e'.repeat(81) })] })),
    ).toEqual([]);
  });

  it('asks a choice question for 2 to 20 options that do not read alike', () => {
    const choice = (labels: string[]) =>
      form({
        questions: [
          question({ type: 'single_choice', options: options(...labels) }),
        ],
      });
    expect(parse(choice(['Da']))).toEqual([
      'questions.0.options: too_few_options',
    ]);
    const twenty = Array.from({ length: 20 }, (_, at) => `Varianta ${at}`);
    expect(parse(choice(twenty))).toEqual([]);
    expect(parse(choice([...twenty, 'În plus']))).toEqual([
      'questions.0.options: too_many_options',
    ]);
    expect(parse(choice(['Da', ' ']))).toEqual([
      'questions.0.options.1.label: option_label_required',
    ]);
    expect(parse(choice(['Da', 'n'.repeat(241)]))).toEqual([
      'questions.0.options.1.label: option_label_too_long',
    ]);
    expect(parse(choice(['Da', ' da ']))).toEqual([
      'questions.0.options.1.label: duplicate_option_label',
    ]);
    // A text question keeps no options and judges none.
    expect(
      parse(form({ questions: [question({ options: options('', '') })] })),
    ).toEqual([]);
  });

  it('routes every Form reason the server raises to a field', () => {
    expectMapComplete(
      fieldForReason,
      [
        'groupId',
        'title',
        'description',
        'instanceMode',
        'minLevel',
        'questions',
      ],
      [
        // R69 (#1269): the Group and what the server says about it.
        'form_group_locked',
        'form_manage_forbidden',
        'group_archived',
        'form_min_level_above_actor',
        'title_required',
        'title_too_short',
        'title_too_long',
        'form_description_too_long',
        'invalid_form_instance_mode',
        'invalid_form_min_level',
        'invalid_questions',
        'questions_required',
        'too_many_questions',
        'invalid_question_type',
        'question_text_required',
        'question_text_too_long',
        'scale_label_too_long',
        'too_few_options',
        'too_many_options',
        'option_label_required',
        'option_label_too_long',
        'duplicate_option_label',
      ],
    );
  });
});

describe('a Form’s Group (R69, #1270)', () => {
  it('asks for a Group before anything is sent', () => {
    const result = formSchema.safeParse(form({ groupId: null }));
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.message)).toContain(
      'form_group_required',
    );
    expect(fieldForReason.form_group_required).toBe('groupId');
  });
});
