import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BOTTOM_BAR_STORAGE_KEY } from '../../lib/bottom-bar';
import { chooseOption } from '../../test/select';
import { BottomBarCard } from './BottomBarCard';

const ANDROID =
  'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/153.0.0.0 Mobile Safari/537.36';
const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1';
const WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/153.0.0.0 Safari/537.36';

function onDevice(agent: string, { installed = false } = {}) {
  Object.defineProperty(navigator, 'userAgent', {
    configurable: true,
    get: () => agent,
  });
  Object.defineProperty(navigator, 'maxTouchPoints', {
    configurable: true,
    get: () => (agent === WINDOWS ? 0 : 5),
  });
  Object.defineProperty(navigator, 'standalone', {
    configurable: true,
    get: () => installed,
  });
}

function card() {
  return screen.queryByRole('region', { name: 'Bara de jos' });
}

/** The card, which must be there. */
function shownCard() {
  return screen.getByRole('region', { name: 'Bara de jos' });
}

beforeEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute('data-bottom-bar');
  document.head.querySelectorAll('link[rel="manifest"]').forEach((link) => {
    link.remove();
  });
});

afterEach(() => {
  Reflect.deleteProperty(navigator, 'userAgent');
  Reflect.deleteProperty(navigator, 'maxTouchPoints');
  Reflect.deleteProperty(navigator, 'standalone');
});

describe('BottomBarCard (Profil → Preferințe)', () => {
  it('is not offered on a computer, which has no bar under the app', () => {
    onDevice(WINDOWS);
    render(<BottomBarCard />);
    expect(card()).toBeNull();
  });

  describe('on an Android phone', () => {
    it('offers the three solid looks, red until the member picks another', () => {
      onDevice(ANDROID);
      render(<BottomBarCard />);

      const looks = within(shownCard()).getByRole('radiogroup', {
        name: 'Bara de jos',
      });
      expect(
        within(looks)
          .getAllByRole('radio')
          .map((radio) => radio.textContent),
      ).toEqual(['Roșu', 'Grafit', 'Ca telefonul']);
      expect(within(looks).getByRole('radio', { name: 'Roșu' })).toBeChecked();
    });

    it('says, before the member picks, that the phone takes up to a day and Brave a reinstall', () => {
      onDevice(ANDROID);
      render(<BottomBarCard />);

      expect(card()).toHaveTextContent(/în cel mult o zi/);
      expect(card()).toHaveTextContent(/Brave/);
    });

    it('keeps the choice on this phone and links its manifest at once', async () => {
      const user = userEvent.setup();
      onDevice(ANDROID);
      render(<BottomBarCard />);

      await user.click(screen.getByRole('radio', { name: 'Grafit' }));

      expect(screen.getByRole('radio', { name: 'Grafit' })).toBeChecked();
      expect(localStorage.getItem(BOTTOM_BAR_STORAGE_KEY)).toBe('graphite');
      expect(document.head.firstElementChild).toHaveAttribute(
        'href',
        '/manifest-graphite.webmanifest',
      );
    });

    it('shows the look this phone chose before', () => {
      onDevice(ANDROID);
      localStorage.setItem(BOTTOM_BAR_STORAGE_KEY, 'phone');
      render(<BottomBarCard />);

      expect(screen.getByRole('radio', { name: 'Ca telefonul' })).toBeChecked();
    });
  });

  describe('on an iPhone', () => {
    it('offers four looks in a list, none until the member picks one', () => {
      onDevice(IPHONE, { installed: true });
      render(<BottomBarCard />);

      const field = within(shownCard()).getByRole('combobox', {
        name: 'Bara de jos',
      });
      expect(field).toHaveTextContent('Fără bară');
    });

    it('paints the chosen look at once and keeps it for the next start', async () => {
      const user = userEvent.setup();
      onDevice(IPHONE, { installed: true });
      render(<BottomBarCard />);

      await chooseOption(
        user,
        screen.getByRole('combobox', { name: 'Bara de jos' }),
        'Translucid',
      );

      expect(document.documentElement).toHaveAttribute(
        'data-bottom-bar',
        'glass',
      );
      expect(localStorage.getItem(BOTTOM_BAR_STORAGE_KEY)).toBe('glass');
      expect(
        screen.getByRole('combobox', { name: 'Bara de jos' }),
      ).toHaveTextContent('Translucid');
    });

    it('says the look shows only in the app on the home screen, when opened in Safari', () => {
      onDevice(IPHONE, { installed: false });
      const { unmount } = render(<BottomBarCard />);
      expect(card()).toHaveTextContent(/ecranul principal/);
      unmount();

      onDevice(IPHONE, { installed: true });
      render(<BottomBarCard />);
      expect(card()).not.toHaveTextContent(/ecranul principal/);
    });
  });
});
