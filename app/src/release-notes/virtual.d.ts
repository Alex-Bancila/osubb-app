declare module 'virtual:release-notes' {
  /** Every Release Note, newest `arrived` first (`vite-plugin.ts`). */
  export const releaseNotes: readonly import('./types').ReleaseNote[];
}
