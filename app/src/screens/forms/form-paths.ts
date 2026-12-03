import type {
  FormInstanceView,
  FormItemKind,
  FormVia,
} from '../../queries/form-answers';

/**
 * Where a Form is answered and read (R67, #1235). #1238 (Resources) and
 * #1241 (Events) link here from their own items: they add their kind to
 * `VIA_PARAM` and `ITEM_PAGE` and call `formAnswerPath` / `responsesPath`.
 */

/** The Member's page for one loc: `/formular/<loc>?anunt=<id>`. */
export const FORM_ANSWER_PATH = '/formular';

/** Răspunsuri: every loc the viewer reads, one at a time. */
export const RESPONSES_PATH = '/administrare/formulare/raspunsuri';

/** The address parameter naming the item a Form was opened from. */
export const VIA_PARAM: Record<FormItemKind, string> = {
  announcement: 'anunt',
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
 * The item a Response is sent through: the one the address names when it
 * carries this loc and takes answers, else the first that does. A Form on
 * an Announcement still waiting for BC's approval takes none (#1233).
 */
export function pickVia(
  view: FormInstanceView,
  wanted: FormVia | null,
): FormVia | null {
  const open = view.items.filter((item) => item.approvalStatus === 'approved');
  const named = wanted
    ? open.find((item) => item.kind === wanted.kind && item.id === wanted.id)
    : undefined;
  const item = named ?? open[0];
  return item ? { kind: item.kind, id: item.id } : null;
}

/** Răspunsuri on one loc, or on the newest the viewer reads. */
export function responsesPath(instanceId?: number): string {
  return instanceId === undefined
    ? RESPONSES_PATH
    : `${RESPONSES_PATH}/${instanceId}`;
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
  event: {
    label: 'Calendar',
    noun: 'Eveniment',
    to: (id) => `/calendar?event=${id}`,
  },
};

/**
 * **Postează în Anunțuri** on a Form in Formulare (decision 14):
 * `/anunturi?formular=<id>` opens Anunț nou with that Form chosen.
 */
export const FORM_PRESET_PARAM = 'formular';

export function postInAnnouncementsPath(formId: number): string {
  return `/anunturi?${FORM_PRESET_PARAM}=${formId}`;
}

/** Parses a route's numeric id; `null` for anything else. */
export function routeId(value: string | undefined): number | null {
  if (!value || !/^[1-9]\d{0,15}$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}
