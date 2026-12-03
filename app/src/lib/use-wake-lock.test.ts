import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useWakeLock } from './use-wake-lock';

const sentinel = () => ({
  released: false,
  release: vi.fn().mockResolvedValue(undefined),
});

function install(request: ReturnType<typeof vi.fn>) {
  Object.defineProperty(navigator, 'wakeLock', {
    configurable: true,
    value: { request },
  });
}

afterEach(() => {
  Reflect.deleteProperty(navigator, 'wakeLock');
});

describe('useWakeLock (R67, #1241)', () => {
  it('asks once while a request is pending, and releases every lock granted', async () => {
    let grant: (value: ReturnType<typeof sentinel>) => void = () => undefined;
    const first = sentinel();
    const request = vi.fn(
      () =>
        new Promise<ReturnType<typeof sentinel>>((resolve) => {
          grant = resolve;
        }),
    );
    install(request);
    const { unmount } = renderHook(() => useWakeLock(true));
    // Hidden and shown again before the browser answered.
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(request).toHaveBeenCalledTimes(1);
    await act(async () => grant(first));
    unmount();
    expect(first.release).toHaveBeenCalled();
  });

  it('releases a lock granted after it stopped', async () => {
    let grant: (value: ReturnType<typeof sentinel>) => void = () => undefined;
    const late = sentinel();
    install(
      vi.fn(
        () =>
          new Promise<ReturnType<typeof sentinel>>((resolve) => {
            grant = resolve;
          }),
      ),
    );
    const { unmount } = renderHook(() => useWakeLock(true));
    unmount();
    await act(async () => grant(late));
    expect(late.release).toHaveBeenCalled();
  });
});
