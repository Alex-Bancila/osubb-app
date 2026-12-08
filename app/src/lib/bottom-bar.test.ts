import { readFileSync } from 'node:fs';
import path from 'node:path';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BOTTOM_BAR_LOOKS,
  BOTTOM_BAR_STORAGE_KEY,
  bottomBarPlatform,
  paintBottomBar,
  readBottomBarLook,
  useBottomBar,
  type BottomBarPlatform,
} from './bottom-bar';

const ANDROID =
  'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/153.0.0.0 Mobile Safari/537.36';
const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1';
/** iPadOS asks for the desktop site and calls itself a Mac. */
const MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15';
const WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/153.0.0.0 Safari/537.36';

const AGENTS: Record<NonNullable<BottomBarPlatform> | 'desktop', string> = {
  android: ANDROID,
  ios: IPHONE,
  desktop: WINDOWS,
};

function onDevice(agent: string, touchPoints = 0) {
  Object.defineProperty(navigator, 'userAgent', {
    configurable: true,
    get: () => agent,
  });
  Object.defineProperty(navigator, 'maxTouchPoints', {
    configurable: true,
    get: () => touchPoints,
  });
}

/** The app's own manifest link, as vite-plugin-pwa writes it into head. */
function addAppManifestLink() {
  const link = document.createElement('link');
  link.rel = 'manifest';
  link.href = '/manifest.webmanifest';
  document.head.append(link);
}

/** Everything the bottom bar's look writes into the document. */
function painted() {
  return {
    attribute: document.documentElement.getAttribute('data-bottom-bar'),
    head: document.head.innerHTML,
  };
}

function resetDocument() {
  document.documentElement.removeAttribute('data-bottom-bar');
  document.documentElement.removeAttribute('data-theme');
  document.head.innerHTML = '';
}

beforeEach(() => {
  localStorage.clear();
  resetDocument();
});

afterEach(() => {
  Reflect.deleteProperty(navigator, 'userAgent');
  Reflect.deleteProperty(navigator, 'maxTouchPoints');
});

describe('which phone this is', () => {
  it('tells Android, iPhone and iPad apart from a computer', () => {
    onDevice(ANDROID, 5);
    expect(bottomBarPlatform()).toBe('android');
    onDevice(IPHONE, 5);
    expect(bottomBarPlatform()).toBe('ios');
    onDevice(MAC, 5);
    expect(bottomBarPlatform()).toBe('ios');
    onDevice(MAC, 0);
    expect(bottomBarPlatform()).toBeNull();
    onDevice(WINDOWS, 0);
    expect(bottomBarPlatform()).toBeNull();
  });
});

describe('the looks each phone can show', () => {
  it('offers Android only the solid colours its installed app can paint', () => {
    expect(BOTTOM_BAR_LOOKS.android.map((look) => look.label)).toEqual([
      'Roșu',
      'Grafit',
      'Ca telefonul',
    ]);
  });

  it('offers the iPhone the strip under the app in four looks', () => {
    expect(BOTTOM_BAR_LOOKS.ios.map((look) => look.label)).toEqual([
      'Roșu',
      'Translucid',
      'Fără bară',
      'Grafit',
    ]);
  });
});

describe('the stored look', () => {
  it('keeps today’s look until the member picks one: red on Android, none on iPhone', () => {
    expect(readBottomBarLook('android')).toBe('red');
    expect(readBottomBarLook('ios')).toBe('clear');
  });

  it('reads the look this phone saved', () => {
    localStorage.setItem(BOTTOM_BAR_STORAGE_KEY, 'graphite');
    expect(readBottomBarLook('android')).toBe('graphite');
    localStorage.setItem(BOTTOM_BAR_STORAGE_KEY, 'glass');
    expect(readBottomBarLook('ios')).toBe('glass');
  });

  it('falls back to the default for a look this phone cannot show', () => {
    localStorage.setItem(BOTTOM_BAR_STORAGE_KEY, 'glass');
    expect(readBottomBarLook('android')).toBe('red');
    localStorage.setItem(BOTTOM_BAR_STORAGE_KEY, 'phone');
    expect(readBottomBarLook('ios')).toBe('clear');
  });

  it('falls back to the default when storage is off', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    expect(readBottomBarLook('android')).toBe('red');
  });
});

describe('painting the look', () => {
  it('on Android, links the look’s manifest ahead of the app’s own', () => {
    addAppManifestLink();
    paintBottomBar('android', 'graphite');

    const first = document.head.firstElementChild;
    expect(first).toHaveAttribute('rel', 'manifest');
    expect(first).toHaveAttribute('href', '/manifest-graphite.webmanifest');
    expect(document.querySelectorAll('link[rel="manifest"]')).toHaveLength(2);

    paintBottomBar('android', 'phone');
    expect(document.head.firstElementChild).toHaveAttribute(
      'href',
      '/manifest-phone.webmanifest',
    );
    expect(document.querySelectorAll('link[rel="manifest"]')).toHaveLength(2);
  });

  it('on Android, red leaves the app’s own manifest alone', () => {
    addAppManifestLink();
    paintBottomBar('android', 'graphite');
    paintBottomBar('android', 'red');

    const links = document.querySelectorAll('link[rel="manifest"]');
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute('href', '/manifest.webmanifest');
  });

  it('on iPhone, marks the page so the stylesheet paints the strip', () => {
    paintBottomBar('ios', 'glass');
    expect(document.documentElement).toHaveAttribute(
      'data-bottom-bar',
      'glass',
    );
    paintBottomBar('ios', 'clear');
    expect(document.documentElement).toHaveAttribute(
      'data-bottom-bar',
      'clear',
    );
  });

  it('on a computer, writes nothing', () => {
    paintBottomBar(null, 'graphite');
    expect(painted()).toEqual({ attribute: null, head: '' });
  });
});

describe('useBottomBar', () => {
  it('applies a new look at once and keeps it for the next start', () => {
    onDevice(IPHONE, 5);
    const { result } = renderHook(() => useBottomBar());
    expect(result.current.platform).toBe('ios');
    expect(result.current.look).toBe('clear');

    act(() => result.current.setLook('red'));

    expect(result.current.look).toBe('red');
    expect(localStorage.getItem(BOTTOM_BAR_STORAGE_KEY)).toBe('red');
    expect(document.documentElement).toHaveAttribute('data-bottom-bar', 'red');
  });

  it('has no look to offer on a computer', () => {
    onDevice(WINDOWS, 0);
    const { result } = renderHook(() => useBottomBar());
    expect(result.current.platform).toBeNull();
  });
});

describe('the head script (public/theme-init.js)', () => {
  // The repository's own file, run as the browser runs it from <head>.
  const script = readFileSync(path.resolve('public/theme-init.js'), 'utf8');
  const runHeadScript = () => new Function(script)() as void;

  const stored = [
    null,
    ...new Set(
      [...BOTTOM_BAR_LOOKS.android, ...BOTTOM_BAR_LOOKS.ios].map(
        (look) => look.value,
      ),
    ),
    'unknown',
  ];

  for (const device of ['android', 'ios', 'desktop'] as const) {
    for (const saved of stored) {
      it(`paints before first paint what the app paints: ${device}, ${saved ?? 'nothing'} saved`, () => {
        onDevice(AGENTS[device], device === 'desktop' ? 0 : 5);
        localStorage.setItem('osubb-theme', 'light');
        if (saved) localStorage.setItem(BOTTOM_BAR_STORAGE_KEY, saved);

        addAppManifestLink();
        runHeadScript();
        const fromHead = painted();

        resetDocument();
        addAppManifestLink();
        const platform = bottomBarPlatform();
        if (platform) paintBottomBar(platform, readBottomBarLook(platform));

        expect(fromHead).toEqual(painted());
      });
    }
  }

  it('links the saved Android look ahead of the app’s manifest', () => {
    onDevice(ANDROID, 5);
    localStorage.setItem('osubb-theme', 'light');
    localStorage.setItem(BOTTOM_BAR_STORAGE_KEY, 'phone');
    addAppManifestLink();

    runHeadScript();

    expect(document.head.firstElementChild).toHaveAttribute(
      'href',
      '/manifest-phone.webmanifest',
    );
  });
});

describe('the iPhone strip (src/theme/global.css)', () => {
  const css = readFileSync(path.resolve('src/theme/global.css'), 'utf8');

  it('is painted only in the installed app', () => {
    expect(css).toMatch(
      /@media \(display-mode: standalone\)\s*\{[^@]*data-bottom-bar/,
    );
  });

  it('has a rule for every iPhone look but Fără bară', () => {
    for (const { value } of BOTTOM_BAR_LOOKS.ios) {
      const rule = `:root[data-bottom-bar='${value}']`;
      if (value === 'clear') expect(css).not.toContain(rule);
      else expect(css).toContain(rule);
    }
  });
});
