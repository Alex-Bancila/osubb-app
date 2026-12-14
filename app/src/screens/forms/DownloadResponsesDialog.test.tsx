import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FormInstanceView } from '../../queries/form-answers';

/* R70 (#1279): Descarcă on Răspunsuri. Who sees the whole-Form choice and
   the contacts box, the busy state while the file is built, a refusal. */

const viewer = vi.hoisted(() => ({
  managesAnyGroup: false,
  seeDirectory: false,
  /** The Forms the viewer writes, as form_states() answers. */
  writes: new Set<number>(),
}));
const download = vi.hoisted(() => ({ run: vi.fn() }));

vi.mock('../../lib/supabase', () => ({ supabase: {} }));
vi.mock('../../lib/capabilities', () => ({
  useCapability: (name: string) => ({
    data:
      name === 'managesAnyGroup'
        ? viewer.managesAnyGroup
        : name === 'seeDirectory'
          ? viewer.seeDirectory
          : false,
  }),
}));
vi.mock('../../queries/forms', () => ({
  useFormStates: (enabled: boolean) => ({
    data: enabled
      ? new Map(
          [...viewer.writes].map((id) => [
            id,
            { locked: true, inUse: true, places: [] },
          ]),
        )
      : undefined,
  }),
}));
vi.mock('../../queries/reference', () => ({
  useRoles: () => ({
    data: new Map([['voluntar', { name: 'Voluntar', level: 1 }]]),
  }),
}));
vi.mock('./download/ResponsesDownload', () => ({
  downloadResponses: download.run,
}));

import { DownloadResponsesDialog } from './DownloadResponsesDialog';

const VIEW = {
  instance: {
    id: 10,
    formId: 7,
    label: 'Training IT',
    groupId: 3,
    closedAt: null,
    answersStoppedAt: null,
    createdAt: '2026-12-01T10:00:00Z',
  },
  form: {
    id: 7,
    title: 'Feedback training',
    description: null,
    instanceMode: 'separate',
    archivedAt: null,
  },
  questions: [],
  items: [],
  canAnswer: false,
  canReadResponses: true,
  canManageAnswers: true,
  responseCount: 4,
  ownResponse: null,
} satisfies FormInstanceView;

async function openDialog(formLocCount = 3) {
  const user = userEvent.setup();
  render(<DownloadResponsesDialog view={VIEW} formLocCount={formLocCount} />);
  await user.click(screen.getByRole('button', { name: 'Descarcă' }));
  const dialog = await screen.findByRole('dialog');
  return { user, dialog };
}

beforeEach(() => {
  viewer.managesAnyGroup = false;
  viewer.seeDirectory = false;
  viewer.writes = new Set();
  download.run.mockReset();
  download.run.mockResolvedValue('Feedback training – Training IT.xlsx');
});

describe('Descarcă on Răspunsuri', () => {
  it('gives an item’s manager this loc only, with no contacts', async () => {
    viewer.managesAnyGroup = true; // a Group Role, but not on this Form
    const { user, dialog } = await openDialog();
    expect(within(dialog).queryByText('Ce descarci')).toBeNull();
    expect(within(dialog).queryByRole('checkbox')).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: 'Descarcă' }));
    await waitFor(() => expect(download.run).toHaveBeenCalledTimes(1));
    expect(download.run).toHaveBeenCalledWith(
      expect.objectContaining({
        formId: 7,
        instanceId: 10,
        locName: 'Training IT',
        withContacts: false,
      }),
    );
    expect(download.run.mock.calls[0]?.[0].roles).toEqual(
      new Map([['voluntar', 'Voluntar']]),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('offers a writer of the Form every loc, and BCE and above the contacts, off by default', async () => {
    viewer.managesAnyGroup = true;
    viewer.seeDirectory = true;
    viewer.writes = new Set([7]);
    const { user, dialog } = await openDialog(3);
    expect(within(dialog).getByText('Ce descarci')).toBeVisible();
    expect(
      within(dialog).getByText(
        '3 locuri, cu o coloană care spune locul fiecărui răspuns',
      ),
    ).toBeVisible();
    const contacts = within(dialog).getByRole('checkbox', {
      name: 'Include emailul și telefonul',
    });
    expect(contacts).not.toBeChecked();
    expect(
      within(dialog).getByRole('radio', { name: /Acest loc/ }),
    ).toBeChecked();

    await user.click(
      within(dialog).getByRole('radio', {
        name: /Toate locurile formularului/,
      }),
    );
    await user.click(contacts);
    await user.click(within(dialog).getByRole('button', { name: 'Descarcă' }));
    await waitFor(() =>
      expect(download.run).toHaveBeenCalledWith(
        expect.objectContaining({ instanceId: null, withContacts: true }),
      ),
    );
  });

  it('shows no choice to a writer whose Form sits on one loc', async () => {
    viewer.managesAnyGroup = true;
    viewer.writes = new Set([7]);
    const { dialog } = await openDialog(1);
    expect(within(dialog).queryByText('Ce descarci')).toBeNull();
  });

  it('stays open and busy until the file is saved', async () => {
    let finish: (name: string) => void = () => undefined;
    download.run.mockReturnValue(
      new Promise<string>((resolve) => {
        finish = resolve;
      }),
    );
    const { user, dialog } = await openDialog();
    await user.click(within(dialog).getByRole('button', { name: 'Descarcă' }));
    const busy = await within(dialog).findByRole('button', {
      name: 'Se descarcă…',
    });
    expect(busy).toBeDisabled();
    expect(
      within(dialog).getByRole('button', { name: 'Renunță' }),
    ).toBeDisabled();
    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog')).toBeVisible();

    finish('done.xlsx');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('says so when the file could not be made, and lets the viewer try again', async () => {
    download.run.mockRejectedValueOnce(new Error('network'));
    const { user, dialog } = await openDialog();
    await user.click(within(dialog).getByRole('button', { name: 'Descarcă' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Nu am putut descărca răspunsurile. Reîncearcă.',
    );
    const again = within(dialog).getByRole('button', { name: 'Descarcă' });
    expect(again).toBeEnabled();
    await user.click(again);
    await waitFor(() => expect(download.run).toHaveBeenCalledTimes(2));
  });
});
