import { useState } from 'react';
import { Panel } from '../../components/layout';
import { SegmentedRadio } from '../../components/ui/segmented-radio';
import { Select } from '../../components/ui/select';
import { BOTTOM_BAR_LOOKS, useBottomBar } from '../../lib/bottom-bar';
import { runsInstalled } from '../../lib/push-prompt';

/**
 * **Bara de jos** (Profil → Preferințe): how the bar under the installed app
 * looks on this phone. Android gets the three solid looks its bar can show,
 * as a segmented choice, and the sentence that says when they show: the
 * Member must read it before picking, or the unchanged bar looks broken.
 * An iPhone gets four looks in a list, painted at once. A computer has no
 * such bar, so nothing.
 */
export function BottomBarCard() {
  const { platform, look, setLook } = useBottomBar();
  const [installed] = useState(runsInstalled);
  if (!platform) return null;

  return (
    <Panel title="Bara de jos" stack={2}>
      {platform === 'android' ? (
        <>
          <SegmentedRadio
            aria-label="Bara de jos"
            options={BOTTOM_BAR_LOOKS.android}
            value={look}
            onValueChange={setLook}
          />
          <p className="m-0 text-sm text-muted-foreground">
            Se schimbă când telefonul actualizează aplicația, de obicei în cel
            mult o zi. Dacă ai instalat-o din Brave, reinstaleaz-o.
          </p>
        </>
      ) : (
        <>
          <Select
            aria-label="Bara de jos"
            options={BOTTOM_BAR_LOOKS.ios}
            value={look}
            onValueChange={setLook}
          />
          {!installed && (
            <p className="m-0 text-sm text-muted-foreground">
              Se vede în aplicația de pe ecranul principal.
            </p>
          )}
        </>
      )}
    </Panel>
  );
}
