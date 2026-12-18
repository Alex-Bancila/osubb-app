import type { ReleaseNoteFile } from './note-schema.ts';

/** A note as the app reads it from `virtual:release-notes`, stamped by the build. */
export type ReleaseNote = ReleaseNoteFile & {
  /** The file name without `.json`. */
  id: string;
  /** When the note reached `main` (an ISO instant). */
  arrived: string;
  /** The `yyyy-mm-dd` of the Release that carried it; `null` while none has. */
  release: string | null;
};
