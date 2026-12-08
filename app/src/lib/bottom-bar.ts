import { useState } from 'react';
import { barManifestFileName } from '../pwa/bar-manifests.ts';

/**
 * The bar under the installed app on a phone, as each Member chooses it on
 * that phone (Profil → Preferințe). It is not a setting of the account: a
 * Member with an Android phone and an iPhone picks one look on each.
 *
 * - **Android** paints its navigation bar in the colour of the manifest the
 *   installed app was last updated from, so only solid colours work, and
 *   they show once Chrome refreshes the app (`pwa/bar-manifests.ts`).
 * - **iPhone and iPad** have no bar: the home indicator floats over the
 *   strip at the bottom of the screen, which the app draws itself
 *   (`viewport-fit=cover`), so every look shows at once
 *   (`theme/global.css`).
 *
 * `public/theme-init.js` paints the saved look before the first paint; it
 * repeats the rules below in plain script and `bottom-bar.test.ts` holds the
 * two to the same result.
 */
export const BOTTOM_BAR_STORAGE_KEY = 'osubb-bottom-bar';

export type BottomBarLook = 'red' | 'graphite' | 'phone' | 'glass' | 'clear';

export type BottomBarPlatform = 'android' | 'ios' | null;

export type BottomBarOption = { value: BottomBarLook; label: string };

export const BOTTOM_BAR_LOOKS = {
  android: [
    { value: 'red', label: 'Roșu' },
    { value: 'graphite', label: 'Grafit' },
    { value: 'phone', label: 'Ca telefonul' },
  ],
  ios: [
    { value: 'red', label: 'Roșu' },
    { value: 'glass', label: 'Translucid' },
    { value: 'clear', label: 'Fără bară' },
    { value: 'graphite', label: 'Grafit' },
  ],
} as const satisfies Record<'android' | 'ios', readonly BottomBarOption[]>;

/** Today's look, until the Member picks another. */
const DEFAULT_LOOK = {
  android: 'red',
  ios: 'clear',
} as const satisfies Record<'android' | 'ios', BottomBarLook>;

/** The link to the chosen look's manifest, ahead of the app's own. */
const BAR_MANIFEST_LINK_ID = 'bar-manifest';

/**
 * Which phone this is, for the looks it can show: `null` on a computer.
 * iPadOS asks for the desktop site and calls itself a Mac; its touch screen
 * tells them apart (as `isAppleMobile` in `push-prompt.ts`).
 */
export function bottomBarPlatform(): BottomBarPlatform {
  if (typeof navigator === 'undefined') return null;
  const agent = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(agent)) return 'ios';
  if (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1) return 'ios';
  if (/Android/.test(agent)) return 'android';
  return null;
}

/** The look this phone saved, if this phone can show it; else today's. */
export function readBottomBarLook(platform: 'android' | 'ios'): BottomBarLook {
  try {
    const saved = localStorage.getItem(BOTTOM_BAR_STORAGE_KEY);
    const option = BOTTOM_BAR_LOOKS[platform].find(
      (look) => look.value === saved,
    );
    if (option) return option.value;
  } catch {
    // Private mode or storage off: today's look.
  }
  return DEFAULT_LOOK[platform];
}

/**
 * Puts the look on the page: on Android, the link to its manifest first in
 * `<head>` (the browser reads the first manifest link; red is the app's own,
 * so no link); on an iPhone, `data-bottom-bar` on `<html>` for the
 * stylesheet. Nothing on a computer.
 */
export function paintBottomBar(
  platform: BottomBarPlatform,
  look: BottomBarLook,
) {
  if (platform === 'ios') {
    document.documentElement.setAttribute('data-bottom-bar', look);
    return;
  }
  if (platform !== 'android') return;
  const existing = document.getElementById(BAR_MANIFEST_LINK_ID);
  if (look !== 'graphite' && look !== 'phone') {
    existing?.remove();
    return;
  }
  const link = existing ?? document.createElement('link');
  link.id = BAR_MANIFEST_LINK_ID;
  link.setAttribute('rel', 'manifest');
  link.setAttribute('href', `/${barManifestFileName(look)}`);
  if (document.head.firstChild !== link) document.head.prepend(link);
}

/** The look this phone shows, and a way to change it at once and for good. */
export function useBottomBar() {
  const [platform] = useState(bottomBarPlatform);
  const [look, setLookState] = useState<BottomBarLook>(() =>
    platform ? readBottomBarLook(platform) : 'red',
  );

  const setLook = (next: BottomBarLook) => {
    try {
      localStorage.setItem(BOTTOM_BAR_STORAGE_KEY, next);
    } catch {
      // Without storage the look lasts until the app is closed.
    }
    paintBottomBar(platform, next);
    setLookState(next);
  };

  return { platform, look, setLook };
}
