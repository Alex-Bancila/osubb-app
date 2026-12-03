import { formatBucharestShort } from '../../../lib/calendar-time';
import { formatMemberCount } from '../../../lib/format';
import type { PresencePointsPreview } from '../../../queries/event-presence';

/**
 * The Form's last minute: its window ends at a midnight, which reads as the
 * day after (`mie., 14 oct. · 23:59`).
 */
export function formLastMinute(formOpenUntil: string): string {
  return formatBucharestShort(new Date(Date.parse(formOpenUntil) - 60_000));
}

/** Who a reopening serves, in words: "pentru cei 3", "pentru 1 membru". */
export function reopenLabel(owed: number): string {
  return owed === 1
    ? 'Redeschide formularul pentru 1 membru'
    : `Redeschide formularul pentru cei ${owed}`;
}

/** The confirmation's lines: how many move, from what, to what. */
export function pointsChangeLines(preview: PresencePointsPreview): string[] {
  if (preview.members === 0)
    return [
      'Nimeni nu a trimis încă formularul: cine îl trimite de acum primește noile puncte.',
    ];
  const lines = [`${formatMemberCount(preview.members)} au trimis formularul:`];
  if (preview.changed > 0)
    lines.push(`${preview.changed} trec de la punctele vechi la cele noi`);
  if (preview.added > 0) lines.push(`${preview.added} primesc puncte`);
  if (preview.taken > 0)
    lines.push(`${preview.taken} pierd taskul de prezență și punctele`);
  if (preview.withoutPoints > 0)
    lines.push(`${preview.withoutPoints} rămân fără puncte`);
  return lines;
}

/** The live count: "1 prezent", "3 prezenți", "20 de prezenți". */
export function presentLabel(count: number): string {
  if (count === 1) return '1 prezent';
  const lastTwo = count % 100;
  const de = count >= 20 && (lastTwo === 0 || lastTwo >= 20);
  return `${new Intl.NumberFormat('ro-RO').format(count)} ${de ? 'de ' : ''}prezenți`;
}

/** The six digits as a room reads them: "482 913". */
export function spacedCode(code: string): string {
  return code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code;
}
