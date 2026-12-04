import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CommandError } from '../../lib/command-reasons';
import type { FormInstanceView } from '../../queries/form-answers';
import { Where } from '../../test/where';

const api = vi.hoisted(() => ({
  view: undefined as FormInstanceView | null | undefined,
  failed: false,
  refetch: vi.fn(),
  switch: vi.fn(),
  switching: false,
}));
vi.mock('../../lib/supabase', () => ({ supabase: {} }));
vi.mock('../../queries/form-answers', () => ({
  useFormInstanceView: () => ({
    data: api.failed ? undefined : api.view,
    isError: api.failed,
    error: api.failed ? new Error('boom') : null,
    isFetching: false,
    refetch: api.refetch,
  }),
  useSwitchFormAnswers: () => ({
    mutate: api.switch,
    isPending: api.switching,
  }),
}));

import { ItemFormBlock } from './ItemFormBlock';

function view(extra: Partial<FormInstanceView> = {}): FormInstanceView {
  return {
    instance: {
      id: 31,
      formId: 7,
      label: 'Training IT',
      groupId: 5,
      closedAt: null,
      answersStoppedAt: null,
      createdAt: '2026-12-01T10:00:00Z',
    },
    form: {
      id: 7,
      title: 'Feedback după eveniment',
      description: null,
      instanceMode: 'separate',
      archivedAt: null,
    },
    questions: [],
    items: [
      {
        kind: 'announcement',
        id: 4,
        title: 'Training IT',
        groupId: 5,
        approvalStatus: 'approved',
      },
    ],
    canAnswer: true,
    canReadResponses: false,
    canManageAnswers: false,
    responseCount: null,
    ownResponse: null,
    ...extra,
  };
}

function show() {
  return render(
    <MemoryRouter initialEntries={['/anunturi?anunt=4']}>
      <Routes>
        <Route
          path="/anunturi"
          element={
            <ItemFormBlock
              instanceId={31}
              via={{ kind: 'announcement', id: 4 }}
            />
          }
        />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
}

const block = () =>
  document.querySelector('[data-slot="item-form"]') as HTMLElement;

beforeEach(() => {
  api.view = view();
  api.failed = false;
  api.refetch.mockReset();
  api.switch.mockReset();
  api.switching = false;
});

describe('The Form on an item (R67 §D, #1235)', () => {
  it('offers a Member who may answer the answer page, through this item', async () => {
    const user = userEvent.setup();
    show();
    expect(
      within(block()).getByRole('heading', { name: 'Feedback după eveniment' }),
    ).toBeVisible();
    await user.click(
      within(block()).getByRole('link', { name: 'Completează formularul' }),
    );
    expect(screen.getByTestId('where')).toHaveTextContent(
      '/formular/31?anunt=4',
    );
  });

  it('shows a Member who answered when, and the way to reread it, never a second answer', () => {
    api.view = view({
      canAnswer: false,
      ownResponse: {
        id: 90,
        sentAt: '2026-12-02T14:30:00Z',
        roleAt: 'voluntar',
        answers: [],
      },
    });
    show();
    expect(block()).toHaveTextContent(/Ai răspuns pe .*16:30\./);
    expect(
      within(block()).getByRole('link', { name: 'Vezi ce ai trimis' }),
    ).toHaveAttribute('href', '/formular/31?anunt=4');
    expect(
      within(block()).queryByRole('link', { name: 'Completează formularul' }),
    ).toBeNull();
  });

  it.each([
    [
      'closed',
      { canAnswer: false },
      { closedAt: '2026-12-02T08:00:00Z' },
      'Formularul nu mai primește răspunsuri.',
    ],
    [
      'stopped',
      { canAnswer: false },
      { answersStoppedAt: '2026-12-02T08:00:00Z' },
      'Răspunsurile sunt oprite deocamdată.',
    ],
  ])('says why nobody answers when %s', (_, extra, instance, text) => {
    api.view = view({
      ...extra,
      instance: { ...view().instance, ...instance },
    });
    show();
    expect(block()).toHaveTextContent(text);
    expect(within(block()).queryByRole('link')).toBeNull();
  });

  it('says an archived Form takes no more answers (2026-12-04)', () => {
    api.view = view({
      canAnswer: false,
      form: { ...view().form, archivedAt: '2026-12-04T10:00:00Z' },
    });
    show();
    expect(block()).toHaveTextContent('Formularul nu mai primește răspunsuri.');
    expect(within(block()).queryByRole('link')).toBeNull();
  });

  it('waits for BC on an Announcement not approved yet', () => {
    api.view = view({
      canAnswer: false,
      items: view().items.map((item) => ({
        ...item,
        approvalStatus: 'pending',
      })),
    });
    show();
    expect(block()).toHaveTextContent(
      'Formularul se completează după ce BC aprobă anunțul.',
    );
  });

  it('shows no Răspunsuri link and no switch to a Member who does not read the answers', () => {
    show();
    expect(
      within(block()).queryByRole('link', { name: /^Răspunsuri/ }),
    ).toBeNull();
    expect(within(block()).queryByRole('switch')).toBeNull();
  });

  it('links its readers to Răspunsuri for this loc, with its count', async () => {
    const user = userEvent.setup();
    api.view = view({ canReadResponses: true, responseCount: 12 });
    show();
    const link = within(block()).getByRole('link', {
      name: 'Răspunsuri (12)',
    });
    await user.click(link);
    expect(screen.getByTestId('where')).toHaveTextContent(
      '/administrare/formulare/raspunsuri/31',
    );
  });

  it('lets its managers stop and resume the answers', async () => {
    const user = userEvent.setup();
    api.view = view({
      canReadResponses: true,
      canManageAnswers: true,
      responseCount: 12,
    });
    const first = show();
    const toggle = within(block()).getByRole('switch', {
      name: /Primește răspunsuri/,
    });
    expect(toggle).toBeChecked();
    await user.click(toggle);
    expect(api.switch).toHaveBeenCalledWith(
      { instanceId: 31, stop: true },
      expect.anything(),
    );
    first.unmount();

    api.view = view({
      canReadResponses: true,
      canManageAnswers: true,
      responseCount: 12,
      canAnswer: false,
      instance: {
        ...view().instance,
        answersStoppedAt: '2026-12-02T08:00:00Z',
      },
    });
    show();
    const stopped = within(block()).getByRole('switch', {
      name: /Primește răspunsuri/,
    });
    expect(stopped).not.toBeChecked();
    await user.click(stopped);
    expect(api.switch).toHaveBeenLastCalledWith(
      { instanceId: 31, stop: false },
      expect.anything(),
    );
  });

  it('says a refused stop in the app’s words', async () => {
    const user = userEvent.setup();
    api.switch.mockImplementation(
      (_: unknown, handlers: { onError: (error: unknown) => void }) =>
        handlers.onError(
          new CommandError(
            { message: 'form_answers_forbidden' },
            'Nu am putut opri răspunsurile. Reîncearcă.',
          ),
        ),
    );
    api.view = view({ canReadResponses: true, canManageAnswers: true });
    show();
    await user.click(
      within(block()).getByRole('switch', { name: /Primește răspunsuri/ }),
    );
    await waitFor(() =>
      expect(within(block()).getByRole('alert')).toHaveTextContent(
        'Nu poți opri sau relua răspunsurile la acest formular.',
      ),
    );
  });

  it('offers a retry when the Form cannot be read, rather than hiding it', async () => {
    const user = userEvent.setup();
    api.failed = true;
    show();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Nu am putut încărca formularul.',
    );
    await user.click(screen.getByRole('button', { name: 'Încearcă din nou' }));
    expect(api.refetch).toHaveBeenCalled();
  });

  it('draws nothing for a loc the viewer may not open', () => {
    api.view = null;
    show();
    expect(block()).toBeNull();
  });
});
