import { useMemo } from 'react';
import { generate } from 'lean-qr';
import { toSvgPath } from 'lean-qr/extras/svg';

/** The quiet zone the QR standard asks for, in modules. */
const QUIET = 4;

/**
 * The Presence Code's QR (R67 §C): the Member's page with the number on
 * show. Its own chunk, loaded only by the code screen and kept out of the
 * precache (`pwa-config.ts`), so lean-qr costs nothing anywhere else. Black
 * on white with its quiet zone, whatever the theme, so every camera reads
 * it from the back of a room.
 */
export default function PresenceQr({
  value,
  className,
}: {
  value: string;
  className?: string;
}) {
  const code = useMemo(() => generate(value), [value]);
  const box = code.size + QUIET * 2;
  return (
    <svg
      role="img"
      aria-label="Codul QR al prezenței"
      data-slot="presence-qr"
      viewBox={`${-QUIET} ${-QUIET} ${box} ${box}`}
      shapeRendering="crispEdges"
      className={className}
    >
      <rect x={-QUIET} y={-QUIET} width={box} height={box} fill="#fff" />
      <path d={toSvgPath(code)} fill="#000" />
    </svg>
  );
}
