import { supabase } from '../../../lib/supabase';
import { writeXlsx, XLSX_MIME } from '../../../lib/xlsx';
import { fetchFormResponsesExport } from '../../../queries/form-answers';
import { fetchMemberIdentities } from '../../../queries/member-identities';
import {
  buildResponsesWorkbook,
  responsesFileName,
  type ExportContact,
} from './responses-workbook';

/**
 * The download itself (R70, #1279), in its own chunk: the dialog imports it
 * when Descarcă is pressed, so the writer and its zip library load only for
 * those who download, and stay out of the precache (`pwa-config.ts`).
 */

/** `member_contacts` takes this many ids per call, as the directory reads. */
const CONTACT_CHUNK = 200;

async function fetchContacts(
  memberIds: readonly string[],
): Promise<Map<string, ExportContact>> {
  const ids = [...new Set(memberIds)];
  const contacts = new Map<string, ExportContact>();
  for (let offset = 0; offset < ids.length; offset += CONTACT_CHUNK) {
    const { data, error } = await supabase
      .rpc('member_contacts', {
        p_ids: ids.slice(offset, offset + CONTACT_CHUNK),
      })
      .select('id, email, phone');
    if (error) throw error;
    for (const row of data ?? [])
      if (row.id) contacts.set(row.id, { email: row.email, phone: row.phone });
  }
  return contacts;
}

/** Hands the bytes to the browser as a file; a phone saves or shares it. */
function saveFile(bytes: Uint8Array<ArrayBuffer>, fileName: string) {
  const url = URL.createObjectURL(new Blob([bytes], { type: XLSX_MIME }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
  // Long enough for the browser to start reading it.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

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
    request.withContacts ? fetchContacts(memberIds) : Promise.resolve(null),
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
  saveFile(writeXlsx(sheets), fileName);
  return fileName;
}
