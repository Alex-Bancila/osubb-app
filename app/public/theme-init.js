/* Apply the theme before first paint, so dark-mode users never see a white
   flash. Loaded as a blocking classic script from <head> in index.html: it
   lives in its own file because the Content-Security-Policy allows scripts
   from 'self' only, never inline (#770). The key is THEME_STORAGE_KEY in
   src/lib/theme.ts; until a member picks a theme we follow the OS. */
(function () {
  try {
    var saved = localStorage.getItem('osubb-theme');
    var dark = saved
      ? saved === 'dark'
      : matchMedia('(prefers-color-scheme: dark)').matches;
    if (dark) document.documentElement.setAttribute('data-theme', 'dark');
  } catch {
    /* private mode, storage disabled — light theme is a fine fallback */
  }
})();

/* The bar under the installed app, as this phone chose it in Profil →
   Preferințe: on Android the chosen look's manifest is linked first in
   <head>, where the browser looks for it; on an iPhone or iPad the strip's
   look goes on <html> for the stylesheet. The same rules as paintBottomBar
   and readBottomBarLook in src/lib/bottom-bar.ts, which the tests hold this
   to. */
(function () {
  try {
    var agent = navigator.userAgent;
    var ios =
      /iPhone|iPad|iPod/.test(agent) ||
      (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1);
    var android = !ios && /Android/.test(agent);
    if (!ios && !android) return;
    var look = localStorage.getItem('osubb-bottom-bar');
    if (ios) {
      if (look !== 'red' && look !== 'glass' && look !== 'graphite')
        look = 'clear';
      document.documentElement.setAttribute('data-bottom-bar', look);
      return;
    }
    if (look !== 'graphite' && look !== 'phone') return;
    var link = document.createElement('link');
    link.id = 'bar-manifest';
    link.setAttribute('rel', 'manifest');
    link.setAttribute('href', '/manifest-' + look + '.webmanifest');
    document.head.insertBefore(link, document.head.firstChild);
  } catch {
    /* storage disabled: today's bar */
  }
})();
