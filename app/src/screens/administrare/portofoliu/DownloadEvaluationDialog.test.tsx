import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RoleEvaluation } from '../../../queries/role-evaluations';

/* R72 (#1286): Descarcă on Istoricul evaluărilor. What the dialog says it
   holds, the contacts box off by default, the busy state, a failed read. */

const viewer = vi.hoisted(() => ({ seeDirectory: true }));
const download = vi.hoisted(() => ({ run: vi.fn() }));

vi.mock('../../../lib/supabase', () => ({ supabase: {} }));
vi.mock('../../../lib/capabilities', () => ({
  useCapability: (name: string) => ({
    data: name === 'seeDirectory' ? viewer.seeDirectory : false,
  }),
}));
vi.mock('./download/EvaluationDownload', () => ({
  downloadEvaluation: download.run,
}));

import { DownloadEvaluationDialog } from './DownloadEvaluationDialog';

const RUN: RoleEvaluation = {
  id: 1,
  kind: 'voluntar_activ',
  name: 'Semestrul I',
  period_from: '2026-02-01',
  period_to: '2026-06-30',
  run_by: 'bc',
  run_at: '2026-07-01T09:00:00Z',
  threshold_used: 30,
  threshold_computed: 40,
  ranked_count: 4,
  eligibility_floor: 10,
  percent_used: 35,
  membership_cutoff: '2026-03-31',
  evaluated_count: 6,
  members_recorded: true,
};

async function openDialog(run: RoleEvaluation = RUN) {
  const user = userEvent.setup();
  render(<DownloadEvaluationDialog run={run} />);
  await user.click(
    screen.getByRole('button', { name: `Descarcă evaluarea „${run.name}”` }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Descarcă evaluarea',
  });
  return { user, dialog };
}

beforeEach(() => {
  viewer.seeDirectory = true;
  download.run.mockReset();
  download.run.mockResolvedValue(
    'Evaluare Voluntar Activ – Semestrul I – 2026-12-15.xlsx',
  );
});

describe('Descarcă on Istoricul evaluărilor', () => {
  it('downloads the run without contacts unless the box is ticked', async () => {
    const { user, dialog } = await openDialog();
    expect(dialog).toHaveTextContent('candidații la promovare');
    expect(dialog).toHaveTextContent('Semestrul I');
    const contacts = within(dialog).getByRole('checkbox', {
      name: 'Include emailul și telefonul',
    });
    expect(contacts).not.toBeChecked();
    await user.click(within(dialog).getByRole('button', { name: 'Descarcă' }));
    await waitFor(() =>
      expect(download.run).toHaveBeenCalledWith({
        run: RUN,
        withContacts: false,
      }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('adds email and phone when ticked', async () => {
    const { user, dialog } = await openDialog();
    await user.click(
      within(dialog).getByRole('checkbox', {
        name: 'Include emailul și telefonul',
      }),
    );
    await user.click(within(dialog).getByRole('button', { name: 'Descarcă' }));
    await waitFor(() =>
      expect(download.run).toHaveBeenCalledWith({
        run: RUN,
        withContacts: true,
      }),
    );
  });

  it('an Adunarea Generală run says its file lists the voters and no Candidates', async () => {
    const { dialog } = await openDialog({
      ...RUN,
      kind: 'adunarea_generala',
      name: 'AG toamnă',
    });
    expect(dialog).toHaveTextContent(
      'clasamentul Voluntarilor cu Drept de Vot',
    );
    expect(dialog).not.toHaveTextContent('candidații la promovare');
  });

  it('offers no contacts to a session that cannot read them', async () => {
    viewer.seeDirectory = false;
    const { user, dialog } = await openDialog();
    expect(within(dialog).queryByRole('checkbox')).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: 'Descarcă' }));
    await waitFor(() =>
      expect(download.run).toHaveBeenCalledWith({
        run: RUN,
        withContacts: false,
      }),
    );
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
    expect(within(dialog).getByRole('checkbox')).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(
      within(dialog).getByRole('button', { name: 'Renunță' }),
    ).toBeDisabled();
    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog')).toBeVisible();

    finish('done.xlsx');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('says so when the file could not be made, and lets BC try again', async () => {
    download.run.mockRejectedValueOnce(new Error('network'));
    const { user, dialog } = await openDialog();
    await user.click(within(dialog).getByRole('button', { name: 'Descarcă' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Nu am putut descărca evaluarea. Reîncearcă.',
    );
    const again = within(dialog).getByRole('button', { name: 'Descarcă' });
    expect(again).toBeEnabled();
    await user.click(again);
    await waitFor(() => expect(download.run).toHaveBeenCalledTimes(2));
  });
});
