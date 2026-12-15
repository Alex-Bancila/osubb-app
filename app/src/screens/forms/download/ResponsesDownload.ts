import { saveXlsx } from '../../../lib/xlsx/save';
import { fetchFormResponsesExport } from '../../../queries/form-answers';
import { fetchMemberContacts } from '../../../queries/member-contacts';
import { fetchMemberIdentities } from '../../../queries/member-identities';
import {
  buildResponsesWorkbook,
  responsesFileName,
} from './responses-workbook';

/**
 * The download itself (R70, #1279), in its own chunk: the dialog imports it
 * when Descarcă is pressed, so the writer and its zip library load only for
 * those who download, and stay out of the precache (`pwa-config.ts`).
 */

export type DownloadRequest = {
  formId: number;
  /** One loc; null for every loc of the Form the viewer reads. */
  instanceId: number | null;
  /** The loc's name for the file name; ignored for the whole Form. */
  locName: string | null;
  withContacts: boolean;
  /** A Role's code to its name, as the page already holds them. */
  roles: ReadonlyMap<string, string>;
};

/** Builds the file of a Form's Responses and saves it; returns its name. */
export async function downloadResponses(
  request: DownloadRequest,
): Promise<string> {
  const data = await fetchFormResponsesExport(
    request.formId,
    request.instanceId,
  );
  const memberIds = data.responses.map((response) => response.memberId);
  const [identities, contacts] = await Promise.all([
    fetchMemberIdentities(memberIds),
    request.withContacts
      ? fetchMemberContacts(memberIds)
      : Promise.resolve(null),
  ]);
  const sheets = buildResponsesWorkbook({
    data,
    wholeForm: request.instanceId === null,
    names: new Map(
      [...identities].map(([id, identity]) => [
        id,
        { fullName: identity.fullName, nickname: identity.nickname ?? null },
      ]),
    ),
    roles: request.roles,
    contacts,
  });
  const fileName = responsesFileName(
    data.form.title,
    request.instanceId === null ? null : { name: request.locName },
  );
  saveXlsx(sheets, fileName);
  return fileName;
}
