import { formAnswerPath } from '../forms/form-paths';

/** The QR's page, without a number: it asks for the one on screen. */
export function presencePath(eventId: number): string {
  return `/prezenta/${eventId}`;
}

/** The Event's Form on the answer page, once the Member is present. */
export function presenceFormPath(
  formInstanceId: number,
  eventId: number,
): string {
  return formAnswerPath(formInstanceId, { kind: 'event', id: eventId });
}
