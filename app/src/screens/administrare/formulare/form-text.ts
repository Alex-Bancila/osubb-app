import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import {
  AlignLeft,
  CircleDot,
  Gauge,
  Layers,
  ListChecks,
  Text,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { countLabel } from '../../../components/delete-for-good/delete-text';
import { formatBucharestShortDay } from '../../../lib/calendar-time';
import type { InstanceMode, QuestionType } from '../../../lib/schemas/form';
import type { WordingChange } from '../../../queries/forms';
import { ARCHIVE_PARAM } from '../../forms/form-paths';

/** Administrare › Formulare, and where a Form is written. */
export const FORMULARE_PATH = '/administrare/formulare';
export const NEW_FORM_PATH = `${FORMULARE_PATH}/nou`;

/** Formulare's archive: the archived Forms, their Responses with them. */
export const FORMULARE_ARCHIVE_PATH = `${FORMULARE_PATH}?${ARCHIVE_PARAM}=1`;

export function formEditorPath(formId: number): string {
  return `${FORMULARE_PATH}/${formId}`;
}

/** What a page that sends the Member back here may say once. */
export type FormulareState = { receipt?: string };

/** The receipt a page was opened with, if any. */
export function readReceipt(state: unknown): string | null {
  const receipt =
    state !== null && typeof state === 'object'
      ? (state as FormulareState).receipt
      : undefined;
  return typeof receipt === 'string' ? receipt : null;
}

/**
 * The receipt this page was opened with, read once and then dropped from the
 * history entry, so a reload does not say it again (as Grupuri does, #1017).
 */
export function useReceipt(): string | null {
  const location = useLocation();
  const navigate = useNavigate();
  const [receipt] = useState(() => readReceipt(location.state));
  useEffect(() => {
    if (readReceipt(location.state) !== null)
      void navigate(
        { pathname: location.pathname, search: location.search },
        { replace: true, state: null },
      );
  }, [location, navigate]);
  return receipt;
}

/**
 * Who reads a Form's single set, its closed locuri and its archive (R69
 * decision 5): an Organization Group Form's are BC's and the Moderator's;
 * any other Form's, its Group's leadership's too. `undefined` while the
 * Form's Group is not known: its writers, whoever they are.
 */
export function formReaders(organization: boolean | undefined): string {
  if (organization === true) return 'BC și Moderatorul';
  if (organization === false) return 'conducerea grupului, BC și Moderatorul';
  return 'cei care scriu formularul';
}

/**
 * The two kinds, named by what happens to the answers (R67 decision 5); a
 * single set names who reads it (R69 decision 5): "· doar BC" on an
 * Organization Group Form, "· doar conducerea grupului" on any other.
 */
export function instanceModeLabel(
  mode: InstanceMode,
  organization: boolean,
): string {
  return mode === 'separate'
    ? 'Răspunsuri separate pe fiecare loc'
    : `Un singur set de răspunsuri · doar ${organization ? 'BC' : 'conducerea grupului'}`;
}

export function instanceModeHint(
  mode: InstanceMode,
  organization: boolean,
): string {
  return mode === 'separate'
    ? 'Fiecare anunț, eveniment sau resursă pe care e pus își strânge răspunsurile lui, citite de cei care îl gestionează. Doar acest fel se poate pune pe un eveniment.'
    : `Oriunde e pus, răspunsurile ajung într-un singur loc. Le citesc doar ${formReaders(organization)}.`;
}

export const INSTANCE_MODE_ICON: Record<InstanceMode, LucideIcon> = {
  separate: Layers,
  single: Users,
};

/** The five types (decision 9), in the order the picker lists them. */
export const QUESTION_TYPE_LABEL: Record<QuestionType, string> = {
  short_text: 'Răspuns scurt',
  long_text: 'Paragraf',
  single_choice: 'O singură variantă',
  multiple_choice: 'Mai multe variante',
  scale: 'Scală 1–5',
};

export const QUESTION_TYPE_ICON: Record<QuestionType, LucideIcon> = {
  short_text: Text,
  long_text: AlignLeft,
  single_choice: CircleDot,
  multiple_choice: ListChecks,
  scale: Gauge,
};

export function questionCount(count: number): string {
  return countLabel(count, 'întrebare', 'întrebări');
}

const FIELD_LABEL: Record<WordingChange['field'], string> = {
  text: 'Întrebarea',
  scale_min_label: 'Eticheta lui 1',
  scale_max_label: 'Eticheta lui 5',
  label: 'Varianta',
};

/** One earlier wording, as the mark lists it. */
export function wordingChangeText(change: WordingChange): string {
  const before =
    change.previousText === null ? 'fără etichetă' : `„${change.previousText}”`;
  return `${FIELD_LABEL[change.field]}: ${before}, până la ${formatBucharestShortDay(change.changedAt)}`;
}

/**
 * The receipt a duplicate opens with: it names what to do next, the kind
 * included — a copy is placed nowhere, so its kind still changes (#1231).
 */
export const COPY_RECEIPT =
  'Copia a fost creată. Schimb-o cum vrei, inclusiv unde ajung răspunsurile, apoi salveaz-o.';
