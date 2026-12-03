import { matchPath } from 'react-router';
import { sameOriginPath } from './links';

/** The Presence page (R67 §C, #1242): `/prezenta/<event>?cod=<number>`. */
const PRESENCE_ROUTE = '/prezenta/:eventId';

/** The Presence Code's parameter in the QR's address. */
export const PRESENCE_CODE_PARAM = 'cod';

/**
 * Only application routes may survive the trip through an email link, and
 * every one of them does, sub-pages included (#844): a Group, a member's
 * history, an Administrare tab or page. They are React Router patterns, so a
 * route and its allow-list entry read the same. Whether the Member may open
 * the page is still the capability guard's decision after sign-in.
 */
const memberRoutes = [
  '/',
  '/tracker',
  // Task links sent before #843 (`/tracker/<id>`); App.tsx forwards them.
  '/tracker/:taskId',
  '/tracker/membru/:id',
  '/calendar',
  // R67 (#1241): an Event's list of those present and its Presence Code.
  '/calendar/prezenta/:eventId',
  '/calendar/prezenta/:eventId/cod',
  '/grupuri',
  '/grupuri/:groupId',
  // Links to the Cereri page before #973; App.tsx forwards them to Taskuri.
  '/cereri',
  '/anunturi',
  // R45: the OSUBB Deals tab, where "Deal nou" links (`?deal=<id>`).
  '/anunturi/deals',
  // #775: the Email Digest's "Deschide notificările" button survives the login.
  '/notificari',
  '/voluntari',
  '/clasament',
  '/profil',
  '/administrare/*',
  // R67 (#1254): a Form's answer page, which names the item it was opened
  // from (`?anunt=`, `?resursa=`, `?eveniment=`), and Resurse. A Form link
  // passed around in a chat or an email is how most Members reach a Form.
  '/formular/:instanceId',
  '/resurse',
  // R67 (#1242): the address the Presence Code's QR carries.
  PRESENCE_ROUTE,
] as const;

function isMemberRoute(pathname: string): boolean {
  return memberRoutes.some(
    (pattern) => matchPath({ path: pattern, end: true }, pathname) !== null,
  );
}

/**
 * A `next` or `redirect_to` destination: a same-origin path (the shared rule,
 * `sameOriginPath`) whose route is a member route, otherwise `/`. Resolved
 * against a sentinel origin, so the answer does not depend on where the page
 * runs. Surrounding whitespace is refused outright rather than trimmed.
 */
export function safeAuthDestination(value: string | null): string {
  if (!value || value !== value.trim()) return '/';
  const path = sameOriginPath(value, 'https://app.invalid');
  const url = new URL(path, 'https://app.invalid');
  if (!isMemberRoute(url.pathname)) return '/';
  return matchPath({ path: PRESENCE_ROUTE, end: true }, url.pathname)
    ? withoutPresenceCode(url)
    : path;
}

/**
 * A Presence Code never survives sign-in (spec §C): it changes every 30
 * seconds, so by the time the Member is back it is stale, and giving it
 * would only count as a wrong code. The page then asks for the one on
 * screen.
 */
function withoutPresenceCode(url: URL): string {
  url.searchParams.delete(PRESENCE_CODE_PARAM);
  const search = url.searchParams.toString();
  return `${url.pathname}${search ? `?${search}` : ''}${url.hash}`;
}

export function authDestination(): string {
  return safeAuthDestination(
    new URLSearchParams(window.location.search).get('next'),
  );
}

export function loginDestination(value: string): string {
  const next = safeAuthDestination(value);
  return next === '/' ? '/login' : `/login?${new URLSearchParams({ next })}`;
}

/**
 * The `redirect_to` an emailed link carries. `next` defaults to where the
 * login screen was sent from; the email change on Profil passes `/profil`
 * (#632), so both confirmation links bring the Member back there.
 */
export function authCallbackUrl(requested?: string): string {
  const url = new URL('/auth/callback', window.location.origin);
  const next =
    requested === undefined
      ? authDestination()
      : safeAuthDestination(requested);
  if (next !== '/') url.searchParams.set('next', next);
  return url.href;
}

/**
 * Where `/auth/confirm` sends a Member once the link is used. The emailed link
 * carries GoTrue's `redirect_to` — the callback URL the login screen asked for,
 * `next` included — so the destination is the `next` inside it. Only a member
 * route survives, exactly as on `/auth/callback`.
 */
export function confirmDestination(): string {
  const params = new URLSearchParams(window.location.search);
  const next = params.get('next');
  if (next) return safeAuthDestination(next);

  const redirect = params.get('redirect_to');
  if (!redirect) return '/';
  try {
    return safeAuthDestination(new URL(redirect).searchParams.get('next'));
  } catch {
    return '/';
  }
}

/**
 * The address handed from `/auth/confirm` to the login screen travels in
 * router state, not the URL: a retry should not write the address into
 * browser history or an access log a second time.
 */
export type LoginHandoff = { email: string };

export function loginEmailFrom(state: unknown): string {
  if (typeof state !== 'object' || state === null) return '';
  const email = (state as Record<string, unknown>).email;
  return typeof email === 'string' ? email : '';
}
