import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { XlsxSheet } from '../../../../lib/xlsx';
import type {
  RankingRow,
  RoleEvaluation,
  RunCandidate,
  RunSignal,
} from '../../../../queries/role-evaluations';

/* R72 (#1286): what the download reads, for whom, and what it saves. */

const reads = vi.hoisted(() => ({
  ranking: vi.fn(),
  candidates: vi.fn(),
  signals: vi.fn(),
  identities: vi.fn(),
  contacts: vi.fn(),
  save: vi.fn(),
}));

vi.mock('../../../../lib/supabase', () => ({ supabase: {} }));
vi.mock('../../../../queries/role-evaluations', () => ({
  fetchRoleEvaluationRanking: reads.ranking,
  fetchRunCandidates: reads.candidates,
  fetchRunSignals: reads.signals,
}));
vi.mock('../../../../queries/member-identities', () => ({
  fetchMemberIdentities: reads.identities,
}));
vi.mock('../../../../queries/member-contacts', () => ({
  fetchMemberContacts: reads.contacts,
}));
vi.mock('../../../../lib/xlsx/save', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../lib/xlsx/save')>()),
  saveXlsx: reads.save,
}));

import { downloadEvaluation } from './EvaluationDownload';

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
  ranked_count: 2,
  eligibility_floor: 10,
  percent_used: 35,
  membership_cutoff: '2026-03-31',
  evaluated_count: 3,
  members_recorded: true,
};

function ranked(memberId: string, role: RankingRow['role']): RankingRow {
  return {
    memberId,
    role,
    taskPoints: 20,
    ranked: true,
    rank: 1,
    evaluatedCount: 3,
    rankedCount: 2,
    shareSize: 1,
    line: 40,
    inside: false,
    listable: false,
  };
}

const RANKING = [
  ranked('ion', 'voluntar'),
  ranked('eva', 'vot'),
  ranked('ana', 'activ'),
];

const CANDIDATE: RunCandidate = {
  id: 1,
  memberId: 'ion',
  taskPoints: 55,
  thresholdUsed: 40,
  decision: 'rejected',
  decidedAt: '2026-07-10T08:00:00Z',
  decidedBy: 'dan',
  reason: 'Motiv',
};

const SIGNAL: RunSignal = {
  id: 1,
  kind: 'voluntar_activ',
  memberId: 'mia',
  roleAtListing: 'activ',
  reason: 'below_floor',
  taskPoints: 3,
  thresholdUsed: 10,
  listedAt: '2026-07-01T09:00:00Z',
  closedAt: null,
  closedAs: null,
};

beforeEach(() => {
  reads.ranking.mockResolvedValue(RANKING);
  reads.candidates.mockResolvedValue([CANDIDATE]);
  reads.signals.mockResolvedValue([SIGNAL]);
  reads.identities.mockResolvedValue(new Map());
  reads.contacts.mockResolvedValue(new Map());
  reads.save.mockReset();
});

const savedSheets = () => reads.save.mock.calls[0]?.[0] as XlsxSheet[];

describe('downloadEvaluation', () => {
  it('reads the run’s ranking, Candidates and Signals, names everyone in the file, and saves it', async () => {
    const name = await downloadEvaluation({ run: RUN, withContacts: false });
    expect(reads.ranking).toHaveBeenCalledWith(1);
    expect(reads.candidates).toHaveBeenCalledWith(1);
    expect(reads.signals).toHaveBeenCalledWith(1);
    // Who ran it and who decided a Candidate are named too.
    expect(new Set(reads.identities.mock.calls[0]?.[0])).toEqual(
      new Set(['ion', 'eva', 'ana', 'mia', 'bc', 'dan']),
    );
    expect(reads.identities.mock.calls[0]?.[0]).toHaveLength(6); // each once
    expect(reads.contacts).not.toHaveBeenCalled();
    expect(name).toMatch(
      /^Evaluare Voluntar Activ – Semestrul I – \d{4}-\d{2}-\d{2}\.xlsx$/,
    );
    expect(reads.save).toHaveBeenCalledWith(expect.any(Array), name);
    expect(savedSheets().map((sheet) => sheet.name)).toEqual([
      'Rezumat',
      'Clasament',
      'Candidați',
      'Semnale',
      'Grafice',
    ]);
  });

  it('reads contacts when ticked, for those the file lists', async () => {
    await downloadEvaluation({ run: RUN, withContacts: true });
    expect(new Set(reads.contacts.mock.calls[0]?.[0])).toEqual(
      new Set(['ion', 'eva', 'ana', 'mia']),
    );
  });

  it('an Adunarea Generală run reads no Candidates, and contacts only for the voters and its Signals', async () => {
    reads.signals.mockResolvedValue([
      { ...SIGNAL, kind: 'adunarea_generala', memberId: 'eva' },
    ]);
    await downloadEvaluation({
      run: { ...RUN, kind: 'adunarea_generala' },
      withContacts: true,
    });
    expect(reads.candidates).not.toHaveBeenCalled();
    expect(new Set(reads.contacts.mock.calls[0]?.[0])).toEqual(
      new Set(['eva']),
    );
    expect(savedSheets().map((sheet) => sheet.name)).toEqual([
      'Rezumat',
      'Clasament',
      'Semnale',
      'Grafice',
    ]);
  });

  it('saves nothing when a read fails', async () => {
    reads.signals.mockRejectedValue(new Error('network'));
    await expect(
      downloadEvaluation({ run: RUN, withContacts: false }),
    ).rejects.toThrow('network');
    expect(reads.save).not.toHaveBeenCalled();
  });
});
