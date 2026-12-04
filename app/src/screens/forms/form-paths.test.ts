import { describe, expect, it } from 'vitest';
import { locToRead } from './form-paths';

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
