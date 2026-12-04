import { describe, expect, it } from 'vitest';
import {
  locToRead,
  locsOnSide,
  responsesPath,
  wantsArchive,
} from './form-paths';

describe('locToRead', () => {
  // Fails if Răspunsuri opens a Form on its newest loc while that loc is
  // still empty and an older one has answers.
  it('opens the newest loc that has answers', () => {
    const locs = [
      { instanceId: 9, responseCount: 0 },
      { instanceId: 7, responseCount: 2 },
      { instanceId: 4, responseCount: 5 },
    ];
    expect(locToRead(locs)?.instanceId).toBe(7);
  });

  it('opens the newest when none has answers yet', () => {
    const locs = [
      { instanceId: 9, responseCount: 0 },
      { instanceId: 7, responseCount: 0 },
    ];
    expect(locToRead(locs)?.instanceId).toBe(9);
  });

  it('has nothing to open without a loc', () => {
    expect(locToRead([])).toBeUndefined();
  });
});

describe('the archive (2026-12-04)', () => {
  const active = { formArchivedAt: null, id: 1 };
  const archived = { formArchivedAt: '2026-12-04T10:00:00Z', id: 2 };

  it('keeps each loc on its side of the archive', () => {
    expect(locsOnSide([archived, active], false)).toEqual([active]);
    expect(locsOnSide([archived, active], true)).toEqual([archived]);
  });

  it('reads ?arhiva=1 from the address, and nothing else', () => {
    expect(wantsArchive(new URLSearchParams('arhiva=1'))).toBe(true);
    expect(wantsArchive(new URLSearchParams('arhiva=0'))).toBe(false);
    expect(wantsArchive(new URLSearchParams(''))).toBe(false);
  });

  it('opens Răspunsuri on the archive only with no loc named', () => {
    expect(responsesPath(undefined, true)).toBe(
      '/administrare/formulare/raspunsuri?arhiva=1',
    );
    expect(responsesPath()).toBe('/administrare/formulare/raspunsuri');
    expect(responsesPath(51, true)).toBe(
      '/administrare/formulare/raspunsuri/51',
    );
  });
});
