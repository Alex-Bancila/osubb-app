import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mock = vi.hoisted(() => ({ bc: false }));

vi.mock('../../../lib/supabase', () => ({ supabase: {} }));
vi.mock('../../../lib/auth', () => ({
  useAuth: () => ({
    session: { user: { id: 'me' } },
    claims: { member_level: 5 },
  }),
}));
vi.mock('../../../lib/capabilities', () => ({
  useCapabilities: () => ({ data: { createTopLevelGroups: mock.bc } }),
  useCapability: () => ({ data: mock.bc }),
}));
vi.mock('../../../queries/forms', () => {
  const form = (id: number, title: string, instanceMode: string) => ({
    id,
    title,
    description: null,
    instanceMode,
    minLevel: 0,
    archivedAt: null,
    updatedAt: '2026-12-01T10:00:00Z',
    questionCount: 3,
    groupId: 1,
    groupName: 'Organizația',
    organization: true,
  });
  const forms = [
    form(7, 'Feedback după eveniment', 'separate'),
    form(9, 'Chestionar anual', 'single'),
  ];
  return {
    useForms: () => ({ data: forms, isPending: false, isError: false }),
    useFormStates: () => ({ data: undefined }),
  };
});
vi.mock('../../../queries/reference', async (importActual) => ({
  ...(await importActual<typeof import('../../../queries/reference')>()),
  useGroups: () => ({
    data: new Map([
      [
        7,
        {
          id: 7,
          name: 'Educațional',
          short: 'EDU',
          category: 'department',
          path: [7],
          is_organization: false,
          color: null,
        },
      ],
    ]),
    isPending: false,
  }),
  // #985's base points; a Nota's multiplier.
  useEvaluationScale: () => ({
    data: {
      ratings: [1, 2, 3, 4, 5].map((rating) => ({
        rating,
        multiplier: rating - 2,
      })),
      difficulties: [1, 2, 3, 4, 5, 6, 7, 8, 15, 20].map(
        (base_points, index) => ({ level: index + 1, base_points }),
      ),
    },
  }),
}));

import { PRESENCE_SETTER_NOTICE } from '../../../lib/presence-reasons';
import { chooseOption, optionNames } from '../../../test/select';
import { EventForm } from '../EventForm';
import {
  emptyEventFormValues,
  type EventFormOptions,
  type EventFormValues,
} from '../event-form-model';
import type { StoredPresence } from './PresenceFields';

const OPTIONS: EventFormOptions = {
  groups: [
    { id: 1, name: 'OSUBB', path: [1], minLevel: 0, isOrganization: true },
    {
      id: 7,
      name: 'Educațional',
      path: [7],
      minLevel: 0,
      isOrganization: false,
    },
  ],
  groupNames: [
    { id: 1, name: 'OSUBB' },
    { id: 7, name: 'Educațional' },
  ],
  campaigns: [],
};

const FILLED: EventFormValues = {
  ...emptyEventFormValues,
  title: 'Atelier de vară',
  groupId: 7,
  startsAt: '2031-05-10T18:00',
  endsAt: '2031-05-10T20:00',
};

const onSubmit = vi.fn();

function show(
  values: Partial<EventFormValues> = {},
  {
    mode = 'create',
    stored = null,
  }: {
    mode?: 'create' | 'edit' | 'review';
    stored?: StoredPresence | null;
  } = {},
) {
  render(
    <EventForm
      mode={mode}
      initialValues={{ ...FILLED, ...values }}
      options={OPTIONS}
      actorLevel={5}
      pending={false}
      onCancel={() => undefined}
      onSubmit={onSubmit}
      storedPresence={stored}
    />,
  );
}

const presenceBox = () =>
  screen.getByRole('checkbox', { name: 'Prezență cu cod' });
const pointsBox = () =>
  screen.getByRole('checkbox', { name: 'Puncte pentru prezență' });
const submitLabel = {
  create: 'Creează evenimentul',
  edit: 'Salvează modificările',
};

beforeEach(() => {
  mock.bc = false;
  onSubmit.mockReset().mockResolvedValue(undefined);
});

describe('Prezență cu cod in the Event form (R67, #1241)', () => {
  it('offers only Forms made for separate answers, needs one, and sends the points chosen', async () => {
    const user = userEvent.setup();
    show();
    expect(
      screen.queryByRole('combobox', { name: 'Formular' }),
    ).not.toBeInTheDocument();

    await user.click(presenceBox());
    const picker = screen.getByRole('combobox', { name: 'Formular' });
    expect(await optionNames(user, picker)).toEqual([
      'Feedback după evenimentRăspunsuri separate pe fiecare loc',
    ]);

    await user.click(screen.getByRole('button', { name: submitLabel.create }));
    expect(
      await screen.findByText('Alege întâi formularul prezenței.'),
    ).toBeVisible();
    expect(onSubmit).not.toHaveBeenCalled();

    await chooseOption(user, picker, /^Feedback după eveniment/);
    await user.click(pointsBox());
    // Whoever sets the points is told they receive none (spec §C).
    expect(screen.getByText(PRESENCE_SETTER_NOTICE)).toBeVisible();

    await user.click(screen.getByRole('button', { name: submitLabel.create }));
    expect(await screen.findByText('Alege Dificultatea.')).toBeVisible();
    expect(screen.getByText('Alege Nota.')).toBeVisible();
    expect(onSubmit).not.toHaveBeenCalled();

    await user.click(screen.getByRole('radio', { name: /^3 stele — / }));
    screen.getByRole('spinbutton', { name: 'Nota' }).focus();
    await user.keyboard('4');
    // 3 base points x the multiplier of a 4 (2).
    expect(
      screen.getByText('Fiecare primește 6 puncte când trimite formularul.'),
    ).toBeVisible();

    await user.click(screen.getByRole('button', { name: submitLabel.create }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0]?.[0]).toMatchObject({
      presence: { formId: 7, difficulty: 3, rating: 4 },
    });
  });

  it('opens OSUBB’s rating guide beside the pickers, and what it sets lands in the fields (R67 follow-up)', async () => {
    const user = userEvent.setup();
    show({ presence: true, presenceFormId: 7 });
    // No guide before the points are asked for.
    expect(
      screen.queryByRole('button', { name: 'Ghid de evaluare' }),
    ).not.toBeInTheDocument();
    await user.click(pointsBox());
    await user.click(screen.getByRole('button', { name: 'Ghid de evaluare' }));
    const guide = await screen.findByRole('dialog', {
      name: 'Ghid de evaluare',
    });
    await user.click(
      within(guide).getByRole('button', { name: 'Note și dificultăți' }),
    );
    await user.click(
      within(guide).getByRole('button', { name: 'Setează Nota 4' }),
    );
    await user.click(within(guide).getByRole('button', { name: 'Gata' }));
    expect(screen.getByRole('spinbutton', { name: 'Nota' })).toHaveAttribute(
      'aria-valuenow',
      '4',
    );
  });

  it('offers no guide to who cannot set the points', () => {
    show({ groupId: 1, presence: true, presenceFormId: 7 });
    expect(
      screen.queryByRole('button', { name: 'Ghid de evaluare' }),
    ).not.toBeInTheDocument();
  });

  it('sends a Presence without points when they are not ticked', async () => {
    const user = userEvent.setup();
    show({ presence: true, presenceFormId: 7 });
    await user.click(screen.getByRole('button', { name: submitLabel.create }));
    expect(onSubmit.mock.calls[0]?.[0]).toMatchObject({
      presence: { formId: 7, difficulty: null, rating: null },
    });
  });

  it('offers the points only to who may add a completed Task in the Group', async () => {
    const user = userEvent.setup();
    // Nobody below BC sets points on the Organization Group.
    show({ groupId: 1, presence: true, presenceFormId: 7 });
    expect(pointsBox()).toHaveAttribute('aria-disabled', 'true');
    expect(
      screen.getByText(
        'Punctele le stabilește cine poate adăuga un task încheiat în grupul evenimentului.',
      ),
    ).toBeVisible();
    await user.click(pointsBox());
    expect(pointsBox()).not.toBeChecked();
  });

  it('lets BC set the points on any Group', () => {
    mock.bc = true;
    show({ groupId: 1, presence: true, presenceFormId: 7 });
    expect(pointsBox()).not.toHaveAttribute('aria-disabled', 'true');
  });

  const stored = (started: boolean): StoredPresence => ({
    placed: {
      formId: 7,
      title: 'Feedback după eveniment',
      mode: 'separate',
    },
    difficulty: 3,
    rating: 4,
    pointsSetBy: 'someone-else',
    started,
  });
  const storedValues: Partial<EventFormValues> = {
    presence: true,
    presenceFormId: 7,
    presencePoints: true,
    presenceDifficulty: '3',
    presenceRating: '4',
  };

  it('tells an editor they receive none only when they set the points', async () => {
    const user = userEvent.setup();
    show(storedValues, { mode: 'edit', stored: stored(false) });
    // The points stand as another manager set them.
    expect(screen.queryByText(PRESENCE_SETTER_NOTICE)).not.toBeInTheDocument();
    screen.getByRole('spinbutton', { name: 'Nota' }).focus();
    await user.keyboard('5');
    expect(screen.getByText(PRESENCE_SETTER_NOTICE)).toBeVisible();
  });

  it('fixes the Form and the points once the first code is given', () => {
    show(storedValues, { mode: 'edit', stored: stored(true) });
    expect(
      screen.getByText(
        'Codul a fost dat deja: formularul rămâne același. Punctele se schimbă din pagina Prezență.',
      ),
    ).toBeVisible();
    expect(presenceBox()).toHaveAttribute('aria-disabled', 'true');
    expect(pointsBox()).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('combobox', { name: 'Formular' })).toBeDisabled();
    expect(screen.getByRole('spinbutton', { name: 'Nota' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(screen.queryByText(PRESENCE_SETTER_NOTICE)).not.toBeInTheDocument();
    // What the code is stays readable.
    expect(
      screen.getByRole('button', { name: 'Despre prezență' }),
    ).toBeEnabled();
  });
});
