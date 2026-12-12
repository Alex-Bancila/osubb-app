import { z } from 'zod';
import { GROUP_MINIMUM_LEVELS } from '../minimum-level';
import { emptyToNull, trimText } from '../normalize';
import { isId, optionalText, requiredText } from './text';

/**
 * A Form as `create_form` / `update_form` accept it (R67, #1232): a title of
 * 3–240 characters, an optional plain description of at most 2000, its kind
 * (`separate` or `single`, chosen once), a Minimum Level on the Announcement
 * ladder and 1–50 questions. Each question has a text of at most 600
 * characters; a choice question 2–20 options of at most 240, no two reading
 * alike; a scale two optional end labels of at most 80. Every text is
 * measured trimmed, as `private.normalize_form_questions` stores it.
 *
 * The draft keeps what a type does not use (a choice question's options while
 * it is a scale, say), so switching back loses nothing; the parsed value is
 * the command's shape, with only what the type uses.
 *
 * R69 (#1269): a Form also belongs to a Group, one its writer writes in.
 */

export const QUESTION_TYPES = [
  'short_text',
  'long_text',
  'single_choice',
  'multiple_choice',
  'scale',
] as const;

export type QuestionType = (typeof QUESTION_TYPES)[number];

export const INSTANCE_MODES = ['separate', 'single'] as const;

export type InstanceMode = (typeof INSTANCE_MODES)[number];

/** The limits the server keeps, for counters and the "add" buttons. */
export const FORM_LIMITS = {
  questions: 50,
  questionText: 600,
  optionsMin: 2,
  options: 20,
  optionLabel: 240,
  scaleLabel: 80,
  description: 2000,
} as const;

export function isChoice(type: QuestionType): boolean {
  return type === 'single_choice' || type === 'multiple_choice';
}

const optionLabel = requiredText({
  required: 'option_label_required',
  max: FORM_LIMITS.optionLabel,
  tooLong: 'option_label_too_long',
});

const scaleLabel = optionalText({
  max: FORM_LIMITS.scaleLabel,
  tooLong: 'scale_label_too_long',
});

const questionSchema = z
  .object({
    id: z.number().nullable(),
    type: z.enum(QUESTION_TYPES, { error: 'invalid_question_type' }),
    text: requiredText({
      required: 'question_text_required',
      max: FORM_LIMITS.questionText,
      tooLong: 'question_text_too_long',
    }),
    required: z.boolean(),
    scaleMinLabel: z.string(),
    scaleMaxLabel: z.string(),
    options: z.array(
      z.object({ id: z.number().nullable(), label: z.string() }),
    ),
  })
  .superRefine((question, ctx) => {
    // What the type does not use is not judged: it is not sent.
    if (question.type === 'scale')
      for (const field of ['scaleMinLabel', 'scaleMaxLabel'] as const) {
        const parsed = scaleLabel.safeParse(question[field]);
        if (!parsed.success)
          ctx.addIssue({
            code: 'custom',
            path: [field],
            message: parsed.error.issues[0]?.message ?? 'scale_label_too_long',
          });
      }
    if (!isChoice(question.type)) return;
    if (question.options.length < FORM_LIMITS.optionsMin)
      ctx.addIssue({
        code: 'custom',
        path: ['options'],
        message: 'too_few_options',
      });
    else if (question.options.length > FORM_LIMITS.options)
      ctx.addIssue({
        code: 'custom',
        path: ['options'],
        message: 'too_many_options',
      });
    const seen = new Set<string>();
    question.options.forEach((option, index) => {
      const parsed = optionLabel.safeParse(option.label);
      if (!parsed.success) {
        ctx.addIssue({
          code: 'custom',
          path: ['options', index, 'label'],
          message: parsed.error.issues[0]?.message ?? 'option_label_required',
        });
        return;
      }
      // Two options read alike would be counted apart in the results.
      const folded = parsed.data.toLowerCase();
      if (seen.has(folded))
        ctx.addIssue({
          code: 'custom',
          path: ['options', index, 'label'],
          message: 'duplicate_option_label',
        });
      seen.add(folded);
    });
  })
  .transform((question) => ({
    id: question.id,
    type: question.type,
    text: question.text,
    required: question.required,
    scale_min_label:
      question.type === 'scale'
        ? emptyToNull(trimText(question.scaleMinLabel))
        : null,
    scale_max_label:
      question.type === 'scale'
        ? emptyToNull(trimText(question.scaleMaxLabel))
        : null,
    options: isChoice(question.type)
      ? question.options.map((option) => ({
          id: option.id,
          label: trimText(option.label),
        }))
      : [],
  }));

export const formSchema = z.object({
  groupId: z.number().nullable().refine(isId, 'form_group_required'),
  title: requiredText({
    required: 'title_required',
    min: 3,
    tooShort: 'title_too_short',
    max: 240,
    tooLong: 'title_too_long',
  }),
  description: optionalText({
    max: FORM_LIMITS.description,
    tooLong: 'form_description_too_long',
  }),
  instanceMode: z.enum(INSTANCE_MODES, {
    error: 'invalid_form_instance_mode',
  }),
  minLevel: z
    .number()
    .refine(
      (level) => GROUP_MINIMUM_LEVELS.includes(level),
      'invalid_form_min_level',
    ),
  questions: z
    .array(questionSchema)
    .min(1, 'questions_required')
    .max(FORM_LIMITS.questions, 'too_many_questions'),
});

export type FormInput = z.input<typeof formSchema>;
export type FormValues = z.output<typeof formSchema>;
export type QuestionPayload = FormValues['questions'][number];

/** Where each reason the Form commands (or this schema) raise is shown. */
export const fieldForReason: Readonly<Record<string, string>> = {
  // R69 (#1269): the Group, and what the server says about it.
  form_group_required: 'groupId',
  form_group_locked: 'groupId',
  form_manage_forbidden: 'groupId',
  group_archived: 'groupId',
  form_min_level_above_actor: 'minLevel',
  title_required: 'title',
  title_too_short: 'title',
  title_too_long: 'title',
  form_description_too_long: 'description',
  invalid_form_instance_mode: 'instanceMode',
  invalid_form_min_level: 'minLevel',
  // A question's own row (`questions.2.text`) cannot be named by the
  // server: its refusal shows over the questions.
  invalid_questions: 'questions',
  questions_required: 'questions',
  too_many_questions: 'questions',
  invalid_question_type: 'questions',
  question_text_required: 'questions',
  question_text_too_long: 'questions',
  scale_label_too_long: 'questions',
  too_few_options: 'questions',
  too_many_options: 'questions',
  option_label_required: 'questions',
  option_label_too_long: 'questions',
  duplicate_option_label: 'questions',
};
