import { describe, expect, it } from 'vitest';
import {
  authCallbackUrl,
  confirmDestination,
  loginDestination,
  loginEmailFrom,
  safeAuthDestination,
} from './auth-destination';
import { RESOURCES_PATH } from '../components/shell/navItems';
import type { FormItemKind } from '../queries/form-answers';
import { formAnswerPath, VIA_PARAM } from '../screens/forms/form-paths';

/** Every item a Form sits on: `VIA_PARAM` has one entry per kind. */
const formItemKinds = Object.keys(VIA_PARAM) as FormItemKind[];

describe('safe authentication destinations', () => {
  it.each([
    null,
    '',
    'https://example.com',
    '//example.com',
    '/\\example.com',
    '/login',
    '/auth/callback',
    '/no-profile',
    '/unknown',
    '/%2f%2fexample.com',
    '/calendar\n',
  ])('rejects %s', (value) => {
    expect(safeAuthDestination(value)).toBe('/');
  });
  it('keeps path, query and fragment through the login and email callback URLs', () => {
    const next = '/cereri?source=test#requests';
    const login = loginDestination(next);
    window.history.replaceState({}, '', login);
    const callback = new URL(authCallbackUrl());
    expect(callback.origin).toBe(window.location.origin);
    expect(callback.pathname).toBe('/auth/callback');
    expect(callback.searchParams.get('next')).toBe(next);
    expect(safeAuthDestination(callback.searchParams.get('next'))).toBe(next);
    window.history.replaceState({}, '', '/');
  });
  it.each([
    '/',
    '/tracker',
    '/tracker?task=11',
    '/tracker/11',
    '/tracker/membru/35400000-0000-0000-0000-000000000001',
    '/calendar?event=4',
    // R67 (#1241): an Event's list of those present and its Presence Code.
    '/calendar/prezenta/4',
    '/calendar/prezenta/4/cod',
    '/grupuri',
    '/grupuri/1',
    '/cereri',
    '/anunturi',
    '/anunturi/deals?deal=4',
    '/administrare/deals',
    '/notificari',
    '/voluntari',
    '/clasament',
    '/clasament?vedere=cupa',
    '/profil',
    '/administrare',
    '/administrare/membri',
    '/administrare/membri/35400000-0000-0000-0000-000000000001',
    '/administrare/grupuri/3',
    '/administrare/grupuri/3/campanii?grup=3#lista',
    '/administrare/portofoliu-interne',
    '/administrare/evaluari',
    '/administrare/campanii',
  ])(
    'keeps every member route through sign-in, sub-pages included: %s (#844)',
    (path) => {
      expect(safeAuthDestination(path)).toBe(path);
    },
  );
  it.each([
    '/grupuri/1/altceva',
    '/tracker/11/altceva',
    '/clasamente',
    '/confidentialitate',
    'https://evil.example/grupuri/1',
    '//evil.example/administrare/grupuri/3',
  ])('refuses a path outside the member routes: %s (#844)', (value) => {
    expect(safeAuthDestination(value)).toBe('/');
  });
  it('lets the Email Digest land on the notification list and the Profil switch (#775)', () => {
    expect(safeAuthDestination('/notificari')).toBe('/notificari');
    expect(safeAuthDestination('/profil#rezumat-email')).toBe(
      '/profil#rezumat-email',
    );
  });
});

describe('the Presence Code through sign-in (R67, #1242)', () => {
  it('lets the QR’s address survive sign-in without its stale number', () => {
    expect(safeAuthDestination('/prezenta/12?cod=123456')).toBe('/prezenta/12');
    expect(loginDestination('/prezenta/12?cod=123456')).toBe(
      `/login?${new URLSearchParams({ next: '/prezenta/12' })}`,
    );
    expect(safeAuthDestination('/prezenta/12?cod=123456&x=1#top')).toBe(
      '/prezenta/12?x=1#top',
    );
  });

  it('drops the number on every leg of the emailed link', () => {
    window.history.replaceState(
      {},
      '',
      `/login?${new URLSearchParams({ next: '/prezenta/12?cod=123456' })}`,
    );
    const callback = new URL(authCallbackUrl());
    expect(callback.searchParams.get('next')).toBe('/prezenta/12');
    window.history.replaceState(
      {},
      '',
      `/auth/confirm?${new URLSearchParams({
        token_hash: 'h',
        type: 'email',
        redirect_to: `http://localhost:5173/auth/callback?next=${encodeURIComponent('/prezenta/12?cod=654321')}`,
      })}`,
    );
    expect(confirmDestination()).toBe('/prezenta/12');
    window.history.replaceState({}, '', '/');
  });

  it('keeps the number on every other page', () => {
    expect(safeAuthDestination('/calendar?cod=123456')).toBe(
      '/calendar?cod=123456',
    );
  });
});

describe('a Form and Resurse through sign-in (R67, #1254)', () => {
  it.each(formItemKinds)(
    'keeps a Form opened from its %s, the item named',
    (kind) => {
      const path = formAnswerPath(12, { kind, id: 3 });
      expect(safeAuthDestination(path)).toBe(path);
    },
  );

  it('keeps a Form with no item, and Resurse with a Resource in view', () => {
    expect(safeAuthDestination(formAnswerPath(12))).toBe('/formular/12');
    expect(safeAuthDestination(RESOURCES_PATH)).toBe('/resurse');
    expect(safeAuthDestination(`${RESOURCES_PATH}?resursa=7`)).toBe(
      '/resurse?resursa=7',
    );
  });

  it('carries a Form link through every leg of the emailed link', () => {
    const path = formAnswerPath(12, { kind: 'announcement', id: 3 });
    window.history.replaceState({}, '', loginDestination(path));
    const callback = new URL(authCallbackUrl());
    expect(callback.searchParams.get('next')).toBe(path);
    window.history.replaceState(
      {},
      '',
      `/auth/confirm?${new URLSearchParams({
        token_hash: 'h',
        type: 'email',
        redirect_to: callback.href,
      })}`,
    );
    expect(confirmDestination()).toBe(path);
    window.history.replaceState({}, '', '/');
  });

  it.each(['/formular', '/formular/12/x', '/resurse/7', '/resursele'])(
    'refuses a near miss: %s',
    (value) => {
      expect(safeAuthDestination(value)).toBe('/');
    },
  );
});

describe('click-to-confirm destinations (#768)', () => {
  const at = (search: string) => {
    window.history.replaceState({}, '', `/auth/confirm${search}`);
    const destination = confirmDestination();
    window.history.replaceState({}, '', '/');
    return destination;
  };

  it('reads next from the redirect_to GoTrue rendered into the link', () => {
    const redirect = encodeURIComponent(
      'http://localhost:5173/auth/callback?next=%2Fcereri%3Fx%3D1',
    );
    expect(at(`?token_hash=h&type=email&redirect_to=${redirect}`)).toBe(
      '/cereri?x=1',
    );
  });

  it('prefers a direct next and falls back to the app root', () => {
    expect(at('?next=%2Fcalendar')).toBe('/calendar');
    expect(at('?token_hash=h&type=invite')).toBe('/');
    expect(at('?redirect_to=not-a-url')).toBe('/');
    expect(at('?redirect_to=http%3A%2F%2Flocalhost%3A5173')).toBe('/');
  });

  it('never lets redirect_to smuggle a non-member route', () => {
    for (const next of ['//evil.example', '/login', 'https://evil.example']) {
      const redirect = encodeURIComponent(
        `https://evil.example/auth/callback?next=${encodeURIComponent(next)}`,
      );
      expect(at(`?redirect_to=${redirect}`)).toBe('/');
    }
  });

  it('reads the handed-over login address only when it is a string', () => {
    expect(loginEmailFrom({ email: 'membru@exemplu.ro' })).toBe(
      'membru@exemplu.ro',
    );
    expect(loginEmailFrom(null)).toBe('');
    expect(loginEmailFrom('membru@exemplu.ro')).toBe('');
    expect(loginEmailFrom({ email: 42 })).toBe('');
  });
});
