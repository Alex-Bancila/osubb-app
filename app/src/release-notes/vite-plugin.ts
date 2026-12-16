import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';
import { prettifyError } from 'zod';
import { type GitStamp, readGitStamps } from './git-stamps.ts';
import { NOTE_FILE_NAME, releaseNoteFileSchema } from './note-schema.ts';
import type { ReleaseNote } from './types.ts';

const VIRTUAL_ID = 'virtual:release-notes';
const RESOLVED_ID = `\0${VIRTUAL_ID}`;

/**
 * Every `*.json` in `notesDir`, parsed and stamped, newest `arrived` first
 * (then `id`, descending). A bad file name or a note the schema refuses
 * fails the build, naming the file. A note git has no stamp for (not yet
 * committed, or a build without history) arrives at its file name's date
 * and has no Release, unless `requireGit` (the staging and production
 * builds), which fails naming the file.
 */
export function readReleaseNotes(
  notesDir: string,
  stamps: Map<string, GitStamp>,
  requireGit = false,
): ReleaseNote[] {
  const notes = readdirSync(notesDir)
    .filter((file) => file.endsWith('.json'))
    .map((file): ReleaseNote => {
      const date = NOTE_FILE_NAME.exec(file)?.[1];
      if (!date)
        throw new Error(
          `Release Note ${file}: the name must be <yyyy-mm-dd>-<slug>.json (lowercase letters, digits and hyphens).`,
        );
      let json: unknown;
      try {
        json = JSON.parse(readFileSync(path.join(notesDir, file), 'utf8'));
      } catch (error) {
        throw new Error(`Release Note ${file}: not valid JSON.`, {
          cause: error,
        });
      }
      const parsed = releaseNoteFileSchema.safeParse(json);
      if (!parsed.success)
        throw new Error(`Release Note ${file}: ${prettifyError(parsed.error)}`);
      const id = file.slice(0, -'.json'.length);
      if (requireGit && !stamps.has(id))
        throw new Error(
          `Release Note ${file}: git has no stamp for it (commit the file; RELEASE_NOTES_REQUIRE_GIT=1).`,
        );
      const stamp = stamps.get(id) ?? {
        arrived: new Date(`${date}T00:00:00Z`).toISOString(),
        release: null,
      };
      return { ...parsed.data, id, ...stamp };
    });
  return notes.sort(
    (a, b) =>
      Date.parse(b.arrived) - Date.parse(a.arrived) ||
      (a.id < b.id ? 1 : a.id > b.id ? -1 : 0),
  );
}

/**
 * Serves `virtual:release-notes`: `export const releaseNotes`, every note in
 * `app/release-notes` stamped from git (`git-stamps.ts`). Git is read once,
 * when the module is first loaded; in dev, adding, editing or removing a
 * note reloads the page with the folder read again.
 */
export function releaseNotesPlugin(): Plugin {
  let notesDir = '';
  let repoRoot = '';
  let stamps: Map<string, GitStamp> | null = null;
  const isNote = (file: string) =>
    path.dirname(path.resolve(file)) === notesDir && file.endsWith('.json');

  return {
    name: 'osubb-release-notes',
    configResolved(config) {
      notesDir = path.resolve(config.root, 'release-notes');
      repoRoot = path.resolve(config.root, '..');
    },
    resolveId(id) {
      return id === VIRTUAL_ID ? RESOLVED_ID : undefined;
    },
    load(id) {
      if (id !== RESOLVED_ID) return undefined;
      stamps ??= readGitStamps(repoRoot, process.env);
      const notes = readReleaseNotes(
        notesDir,
        stamps,
        process.env.RELEASE_NOTES_REQUIRE_GIT === '1',
      );
      return `export const releaseNotes = ${JSON.stringify(notes)};\n`;
    },
    configureServer(server) {
      server.watcher.add(notesDir);
      const reload = (file: string) => {
        if (!isNote(file)) return;
        const module = server.moduleGraph.getModuleById(RESOLVED_ID);
        if (module) server.moduleGraph.invalidateModule(module);
        server.ws.send({ type: 'full-reload' });
      };
      server.watcher.on('add', reload);
      server.watcher.on('change', reload);
      server.watcher.on('unlink', reload);
    },
  };
}
