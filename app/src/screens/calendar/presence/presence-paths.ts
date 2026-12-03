/**
 * The managers' Presence pages (R67 §D page 7, #1241), opened from the
 * Event's card: the Event stays a card with sheets, and these are pages of
 * their own under Calendar. The Member's page is #1242's `/prezenta/<event>`,
 * which the QR opens.
 */
export function presenceListPath(eventId: number): string {
  return `/calendar/prezenta/${eventId}`;
}

export function presenceCodePath(eventId: number): string {
  return `${presenceListPath(eventId)}/cod`;
}

/** What the QR carries (spec §C): the Member's page with the number on show. */
export function presenceQrUrl(
  origin: string,
  eventId: number,
  code: string,
): string {
  return `${origin}/prezenta/${eventId}?cod=${code}`;
}

/** The Event's card, where the pages lead back to. */
export function eventCardPath(eventId: number): string {
  return `/calendar?event=${eventId}`;
}
