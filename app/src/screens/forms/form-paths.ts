import type {
  FormInstanceView,
  FormItemKind,
  FormVia,
  InstanceItem,
} from '../../queries/form-answers';
import { RESOURCES_PATH } from '../../components/shell/navItems';

/**
 * Where a Form is answered and read (R67, #1235). Announcements (#1235) and
 * Resources (#1238) link here from their own items; #1241 (Events) adds its
 * kind to `VIA_PARAM` and `ITEM_PAGE` and calls `formAnswerPath` /
 * `responsesPath`.
 */

/** The Member's page for one loc: `/formular/<loc>?anunt=<id>`. */
export const FORM_ANSWER_PATH = '/formular';

/** Răspunsuri: every loc the viewer reads, one at a time. */
export const RESPONSES_PATH = '/administrare/formulare/raspunsuri';

/**
 * The address parameter that opens the archive (`?arhiva=1`): Formulare's
 * archived Forms, and Răspunsuri on their locuri (2026-12-04).
 */
export const ARCHIVE_PARAM = 'arhiva';

/** Whether the address asks for the archive. */
export function wantsArchive(params: URLSearchParams): boolean {
  return params.get(ARCHIVE_PARAM) === '1';
}

/**
 * The locuri on one side of the archive: an archived Form's Responses are
 * in the archive with it, read only by BC and the Moderator, and listed
 * apart from the active Forms' (2026-12-04).
 */
export function locsOnSide<Loc extends { formArchivedAt: string | null }>(
  locs: readonly Loc[],
  archived: boolean,
): Loc[] {
  return locs.filter((loc) => (loc.formArchivedAt !== null) === archived);
}

/** The parameter on Resurse naming one Resource to bring into view. */
export const RESOURCE_PARAM = 'resursa';

/** The address parameter naming the item a Form was opened from. */
export const VIA_PARAM: Record<FormItemKind, string> = {
  announcement: 'anunt',
  resource: 'resursa',
  // An Event's Form: the page names the Event, the command takes no item.
  event: 'eveniment',
};

export function formAnswerPath(instanceId: number, via?: FormVia): string {
  const path = `${FORM_ANSWER_PATH}/${instanceId}`;
  return via ? `${path}?${VIA_PARAM[via.kind]}=${via.id}` : path;
}

/** The item named in the address, if one is (`?anunt=12`). */
export function viaFromSearch(params: URLSearchParams): FormVia | null {
  for (const [kind, param] of Object.entries(VIA_PARAM) as [
    FormItemKind,
    string,
  ][]) {
    const value = params.get(param);
    if (value && /^[1-9]\d{0,15}$/.test(value))
      return { kind, id: Number(value) };
  }
  return null;
}

/**
 * Whether an item carrying a loc takes answers through it: an Announcement
 * once BC has approved it (#1233); a Resource always, as it is never a
 * Cerere de aprobare (its `approvalStatus` is null, #1237).
 */
export function itemTakesAnswers(item: InstanceItem): boolean {
  return item.approvalStatus === null || item.approvalStatus === 'approved';
}

/**
 * The item a Response is sent through: the one the address names when it
 * carries this loc and takes answers, else the first that does. A Form on
 * an Announcement still waiting for BC's approval takes none (#1233).
 */
export function pickVia(
  view: FormInstanceView,
  wanted: FormVia | null,
): FormVia | null {
  const open = view.items.filter(itemTakesAnswers);
  const named = wanted
    ? open.find((item) => item.kind === wanted.kind && item.id === wanted.id)
    : undefined;
  const item = named ?? open[0];
  return item ? { kind: item.kind, id: item.id } : null;
}

/**
 * Răspunsuri on one loc, or on the newest the viewer reads: an active
 * Form's, or with `archive` an archived Form's.
 */
export function responsesPath(instanceId?: number, archive = false): string {
  if (instanceId !== undefined) return `${RESPONSES_PATH}/${instanceId}`;
  return archive ? `${RESPONSES_PATH}?${ARCHIVE_PARAM}=1` : RESPONSES_PATH;
}

/**
 * The address parameter keeping Răspunsuri to one Form (`?formular=9`):
 * opened from a Form, its card or its editor, the picker lists only that
 * Form's locuri, and a single set shows alone; opened from Formulare's own
 * Răspunsuri, it lists every loc (2026-12-04).
 */
export const RESPONSES_FORM_PARAM = 'formular';

/** Răspunsuri on one Form's loc, or on its newest, listing only its locuri. */
export function formResponsesPath(formId: number, instanceId?: number): string {
  const path =
    instanceId === undefined
      ? RESPONSES_PATH
      : `${RESPONSES_PATH}/${instanceId}`;
  return `${path}?${RESPONSES_FORM_PARAM}=${formId}`;
}

/** The Form the address keeps Răspunsuri to, if it names one. */
export function responsesFormScope(params: URLSearchParams): number | null {
  return routeId(params.get(RESPONSES_FORM_PARAM) ?? undefined);
}

/**
 * The loc a Form's Răspunsuri opens on: the newest with answers, so the page
 * does not open on an empty loc while an older one has some; the newest
 * when none has any yet. Locuri come newest first by their date: an Event's
 * start, else when the Form was placed there (form_instance_list's dated_at).
 */
export function locToRead<Loc extends { responseCount: number }>(
  locs: readonly Loc[],
): Loc | undefined {
  return locs.find((loc) => loc.responseCount > 0) ?? locs[0];
}

/** The page an item lives on, and the back link's words for it. */
export const ITEM_PAGE: Record<
  FormItemKind,
  { label: string; noun: string; to: (id: number) => string }
> = {
  announcement: {
    label: 'Anunțuri',
    noun: 'Anunț',
    to: (id) => `/anunturi?anunt=${id}`,
  },
  // Resurse marks the Resource the address names (`?resursa=<id>`).
  resource: {
    label: 'Resurse',
    noun: 'Resursă',
    to: (id) => `${RESOURCES_PATH}?${RESOURCE_PARAM}=${id}`,
  },
  event: {
    label: 'Calendar',
    noun: 'Eveniment',
    to: (id) => `/calendar?event=${id}`,
  },
};

/**
 * **Postează în Anunțuri** and **Postează în Resurse** on a Form in
 * Formulare (decision 14): `/anunturi?formular=<id>` opens Anunț nou, and
 * `/resurse?formular=<id>` Resursă nouă, with that Form chosen.
 */
export const FORM_PRESET_PARAM = 'formular';

export function postInAnnouncementsPath(formId: number): string {
  return `/anunturi?${FORM_PRESET_PARAM}=${formId}`;
}

export function postInResourcesPath(formId: number): string {
  return `${RESOURCES_PATH}?${FORM_PRESET_PARAM}=${formId}`;
}

/** Parses a route's numeric id; `null` for anything else. */
export function routeId(value: string | undefined): number | null {
  if (!value || !/^[1-9]\d{0,15}$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}
