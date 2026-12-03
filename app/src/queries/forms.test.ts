import { beforeEach, describe, expect, it, vi } from 'vitest';
import { answered } from '../test/postgrest-fake';
import { resetSupabaseMock, supabaseMock } from '../test/supabase-mock';

vi.mock('../lib/supabase', async () => {
  const { supabaseClientMock } = await vi.importActual<
    typeof import('../test/supabase-mock')
  >('../test/supabase-mock');
  return { supabase: supabaseClientMock };
});
vi.mock('../lib/auth', () => ({
  useAuth: () => ({ session: { user: { id: 'me' } } }),
}));

import type { FormInput } from '../lib/schemas/form';
import {
  fetchForm,
  fetchForms,
  FormCommandError,
  runFormAction,
  saveForm,
} from './forms';

beforeEach(() => resetSupabaseMock());

const VALUES: FormInput = {
  title: ' Feedback ',
  description: '',
  instanceMode: 'separate',
  minLevel: 2,
  questions: [
    {
      id: 7,
      type: 'single_choice',
      text: 'Revii?',
      required: true,
      scaleMinLabel: '',
      scaleMaxLabel: '',
      options: [
        { id: 70, label: 'Da' },
        { id: null, label: 'Poate' },
      ],
    },
    {
      id: null,
      type: 'scale',
      text: 'Cât de util?',
      required: false,
      scaleMinLabel: 'Deloc',
      scaleMaxLabel: '',
      options: [],
    },
  ],
};

describe('saveForm (R67, #1232)', () => {
  it('creates a Form: a new question or option is sent without an id', async () => {
    supabaseMock.rpc.mockResolvedValue({ data: { id: 12 }, error: null });
    await expect(saveForm({ kind: 'create', values: VALUES })).resolves.toBe(
      12,
    );
    expect(supabaseMock.rpc).toHaveBeenCalledWith('create_form', {
      p_title: 'Feedback',
      p_description: '',
      p_instance_mode: 'separate',
      p_min_level: 2,
      p_questions: [
        {
          id: 7,
          type: 'single_choice',
          text: 'Revii?',
          required: true,
          scale_min_label: null,
          scale_max_label: null,
          options: [{ id: 70, label: 'Da' }, { label: 'Poate' }],
        },
        {
          type: 'scale',
          text: 'Cât de util?',
          required: false,
          scale_min_label: 'Deloc',
          scale_max_label: null,
          options: [],
        },
      ],
    });
  });

  it('updates a Form without its kind, which is chosen once', async () => {
    supabaseMock.rpc.mockResolvedValue({ data: { id: 4 }, error: null });
    await saveForm({ kind: 'update', formId: 4, values: VALUES });
    const [command, args] = supabaseMock.rpc.mock.calls[0] as [
      string,
      Record<string, unknown>,
    ];
    expect(command).toBe('update_form');
    expect(args).toMatchObject({ p_form_id: 4, p_min_level: 2 });
    expect(args).not.toHaveProperty('p_instance_mode');
  });

  it('refuses before the server what the server would refuse', async () => {
    await expect(
      saveForm({ kind: 'create', values: { ...VALUES, title: 'ab' } }),
    ).rejects.toThrow('Titlul are cel puțin 3 caractere.');
    expect(supabaseMock.rpc).not.toHaveBeenCalled();
  });

  it('says the server’s refusal in the app’s words', async () => {
    supabaseMock.rpc.mockResolvedValue({
      data: null,
      error: { code: 'PT409', message: 'form_locked' },
    });
    const failure = saveForm({ kind: 'update', formId: 4, values: VALUES });
    await expect(failure).rejects.toBeInstanceOf(FormCommandError);
    await expect(failure).rejects.toMatchObject({
      reason: 'form_locked',
      message:
        'Formularul are deja răspunsuri, așa că poți schimba doar textele. Pentru altceva, folosește Duplică.',
    });
  });
});

describe('runFormAction', () => {
  it.each([
    ['duplicate', 'duplicate_form'],
    ['archive', 'archive_form'],
    ['unarchive', 'unarchive_form'],
    ['delete', 'delete_form'],
  ] as const)('runs %s as %s', async (action, command) => {
    supabaseMock.rpc.mockResolvedValue({ data: { id: 30 }, error: null });
    await expect(runFormAction({ action, formId: 3 })).resolves.toBe(30);
    expect(supabaseMock.rpc).toHaveBeenCalledWith(command, { p_form_id: 3 });
  });
});

describe('reading Forms', () => {
  it('lists the Forms newest first with their question count', async () => {
    supabaseMock.range.mockReturnValue(
      answered({
        data: [
          {
            id: 1,
            title: 'Feedback',
            description: null,
            instance_mode: 'single',
            min_level: 3,
            archived_at: null,
            updated_at: '2026-12-01T10:00:00Z',
            form_questions: [{ id: 1 }, { id: 2 }],
          },
        ],
        error: null,
      }),
    );
    await expect(fetchForms()).resolves.toEqual([
      {
        id: 1,
        title: 'Feedback',
        description: null,
        instanceMode: 'single',
        minLevel: 3,
        archivedAt: null,
        updatedAt: '2026-12-01T10:00:00Z',
        questionCount: 2,
      },
    ]);
    expect(supabaseMock.from).toHaveBeenCalledWith('forms');
    expect(supabaseMock.order).toHaveBeenNthCalledWith(1, 'updated_at', {
      ascending: false,
    });
  });

  it('reads one Form with its questions and options in order, and earlier wordings newest first', async () => {
    supabaseMock.maybeSingle.mockResolvedValue({
      data: {
        id: 5,
        title: 'Feedback',
        description: null,
        instance_mode: 'separate',
        min_level: 0,
        archived_at: null,
        updated_at: '2026-12-01T10:00:00Z',
        form_questions: [
          {
            id: 52,
            position: 2,
            type: 'long_text',
            text: 'De ce?',
            required: false,
            scale_min_label: null,
            scale_max_label: null,
            form_wording_changes: [],
            form_question_options: [],
          },
          {
            id: 51,
            position: 1,
            type: 'single_choice',
            text: 'Vii?',
            required: true,
            scale_min_label: null,
            scale_max_label: null,
            form_wording_changes: [
              {
                id: 1,
                field: 'text',
                previous_text: 'Participi?',
                changed_at: '2026-11-01T10:00:00Z',
              },
              {
                id: 2,
                field: 'text',
                previous_text: 'Participi la eveniment?',
                changed_at: '2026-11-20T10:00:00Z',
              },
            ],
            form_question_options: [
              {
                id: 512,
                position: 2,
                label: 'Nu',
                form_wording_changes: [],
              },
              {
                id: 511,
                position: 1,
                label: 'Da',
                form_wording_changes: [],
              },
            ],
          },
        ],
      },
      error: null,
    });
    const form = await fetchForm(5);
    expect(supabaseMock.eq).toHaveBeenCalledWith('id', 5);
    expect(form?.questions.map((question) => question.id)).toEqual([51, 52]);
    expect(form?.questions[0]?.options.map((option) => option.label)).toEqual([
      'Da',
      'Nu',
    ]);
    expect(
      form?.questions[0]?.wordingChanges.map((change) => change.previousText),
    ).toEqual(['Participi la eveniment?', 'Participi?']);
  });

  it('answers null for a Form that is gone or out of reach', async () => {
    supabaseMock.maybeSingle.mockResolvedValue({ data: null, error: null });
    await expect(fetchForm(9)).resolves.toBeNull();
  });
});
