import { useState } from 'react';
import { MemberName } from '../../components/member/MemberName';
import type { MemberIdentity } from '../../components/member/member-identity';
import { Button } from '../../components/ui/button';

/** Names shown before "și încă n" folds the rest away. */
const NAMES_SHOWN = 5;

/**
 * The Members who picked one option or one step: five names, then
 * "și încă n" opening the rest.
 */
export function PickedBy({
  memberIds,
  names,
  label,
}: {
  memberIds: readonly string[];
  names: Map<string, MemberIdentity> | undefined;
  /** What the list is of, for assistive technology: "Au ales Da". */
  label: string;
}) {
  const [all, setAll] = useState(false);
  if (memberIds.length === 0) return null;
  const shown = all ? memberIds : memberIds.slice(0, NAMES_SHOWN);
  const hidden = memberIds.length - shown.length;
  return (
    <ul
      data-slot="picked-by"
      aria-label={label}
      className="m-0 flex list-none flex-wrap items-center gap-x-3 gap-y-0.5 p-0 text-sm"
    >
      {shown.map((memberId, index) => {
        const identity = names?.get(memberId);
        return (
          <li key={`${memberId}-${index}`} className="min-w-0">
            <MemberName
              size="sm"
              memberId={memberId}
              fullName={identity?.fullName ?? 'Membru'}
              nickname={identity?.nickname}
              avatarColor={identity?.avatarColor}
            />
          </li>
        );
      })}
      {hidden > 0 && (
        <li>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setAll(true)}
          >
            și încă {hidden}
          </Button>
        </li>
      )}
    </ul>
  );
}
