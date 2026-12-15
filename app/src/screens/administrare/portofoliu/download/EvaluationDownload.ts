import { saveXlsx } from '../../../../lib/xlsx/save';
import { fetchMemberContacts } from '../../../../queries/member-contacts';
import { fetchMemberIdentities } from '../../../../queries/member-identities';
import {
  fetchRoleEvaluationRanking,
  fetchRunCandidates,
  fetchRunSignals,
  type RoleEvaluation,
} from '../../../../queries/role-evaluations';
import { listedRankingRows } from '../portofoliu-text';
import {
  buildEvaluationWorkbook,
  evaluationFileName,
} from './evaluation-workbook';

const unique = (ids: string[]) => [...new Set(ids)];

/**
 * The download of a finished Role Evaluation (R72, #1286), in its own chunk:
 * the dialog imports it when Descarcă is pressed, so it and the .xlsx writer
 * load only for those who download and stay out of the precache
 * (`pwa-config.ts`). Every part is read today by BC and the Moderator; nothing
 * on the server changed for it.
 */
export async function downloadEvaluation({
  run,
  withContacts,
}: {
  run: RoleEvaluation;
  withContacts: boolean;
}): Promise<string> {
  const adunareaGenerala = run.kind === 'adunarea_generala';
  const [ranking, candidates, signals] = await Promise.all([
    fetchRoleEvaluationRanking(run.id),
    // The Adunarea Generală kind lists no Promotion Candidate.
    adunareaGenerala ? Promise.resolve([]) : fetchRunCandidates(run.id),
    fetchRunSignals(run.id),
  ]);
  // Contacts only for those the file lists: an Adunarea Generală file
  // lists the voters alone. Each Member once: most Candidates and Signals
  // are in the ranking too.
  const listed = unique(
    [
      ...listedRankingRows(
        adunareaGenerala ? 'adunarea_generala' : 'voluntar_activ',
        ranking,
      ),
      ...candidates,
      ...signals,
    ].map((row) => row.memberId),
  );
  const named = unique([
    ...listed,
    run.run_by,
    ...candidates.flatMap((row) => (row.decidedBy ? [row.decidedBy] : [])),
  ]);
  const [identities, contacts] = await Promise.all([
    fetchMemberIdentities(named),
    withContacts ? fetchMemberContacts(listed) : Promise.resolve(null),
  ]);
  const now = new Date();
  const sheets = buildEvaluationWorkbook({
    run,
    ranking,
    candidates,
    signals,
    names: new Map(
      [...identities].map(([id, identity]) => [
        id,
        { fullName: identity.fullName, nickname: identity.nickname ?? null },
      ]),
    ),
    contacts,
    downloadedAt: now,
  });
  const fileName = evaluationFileName(run, now);
  saveXlsx(sheets, fileName);
  return fileName;
}
