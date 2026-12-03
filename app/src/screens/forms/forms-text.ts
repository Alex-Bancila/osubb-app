import { countLabel } from '../../components/delete-for-good/delete-text';
import type { InstanceMode } from '../../lib/schemas/form';
import type { FormItemKind } from '../../queries/form-answers';

/** "96 de răspunsuri", "1 răspuns". */
export function answersLabel(count: number): string {
  return countLabel(count, 'răspuns', 'răspunsuri');
}

/** A share of the answers to one question, rounded: `74%`. */
export function percent(count: number, answered: number): number {
  return answered > 0 ? Math.round((count / answered) * 100) : 0;
}

/**
 * How the copy names an item of each kind, in the cases Romanian needs: an
 * Announcement is masculine (*acestui anunț*, *îl*), a Resource feminine
 * (*acestei resurse*, *o*), an Event neuter (*acestui eveniment*, *îl*).
 */
export const ITEM_WORDS: Record<
  FormItemKind,
  {
    /** "doar ale acestui anunț" */
    ofThis: string;
    /** "cei care îl gestionează" */
    it: string;
    /** "formularul rămâne pe anunț" */
    onIt: string;
    /** "cei cărora le e adresat anunțul pe care e pus" */
    readers: string;
  }
> = {
  announcement: {
    ofThis: 'acestui anunț',
    it: 'îl',
    onIt: 'pe anunț',
    readers: 'cei cărora le e adresat anunțul pe care e pus',
  },
  resource: {
    ofThis: 'acestei resurse',
    it: 'o',
    onIt: 'pe resursă',
    readers: 'cei care văd resursa pe care e pus',
  },
  // An Event's Presence Form (#1241): neuter, so *acestui eveniment*, *îl*.
  event: {
    ofThis: 'acestui eveniment',
    it: 'îl',
    onIt: 'pe eveniment',
    readers: 'cei care văd evenimentul pe care e pus',
  },
};

/** What happens to the answers sent through this item (decisions 4 and 7). */
export function formKindNote(
  mode: InstanceMode,
  kind: FormItemKind,
  readsEverything: boolean,
): string {
  const words = ITEM_WORDS[kind];
  return mode === 'separate'
    ? `Răspunsurile de aici sunt doar ale ${words.ofThis}. Le citesc cei care ${words.it} gestionează, BC și Moderatorul.`
    : `Formularul are un singur set de răspunsuri, oricâte locuri ar fi pus: ce se trimite de aici se adaugă la cele de oriunde altundeva și le citesc doar BC și Moderatorul.${readsEverything ? '' : ' Tu nu le vei vedea.'}`;
}

/**
 * What a swap or a take-off does to the Form the item carries now; its kind
 * unknown (its loc could not be read), both outcomes are said.
 */
export function formChangeNote(mode: InstanceMode | null): string {
  if (mode === 'single')
    return 'Formularul pus acum se scoate de aici. Răspunsurile date prin el rămân în setul lui, la BC și Moderator.';
  if (mode === 'separate')
    return 'Formularul pus acum se scoate de aici și locul lui se închide: nimeni nu mai răspunde, iar răspunsurile primite rămân doar pentru BC și Moderator.';
  return 'Formularul pus acum se scoate de aici. Dacă are răspunsuri separate, locul lui se închide, iar răspunsurile primite rămân doar pentru BC și Moderator.';
}
